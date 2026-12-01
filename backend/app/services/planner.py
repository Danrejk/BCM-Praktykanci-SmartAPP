"""Build a deterministic itinerary from the normalized event catalog."""

from datetime import timedelta

from fastapi import HTTPException

from app import db
from app.schemas import DayPlanResponse, Event, EventSearchRequest, PlanGenerateRequest, PlanItem, PlanModifiers
from app.services import event_catalog as catalog
from app.services.external.geocoding import geocode_gdansk, haversine_km, match_district_name, resolve_district_coords
from app.services.external.transit import build_transit_leg, estimate_transit_fast
from app.services.external.weather import get_weather_for_window
from app.services.voice_formatter import build_voice_summary


async def build_plan(
    plan_id: str,
    request: PlanGenerateRequest,
    modifiers: PlanModifiers,
    excluded_event_ids: list[str],
) -> DayPlanResponse:
    catalog.validate_nonnegative(request.max_budget, "Budżet")
    catalog.validate_nonnegative(modifiers.max_distance_km, "Maksymalna odległość")
    lower, upper = catalog.local_window(request.date, request.start_time, request.end_time)
    origin_name = request.origin_district.strip()
    district = match_district_name(origin_name)
    if district:
        origin = resolve_district_coords(district)
    else:
        point = await geocode_gdansk(origin_name)
        if point is None:
            raise HTTPException(422, "Podaj rozpoznawalną dzielnicę, przystanek lub adres w Gdańsku.")
        origin = point.lat, point.lng

    day = lower.date().isoformat()
    weather = await get_weather_for_window(day, request.start_time, request.end_time)
    candidates = catalog.matching_events(EventSearchRequest(
        end_time=request.end_time,
        max_budget=request.max_budget,
        indoor_only=request.indoor_only,
        accessibility_needed=request.accessibility_needed,
    ), lower, upper)
    excluded = set(excluded_event_ids)
    includes = set(modifiers.include_categories)
    excludes = set(modifiers.exclude_categories)
    candidates = [
        event for event in candidates
        if event.id not in excluded
        and catalog.normalized(event.category) not in excludes
        and (not includes or catalog.normalized(event.category) in includes)
    ]
    if modifiers.max_distance_km is not None:
        candidates = [
            event for event in candidates
            if haversine_km(*origin, event.lat, event.lng) <= modifiers.max_distance_km
        ]
    def candidate_priority(event: Event) -> tuple[bool, float, int, float, str]:
        price = catalog.known_price(event)
        cost_priority = (price if price is not None else float("inf")) if modifiers.cheaper else 0
        return (
            event.end_time is None,
            cost_priority,
            -catalog.relevance(event, request.interests),
            db.event_datetime(event.start_time).timestamp(),
            event.id,
        )

    candidates.sort(key=candidate_priority)

    items: list[PlanItem] = []
    position = origin
    available = lower
    known_cost = 0.0
    has_unknown_prices = False
    senior = request.user_mode == "senior"
    while candidates and len(items) < 5:
        for event in candidates:
            start = db.event_datetime(event.start_time)
            end = db.event_datetime(event.end_time) if event.end_time else upper
            price = catalog.known_price(event)
            if start < available or (request.max_budget is not None and
                                     round(known_cost + (price or 0), 2) > request.max_budget):
                continue
            destination = event.lat, event.lng
            travel, _ = estimate_transit_fast(*position, *destination, senior_mode=senior)
            if available + timedelta(minutes=travel) > start:
                continue
            leg = await build_transit_leg(*position, *destination, senior_mode=senior)
            if request.avoid_transfers and leg.mode != "walk":
                continue
            arrival = available + timedelta(minutes=leg.duration_min)
            if arrival > start:
                continue
            items.append(PlanItem(
                order=len(items) + 1,
                scheduled_start=start.strftime("%H:%M"),
                # The remaining user window is reserved for an unknown-length last event.
                scheduled_end_est=end.strftime("%H:%M"),
                event=event,
                transit_from_prev=leg,
                break_before_min=int((start - arrival).total_seconds() // 60),
            ))
            known_cost = round(known_cost + (price or 0), 2)
            has_unknown_prices |= price is None
            position, available = destination, end
            candidates.remove(event)
            break
        else:
            break

    if weather.will_rain:
        for item in items:
            if item.event.is_indoor is not False:
                continue
            current_price = catalog.known_price(item.event)
            for backup in candidates:
                if backup.is_indoor is not True or backup.end_time is None:
                    continue
                if (backup.venue_name, backup.lat, backup.lng) != (
                    item.event.venue_name, item.event.lat, item.event.lng,
                ):
                    continue
                if db.event_datetime(backup.start_time).strftime("%H:%M") < item.scheduled_start:
                    continue
                if db.event_datetime(backup.end_time).strftime("%H:%M") > item.scheduled_end_est:
                    continue
                backup_price = catalog.known_price(backup)
                if request.max_budget is not None and (
                    backup_price is None or round(known_cost - (current_price or 0) + backup_price, 2) > request.max_budget
                ):
                    continue
                item.backup_indoor_event = backup
                candidates.remove(backup)
                break

    total = None if has_unknown_prices else known_cost
    summary = build_voice_summary(items, weather, total, has_unknown_prices, request.user_mode, known_cost)
    return DayPlanResponse(
        plan_id=plan_id, origin_district=district or origin_name,
        origin_lat=origin[0], origin_lng=origin[1], date=day,
        start_time=request.start_time, end_time=request.end_time, total_cost_pln=total,
        known_cost_sum_pln=known_cost, has_unknown_prices=has_unknown_prices,
        weather=weather, items=items, voice_summary=summary,
    )
