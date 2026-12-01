"""Import a catalog of permanent places in the Gdańsk area."""

import argparse
import asyncio
import logging
import sqlite3
import time
from contextlib import closing
from typing import Literal

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.config import BACKEND_DIR
from app.services.external.geocoding import USER_AGENT

PLACE_DB = BACKEND_DIR / "places.db"
OSM_ATTRIBUTION = "© OpenStreetMap contributors"
OVERPASS_URL = "https://ovp.dresel.systems/api/interpreter"
REFRESH_SECONDS = 6 * 60 * 60
RETRY_SECONDS = 15 * 60
logger = logging.getLogger(__name__)
OVERPASS_QUERY = """
[out:json][timeout:35][bbox:54.270,18.420,54.460,18.950];
(
  nwr["leisure"="park"]["name"]["access"!~"^(private|no|customers)$"];
  nwr["amenity"="cafe"]["name"]["access"!~"^(private|no)$"];
  nwr["tourism"="museum"]["name"]["access"!~"^(private|no)$"];
);
out center;
"""

PlaceKind = Literal["park", "cafe", "museum"]


class Place(BaseModel):
    id: str
    name: str
    kind: PlaceKind
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    opening_hours: str | None = None
    is_free: bool | None = None
    step_free: bool | None = None
    is_indoor: bool | None = None
    source_url: str


def _connection() -> sqlite3.Connection:
    conn = sqlite3.connect(PLACE_DB, timeout=5)
    conn.execute("CREATE TABLE IF NOT EXISTS places (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
    return conn


def list_places() -> list[Place]:
    if not PLACE_DB.exists():
        return []
    with closing(_connection()) as conn:
        return [Place.model_validate_json(payload) for (payload,) in conn.execute("SELECT payload FROM places")]


def get_place(place_id: str) -> Place | None:
    if not PLACE_DB.exists():
        return None
    with closing(_connection()) as conn:
        row = conn.execute("SELECT payload FROM places WHERE id = ?", (place_id,)).fetchone()
    return Place.model_validate_json(row[0]) if row else None


def normalize_place(element: dict) -> Place | None:
    tags = element.get("tags", {})
    kind = next((
        kind for tag, osm_value, kind in (
            ("leisure", "park", "park"), ("amenity", "cafe", "cafe"), ("tourism", "museum", "museum"),
        ) if tags.get(tag) == osm_value
    ), None)
    element_type = element.get("type")
    osm_id = element.get("id")
    name = tags.get("name", "").strip()
    if not kind or not name or element_type not in {"node", "way", "relation"} or type(osm_id) is not int:
        return None
    location = element.get("center", element)
    return Place(
        id=f"osm:{element_type}:{osm_id}",
        name=name,
        kind=kind,
        lat=location.get("lat"),
        lng=location.get("lon"),
        opening_hours=tags.get("opening_hours"),
        is_free={"no": True, "yes": False}.get(tags.get("fee")) if kind != "cafe" else None,
        step_free={"yes": True, "no": False}.get(tags.get("wheelchair")),
        is_indoor=False if kind == "park" else {"yes": True, "no": False}.get(tags.get("indoor")),
        source_url=f"https://www.openstreetmap.org/{element_type}/{osm_id}",
    )


async def import_places(client: httpx.AsyncClient, endpoint: str = OVERPASS_URL) -> dict[str, int]:
    result = await client.get(
        endpoint,
        params={"data": OVERPASS_QUERY},
        headers={"Accept": "application/json", "User-Agent": USER_AGENT},
    )
    result.raise_for_status()
    data = result.json()
    if data.get("remark") or not isinstance(data.get("elements"), list):
        raise ValueError("Overpass nie zwrócił pełnego katalogu.")
    places = {}
    for element in data["elements"]:
        try:
            place = normalize_place(element)
        except ValidationError:
            continue
        if place is not None:
            places[place.id] = place
    counts = {kind: sum(place.kind == kind for place in places.values()) for kind in ("park", "cafe", "museum")}
    if not all(counts.values()):
        raise ValueError("Overpass nie zwrócił miejsc wszystkich typów. Zachowano poprzednią bazę.")
    with closing(_connection()) as conn, conn:
        conn.execute("DELETE FROM places")
        conn.executemany("INSERT INTO places VALUES (?, ?)", [(p.id, p.model_dump_json()) for p in places.values()])
    return counts


def _initial_refresh_delay() -> float:
    try:
        modified_at = PLACE_DB.stat().st_mtime
        with closing(_connection()) as conn:
            has_places = conn.execute("SELECT 1 FROM places LIMIT 1").fetchone() is not None
    except (OSError, sqlite3.Error):
        return 0
    if not has_places:
        return 0
    return max(0, min(REFRESH_SECONDS, REFRESH_SECONDS - (time.time() - modified_at)))


async def refresh_places_periodically() -> None:
    initial_delay = _initial_refresh_delay()
    if initial_delay > 0:
        await asyncio.sleep(initial_delay)
    async with httpx.AsyncClient(timeout=55, follow_redirects=True) as client:
        while True:
            try:
                counts = await import_places(client)
                logger.info("Odświeżono katalog miejsc OSM: %s", counts)
            except (httpx.HTTPError, ValueError, sqlite3.Error) as exc:
                status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
                logger.warning("Błąd odświeżania katalogu miejsc: %s (%s)", type(exc).__name__, status)
                await asyncio.sleep(RETRY_SECONDS)
            else:
                await asyncio.sleep(REFRESH_SECONDS)


async def main() -> None:
    parser = argparse.ArgumentParser(description="Import parks, cafés and museums from Overpass.")
    parser.add_argument("--overpass-url", default=OVERPASS_URL)
    args = parser.parse_args()
    try:
        async with httpx.AsyncClient(timeout=55, follow_redirects=True) as client:
            print(await import_places(client, args.overpass_url))
    except httpx.HTTPStatusError as exc:
        raise SystemExit(f"Overpass: HTTP {exc.response.status_code}") from None
    except httpx.RequestError as exc:
        raise SystemExit(f"Overpass: {type(exc).__name__}") from None


if __name__ == "__main__":
    asyncio.run(main())
