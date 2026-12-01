"""Import one bounded AllEvents snapshot with python -m app.services.data.ingest."""

import asyncio
import logging
import math
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

import httpx

from app import db
from app.config import get_settings
from app.schemas import Event
from app.services.external.geocoding import geocode_gdansk, match_district_name

SOURCE = "AllEvents"
LIST_URL = "https://developer.allevents.in/v1/events/list_es"
PAGE_LIMIT = 2  # Bound credit usage and import at most 20 upcoming listings.
REFRESH_INTERVAL_SECONDS = 3600
logger = logging.getLogger(__name__)
CATEGORIES = {
    "music": "muzyka", "concerts": "muzyka", "sports": "sport",
    "art": "kultura", "theatre": "kultura", "kids": "rodzina",
    "workshops": "warsztaty",
}


async def normalize_event(raw: dict) -> Event | None:
    event_id = raw.get("event_id")
    title = raw.get("eventname")
    url = raw.get("event_url")
    start = raw.get("start_at")
    venue = raw.get("venue") or {}
    venue_name = venue.get("name")
    address = venue.get("street") or venue.get("full_address")
    if raw.get("is_online") or not all((event_id, title, url, start, venue_name or address)):
        return None
    parsed_url = urlsplit(url)
    if parsed_url.scheme != "https" or parsed_url.hostname not in {"allevents.in", "www.allevents.in"}:
        return None
    start_time = db.event_datetime(start)
    end = raw.get("end_at")
    end_time = db.event_datetime(end) if end else None
    if end_time is not None and end_time.timestamp() <= start_time.timestamp():
        end_time = None

    lat, lng = venue.get("latitude"), venue.get("longitude")
    district = match_district_name(address)
    if not (
        isinstance(lat, (int, float)) and isinstance(lng, (int, float))
        and not isinstance(lat, bool) and not isinstance(lng, bool)
        and -90 <= lat <= 90 and -180 <= lng <= 180 and (lat, lng) != (0, 0)
    ):
        point = await geocode_gdansk(", ".join(dict.fromkeys(filter(None, (venue_name, address)))))
        if point is None:
            return None
        lat, lng, district = point.lat, point.lng, point.district

    price = raw.get("price") or {}
    is_free = price.get("is_free")
    minimum = price.get("min")
    price_pln = None
    if is_free is True:
        price_pln = 0.0
    elif price.get("currency") == "PLN" and isinstance(minimum, (int, float)):
        if not isinstance(minimum, bool) and math.isfinite(minimum) and minimum >= 0:
            price_pln = minimum
    categories = raw.get("categories") or []
    category = next((CATEGORIES[c] for c in categories if c in CATEGORIES), None)

    return Event(
        id=f"allevents:{event_id}",
        title=title,
        description=(raw.get("description") or {}).get("short"),
        category=category or (categories[0] if categories else "inne"),
        start_time=start_time.isoformat(),
        end_time=end_time.isoformat() if end_time else None,
        price_pln=price_pln,
        is_free=is_free if isinstance(is_free, bool) else None,
        venue_name=venue_name or address,
        address=address,
        district=district,
        lat=lat,
        lng=lng,
        source_name=SOURCE,
        source_url=url,
    )


async def refresh_allevents(client: httpx.AsyncClient) -> tuple[int, int]:
    try:
        return await _fetch_snapshot(client)
    except Exception:
        db.record_event_refresh_failure(SOURCE)
        raise


async def _fetch_snapshot(client: httpx.AsyncClient) -> tuple[int, int]:
    settings = get_settings()
    key = settings.ae_api_key.get_secret_value()
    if not key:
        raise RuntimeError("Ustaw AE_API_KEY w lokalnym .env.")
    params = {"city": settings.ae_city, "country": "Poland", "reqRows": 10, "shortDesc": 1}
    if settings.ae_state:
        params["state"] = settings.ae_state
    listings = []
    for page in range(PAGE_LIMIT):
        response = await client.get(LIST_URL, params={**params, "page": page}, headers={"X-API-Key": key})
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict) or payload.get("error") != 0 or not isinstance(payload.get("data"), list):
            raise RuntimeError("AllEvents nie zwrócił prawidłowej listy wydarzeń.")
        if not payload["data"]:
            break
        listings.extend(payload["data"])
    fetched_at = datetime.now(UTC)

    events = {}
    skipped = 0
    for raw in listings:
        try:
            event = await normalize_event(raw) if isinstance(raw, dict) else None
        except (ValueError, TypeError, AttributeError):
            event = None
        if event is None:
            skipped += 1
        else:
            events[event.id] = event
    if listings and not events:
        raise RuntimeError("Żadne wydarzenie z odpowiedzi AllEvents nie przeszło normalizacji.")
    expires_at = fetched_at + timedelta(minutes=settings.ae_cache_minutes)
    db.replace_event_snapshot(SOURCE, list(events.values()), fetched_at, expires_at)
    return len(events), skipped


async def run_allevents_refresh() -> None:
    loop = asyncio.get_running_loop()
    async with httpx.AsyncClient(timeout=15) as client:
        while True:
            started_at = loop.time()
            try:
                await refresh_allevents(client)
            except Exception as exc:
                # Provider payloads and request headers are not needed in logs.
                logger.warning("AllEvents refresh failed (%s)", type(exc).__name__)
            await asyncio.sleep(max(0, REFRESH_INTERVAL_SECONDS - (loop.time() - started_at)))


async def main() -> None:
    db.init_db()
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            stored, skipped = await refresh_allevents(client)
    except (RuntimeError, ValueError, httpx.HTTPError) as exc:
        if isinstance(exc, httpx.HTTPStatusError):
            raise SystemExit(f"AllEvents zwrócił HTTP {exc.response.status_code}.") from None
        if isinstance(exc, RuntimeError):
            raise SystemExit(str(exc)) from None
        raise SystemExit("Nie udało się odczytać danych z AllEvents.") from None
    print(f"AllEvents: zapisano {stored} wydarzeń, pominięto {skipped}.")


if __name__ == "__main__":
    asyncio.run(main())
