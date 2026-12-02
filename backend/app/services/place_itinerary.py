"""Select and schedule a visit to a permanent place."""

import re
from datetime import datetime, timedelta

from starlette.concurrency import run_in_threadpool

from app.schemas import (
    AccessibilityInfo, Event, PlaceKind, PlanGenerateRequest, PlanItem, PlanModifiers,
    ReturnLeg, TransitLeg, TransportMode,
)
from app.services.data.places import OSM_ATTRIBUTION, Place, list_places
from app.services.data.embeddings import EventPreferences
from app.services.event_catalog import normalized
from app.services.external.geocoding import haversine_km
from app.services.external.transit import build_transit_leg, schedule_return_leg

_KINDS: dict[PlaceKind, re.Pattern[str]] = {
    "park": re.compile(r"\b(?:park\w*|spacer\w*)\b"),
    "cafe": re.compile(r"\b(?:kawiarni\w*|cukierni\w*|kaw[aey])\b"),
    "museum": re.compile(r"\bmuze\w*\b"),
}
_EXHIBITION = re.compile(r"\b(?:wystaw(?:a|y|e|ie|ach|ami|om)?|exhibitions?)\b|\bвистав\w*")
_EVENT = re.compile(r"\b(?:koncert\w*|warsztat\w*|spektakl\w*|zorganizowan\w+ spacer\w*)\b")
_NO_EVENTS = re.compile(
    r"\b(?:bez|zadn\w*|nie chce(?:\s+(?:uczestniczyc|brac udzialu|isc)\s+(?:w|na))?|"
    r"nie mam ochoty(?:\s+na)?)\s+(?:organizowan\w*\s+)?(?:event\w*|wydarzen\w*)\b"
    r"|\b(?:tylko|wylacznie)\s+stal\w+\s+miejsc\w*\b"
)
_EVENTS_ONLY = re.compile(r"\b(?:tylko|wylacznie|wroc do|wrocmy do)\s+(?:organizowan\w+\s+)?(?:wydarzen\w*|event\w*)\b")
_LABELS = {"park": "park", "cafe": "kawiarnia", "museum": "muzeum"}
_ADD = re.compile(r"\b(?:dodaj|dodajmy|dodac|dorzuc|dorzucmy|dorzucic|dopisz|dopisac|dolacz|dolaczyc|add)\b")
_ANCHOR = re.compile(
    r"\b(?:po|obok|przy|od|w poblizu)\s+(?:(?:tym|tego|tej|tejze)\s+)?"
    r"(park\w*|kawiarni\w*|muze\w*|koncert\w*|warsztat\w*)\b"
)
_DESTINATION_ANCHOR = re.compile(
    r"\b(?:do|w)\s+(?:(?:tym|tego|tej)\s+)?(park\w*|kawiarni\w*|muze\w*)\b"
)
_PLACE_NAMES = {"park": "parku", "cafe": "kawiarni", "museum": "muzeum"}
_WEEKDAYS = ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
_OPENING_RULE = re.compile(
    r"(?:(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?\s+)?"
    r"(?:(\d{2}):(\d{2})-(\d{2}):(\d{2})|off|closed)"
)


def place_intent(query: str | None) -> PlaceKind | None:
    text = normalized(query or "")
    if _EVENTS_ONLY.search(text) or ((_EVENT.search(text) or exhibition_intent(text)) and not _NO_EVENTS.search(text)):
        return None
    for kind, pattern in _KINDS.items():
        match = pattern.search(text)
        if match and not re.search(r"\b(?:bez|nie chce(?: isc)?(?: do| na)?|nie do)\s+$", text[:match.start()]):
            return kind
    return None


def exhibition_intent(query: str | None) -> bool:
    text = normalized(query or "")
    return any(
        not re.search(r"\b(?:bez|nie chce(?: isc)?(?: na)?)\s+$", text[:match.start()])
        for match in _EXHIBITION.finditer(text)
    )


def events_only_intent(query: str | None) -> bool:
    return bool(_EVENTS_ONLY.search(normalized(query or "")))


def places_only_intent(query: str | None) -> bool:
    text = normalized(query or "")
    return bool(_NO_EVENTS.search(text) and not _EVENTS_ONLY.search(text))


def place_addition_intent(query: str | None) -> tuple[PlaceKind, str | None] | None:
    text = normalized(query or "")
    command = _ADD.search(text)
    if not command or re.search(r"\b(?:nie|do not)\s+$", text[:command.start()]):
        return None
    anchor = _ANCHOR.search(text)
    after_command = _ANCHOR.sub(" ", text[command.end():])
    linked_place = _DESTINATION_ANCHOR.search(after_command)
    if linked_place and (target := place_intent(after_command[:linked_place.start()])):
        return target, anchor[1] if anchor else linked_place[1]
    target = place_intent(after_command) or place_intent(_ANCHOR.sub(" ", text[:command.start()]))
    if target is None:
        return None
    return target, anchor[1] if anchor else None


def addition_anchor(items: list[PlanItem], anchor: str | None) -> PlanItem | None:
    if not anchor:
        return items[-1] if items else None
    for kind, pattern in _KINDS.items():
        if pattern.fullmatch(anchor):
            typed_match = next((item for item in reversed(items) if item.place_kind == kind), None)
            if typed_match is not None:
                return typed_match
            return next((
                item for item in reversed(items)
                if pattern.search(normalized(f"{item.event.title} {item.event.venue_name}"))
            ), None)
    stem = "koncert" if anchor.startswith("koncert") else "warsztat"
    return next((
        item for item in reversed(items)
        if re.search(rf"\b{stem}\w*\b", normalized(item.event.title))
    ), None)


def _visit_event(place: Place, start: datetime, origin: tuple[float, float]) -> Event:
    free = place.is_free is True or (place.kind == "park" and place.is_free is None)
    activity = "Spacer" if place.kind == "park" else "Wizyta"
    return Event(
        id=place.id, title=f"{activity} — {place.name}", category=_LABELS[place.kind],
        start_time=start.isoformat(), venue_name=place.name, lat=place.lat, lng=place.lng,
        price_pln=0.0 if free else None, is_free=True if free else place.is_free,
        is_indoor=place.is_indoor,
        accessibility=AccessibilityInfo(step_free=place.step_free),
        source_name=OSM_ATTRIBUTION, source_url=place.source_url,
        distance_km=round(haversine_km(*origin, place.lat, place.lng), 2),
    )


def fit_place_visit(
    opening_hours: str | None,
    start: datetime,
    deadline: datetime,
    duration: timedelta,
    minimum: timedelta,
) -> tuple[datetime, datetime] | None:
    windows = [(start, deadline)]
    if opening_hours and opening_hours != "24/7":
        rules = [_OPENING_RULE.fullmatch(part.strip()) for part in opening_hours.split(";")]
        if all(rules):
            midnight = start.replace(hour=0, minute=0, second=0, microsecond=0)
            windows = []
            for rule in rules:
                assert rule is not None
                first, last, h1, m1, h2, m2 = rule.groups()
                if first:
                    first_day, last_day = _WEEKDAYS.index(first), _WEEKDAYS.index(last or first)
                    if (start.weekday() - first_day) % 7 > (last_day - first_day) % 7:
                        continue
                if h1 is not None:
                    opening = midnight + timedelta(hours=int(h1), minutes=int(m1))
                    closing = midnight + timedelta(hours=int(h2), minutes=int(m2))
                    windows.append((max(start, opening), min(deadline, closing)))
                else:
                    windows.clear()
    for opening, closing in sorted(windows):
        if closing - opening >= minimum:
            return opening, min(closing, opening + duration)
    return None


def _visit_window(place: Place, start: datetime, deadline: datetime) -> tuple[datetime, datetime] | None:
    duration = timedelta(minutes={"park": 45, "cafe": 30, "museum": 60}[place.kind])
    return fit_place_visit(place.opening_hours, start, deadline, duration, timedelta(minutes=15))


async def schedule_place_after(
    kind: PlaceKind,
    anchor: PlanItem,
    next_item: PlanItem | None,
    request: PlanGenerateRequest,
    origin: tuple[float, float],
    departure: datetime,
    deadline: datetime,
    mode: TransportMode,
    radius: float | None,
    excluded_ids: set[str],
) -> tuple[PlanItem, TransitLeg] | str:
    anchor_point = (anchor.event.lat, anchor.event.lng)
    destination = (next_item.event.lat, next_item.event.lng) if next_item else origin
    route_options = {
        "transport_mode": mode, "senior_mode": request.user_mode == "senior",
        "avoid_transfers": request.avoid_transfers, "route_date": departure.date().isoformat(),
    }
    nearby = []
    for place in await run_in_threadpool(list_places):
        if place.kind != kind or place.id in excluded_ids:
            continue
        distance = haversine_km(*anchor_point, place.lat, place.lng)
        if radius is None or distance <= radius:
            nearby.append((distance, place.id, place))
    label = _PLACE_NAMES[kind]
    if not nearby:
        where = f" w promieniu {radius:g} km od tego punktu" if radius is not None else ""
        return f"Nie znalazłem {label}{where} w katalogu."

    eligible = [
        (distance, place_id, place) for distance, place_id, place in nearby
        if (not request.indoor_only or place.is_indoor is True)
        and (not request.accessibility_needed or place.step_free is True)
    ]
    if not eligible:
        return f"Nie znalazłem {label} spełniającej wymagania dotyczące miejsca pod dachem lub dostępności."
    affordable = [
        (distance, place_id, place) for distance, place_id, place in eligible
        if request.max_budget is None or place.is_free is True or (kind == "park" and place.is_free is None)
    ]
    if not affordable:
        if request.max_budget == 0:
            return "Znalazłem miejsca w okolicy, ale katalog nie potwierdza bezpłatnej wizyty w żadnym z nich."
        return "Znalazłem miejsca w okolicy, ale katalog nie potwierdza ceny wizyty mieszczącej się w limicie budżetu."

    for _, _, place in sorted(affordable):
        point = (place.lat, place.lng)
        leg = await build_transit_leg(*anchor_point, *point, **route_options)
        arrival = departure + timedelta(minutes=leg.duration_min)
        if _visit_window(place, arrival, deadline) is None:
            continue
        back = await build_transit_leg(*point, *destination, **route_options)
        if mode == "transit" and request.avoid_transfers and any(
            route.mode != "walk" and route.distance_km > 5.5 for route in (leg, back)
        ):
            continue
        latest_end = deadline - timedelta(minutes=back.duration_min)
        window = _visit_window(place, arrival, latest_end)
        if window is None:
            continue
        start, end = window
        leg = leg.model_copy(update={"departure_time": departure.strftime("%H:%M")})
        back = back.model_copy(update={"departure_time": end.strftime("%H:%M")})
        return PlanItem(
            order=anchor.order + 1,
            scheduled_start=start.strftime("%H:%M"), scheduled_end_est=end.strftime("%H:%M"),
            event=_visit_event(place, start, origin), transit_from_prev=leg,
            break_before_min=int((start - arrival).total_seconds() // 60),
            place_kind=kind, place_opening_hours=place.opening_hours,
        ), back
    return "Znalazłem miejsca w katalogu, ale w obecnym harmonogramie nie mieszczę wizyty i dalszej trasy."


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
        leg.departure_time = lower.strftime("%H:%M")
        return PlanItem(
            order=1, scheduled_start=start.strftime("%H:%M"), scheduled_end_est=end.strftime("%H:%M"),
            event=_visit_event(place, start, origin), transit_from_prev=leg, place_kind=place.kind,
            place_opening_hours=place.opening_hours,
        ), return_leg
    return None
