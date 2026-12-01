"""Shared filtering and input validation for search and planning."""

import re
import unicodedata
from datetime import date, datetime, time
from math import isfinite

from fastapi import HTTPException

from app import db
from app.schemas import Event, EventSearchRequest
from app.services.external.geocoding import haversine_km, match_district_name, resolve_district_coords


def local_window(
    day: str | None, start: str | None, end: str | None,
) -> tuple[datetime, datetime]:
    try:
        target = date.fromisoformat(day) if day is not None else datetime.now(db.WARSAW).date()
        if day is not None and target.isoformat() != day:
            raise ValueError
        if any(value is not None and not re.fullmatch(r"[0-9]{2}:[0-9]{2}", value) for value in (start, end)):
            raise ValueError
        lower = datetime.combine(target, time.fromisoformat(start) if start is not None else time.min, db.WARSAW)
        upper = datetime.combine(target, time.fromisoformat(end) if end is not None else time.max, db.WARSAW)
        if lower >= upper:
            raise ValueError
    except ValueError as exc:
        raise HTTPException(422, "Podaj poprawną datę i godziny HH:MM; koniec musi być po początku.") from exc
    return lower, upper


def validate_nonnegative(value: float | None, field: str) -> None:
    if value is not None and (not isfinite(value) or value < 0):
        raise HTTPException(422, f"{field} musi być skończoną liczbą nieujemną.")


def normalized(text: str) -> str:
    chars = unicodedata.normalize("NFKD", text.casefold().replace("ł", "l"))
    return "".join(char for char in chars if not unicodedata.combining(char))


def relevance(event: Event, query: str | None) -> int:
    words = set(re.findall(r"\w+", normalized(query or "")))
    title = normalized(event.title)
    text = normalized(" ".join((event.category, event.description or "", event.venue_name)))
    return sum(2 if word in title else int(word in text) for word in words)


def known_price(event: Event) -> float | None:
    if event.price_pln is not None:
        return event.price_pln
    return 0.0 if event.is_free is True else None


def matching_events(
    request: EventSearchRequest, lower: datetime, upper: datetime,
) -> list[Event]:
    district = match_district_name(request.district) or request.district
    origin = resolve_district_coords(district) if match_district_name(district) else None
    result = []
    for event in db.list_events(lower.date().isoformat()):
        starts = db.event_datetime(event.start_time)
        ends = db.event_datetime(event.end_time) if event.end_time else None
        price = known_price(event)
        if not (lower <= starts < upper) or (request.end_time is not None and ends is not None and ends > upper):
            continue
        if district and normalized(event.district or "") != normalized(district):
            continue
        if request.category and normalized(event.category) != normalized(request.category):
            continue
        if request.indoor_only and event.is_indoor is not True:
            continue
        if request.accessibility_needed and event.accessibility.step_free is not True:
            continue
        if request.free_only and price != 0:
            continue
        if request.max_budget is not None and (price is None or price > request.max_budget):
            continue
        if origin is not None:
            event = event.model_copy(update={"distance_km": round(haversine_km(*origin, event.lat, event.lng), 2)})
        result.append(event)
    return result
