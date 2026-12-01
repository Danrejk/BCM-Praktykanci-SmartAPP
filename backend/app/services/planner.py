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
    def candidate_priority(event: Event) -> tuple[float, float, int, int, float, bool, str]:
        price = catalog.known_price(event)
        cost_priority = (price if price is not None else float("inf")) if modifiers.cheaper else 0.0
        rel = catalog.relevance(event, request.interests)
        rain_penalty = 0 if (not weather.will_rain or event.is_indoor is True) else 1
        dist_km = haversine_km(*origin, event.lat, event.lng)
        transfer_bucket = (
            0 if dist_km <= 1.2 else (1 if dist_km <= 4.5 else 2)
        ) if (request.avoid_transfers or modifiers.closer) else 0
        return (
            -round(rel, 4),
            cost_priority,
            rain_penalty,
            transfer_bucket,
            db.event_datetime(event.start_time).timestamp(),
            event.end_time is None,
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
            duration_min = max(30, event.estimated_duration_min or 90)
            end = (
                db.event_datetime(event.end_time)
                if event.end_time
                else min(upper, start + timedelta(minutes=duration_min))
            )
            if end <= start:
                continue
            price = catalog.known_price(event)
            if start < available or (
                request.max_budget is not None
                and round(known_cost + (price or 0), 2) > request.max_budget
            ):
                continue
            destination = event.lat, event.lng
            travel, _ = estimate_transit_fast(*position, *destination, senior_mode=senior)
            if available + timedelta(minutes=travel) > start:
                continue
            leg = await build_transit_leg(*position, *destination, senior_mode=senior)
            if request.avoid_transfers and leg.mode != "walk" and leg.distance_km > 5.0:
                continue
            arrival = available + timedelta(minutes=leg.duration_min)
            if arrival > start:
                continue
            event_with_dist = event.model_copy(
                update={"distance_km": round(haversine_km(*origin, event.lat, event.lng), 2)}
            )
            items.append(PlanItem(
                order=len(items) + 1,
                scheduled_start=start.strftime("%H:%M"),
                scheduled_end_est=end.strftime("%H:%M"),
                event=event_with_dist,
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

    for idx, item in enumerate(items):
        needs_backup = item.event.is_indoor is False or (
            weather.will_rain and item.event.is_indoor is not True
        )
        if not needs_backup:
            continue
        current_price = catalog.known_price(item.event)
        slot_lower = (
            db.event_datetime(f"{day}T{items[idx - 1].scheduled_end_est}:00")
            if idx > 0
            else lower
        )
        slot_upper = (
            db.event_datetime(f"{day}T{items[idx + 1].scheduled_start}:00")
            if idx + 1 < len(items)
            else upper
        )
        best_backup: Event | None = None
        best_dist = float("inf")
        for backup in candidates:
            if backup.is_indoor is not True:
                continue
            dist_from_item = haversine_km(item.event.lat, item.event.lng, backup.lat, backup.lng)
            if dist_from_item > 5.0:
                continue
            b_start = db.event_datetime(backup.start_time)
            b_dur = max(30, backup.estimated_duration_min or 90)
            b_end = (
                db.event_datetime(backup.end_time)
                if backup.end_time
                else min(upper, b_start + timedelta(minutes=b_dur))
            )
            if b_start < slot_lower or b_end > slot_upper:
                continue
            backup_price = catalog.known_price(backup)
            if request.max_budget is not None and (
                backup_price is None
                or round(known_cost - (current_price or 0) + backup_price, 2) > request.max_budget
            ):
                continue
            if dist_from_item < best_dist:
                best_dist = dist_from_item
                best_backup = backup
        if best_backup is not None:
            item.backup_indoor_event = best_backup.model_copy(
                update={"distance_km": round(haversine_km(*origin, best_backup.lat, best_backup.lng), 2)}
            )
            candidates.remove(best_backup)

    total = None if has_unknown_prices else known_cost
    summary = build_voice_summary(items, weather, total, has_unknown_prices, request.user_mode, known_cost)
    return DayPlanResponse(
        plan_id=plan_id, origin_district=district or origin_name,
        origin_lat=origin[0], origin_lng=origin[1], date=day,
        start_time=request.start_time, end_time=request.end_time, total_cost_pln=total,
        known_cost_sum_pln=known_cost, has_unknown_prices=has_unknown_prices,
        weather=weather, items=items, voice_summary=summary,
    )
