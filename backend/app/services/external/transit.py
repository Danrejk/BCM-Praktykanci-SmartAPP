"""Transit & walking estimation using ZTM Gdańsk Open Data (stopsingdansk.json) + OSRM foot routing."""

from dataclasses import dataclass
from datetime import datetime, timedelta
import json
import os
import time
from typing import Literal
from urllib.parse import urlencode

import httpx

from app.config import get_settings
from app.schemas import ReturnLeg, RouteSegment, TransitLeg, TransportMode
from app.services.external.geocoding import USER_AGENT, haversine_km

ZTM_STOPS_URL = (
    "https://ckan.multimediagdansk.pl/dataset/c24aa637-3619-4dc2-a171-a23eec8f2172/"
    "resource/d3e96eb6-25ad-4d6c-8651-b1eb39155945/download/stopsingdansk.json"
)
OSRM_URLS: dict[str, str] = {
    "walk": "https://routing.openstreetmap.de/routed-foot/route/v1/walking",
    "bike": "https://routing.openstreetmap.de/routed-bike/route/v1/driving",
    "car": "https://routing.openstreetmap.de/routed-car/route/v1/driving",
}

WALK_THRESHOLD_KM = 1.15
SENIOR_WALK_THRESHOLD_KM = 0.70
STANDARD_WALK_SPEED_KMH = 4.6
SENIOR_WALK_SPEED_KMH = 3.2
BIKE_SPEED_KMH = 15.5
SENIOR_BIKE_SPEED_KMH = 12.0
CAR_AVG_SPEED_KMH = 29.0
TRANSIT_AVG_SPEED_KMH = 21.0
STOPS_CACHE_TTL_SEC = 86_400  # 24 hours


def schedule_return_leg(leg: TransitLeg, departure: datetime, deadline: datetime) -> ReturnLeg | None:
    arrival = departure + timedelta(minutes=leg.duration_min)
    if arrival > deadline:
        return None
    return ReturnLeg(
        **leg.model_dump(exclude={"departure_time"}),
        departure_time=departure.strftime("%H:%M"),
        arrival_time=arrival.strftime("%H:%M"),
    )


@dataclass(frozen=True)
class ZtmStop:
    stop_id: int
    name: str
    lat: float
    lng: float
    stop_type: str = "BUS_TRAM"


# Bundled fallback of real major ZTM Gdańsk hubs so transit legs work even completely offline
FALLBACK_ZTM_STOPS: list[ZtmStop] = [
    ZtmStop(101, "Dworzec Główny", 54.3553, 18.6451, "BUS_TRAM"),
    ZtmStop(102, "Brama Wyżynna", 54.3502, 18.6465, "BUS_TRAM"),
    ZtmStop(103, "Hucisko", 54.3519, 18.6409, "BUS_TRAM"),
    ZtmStop(104, "Opera Bałtycka", 54.3712, 18.6186, "TRAM"),
    ZtmStop(105, "Galeria Bałtycka", 54.3806, 18.5999, "BUS_TRAM"),
    ZtmStop(106, "Wrzeszcz PKP", 54.3818, 18.6047, "BUS_TRAM"),
    ZtmStop(107, "Miszewskiego", 54.3765, 18.6095, "TRAM"),
    ZtmStop(108, "Zaspa", 54.3894, 18.6075, "TRAM"),
    ZtmStop(109, "Zaspa Szpital", 54.3982, 18.6092, "BUS_TRAM"),
    ZtmStop(110, "Przymorze Wielkie", 54.4110, 18.6048, "BUS_TRAM"),
    ZtmStop(111, "Hala Olivia", 54.4032, 18.5714, "BUS_TRAM"),
    ZtmStop(112, "Oliwa", 54.4116, 18.5629, "BUS_TRAM"),
    ZtmStop(113, "Jelitkowo", 54.4251, 18.5919, "TRAM"),
    ZtmStop(114, "Brzeźno Dom Zdrojowy", 54.4084, 18.6331, "TRAM"),
    ZtmStop(115, "Nowy Port Oliwska", 54.4039, 18.6634, "TRAM"),
    ZtmStop(116, "Polsat Plus Arena Gdańsk", 54.3898, 18.6416, "BUS_TRAM"),
    ZtmStop(117, "Siedlce", 54.3481, 18.6122, "BUS_TRAM"),
    ZtmStop(118, "Piekarnicza", 54.3549, 18.5902, "BUS_TRAM"),
    ZtmStop(119, "Migowo", 54.3574, 18.5768, "BUS_TRAM"),
    ZtmStop(120, "Chełm Witosa", 54.3318, 18.6152, "BUS_TRAM"),
    ZtmStop(121, "Orunia Gościnna", 54.3248, 18.6384, "BUS"),
    ZtmStop(122, "Łostowice Świętokrzyska", 54.3156, 18.6012, "BUS_TRAM"),
    ZtmStop(123, "Stogi Plaża", 54.3735, 18.7290, "TRAM"),
]

_stops_memory_cache: list[ZtmStop] | None = None
_osrm_route_cache: dict[str, tuple[int, float, list[tuple[float, float]]]] = {}


def _extract_raw_stops(payload: dict | list) -> list[dict]:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        if isinstance(payload.get("stops"), list):
            return payload["stops"]
        for val in payload.values():
            if isinstance(val, dict) and isinstance(val.get("stops"), list):
                return val["stops"]
    return []


def _parse_stops(raw_stops: list[dict]) -> list[ZtmStop]:
    parsed: list[ZtmStop] = []
    for item in raw_stops:
        lat = item.get("stopLat")
        lng = item.get("stopLon")
        name = item.get("stopName") or item.get("stopDesc")
        if lat is None or lng is None or not name:
            continue
        code = item.get("stopCode")
        full_name = f"{name} {code}".strip() if code else str(name).strip()
        parsed.append(
            ZtmStop(
                stop_id=int(item.get("stopId", 0)),
                name=full_name,
                lat=float(lat),
                lng=float(lng),
                stop_type=str(item.get("type") or "BUS_TRAM"),
            )
        )
    return parsed


async def ensure_ztm_stops_loaded(client: httpx.AsyncClient | None = None) -> list[ZtmStop]:
    """Load ZTM Gdańsk stops from memory, 24h disk cache, CKAN download, or bundled fallback."""
    global _stops_memory_cache
    if _stops_memory_cache:
        return _stops_memory_cache

    cache_file = get_settings().cache_dir / "stopsingdansk.json"
    if cache_file.exists():
        age = time.time() - cache_file.stat().st_mtime
        if age < STOPS_CACHE_TTL_SEC:
            try:
                raw = json.loads(cache_file.read_text(encoding="utf-8"))
                parsed = _parse_stops(_extract_raw_stops(raw))
                if parsed:
                    _stops_memory_cache = parsed
                    return parsed
            except (OSError, ValueError):
                pass

    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=8.0)
    try:
        resp = await http.get(ZTM_STOPS_URL, headers={"User-Agent": USER_AGENT})
        resp.raise_for_status()
        payload = resp.json()
        parsed = _parse_stops(_extract_raw_stops(payload))
        if parsed:
            try:
                cache_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            except OSError:
                pass
            _stops_memory_cache = parsed
            return parsed
    except (httpx.HTTPError, ValueError):
        pass
    finally:
        if owns_client:
            await http.aclose()

    _stops_memory_cache = FALLBACK_ZTM_STOPS
    return _stops_memory_cache


def find_nearest_ztm_stop(
    lat: float,
    lng: float,
    stops: list[ZtmStop] | None = None,
) -> ZtmStop:
    """Find the closest ZTM Gdańsk stop to given coordinates."""
    pool = stops or _stops_memory_cache or FALLBACK_ZTM_STOPS
    best = pool[0]
    best_dist = float("inf")
    for stop in pool:
        d = haversine_km(lat, lng, stop.lat, stop.lng)
        if d < best_dist:
            best_dist = d
            best = stop
    return best


def build_google_maps_url(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    mode: str = "transit",
) -> str:
    g_mode = {
        "walk": "walking",
        "bike": "bicycling",
        "car": "driving",
    }.get(mode, "transit")
    params = urlencode(
        {
            "api": "1",
            "origin": f"{lat1:.5f},{lng1:.5f}",
            "destination": f"{lat2:.5f},{lng2:.5f}",
            "travelmode": g_mode,
        }
    )
    return f"https://www.google.com/maps/dir/?{params}"


def car_parking_buffer(lat: float, lng: float) -> int:
    """Realistic parking + walking buffer in central Gdańsk vs outer districts."""
    if 54.342 <= lat <= 54.388 and 18.590 <= lng <= 18.665:
        return 8
    return 3


def estimate_transit_fast(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    senior_mode: bool = False,
    avoid_transfers: bool = False,
    transport_mode: TransportMode = "transit",
) -> tuple[int, float]:
    """Pure-Python (<0.1ms) travel time & distance estimator for planner candidate loops."""
    straight_km = haversine_km(lat1, lng1, lat2, lng2)
    walk_km = round(straight_km * 1.28, 2)
    walk_speed = SENIOR_WALK_SPEED_KMH if senior_mode else STANDARD_WALK_SPEED_KMH

    if transport_mode == "walk":
        minutes = max(2, round((walk_km / walk_speed) * 60))
        return minutes, walk_km

    if transport_mode == "bike":
        bike_km = round(straight_km * 1.25, 2)
        speed = SENIOR_BIKE_SPEED_KMH if senior_mode else BIKE_SPEED_KMH
        minutes = max(3, round((bike_km / speed) * 60 + 2))
        return minutes, bike_km

    if transport_mode == "car":
        car_km = round(straight_km * 1.32, 2)
        drive_min = (car_km / CAR_AVG_SPEED_KMH) * 60
        buffer_min = car_parking_buffer(lat2, lng2)
        return max(5, round(drive_min + buffer_min)), car_km

    threshold = SENIOR_WALK_THRESHOLD_KM if senior_mode else WALK_THRESHOLD_KM
    if walk_km <= threshold:
        minutes = max(2, round((walk_km / walk_speed) * 60))
        return minutes, walk_km

    # Transit: walk to stop + wait + ride + walk from stop
    transit_km = round(straight_km * 1.35, 2)
    ride_min = (transit_km / TRANSIT_AVG_SPEED_KMH) * 60
    access_wait_min = 12 if senior_mode else 9
    transfer_penalty = 5 if (transit_km > 6.5 and not avoid_transfers) else 0
    total_min = max(8, round(ride_min + access_wait_min + transfer_penalty))
    return total_min, transit_km


async def _fetch_osrm_route(
    mode: Literal["walk", "bike", "car"],
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    senior_mode: bool = False,
    client: httpx.AsyncClient | None = None,
) -> tuple[int, float, list[tuple[float, float]]] | None:
    if "PYTEST_CURRENT_TEST" in os.environ and client is None:
        return None
    cache_key = f"{mode}:{lat1:.4f},{lng1:.4f}->{lat2:.4f},{lng2:.4f}:{int(senior_mode)}"
    if cache_key in _osrm_route_cache:
        return _osrm_route_cache[cache_key]

    coords = f"{lng1:.5f},{lat1:.5f};{lng2:.5f},{lat2:.5f}"
    url = f"{OSRM_URLS[mode]}/{coords}"

    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=4.5)
    try:
        resp = await http.get(
            url,
            params={"overview": "full", "geometries": "geojson"},
            headers={"User-Agent": USER_AGENT},
        )
        resp.raise_for_status()
        data = resp.json()
        routes = data.get("routes") or []
        if not routes:
            return None
        dist_km = round(float(routes[0]["distance"]) / 1000.0, 2)
        raw_min = float(routes[0]["duration"]) / 60.0
        if mode == "walk" and senior_mode:
            raw_min *= STANDARD_WALK_SPEED_KMH / SENIOR_WALK_SPEED_KMH
        elif mode == "bike" and senior_mode:
            raw_min *= BIKE_SPEED_KMH / SENIOR_BIKE_SPEED_KMH
        dur_min = max(2, round(raw_min))
        geom = (routes[0].get("geometry") or {}).get("coordinates") or []
        latlngs = [(float(pt[1]), float(pt[0])) for pt in geom if len(pt) >= 2]
        if len(latlngs) < 2:
            latlngs = [(lat1, lng1), (lat2, lng2)]
        result = (dur_min, dist_km, latlngs)
        _osrm_route_cache[cache_key] = result
        return result
    except (httpx.HTTPError, ValueError, KeyError, IndexError):
        return None
    finally:
        if owns_client:
            await http.aclose()


async def build_transit_leg(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    senior_mode: bool = False,
    transport_mode: TransportMode = "transit",
    avoid_transfers: bool = False,
    route_date: str | None = None,
    client: httpx.AsyncClient | None = None,
) -> TransitLeg:
    """Build full TransitLeg with real OSRM street/bike/car or ZTM Gdańsk multi-segment rail/bus geometry."""
    if transport_mode in ("walk", "bike", "car"):
        osrm_res = await _fetch_osrm_route(
            transport_mode, lat1, lng1, lat2, lng2, senior_mode=senior_mode, client=client,
        )
        parking_buf = car_parking_buffer(lat2, lng2) if transport_mode == "car" else 0
        if osrm_res is not None:
            dur_min, dist_km, coords = osrm_res
            if transport_mode == "bike":
                dur_min += 2
            elif transport_mode == "car":
                dur_min += parking_buf
        else:
            dur_min, dist_km = estimate_transit_fast(
                lat1, lng1, lat2, lng2, senior_mode=senior_mode, transport_mode=transport_mode,
            )
            coords = [(lat1, lng1), (lat2, lng2)]

        return TransitLeg(
            mode=transport_mode,
            duration_min=dur_min,
            distance_km=dist_km,
            from_stop=None,
            to_stop=None,
            stop_type=None,
            line_label=None,
            parking_buffer_min=parking_buf,
            segments=[
                RouteSegment(
                    mode=transport_mode,
                    duration_min=dur_min,
                    distance_km=dist_km,
                    coordinates=coords,
                )
            ],
            route_url=build_google_maps_url(lat1, lng1, lat2, lng2, mode=transport_mode),
        )

    straight_km = haversine_km(lat1, lng1, lat2, lng2)
    threshold = SENIOR_WALK_THRESHOLD_KM if senior_mode else WALK_THRESHOLD_KM

    if straight_km * 1.28 <= threshold:
        osrm_res = await _fetch_osrm_route("walk", lat1, lng1, lat2, lng2, senior_mode=senior_mode, client=client)
        if osrm_res is not None:
            dur_min, dist_km, coords = osrm_res
        else:
            dur_min, dist_km = estimate_transit_fast(lat1, lng1, lat2, lng2, senior_mode=senior_mode)
            coords = [(lat1, lng1), (lat2, lng2)]

        return TransitLeg(
            mode="walk",
            duration_min=dur_min,
            distance_km=dist_km,
            from_stop=None,
            to_stop=None,
            stop_type=None,
            segments=[
                RouteSegment(mode="walk", duration_min=dur_min, distance_km=dist_km, coordinates=coords)
            ],
            route_url=build_google_maps_url(lat1, lng1, lat2, lng2, mode="walk"),
        )

    from app.services.external.ztm_routes import find_best_ztm_connection

    stops = await ensure_ztm_stops_loaded(client=client)
    conn = await find_best_ztm_connection(
        lat1, lng1, lat2, lng2, stops=stops, avoid_transfers=avoid_transfers, route_date=route_date, client=client,
    )
    if conn is not None:
        first_stop = conn.legs[0].from_stop
        last_stop = conn.legs[-1].to_stop
        walk1 = await _fetch_osrm_route(
            "walk", lat1, lng1, first_stop.lat, first_stop.lng, senior_mode=senior_mode, client=client,
        )
        walk2 = await _fetch_osrm_route(
            "walk", last_stop.lat, last_stop.lng, lat2, lng2, senior_mode=senior_mode, client=client,
        )
        w1_min, w1_km, w1_coords = walk1 or (*estimate_transit_fast(lat1, lng1, first_stop.lat, first_stop.lng, senior_mode=senior_mode, transport_mode="walk"), [(lat1, lng1), (first_stop.lat, first_stop.lng)])
        w2_min, w2_km, w2_coords = walk2 or (*estimate_transit_fast(last_stop.lat, last_stop.lng, lat2, lng2, senior_mode=senior_mode, transport_mode="walk"), [(last_stop.lat, last_stop.lng), (lat2, lng2)])

        segments: list[RouteSegment] = [
            RouteSegment(
                mode="walk",
                from_label="Start",
                to_label=first_stop.name,
                duration_min=w1_min,
                distance_km=w1_km,
                coordinates=w1_coords,
            )
        ]
        ride_km_total = 0.0
        for zleg in conn.legs:
            seg_km = round(haversine_km(zleg.from_stop.lat, zleg.from_stop.lng, zleg.to_stop.lat, zleg.to_stop.lng) * 1.25, 2)
            ride_km_total += seg_km
            seg_min = max(3, round(zleg.stop_count * 1.9))
            segments.append(
                RouteSegment(
                    mode=zleg.vehicle_type,  # "tram" | "bus"
                    line_number=zleg.line,
                    from_label=zleg.from_stop.name,
                    to_label=zleg.to_stop.name,
                    duration_min=seg_min,
                    distance_km=seg_km,
                    coordinates=zleg.coordinates,
                )
            )
        segments.append(
            RouteSegment(
                mode="walk",
                from_label=last_stop.name,
                to_label="Cel",
                duration_min=w2_min,
                distance_km=w2_km,
                coordinates=w2_coords,
            )
        )
        total_min = w1_min + 4 + conn.total_ride_min + w2_min
        total_km = round(w1_km + ride_km_total + w2_km, 2)
        stop_types = {z.vehicle_type.upper() for z in conn.legs}
        stop_type_str = "BUS_TRAM" if len(stop_types) > 1 else next(iter(stop_types))
        return TransitLeg(
            mode="transit",
            duration_min=total_min,
            distance_km=total_km,
            from_stop=first_stop.name,
            to_stop=last_stop.name,
            stop_type=stop_type_str,
            line_label=conn.line_label,
            segments=segments,
            route_url=build_google_maps_url(lat1, lng1, lat2, lng2, mode="transit"),
        )

    origin_stop = find_nearest_ztm_stop(lat1, lng1, stops=stops)
    dest_stop = find_nearest_ztm_stop(lat2, lng2, stops=stops)
    dur_min, dist_km = estimate_transit_fast(lat1, lng1, lat2, lng2, senior_mode=senior_mode)

    walk1 = await _fetch_osrm_route(
        "walk", lat1, lng1, origin_stop.lat, origin_stop.lng, senior_mode=senior_mode, client=client,
    )
    ride = await _fetch_osrm_route(
        "car", origin_stop.lat, origin_stop.lng, dest_stop.lat, dest_stop.lng, senior_mode=senior_mode, client=client,
    )
    walk2 = await _fetch_osrm_route(
        "walk", dest_stop.lat, dest_stop.lng, lat2, lng2, senior_mode=senior_mode, client=client,
    )
    w1_min, w1_km, w1_coords = walk1 or (
        *estimate_transit_fast(lat1, lng1, origin_stop.lat, origin_stop.lng, senior_mode=senior_mode, transport_mode="walk"),
        [(lat1, lng1), (origin_stop.lat, origin_stop.lng)],
    )
    ride_min, ride_km, ride_coords = ride or (
        max(3, dur_min - w1_min),
        round(haversine_km(origin_stop.lat, origin_stop.lng, dest_stop.lat, dest_stop.lng) * 1.3, 2),
        [(origin_stop.lat, origin_stop.lng), (dest_stop.lat, dest_stop.lng)],
    )
    w2_min, w2_km, w2_coords = walk2 or (
        *estimate_transit_fast(dest_stop.lat, dest_stop.lng, lat2, lng2, senior_mode=senior_mode, transport_mode="walk"),
        [(dest_stop.lat, dest_stop.lng), (lat2, lng2)],
    )
    vehicle_mode: Literal["tram", "bus"] = "tram" if "TRAM" in origin_stop.stop_type else "bus"

    return TransitLeg(
        mode="transit",
        duration_min=dur_min,
        distance_km=dist_km,
        from_stop=origin_stop.name,
        to_stop=dest_stop.name,
        stop_type=origin_stop.stop_type,
        segments=[
            RouteSegment(
                mode="walk",
                from_label="Start",
                to_label=origin_stop.name,
                duration_min=w1_min,
                distance_km=w1_km,
                coordinates=w1_coords,
            ),
            RouteSegment(
                mode=vehicle_mode,
                from_label=origin_stop.name,
                to_label=dest_stop.name,
                duration_min=ride_min,
                distance_km=ride_km,
                coordinates=ride_coords,
            ),
            RouteSegment(
                mode="walk",
                from_label=dest_stop.name,
                to_label="Cel",
                duration_min=w2_min,
                distance_km=w2_km,
                coordinates=w2_coords,
            ),
        ],
        route_url=build_google_maps_url(lat1, lng1, lat2, lng2, mode="transit"),
    )
