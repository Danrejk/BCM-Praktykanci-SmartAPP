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
    senior = request.user_mode == "senior"
    walk_threshold = 0.70 if senior else 1.15

    # Build chronological candidate nodes for multi-stop best-chain selection
    nodes: list[dict] = []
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
        if request.max_budget is not None and (price or 0) > request.max_budget:
            continue
        rel = catalog.relevance(event, request.interests)
        dist_origin = haversine_km(*origin, event.lat, event.lng)
        score = 3.0 + min(rel, 6.0) * 1.2
        if weather.will_rain and event.is_indoor is not True:
            score -= 2.0
        if modifiers.cheaper:
            score -= 0.05 * (price if price is not None else 999.0)
        if request.avoid_transfers or modifiers.closer:
            score -= 0.25 * dist_origin
        if event.end_time is not None:
            score += 0.01
        nodes.append({
            "event": event,
            "start": start,
            "end": end,
            "price": price,
            "score": score,
        })

    nodes.sort(key=lambda n: (n["start"].timestamp(), n["end"].timestamp(), n["event"].id))

    def _can_reach(pos: tuple[float, float], avail: object, node: dict) -> bool:
        dest = (node["event"].lat, node["event"].lng)
        travel, dist_km = estimate_transit_fast(*pos, *dest, senior_mode=senior)
        if avail + timedelta(minutes=travel) > node["start"]:
            return False
        if request.avoid_transfers and haversine_km(*pos, *dest) * 1.28 > walk_threshold and dist_km > 5.0:
            return False
        return True

    # Beam search over chronological nodes for best non-overlapping chain of length 1..5
    beam: list[tuple[float, float, list[int]]] = []
    for idx, node in enumerate(nodes):
        if _can_reach(origin, lower, node):
            beam.append((node["score"], node["price"] or 0.0, [idx]))
    beam.sort(key=lambda b: (-b[0], b[1], b[2]))
    beam = beam[:40]
    best_chain = beam[0] if beam else (0.0, 0.0, [])

    for _step in range(2, 6):
        next_beam: list[tuple[float, float, list[int]]] = []
        for cur_score, cur_cost, idxs in beam:
            last = nodes[idxs[-1]]
            last_pos = (last["event"].lat, last["event"].lng)
            last_end = last["end"]
            used_cats = {nodes[i]["event"].category for i in idxs}
            for nxt_idx in range(idxs[-1] + 1, len(nodes)):
                nxt = nodes[nxt_idx]
                new_cost = round(cur_cost + (nxt["price"] or 0.0), 2)
                if request.max_budget is not None and new_cost > request.max_budget:
                    continue
                if not _can_reach(last_pos, last_end, nxt):
                    continue
                div_bonus = 0.4 if nxt["event"].category not in used_cats else 0.0
                next_beam.append((cur_score + nxt["score"] + div_bonus, new_cost, [*idxs, nxt_idx]))
        if not next_beam:
            break
        next_beam.sort(key=lambda b: (-b[0], b[1], b[2]))
        beam = next_beam[:40]
        if beam[0][0] > best_chain[0]:
            best_chain = beam[0]

    items: list[PlanItem] = []
    position = origin
    available = lower
    known_cost = 0.0
    has_unknown_prices = False
    chosen_events = [nodes[i]["event"] for i in best_chain[2]]
    for event in chosen_events:
        start = db.event_datetime(event.start_time)
        duration_min = max(30, event.estimated_duration_min or 90)
        end = (
            db.event_datetime(event.end_time)
            if event.end_time
            else min(upper, start + timedelta(minutes=duration_min))
        )
        price = catalog.known_price(event)
        destination = event.lat, event.lng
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
        if event in candidates:
            candidates.remove(event)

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
