"""Gdańsk districts lookup (with Polish inflection support) + cached OSM Nominatim geocoder."""

import asyncio
from dataclasses import dataclass
import json
import math
import re
import unicodedata

import httpx

from app.config import get_settings

GDANSK_CENTER = (54.3520, 18.6466)  # Gdańsk Główny / Śródmieście
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "SmartAppGdanskHackathon/1.0 (BCM Gdansk; contact: SDanrejk@gmail.com)"


@dataclass(frozen=True)
class GeocodedPoint:
    lat: float
    lng: float
    district: str | None = None
    display_name: str | None = None


# Canonical Gdańsk districts & popular areas -> (lat, lng)
GDANSK_DISTRICTS: dict[str, tuple[float, float]] = {
    "Śródmieście": (54.3520, 18.6466),
    "Główne Miasto": (54.3485, 18.6532),
    "Stare Miasto": (54.3552, 18.6475),
    "Wrzeszcz": (54.3774, 18.6056),
    "Wrzeszcz Górny": (54.3755, 18.5985),
    "Wrzeszcz Dolny": (54.3842, 18.6184),
    "Zaspa": (54.3941, 18.6042),
    "Zaspa-Młyniec": (54.3916, 18.6001),
    "Zaspa-Rozstaje": (54.3988, 18.6104),
    "Przymorze": (54.4079, 18.5955),
    "Przymorze Wielkie": (54.4106, 18.6031),
    "Przymorze Małe": (54.4068, 18.5829),
    "Oliwa": (54.4105, 18.5608),
    "Żabianka": (54.4198, 18.5754),
    "Jelitkowo": (54.4264, 18.5902),
    "Brzeźno": (54.4076, 18.6305),
    "Nowy Port": (54.4036, 18.6653),
    "Letnica": (54.3912, 18.6430),
    "Młyniska": (54.3736, 18.6410),
    "Aniołki": (54.3652, 18.6261),
    "Siedlce": (54.3484, 18.6148),
    "Suchanino": (54.3578, 18.6042),
    "Morena": (54.3568, 18.5794),
    "Piecki-Migowo": (54.3568, 18.5794),
    "Chełm": (54.3312, 18.6156),
    "Orunia": (54.3245, 18.6388),
    "Orunia Górna": (54.3168, 18.6164),
    "Ujeścisko-Łostowice": (54.3165, 18.5901),
    "Łostowice": (54.3125, 18.5988),
    "Jasień": (54.3375, 18.5458),
    "Kokoszki": (54.3561, 18.4872),
    "Matarnia": (54.3765, 18.4975),
    "Osowa": (54.4262, 18.4774),
    "VII Dwór": (54.3897, 18.5698),
    "Strzyża": (54.3879, 18.5835),
    "Stogi": (54.3694, 18.7145),
    "Przeróbka": (54.3649, 18.6881),
    "Olszynka": (54.3358, 18.6744),
    "Wyspa Sobieszewska": (54.3342, 18.8285),
}

# Polish locative/genitive stems -> canonical district name
_DISTRICT_STEMS: list[tuple[str, str]] = [
    ("glownym miescie", "Główne Miasto"),
    ("glowne miasto", "Główne Miasto"),
    ("starym miescie", "Stare Miasto"),
    ("stare miasto", "Stare Miasto"),
    ("srodmiesc", "Śródmieście"),
    ("wrzeszcz", "Wrzeszcz"),
    ("zasp", "Zaspa"),
    ("przymorz", "Przymorze"),
    ("oliw", "Oliwa"),
    ("zabiank", "Żabianka"),
    ("jelitkow", "Jelitkowo"),
    ("brzezn", "Brzeźno"),
    ("nowym porcie", "Nowy Port"),
    ("nowego portu", "Nowy Port"),
    ("nowy port", "Nowy Port"),
    ("letnic", "Letnica"),
    ("mlynisk", "Młyniska"),
    ("aniolk", "Aniołki"),
    ("siedlc", "Siedlce"),
    ("suchanin", "Suchanino"),
    ("moren", "Morena"),
    ("piecki", "Piecki-Migowo"),
    ("migow", "Piecki-Migowo"),
    ("chelm", "Chełm"),
    ("oruni", "Orunia"),
    ("orunia", "Orunia"),
    ("ujescisk", "Ujeścisko-Łostowice"),
    ("lostowic", "Łostowice"),
    ("jasien", "Jasień"),
    ("kokoszk", "Kokoszki"),
    ("matarni", "Matarnia"),
    ("osow", "Osowa"),
    ("vii dwor", "VII Dwór"),
    ("siodmym dworze", "VII Dwór"),
    ("strzyz", "Strzyża"),
    ("stog", "Stogi"),
    ("przerobk", "Przeróbka"),
    ("olszynk", "Olszynka"),
    ("sobieszew", "Wyspa Sobieszewska"),
]

_nominatim_lock = asyncio.Lock()


def _strip_accents(text: str) -> str:
    lowered = text.lower().replace("ł", "l")
    return "".join(
        ch for ch in unicodedata.normalize("NFD", lowered) if unicodedata.category(ch) != "Mn"
    )


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two WGS84 points in kilometers."""
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def nearest_district_name(lat: float, lng: float) -> str:
    """Map arbitrary Gdańsk coordinates to the closest canonical district name."""
    best_name = "Śródmieście"
    best_dist = float("inf")
    for name, (d_lat, d_lng) in GDANSK_DISTRICTS.items():
        dist = haversine_km(lat, lng, d_lat, d_lng)
        if dist < best_dist:
            best_dist = dist
            best_name = name
    return best_name


def match_district_name(text: str | None) -> str | None:
    """Resolve Polish/EN/UK text (including inflected forms like 'na Zaspie') to canonical district."""
    if not text:
        return None
    norm = _strip_accents(text.strip())
    for canonical in GDANSK_DISTRICTS:
        if _strip_accents(canonical) == norm:
            return canonical
    for stem, canonical in _DISTRICT_STEMS:
        if stem in norm:
            return canonical
    return None


def resolve_district_coords(district_or_query: str | None) -> tuple[float, float]:
    """Instant (0ms) lookup for Gdańsk districts; falls back to Gdańsk Śródmieście."""
    matched = match_district_name(district_or_query)
    if matched:
        return GDANSK_DISTRICTS[matched]
    return GDANSK_CENTER


def match_exact_district_name(text: str) -> str | None:
    """Use a district centre only when the entire query names that district."""
    normalized = _strip_accents(text.strip())
    return next(
        (name for name in GDANSK_DISTRICTS if _strip_accents(name) == normalized),
        None,
    )


def _load_geocode_cache() -> dict[str, dict]:
    cache_file = get_settings().cache_dir / "geocode_cache.json"
    if not cache_file.exists():
        return {}
    try:
        return json.loads(cache_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save_geocode_cache(cache: dict[str, dict]) -> None:
    cache_file = get_settings().cache_dir / "geocode_cache.json"
    try:
        cache_file.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass


async def geocode_gdansk(
    query: str,
    client: httpx.AsyncClient | None = None,
) -> GeocodedPoint | None:
    """Geocode a Gdańsk venue, street, or district (cached on disk, Nominatim polite rate limit)."""
    cleaned = query.strip()
    if not cleaned:
        return None

    # 1. District name without any street, stop, or venue information
    exact_district = match_exact_district_name(cleaned)
    if exact_district:
        lat, lng = GDANSK_DISTRICTS[exact_district]
        return GeocodedPoint(lat=lat, lng=lng, district=exact_district, display_name=exact_district)

    # 2. Persistent disk cache
    normalized_query = _strip_accents(cleaned)
    house = re.search(r"\s(\d+[a-z]?(?:/\d+[a-z]?)?)$", normalized_query.split(",")[0].strip())
    cache_key = f"address:{normalized_query}" if house else normalized_query
    cache = _load_geocode_cache()
    if cache_key in cache:
        entry = cache[cache_key]
        if entry is None:
            return None
        return GeocodedPoint(
            lat=entry["lat"],
            lng=entry["lng"],
            district=entry.get("district"),
            display_name=entry.get("display_name"),
        )

    # 3. Nominatim OSM bounded to Gdańsk
    search_q = cleaned if "gdansk" in normalized_query else f"{cleaned}, Gdańsk, Polska"
    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=8.0)
    try:
        async with _nominatim_lock:
            resp = await http.get(
                NOMINATIM_URL,
                params={
                    "q": search_q,
                    "format": "json",
                    "limit": 5 if house else 1,
                    "addressdetails": 1,
                    "viewbox": "18.42,54.46,18.95,54.27",
                    "bounded": 1,
                },
                headers={"User-Agent": USER_AGENT},
            )
            resp.raise_for_status()
            items = resp.json()
            await asyncio.sleep(1.0)  # Nominatim 1 req/sec policy
    except (httpx.HTTPError, ValueError):
        return None
    finally:
        if owns_client:
            await http.aclose()

    if house:
        items = [
            item for item in items
            if _strip_accents(item.get("address", {}).get("house_number", "")) == house[1]
        ]
    if not items:
        return None

    top = items[0]
    lat = float(top["lat"])
    lng = float(top["lon"])
    district = nearest_district_name(lat, lng)
    display_name = top.get("display_name")

    cache[cache_key] = {
        "lat": lat,
        "lng": lng,
        "district": district,
        "display_name": display_name,
    }
    _save_geocode_cache(cache)

    return GeocodedPoint(lat=lat, lng=lng, district=district, display_name=display_name)
