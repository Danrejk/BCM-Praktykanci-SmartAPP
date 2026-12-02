"""Select and schedule a visit to a permanent place."""

import re
from datetime import datetime, timedelta

from starlette.concurrency import run_in_threadpool

from app.schemas import AccessibilityInfo, Event, PlanGenerateRequest, PlanItem, PlanModifiers, ReturnLeg, TransportMode
from app.services.data.places import OSM_ATTRIBUTION, PlaceKind, list_places
from app.services.data.embeddings import EventPreferences
from app.services.event_catalog import normalized
from app.services.external.geocoding import haversine_km
from app.services.external.transit import build_transit_leg, schedule_return_leg

_KINDS: dict[PlaceKind, re.Pattern[str]] = {
    "park": re.compile(r"\b(?:park\w*|spacer\w*)\b"),
    "cafe": re.compile(r"\b(?:kawiarni\w*|cukierni\w*|kaw[aey])\b"),
    "museum": re.compile(r"\bmuze\w*\b"),
}
_EVENT = re.compile(r"\b(?:koncert\w*|warsztat\w*|spektakl\w*|zorganizowan\w+ spacer\w*)\b")
_NO_EVENTS = re.compile(
    r"\b(?:bez|zadn\w*|nie chce(?:\s+(?:uczestniczyc|brac udzialu|isc)\s+(?:w|na))?|"
    r"nie mam ochoty(?:\s+na)?)\s+(?:organizowan\w*\s+)?(?:event\w*|wydarzen\w*)\b"
    r"|\b(?:tylko|wylacznie)\s+stal\w+\s+miejsc\w*\b"
)
_EVENTS_ONLY = re.compile(r"\b(?:tylko|wylacznie|wroc do|wrocmy do)\s+(?:organizowan\w+\s+)?(?:wydarzen\w*|event\w*)\b")
_LABELS = {"park": "park", "cafe": "kawiarnia", "museum": "muzeum"}


def place_intent(query: str | None) -> PlaceKind | None:
    text = normalized(query or "")
    if _EVENTS_ONLY.search(text) or (_EVENT.search(text) and not _NO_EVENTS.search(text)):
        return None
    for kind, pattern in _KINDS.items():
        match = pattern.search(text)
        if match and not re.search(r"\b(?:bez|nie chce(?: isc)?(?: do| na)?|nie do)\s+$", text[:match.start()]):
            return kind
    return None


def events_only_intent(query: str | None) -> bool:
    return bool(_EVENTS_ONLY.search(normalized(query or "")))


def places_only_intent(query: str | None) -> bool:
    text = normalized(query or "")
    return bool(_NO_EVENTS.search(text) and not _EVENTS_ONLY.search(text))


def _named_park(query: str) -> str | None:
    for token in ("reagan", "oliwsk", "orunsk"):
        if re.search(rf"\b{token}\w*\b", query):
            return token
    return None


async def schedule_place(
    query: str | None,
    request: PlanGenerateRequest,
    modifiers: PlanModifiers,
    excluded: list[str],
    origin: tuple[float, float],
    lower: datetime,
    upper: datetime,
    mode: TransportMode,
    max_leg_minutes: int | None,
    preferences: EventPreferences,
) -> tuple[PlanItem, ReturnLeg] | None:
    kind = place_intent(query)
    if query and kind is None and not places_only_intent(query):
        return None
    name_hint = _named_park(normalized(query or "")) if kind == "park" else None
    candidates = []
    for place in await run_in_threadpool(list_places):
        name = normalized(place.name)
        if place.id in excluded or (kind and place.kind != kind) or (name_hint and name_hint not in name):
            continue
        title = f"{'Spacer' if place.kind == 'park' else 'Wizyta'} — {place.name}"
        if preferences.match(title, _LABELS[place.kind]) is None:
            continue
        public_park = place.kind == "park" and place.is_free is None
        free = place.is_free is True or public_park
        if request.max_budget is not None and not free:
            continue
        if request.indoor_only and place.is_indoor is not True:
            continue
        if request.accessibility_needed and place.step_free is not True:
            continue
        distance = haversine_km(*origin, place.lat, place.lng)
        max_place_km = (
            modifiers.max_distance_km
            if modifiers.max_distance_km is not None
            else (15.0 if modifiers.farther else (3.5 if modifiers.closer else 10.0))
        )
        if distance > max_place_km:
            continue
        candidates.append((distance, place.id, place, free))

    ordered_candidates = (
        sorted(candidates, key=lambda item: (-item[0], item[1]))
        if modifiers.farther
        else sorted(candidates)
    )
    for distance, _, place, free in ordered_candidates[:3]:
        leg = await build_transit_leg(
            *origin, place.lat, place.lng, transport_mode=mode,
            senior_mode=request.user_mode == "senior", avoid_transfers=request.avoid_transfers,
            route_date=lower.date().isoformat(),
        )
        if max_leg_minutes is not None and leg.duration_min > max_leg_minutes:
            continue
        if mode == "transit" and request.avoid_transfers and leg.mode != "walk" and leg.distance_km > 5.5:
            continue
        route_home = await build_transit_leg(
            place.lat, place.lng, *origin, transport_mode=mode,
            senior_mode=request.user_mode == "senior", avoid_transfers=request.avoid_transfers,
            route_date=lower.date().isoformat(),
        )
        start = lower + timedelta(minutes=leg.duration_min)
        end = min(
            upper - timedelta(minutes=route_home.duration_min),
            start + timedelta(minutes=60 if place.kind == "museum" else 45),
        )
        if end - start < timedelta(minutes=15):
            continue
        return_leg = schedule_return_leg(route_home, end, upper)
        if return_leg is None:
            continue
        activity = "Spacer" if place.kind == "park" else "Wizyta"
        leg.departure_time = lower.strftime("%H:%M")
        # Keep the existing map payload for compatibility; the actual visit window is on PlanItem.
        entry = Event(
            id=place.id, title=f"{activity} — {place.name}", category=_LABELS[place.kind],
            start_time=start.isoformat(), venue_name=place.name, lat=place.lat, lng=place.lng,
            price_pln=0.0 if free else None, is_free=True if free else place.is_free,
            is_indoor=place.is_indoor,
            accessibility=AccessibilityInfo(step_free=place.step_free),
            source_name=OSM_ATTRIBUTION, source_url=place.source_url, distance_km=round(distance, 2),
        )
        return PlanItem(
            order=1, scheduled_start=start.strftime("%H:%M"), scheduled_end_est=end.strftime("%H:%M"),
            event=entry, transit_from_prev=leg, place_kind=place.kind,
            place_opening_hours=place.opening_hours,
        ), return_leg
    return None
