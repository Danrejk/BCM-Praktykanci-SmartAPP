"""Build a deterministic smart itinerary (Anchors + Fillers + 4 Transport Modes) from the event catalog."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta

from fastapi import HTTPException

from app import db
from app.schemas import (
    DayPlanResponse,
    Event,
    EventSearchRequest,
    ExhibitionEdit,
    PlaceAddition,
    PlanGenerateRequest,
    PlanItem,
    PlanModifiers,
    RainPlanUnavailableReason,
    ReturnLeg,
    TransitLeg,
    TransportMode,
    WeatherSummary,
)
from app.services import event_catalog as catalog
from app.services.data.embeddings import EventPreferences
from app.services.external.geocoding import (
    geocode_gdansk,
    haversine_km,
    match_exact_district_name,
    resolve_district_coords,
)
from app.services.external.intent_service import MEDIUM_RADIUS_KM
from app.services.external.transit import (
    SENIOR_WALK_THRESHOLD_KM, WALK_THRESHOLD_KM, build_google_maps_url, build_transit_leg,
    estimate_transit_fast, schedule_return_leg,
)
from app.services.external.weather import get_weather_for_window
from app.services.place_itinerary import (
    events_only_intent, fit_place_visit, place_intent, places_only_intent, schedule_place, schedule_place_after,
)
from app.services.voice_formatter import build_voice_summary

_FLEXIBLE_KEYWORDS = ("wystaw", "ekspozycj", "galeri", "jarmark", "targi")
ZTM_SINGLE_TICKET_PLN = 4.80
ZTM_DAY_TICKET_PLN = 22.00
CAR_FUEL_PLN_PER_KM = 0.55
REMOVE_STOP_ROUTE_TIMEOUT_SECONDS = 2.0


def _estimate_chain_transport_cost(
    transport_mode: TransportMode,
    leg_distances: list[float],
    last_pos: tuple[float, float],
    origin: tuple[float, float],
    age: int | None,
    has_transit_pass: bool,
    transit_discount_pct: int,
) -> float:
    """Fast transport cost estimate during beam search (round-trip)."""
    if not leg_distances or transport_mode in ("walk", "bike"):
        return 0.0
    if transport_mode == "car":
        return_km = haversine_km(last_pos[0], last_pos[1], origin[0], origin[1])
        return round((sum(leg_distances) + return_km) * CAR_FUEL_PLN_PER_KM, 2)
    if has_transit_pass or (age is not None and age >= 70) or transit_discount_pct >= 100:
        return 0.0
    transit_legs = sum(1 for d in leg_distances if d > 0.8)
    if transit_legs == 0:
        return 0.0
    rides = transit_legs + 1
    raw_cost = min(ZTM_DAY_TICKET_PLN, rides * ZTM_SINGLE_TICKET_PLN)
    discount_factor = max(0.0, min(1.0, 1.0 - (transit_discount_pct / 100.0)))
    return round(raw_cost * discount_factor, 2)


def _estimate_transport_cost(
    transport_mode: TransportMode,
    items: list[PlanItem],
    origin: tuple[float, float],
    age: int | None,
    has_transit_pass: bool,
    transit_discount_pct: int,
) -> float:
    """Estimate round-trip transport cost in PLN from materialized itinerary items."""
    if not items or transport_mode in ("walk", "bike"):
        return 0.0
    if transport_mode == "car":
        leg_km = sum(
            item.transit_from_prev.distance_km
            for item in items
            if item.transit_from_prev
        )
        last_ev = items[-1].event
        return_km = haversine_km(last_ev.lat, last_ev.lng, origin[0], origin[1])
        return round((leg_km + return_km) * CAR_FUEL_PLN_PER_KM, 2)
    if has_transit_pass or (age is not None and age >= 70) or transit_discount_pct >= 100:
        return 0.0
    transit_legs = sum(
        1 for item in items
        if item.transit_from_prev and item.transit_from_prev.mode == "transit"
    )
    if transit_legs == 0:
        return 0.0
    rides = transit_legs + 1
    raw_cost = min(ZTM_DAY_TICKET_PLN, rides * ZTM_SINGLE_TICKET_PLN)
    discount_factor = max(0.0, min(1.0, 1.0 - (transit_discount_pct / 100.0)))
    return round(raw_cost * discount_factor, 2)


def _is_flexible_entry(event: Event) -> bool:
    text = f"{event.title} {event.description or ''}".lower()
    return any(kw in text for kw in _FLEXIBLE_KEYWORDS)


def _backup_end(event: Event, deadline: datetime) -> datetime:
    if event.end_time:
        return db.event_datetime(event.end_time)
    start = db.event_datetime(event.start_time)
    return min(deadline, start + timedelta(minutes=max(30, event.estimated_duration_min or 90)))


def _compute_advisory(
    transport_mode: TransportMode,
    weather: WeatherSummary,
    senior: bool,
    accessibility_needed: bool,
    total_km: float,
) -> tuple[str | None, TransportMode | None]:
    if transport_mode == "bike":
        if weather.will_rain or (weather.temp_c is not None and weather.temp_c <= 2.0):
            return (
                "Uwaga na pogodę (opady lub niska temperatura) — wygodniej będzie przełączyć trasę na tramwaj.",
                "transit",
            )
        if senior or accessibility_needed:
            return (
                "Dla pełnej wygody i dostępności zalecamy przełączenie z roweru na komunikację miejską.",
                "transit",
            )
        if total_km > 18.0:
            return (
                f"Łączny dystans rowerem wynosi {total_km:.1f} km — możesz przełączyć na komunikację miejską.",
                "transit",
            )
    elif transport_mode == "walk":
        limit_km = 3.5 if senior else 6.5
        if weather.will_rain and total_km > 1.5:
            return (
                "Prognozowane opady — rozważ przełączenie trybu pieszego na tramwaj lub autobus.",
                "transit",
            )
        if total_km > limit_km:
            return (
                f"Trasa piesza ma {total_km:.1f} km — rozważ komunikację miejską, aby uniknąć zmęczenia.",
                "transit",
            )
    return None, None


async def resolve_plan_origin(request: PlanGenerateRequest) -> tuple[str, tuple[float, float]]:
    origin_name = request.origin_district.strip()
    lat, lng = request.origin_lat, request.origin_lng
    if lat is not None or lng is not None:
        if lat is None or lng is None or not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise HTTPException(422, "Podaj poprawną parę współrzędnych GPS.")
        origin = lat, lng
    else:
        district = match_exact_district_name(origin_name)
        if district:
            origin = resolve_district_coords(district)
            origin_name = district
        else:
            point = await geocode_gdansk(origin_name)
            if point is None:
                raise HTTPException(422, "Podaj rozpoznawalną dzielnicę, przystanek lub adres w Gdańsku.")
            origin = point.lat, point.lng
            origin_name = point.display_name or origin_name
    return origin_name, origin


async def reroute_plan(request: PlanGenerateRequest, plan: DayPlanResponse) -> DayPlanResponse:
    origin_name, origin = await resolve_plan_origin(request)
    lower, upper = catalog.local_window(plan.date, request.start_time, request.end_time)
    mode = plan.transport_mode
    senior = request.user_mode == "senior"
    return_leg = None
    items = []
    for index, item in enumerate(plan.items):
        event = item.event
        leg = item.transit_from_prev
        is_last = index == len(plan.items) - 1
        end = db.event_datetime(f"{plan.date}T{item.scheduled_end_est}:00")
        updates = {}
        if index == 0:
            leg = await build_transit_leg(
                *origin, event.lat, event.lng, senior_mode=senior,
                transport_mode=mode, avoid_transfers=request.avoid_transfers, route_date=plan.date,
            )
        if is_last:
            route_home = await build_transit_leg(
                event.lat, event.lng, *origin, senior_mode=senior,
                transport_mode=mode, avoid_transfers=request.avoid_transfers, route_date=plan.date,
            )
        if index == 0:
            travel = timedelta(minutes=leg.duration_min)
            start = db.event_datetime(f"{plan.date}T{item.scheduled_start}:00")
            departure = start - travel
            if item.place_kind and is_last:
                arrival = lower + travel
                end = min(upper - timedelta(minutes=route_home.duration_min), arrival + (end - start))
                if end - arrival < timedelta(minutes=15):
                    raise HTTPException(422, "Z nowego startu brakuje czasu na wizytę w wybranym miejscu.")
                departure = lower
                updates.update(scheduled_start=arrival.strftime("%H:%M"), scheduled_end_est=end.strftime("%H:%M"))
                event = event.model_copy(update={"start_time": arrival.isoformat()})
            elif departure < lower - timedelta(minutes=25):
                raise HTTPException(422, "Z nowego startu nie zdążysz na pierwszy punkt planu. Podaj wcześniejszą godzinę rozpoczęcia.")
            leg.departure_time = departure.strftime("%H:%M")
        if is_last:
            return_leg = schedule_return_leg(route_home, end, upper)
            if return_leg is None:
                raise HTTPException(422, "Powrót do nowego punktu startu nie mieści się w godzinach planu.")
            if backup := item.backup_indoor_event:
                backup_route_home = await build_transit_leg(
                    backup.lat, backup.lng, *origin, senior_mode=senior,
                    transport_mode=mode, avoid_transfers=request.avoid_transfers, route_date=plan.date,
                )
                backup_return_leg = schedule_return_leg(backup_route_home, _backup_end(backup, upper), upper)
                updates["backup_return_leg"] = backup_return_leg
                if backup_return_leg is None:
                    updates["backup_indoor_event"] = None
        updates.update(
            event=event.model_copy(update={"distance_km": round(haversine_km(*origin, event.lat, event.lng), 2)}),
            transit_from_prev=leg,
        )
        items.append(item.model_copy(update=updates))
    distance = sum(item.transit_from_prev.distance_km for item in items if item.transit_from_prev)
    if return_leg:
        distance += return_leg.distance_km
    advisory, suggested = _compute_advisory(mode, plan.weather, senior, request.accessibility_needed, distance)
    event_cost_sum = max(0.0, round(plan.known_cost_sum_pln - plan.transport_cost_pln, 2))
    transport_cost = _estimate_transport_cost(
        mode, items, origin, request.age, request.has_transit_pass, request.transit_discount_pct,
    )
    known_total = round(event_cost_sum + transport_cost, 2)
    total = None if plan.has_unknown_prices else known_total
    summary = build_voice_summary(items, plan.weather, total, plan.has_unknown_prices,
                                  request.user_mode, known_total, return_leg, transport_cost_pln=transport_cost)
    updated_rain_plan = (
        await reroute_plan(request.model_copy(update={"indoor_only": True}), plan.rain_plan)
        if plan.rain_plan is not None
        else None
    )
    return plan.model_copy(update={
        "origin_district": origin_name, "origin_lat": origin[0], "origin_lng": origin[1],
        "items": items, "return_leg": return_leg, "transport_cost_pln": transport_cost,
        "known_cost_sum_pln": known_total, "total_cost_pln": total,
        "max_budget": request.max_budget,
        "rain_plan": updated_rain_plan,
        "start_time": request.start_time, "end_time": request.end_time,
        "transport_advisory": advisory, "suggested_mode": suggested,
        "modification_applied": True, "voice_summary": f"Nowy start: {origin_name}. {summary}",
    })


async def change_plan_transport(
    request: PlanGenerateRequest, plan: DayPlanResponse, mode: TransportMode, *, preview: bool = False,
) -> DayPlanResponse | str:
    lower, upper = catalog.local_window(plan.date, plan.start_time, plan.end_time)
    origin = (plan.origin_lat, plan.origin_lng)
    senior = request.user_mode == "senior"
    mode_description = {"walk": "pieszo", "bike": "rowerem", "car": "autem", "transit": "komunikacją miejską"}[mode]

    async def route(start: tuple[float, float], end: tuple[float, float]) -> TransitLeg:
        return await build_transit_leg(
            *start, *end, senior_mode=senior, transport_mode=mode,
            avoid_transfers=request.avoid_transfers, route_date=plan.date,
        )

    positions = [origin, *((item.event.lat, item.event.lng) for item in plan.items)]
    legs = [await route(start, end) for start, end in zip(positions, positions[1:])]
    home = await route(positions[-1], origin)

    def reschedule(keep_times: bool) -> tuple[list[PlanItem], ReturnLeg] | str:
        items = []
        available = lower
        for index, (item, leg) in enumerate(zip(plan.items, legs)):
            event = item.event
            start = db.event_datetime(f"{plan.date}T{item.scheduled_start}:00")
            end = db.event_datetime(f"{plan.date}T{item.scheduled_end_est}:00")
            travel = timedelta(minutes=leg.duration_min)
            if item.place_kind:
                earliest = available + travel
                duration = end - start
                slot = fit_place_visit(
                    item.place_opening_hours, max(start, earliest) if keep_times else earliest,
                    upper, duration, duration,
                )
                if slot is None:
                    return f"Podróż {mode_description} nie pozostawia czasu na wizytę w miejscu {event.venue_name}."
                start, end = slot
                event = event.model_copy(update={"start_time": start.isoformat()})
            else:
                earliest_departure = available - timedelta(minutes=25) if index == 0 else available
                if earliest_departure + travel > start:
                    return f"Podróż {mode_description} nie pozwala zdążyć na „{event.title}” o {item.scheduled_start}."

            departure = start - travel if index == 0 else available
            items.append(item.model_copy(update={
                "event": event,
                "scheduled_start": start.strftime("%H:%M"),
                "scheduled_end_est": end.strftime("%H:%M"),
                "transit_from_prev": leg.model_copy(update={"departure_time": departure.strftime("%H:%M")}),
                "break_before_min": int((start - departure - travel).total_seconds() // 60),
            }))
            available = end

        return_leg = schedule_return_leg(home, available, upper)
        if return_leg is None:
            return f"Powrót {mode_description} po ostatnim punkcie nie mieści się przed {plan.end_time}."
        return items, return_leg

    result = reschedule(keep_times=True)
    if isinstance(result, str) and any(item.place_kind for item in plan.items):
        result = reschedule(keep_times=False)
    if isinstance(result, str):
        return result
    items, return_leg = result

    last = items[-1]
    if backup := last.backup_indoor_event:
        backup_point = (backup.lat, backup.lng)
        previous_point, previous_end = origin, lower - timedelta(minutes=25)
        if len(items) > 1:
            previous = items[-2]
            previous_event = previous.event
            previous_end = db.event_datetime(f"{plan.date}T{previous.scheduled_end_est}:00")
            if previous.backup_indoor_event and previous.event.is_indoor is not True:
                previous_event = previous.backup_indoor_event
                previous_end = _backup_end(previous_event, upper)
            previous_point = (previous_event.lat, previous_event.lng)
        backup_inbound = await route(previous_point, backup_point)
        if previous_end + timedelta(minutes=backup_inbound.duration_min) > db.event_datetime(backup.start_time):
            return f"Podróż {mode_description} nie pozwala zdążyć na ostatni punkt Planu B."
        backup_home = await route(backup_point, origin)
        backup_return = schedule_return_leg(backup_home, _backup_end(backup, upper), upper)
        if backup_return is None:
            return f"Powrót {mode_description} z Planu B nie mieści się przed {plan.end_time}."
        items[-1] = last.model_copy(update={"backup_return_leg": backup_return})

    distance = sum(leg.distance_km for leg in legs) + return_leg.distance_km
    advisory, suggested = _compute_advisory(mode, plan.weather, senior, request.accessibility_needed, distance)
    event_cost_sum = max(0.0, round(plan.known_cost_sum_pln - plan.transport_cost_pln, 2))
    transport_cost = _estimate_transport_cost(
        mode, items, origin, request.age, request.has_transit_pass, request.transit_discount_pct,
    )
    known_total = round(event_cost_sum + transport_cost, 2)
    total = None if plan.has_unknown_prices else known_total
    summary = build_voice_summary(
        items, plan.weather, total, plan.has_unknown_prices,
        request.user_mode, known_total, return_leg, transport_cost_pln=transport_cost,
    )
    updated_rain_plan = plan.rain_plan
    updated_rain_reason = plan.rain_plan_unavailable_reason
    if plan.rain_plan is not None and not preview:
        rain_req = request.model_copy(update={"indoor_only": True, "transport_mode": mode})
        rain_changed = await change_plan_transport(rain_req, plan.rain_plan, mode, preview=False)
        if isinstance(rain_changed, DayPlanResponse):
            updated_rain_plan = rain_changed
            updated_rain_reason = None
        else:
            rebuilt_rain = await build_plan(
                plan.rain_plan.plan_id,
                rain_req,
                PlanModifiers(),
                [],
                include_rain_plan=False,
                preloaded_weather=plan.weather,
                preloaded_origin=(plan.origin_district, (plan.origin_lat, plan.origin_lng)),
            )
            if rebuilt_rain.items:
                updated_rain_plan = rebuilt_rain
                updated_rain_reason = None
            else:
                updated_rain_plan = None
                updated_rain_reason = "no_indoor_alternatives"
    prefix = f"Wariant podróży {mode_description}." if preview else f"Przeliczyłem wszystkie odcinki {mode_description}."
    return plan.model_copy(update={
        "items": items, "return_leg": return_leg,
        "transport_cost_pln": transport_cost,
        "known_cost_sum_pln": known_total,
        "total_cost_pln": total,
        "rain_plan": updated_rain_plan,
        "rain_plan_unavailable_reason": updated_rain_reason,
        "transport_mode": mode, "transport_advisory": advisory, "suggested_mode": suggested,
        "modification_applied": not preview, "voice_summary": f"{prefix} {summary}",
    })


async def add_place_to_plan(
    request: PlanGenerateRequest,
    plan: DayPlanResponse,
    addition: PlaceAddition,
    excluded_event_ids: list[str],
) -> DayPlanResponse | str:
    items = list(plan.items)
    index = next((i for i, item in enumerate(items) if item.event.id == addition.after_event_id), None)
    if index is None:
        return "Nie widzę już w planie punktu, od którego mam szukać."
    anchor = items[index]
    next_item = items[index + 1] if index + 1 < len(items) else None
    _, upper = catalog.local_window(plan.date, plan.start_time, plan.end_time)
    departure = db.event_datetime(f"{plan.date}T{anchor.scheduled_end_est}:00")
    deadline = db.event_datetime(f"{plan.date}T{next_item.scheduled_start}:00") if next_item else upper
    result = await schedule_place_after(
        addition.kind, anchor, next_item, request, (plan.origin_lat, plan.origin_lng),
        departure, deadline, plan.transport_mode, addition.max_distance_km,
        set(excluded_event_ids) | {item.event.id for item in items},
    )
    if isinstance(result, str):
        return result
    visit, onward = result
    return_leg = plan.return_leg
    visit_end = db.event_datetime(f"{plan.date}T{visit.scheduled_end_est}:00")
    if next_item:
        minutes_to_next = int((deadline - visit_end).total_seconds() // 60)
        items[index + 1] = next_item.model_copy(update={
            "transit_from_prev": onward,
            "break_before_min": max(0, minutes_to_next - onward.duration_min),
        })
    else:
        return_leg = schedule_return_leg(onward, visit_end, upper)
        if return_leg is None:
            return "Powrót po tej wizycie nie mieści się w godzinach planu."
        items[index] = anchor.model_copy(update={"backup_return_leg": None})
    items.insert(index + 1, visit)
    items = [item.model_copy(update={"order": order}) for order, item in enumerate(items, start=1)]

    prices = [catalog.known_price(item.event) for item in items]
    known_cost = round(sum(price for price in prices if price is not None), 2)
    unknown_prices = any(price is None for price in prices)
    distance = sum(item.transit_from_prev.distance_km for item in items if item.transit_from_prev)
    if return_leg:
        distance += return_leg.distance_km
    advisory, suggested = _compute_advisory(
        plan.transport_mode, plan.weather, request.user_mode == "senior", request.accessibility_needed, distance,
    )
    summary = (
        f"Dodałem do planu {visit.event.venue_name} po punkcie {anchor.event.venue_name}. "
        f"Wizyta od {visit.scheduled_start} do {visit.scheduled_end_est}."
    )
    if catalog.known_price(visit.event) is None:
        summary += " Cena wizyty: brak danych."
    if not visit.place_opening_hours:
        summary += " Godziny otwarcia: brak danych."
    if return_leg:
        summary += f" Powrót do punktu startu około {return_leg.arrival_time}."
    return plan.model_copy(update={
        "items": items, "return_leg": return_leg,
        "max_budget": request.max_budget,
        "total_cost_pln": None if unknown_prices else known_cost, "known_cost_sum_pln": known_cost,
        "has_unknown_prices": unknown_prices, "transport_advisory": advisory, "suggested_mode": suggested,
        "modification_applied": True, "voice_summary": summary,
    })


async def remove_plan_stop(
    request: PlanGenerateRequest, plan: DayPlanResponse, index: int,
) -> DayPlanResponse | str:
    removed = plan.items[index]
    items = plan.items[:index] + plan.items[index + 1:]
    origin = (plan.origin_lat, plan.origin_lng)
    mode = plan.transport_mode
    senior = request.user_mode == "senior"
    return_leg = plan.return_leg if items else None
    estimated_route = False
    if items:
        lower, upper = catalog.local_window(plan.date, plan.start_time, plan.end_time)
        previous = items[index - 1] if index else None
        following = items[index] if index < len(items) else None
        start = (previous.event.lat, previous.event.lng) if previous else origin
        end = (following.event.lat, following.event.lng) if following else origin
        try:
            leg = await asyncio.wait_for(build_transit_leg(
                *start, *end, senior_mode=senior, transport_mode=mode,
                avoid_transfers=request.avoid_transfers, route_date=plan.date,
            ), timeout=REMOVE_STOP_ROUTE_TIMEOUT_SECONDS)
        except TimeoutError:
            estimated_route = True
            threshold = SENIOR_WALK_THRESHOLD_KM if senior else WALK_THRESHOLD_KM
            estimated_mode = "walk" if mode == "transit" and haversine_km(*start, *end) * 1.28 <= threshold else mode
            minutes, distance = estimate_transit_fast(
                *start, *end, senior_mode=senior, transport_mode=estimated_mode,
                avoid_transfers=request.avoid_transfers,
            )
            leg = TransitLeg(
                mode=estimated_mode, duration_min=minutes, distance_km=distance,
                route_url=build_google_maps_url(*start, *end, mode=estimated_mode),
            )
        travel = timedelta(minutes=leg.duration_min)
        departure = db.event_datetime(f"{plan.date}T{previous.scheduled_end_est}:00") if previous else lower
        if following:
            visit = db.event_datetime(f"{plan.date}T{following.scheduled_start}:00")
            if not previous:
                departure = max(lower - timedelta(minutes=25), visit - travel)
            if departure + travel > visit:
                return f"Po usunięciu punktu nie zdążysz na „{following.event.title}”. Plan pozostał bez zmian."
            items[index] = following.model_copy(update={
                "transit_from_prev": leg.model_copy(update={"departure_time": departure.strftime("%H:%M")}),
                "break_before_min": int((visit - departure - travel).total_seconds() // 60),
            })
        else:
            return_leg = schedule_return_leg(leg, departure, upper)
            if return_leg is None:
                return "Powrót po usunięciu punktu nie mieści się w godzinach planu. Plan pozostał bez zmian."
    items[index:] = [
        item.model_copy(update={"order": order})
        for order, item in enumerate(items[index:], start=index + 1)
    ]
    prices = [catalog.known_price(item.event) for item in items]
    transport_cost = _estimate_transport_cost(
        mode, items, origin, request.age, request.has_transit_pass, request.transit_discount_pct,
    )
    known_cost = round(sum(price for price in prices if price is not None) + transport_cost, 2)
    unknown_prices = None in prices
    distance = sum(item.transit_from_prev.distance_km for item in items if item.transit_from_prev)
    if return_leg:
        distance += return_leg.distance_km
    advisory, suggested = _compute_advisory(mode, plan.weather, senior, request.accessibility_needed, distance)
    summary = f"Usunąłem punkt {removed.order}: „{removed.event.title}”."
    summary += " Zaktualizowałem trasę na mapie." if items else " W tym wariancie planu nie ma już punktów."
    if estimated_route:
        summary += " Czas nowego odcinka jest szacunkowy."
    return plan.model_copy(update={
        "items": items, "return_leg": return_leg,
        "transport_cost_pln": transport_cost, "known_cost_sum_pln": known_cost,
        "total_cost_pln": None if unknown_prices else known_cost, "has_unknown_prices": unknown_prices,
        "transport_advisory": advisory if items else None, "suggested_mode": suggested if items else None,
        "modification_applied": True, "voice_summary": summary,
    })


async def edit_exhibition_in_plan(
    request: PlanGenerateRequest,
    plan: DayPlanResponse,
    edit: ExhibitionEdit,
    excluded_event_ids: set[str],
) -> tuple[DayPlanResponse, PlanItem] | str:
    reference = next((i for i, item in enumerate(plan.items) if item.event.id == edit.reference_event_id), None)
    if reference is None:
        return "Nie widzę już w planie punktu, od którego mam szukać wystawy."
    index = reference if edit.replace else reference + 1
    before = plan.items[:index]
    after = plan.items[index + int(edit.replace):]
    origin = (plan.origin_lat, plan.origin_lng)
    previous = before[-1] if before else None
    following = after[0] if after else None
    start_point = (previous.event.lat, previous.event.lng) if previous else origin
    end_point = (following.event.lat, following.event.lng) if following else origin
    lower, upper = catalog.local_window(plan.date, plan.start_time, plan.end_time)
    departure = db.event_datetime(f"{plan.date}T{previous.scheduled_end_est}:00") if previous else lower
    deadline = db.event_datetime(f"{plan.date}T{following.scheduled_start}:00") if following else upper
    earliest, latest = catalog.local_window(plan.date, edit.not_before, edit.finish_by)
    mode = plan.transport_mode
    route_options = {
        "transport_mode": mode, "senior_mode": request.user_mode == "senior",
        "avoid_transfers": request.avoid_transfers, "route_date": plan.date,
    }

    preferences = EventPreferences.parse("wystawa")
    excluded = excluded_event_ids | {item.event.id for item in plan.items}
    day_start, day_end = catalog.local_window(plan.date, None, None)
    candidates = []
    for event in catalog.matching_events(EventSearchRequest(
        max_budget=request.max_budget, indoor_only=request.indoor_only,
        accessibility_needed=request.accessibility_needed,
    ), day_start, day_end):
        if event.id in excluded or preferences.match(event.title, event.category) is None:
            continue
        distance = haversine_km(*start_point, event.lat, event.lng)
        if edit.max_distance_km is None or distance <= edit.max_distance_km:
            candidates.append((distance, event.id, event))
    if not candidates:
        area = f" w promieniu {edit.max_distance_km:g} km" if edit.max_distance_km is not None else ""
        return f"Nie znalazłem wystawy{area} w katalogu dla tej daty i filtrów."

    prices = [catalog.known_price(item.event) for item in before + after]
    retained_cost = sum(price for price in prices if price is not None)
    for _, _, event in sorted(candidates):
        opens = db.event_datetime(event.start_time)
        closes = db.event_datetime(event.end_time) if event.end_time else deadline
        if min(closes, deadline, latest) - max(opens, earliest, departure) < timedelta(minutes=30):
            continue
        point = (event.lat, event.lng)
        inbound = await build_transit_leg(*start_point, *point, **route_options)
        onward = await build_transit_leg(*point, *end_point, **route_options)
        if mode == "transit" and request.avoid_transfers and any(
            leg.mode != "walk" and leg.distance_km > 5.5 for leg in (inbound, onward)
        ):
            continue
        arrival = departure + timedelta(minutes=inbound.duration_min)
        start = max(arrival, opens, earliest)
        end = min(
            closes, latest, deadline - timedelta(minutes=onward.duration_min),
            start + timedelta(minutes=max(30, event.estimated_duration_min or 90)),
        )
        if end - start < timedelta(minutes=30):
            continue
        visit = PlanItem(
            order=index + 1, scheduled_start=start.strftime("%H:%M"), scheduled_end_est=end.strftime("%H:%M"),
            event=event.model_copy(update={"distance_km": round(haversine_km(*origin, *point), 2)}),
            transit_from_prev=inbound.model_copy(update={"departure_time": departure.strftime("%H:%M")}),
            break_before_min=int((start - arrival).total_seconds() // 60),
        )
        new_items = [*before, visit, *after]
        onward = onward.model_copy(update={"departure_time": end.strftime("%H:%M")})
        return_leg = plan.return_leg
        if following:
            gap = int((deadline - end).total_seconds() // 60)
            new_items[index + 1] = following.model_copy(update={
                "transit_from_prev": onward, "break_before_min": gap - onward.duration_min,
            })
        else:
            return_leg = schedule_return_leg(onward, end, upper)
            if return_leg is None:
                continue
            if previous and previous.backup_return_leg is not None:
                new_items[index - 1] = previous.model_copy(update={"backup_return_leg": None})
        transport_cost = _estimate_transport_cost(
            mode, new_items, origin, request.age, request.has_transit_pass, request.transit_discount_pct,
        )
        price = catalog.known_price(event)
        known_cost = round(retained_cost + (price or 0) + transport_cost, 2)
        if request.max_budget is not None and known_cost > request.max_budget:
            continue
        new_items = [
            item if item.order == order else item.model_copy(update={"order": order})
            for order, item in enumerate(new_items, start=1)
        ]
        unknown_prices = price is None or None in prices
        distance = sum(item.transit_from_prev.distance_km for item in new_items if item.transit_from_prev)
        if return_leg:
            distance += return_leg.distance_km
        advisory, suggested = _compute_advisory(
            mode, plan.weather, request.user_mode == "senior", request.accessibility_needed, distance,
        )
        action = "Wymieniłem punkt planu." if edit.replace else "Dodałem wystawę do planu."
        details = f"{event.title} w {event.venue_name}, od {visit.scheduled_start} do {visit.scheduled_end_est}."
        return plan.model_copy(update={
            "items": new_items, "return_leg": return_leg, "max_budget": request.max_budget,
            "transport_cost_pln": transport_cost, "known_cost_sum_pln": known_cost,
            "total_cost_pln": None if unknown_prices else known_cost, "has_unknown_prices": unknown_prices,
            "transport_advisory": advisory, "suggested_mode": suggested,
            "modification_applied": True, "voice_summary": f"{action} {details}",
        }), visit
    return "Znalazłem wystawy w katalogu, ale dojazd, wizyta i dalsza trasa nie mieszczą się w godzinach lub budżecie planu."


async def build_plan(
    plan_id: str,
    request: PlanGenerateRequest,
    modifiers: PlanModifiers,
    excluded_event_ids: list[str],
    *,
    include_rain_plan: bool = True,
    preloaded_weather: WeatherSummary | None = None,
    preloaded_origin: tuple[str, tuple[float, float]] | None = None,
) -> DayPlanResponse:
    catalog.validate_nonnegative(request.max_budget, "Budżet")
    catalog.validate_nonnegative(modifiers.max_distance_km, "Maksymalna odległość")
    lower, upper = catalog.local_window(request.date, request.start_time, request.end_time)
    origin_name, origin = preloaded_origin if preloaded_origin is not None else await resolve_plan_origin(request)

    day = lower.date().isoformat()
    weather = (
        preloaded_weather
        if preloaded_weather is not None
        else await get_weather_for_window(day, request.start_time, request.end_time)
    )
    transport_mode: TransportMode = request.transport_mode or "transit"
    max_leg_minutes = 25 if modifiers.closer else None
    if not modifiers.closer and modifiers.max_distance_km is not None:
        if modifiers.max_distance_km <= MEDIUM_RADIUS_KM:
            max_leg_minutes = 40

    place_query = modifiers.place_query if modifiers.place_query is not None else request.interests
    requested_place = bool(place_intent(place_query)) or places_only_intent(place_query)
    only_events = modifiers.place_query == "" or events_only_intent(place_query)
    preferences = EventPreferences.parse(
        request.interests, include_categories=tuple(modifiers.include_categories),
        exclude_categories=tuple(modifiers.exclude_categories),
    )
    candidates = [] if requested_place else catalog.matching_events(EventSearchRequest(
        end_time=request.end_time,
        max_budget=request.max_budget,
        indoor_only=request.indoor_only,
        accessibility_needed=request.accessibility_needed,
    ), lower, upper)
    excluded = set(excluded_event_ids)
    candidates = [event for event in candidates if event.id not in excluded]
    if modifiers.max_distance_km is not None:
        candidates = [
            event for event in candidates
            if haversine_km(*origin, event.lat, event.lng) <= modifiers.max_distance_km
        ]
    elif modifiers.closer:
        nearby_candidates = [
            event for event in candidates
            if haversine_km(*origin, event.lat, event.lng) <= 3.5
        ]
        if nearby_candidates:
            candidates = nearby_candidates
    elif modifiers.farther:
        far_candidates = [
            event for event in candidates
            if haversine_km(*origin, event.lat, event.lng) >= 2.5
        ]
        if far_candidates:
            candidates = far_candidates

    senior = request.user_mode == "senior"
    anchor_mode = bool(preferences.alternatives or preferences.include_categories)
    scores = {event.id: score for event in candidates if (score := preferences.score(event)) is not None}
    candidates = [event for event in candidates if event.id in scores]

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
        rel = scores[event.id]
        dist_origin = haversine_km(*origin, event.lat, event.lng)
        return_minutes, _ = estimate_transit_fast(
            event.lat, event.lng, *origin, senior_mode=senior,
            avoid_transfers=request.avoid_transfers, transport_mode=transport_mode,
        )
        nodes.append({
            "event": event,
            "start": start,
            "end": end,
            "duration_min": duration_min,
            "flexible": _is_flexible_entry(event),
            "price": price,
            "rel": rel,
            "dist_origin": dist_origin,
            "return_by": upper - timedelta(minutes=return_minutes),
        })

    nodes.sort(key=lambda n: (n["start"].timestamp(), n["end"].timestamp(), n["event"].id))

    def _schedule_slot(
        pos: tuple[float, float],
        avail: datetime,
        node: dict,
        is_first: bool,
        hard_limit: datetime | None = None,
    ) -> tuple[datetime, datetime, int, float] | None:
        dest = (node["event"].lat, node["event"].lng)
        travel_min, dist_km = estimate_transit_fast(
            *pos, *dest, senior_mode=senior, avoid_transfers=request.avoid_transfers, transport_mode=transport_mode,
        )
        if max_leg_minutes is not None and travel_min > max_leg_minutes:
            return None
        if transport_mode == "transit" and request.avoid_transfers and dist_km > 5.5:
            return None

        # Allow leaving up to 25 min before window start for the first stop
        depart_floor = (avail - timedelta(minutes=25)) if is_first else avail
        arrival = depart_floor + timedelta(minutes=travel_min)

        if arrival <= node["start"]:
            actual_start = node["start"]
            actual_end = node["end"]
        elif node["flexible"]:
            actual_start = arrival
            if node["event"].end_time is not None:
                actual_end = node["end"]
            else:
                actual_end = min(upper, actual_start + timedelta(minutes=node["duration_min"]))
            if (actual_end - actual_start) < timedelta(minutes=45):
                return None
        else:
            return None

        limit = hard_limit if hard_limit is not None else node["return_by"]
        if node["flexible"] and node["event"].end_time is None:
            actual_end = min(actual_end, limit)
            if actual_end - actual_start < timedelta(minutes=min(45, node["duration_min"])):
                return None
        if actual_end > limit:
            return None
        return actual_start, actual_end, travel_min, dist_km

    def _base_score(node: dict, anchor_mode: bool) -> float:
        score = (10.0 * min(node["rel"], 6.0) + 2.5) if anchor_mode else (3.0 + min(node["rel"], 6.0) * 1.2)
        if weather.will_rain and node["event"].is_indoor is not True:
            score -= 2.0
        if modifiers.cheaper:
            score -= 0.05 * (node["price"] if node["price"] is not None else 999.0)
        if request.avoid_transfers or modifiers.closer:
            score -= 0.45 * node["dist_origin"] if modifiers.closer else 0.25 * node["dist_origin"]
        elif modifiers.farther:
            score += 0.45 * min(node["dist_origin"], 15.0)
        if node["event"].end_time is not None:
            score += 0.01
        return score

    # Phase 1: Choose anchors from events that already passed the preference filter.
    anchor_indices = range(len(nodes))

    # Beam state: (score, event_cost, leg_dists, chain=[(node_idx, actual_start, actual_end)])
    beam: list[tuple[float, float, list[float], list[tuple[int, datetime, datetime]]]] = []
    for idx in anchor_indices:
        slot = _schedule_slot(origin, lower, nodes[idx], is_first=True)
        if slot is None:
            continue
        a_start, a_end, t_min, dist_km = slot
        ev_cost = nodes[idx]["price"] or 0.0
        est_transport = _estimate_chain_transport_cost(
            transport_mode, [dist_km], (nodes[idx]["event"].lat, nodes[idx]["event"].lng),
            origin, request.age, request.has_transit_pass, request.transit_discount_pct,
        )
        if request.max_budget is not None and round(ev_cost + est_transport, 2) > request.max_budget:
            continue
        sc = _base_score(nodes[idx], anchor_mode) - (0.03 * t_min if anchor_mode else 0.10 * dist_km)
        beam.append((sc, ev_cost, [dist_km], [(idx, a_start, a_end)]))

    beam.sort(key=lambda b: (-b[0], b[1], b[3][0][0]))
    beam = beam[:40]
    single_slots = [(*chain[0], False) for _, _, _, chain in beam]
    best_chain = beam[0] if beam else (0.0, 0.0, [], [])

    for _step in range(2, 6):
        next_beam: list[tuple[float, float, list[float], list[tuple[int, datetime, datetime]]]] = []
        for cur_score, cur_cost, leg_dists, chain in beam:
            last_idx, _, last_end = chain[-1]
            last_pos = (nodes[last_idx]["event"].lat, nodes[last_idx]["event"].lng)
            used_cats = {nodes[i]["event"].category for i, _, _ in chain}
            for nxt_idx in anchor_indices:
                if nxt_idx <= last_idx:
                    continue
                nxt = nodes[nxt_idx]
                new_cost = round(cur_cost + (nxt["price"] or 0.0), 2)
                slot = _schedule_slot(last_pos, last_end, nxt, is_first=False)
                if slot is None:
                    continue
                a_start, a_end, t_min, dist_km = slot
                new_dists = [*leg_dists, dist_km]
                est_transport = _estimate_chain_transport_cost(
                    transport_mode, new_dists, (nxt["event"].lat, nxt["event"].lng),
                    origin, request.age, request.has_transit_pass, request.transit_discount_pct,
                )
                if request.max_budget is not None and round(new_cost + est_transport, 2) > request.max_budget:
                    continue
                gap_min = max(0, int((a_start - last_end).total_seconds() // 60) - t_min)
                div_bonus = 0.45 if nxt["event"].category not in used_cats else 0.0
                if anchor_mode:
                    step_score = _base_score(nxt, True) + div_bonus - 0.03 * t_min
                else:
                    smooth = 0.7 if 15 <= gap_min <= 55 else (-0.015 * max(0, gap_min - 75))
                    step_score = _base_score(nxt, False) + div_bonus + smooth - 0.10 * dist_km
                next_beam.append((cur_score + step_score, new_cost, new_dists, [*chain, (nxt_idx, a_start, a_end)]))
        if not next_beam:
            break
        next_beam.sort(key=lambda b: (-b[0], b[1], [c[0] for c in b[3]]))
        beam = next_beam[:40]
        if beam[0][0] > best_chain[0]:
            best_chain = beam[0]

    # Phase 2: Smart Filler insertion into large gaps (>= 120 min) around anchors
    chosen_slots: list[tuple[int, datetime, datetime, bool]] = [
        (idx, s, e, False) for idx, s, e in best_chain[3]
    ]
    cur_cost = best_chain[1]
    cur_dists = list(best_chain[2])
    used_idxs = {idx for idx, _, _, _ in chosen_slots}

    if anchor_mode and chosen_slots and len(chosen_slots) < 5:
        windows: list[tuple[int, tuple[float, float], datetime, tuple[float, float], datetime]] = []
        # Gap before first anchor
        first_idx, first_start, _ = chosen_slots[0][0], chosen_slots[0][1], chosen_slots[0][2]
        if (first_start - lower) >= timedelta(minutes=120):
            first_ev = nodes[first_idx]["event"]
            windows.append((0, origin, lower, (first_ev.lat, first_ev.lng), first_start))
        # Gaps between anchors
        for pos_i in range(len(chosen_slots) - 1):
            l_idx, _, l_end, _ = chosen_slots[pos_i]
            r_idx, r_start, _, _ = chosen_slots[pos_i + 1]
            if (r_start - l_end) >= timedelta(minutes=120):
                l_ev, r_ev = nodes[l_idx]["event"], nodes[r_idx]["event"]
                windows.append((pos_i + 1, (l_ev.lat, l_ev.lng), l_end, (r_ev.lat, r_ev.lng), r_start))
        # Gap after last anchor
        last_idx, _, last_end, _ = chosen_slots[-1]
        if (upper - last_end) >= timedelta(minutes=120):
            last_ev = nodes[last_idx]["event"]
            windows.append((len(chosen_slots), (last_ev.lat, last_ev.lng), last_end, origin, upper))

        inserts: list[tuple[int, tuple[int, datetime, datetime, bool]]] = []
        for insert_at, w_pos, w_start, next_pos, w_end in windows:
            if len(chosen_slots) + len(inserts) >= 5:
                break
            best_filler: tuple[float, int, datetime, datetime] | None = None
            for idx, node in enumerate(nodes):
                if idx in used_idxs:
                    continue
                price = node["price"]
                slot = _schedule_slot(w_pos, w_start, node, is_first=(insert_at == 0), hard_limit=w_end)
                if slot is None:
                    continue
                f_start, f_end, t_in, d_in = slot
                last_chosen_ev = nodes[chosen_slots[-1][0]]["event"]
                est_transport = _estimate_chain_transport_cost(
                    transport_mode, [*cur_dists, d_in],
                    (last_chosen_ev.lat, last_chosen_ev.lng),
                    origin, request.age, request.has_transit_pass, request.transit_discount_pct,
                )
                if request.max_budget is not None and round(cur_cost + (price or 0.0) + est_transport, 2) > request.max_budget:
                    continue
                t_out, d_out = estimate_transit_fast(
                    node["event"].lat, node["event"].lng, *next_pos,
                    senior_mode=senior, avoid_transfers=request.avoid_transfers, transport_mode=transport_mode,
                )
                if f_end + timedelta(minutes=t_out) > w_end:
                    continue
                if transport_mode == "walk" and (d_in + d_out) > 4.0:
                    continue
                detour_km = d_in + d_out
                f_score = 4.0 - 0.35 * detour_km + (1.0 if (not weather.will_rain or node["event"].is_indoor is True) else -1.5)
                if best_filler is None or f_score > best_filler[0]:
                    best_filler = (f_score, idx, f_start, f_end)
            if best_filler is not None:
                _, f_idx, f_s, f_e = best_filler
                used_idxs.add(f_idx)
                cur_cost = round(cur_cost + (nodes[f_idx]["price"] or 0.0), 2)
                inserts.append((insert_at, (f_idx, f_s, f_e, True)))

        for offset, (ins_pos, item_tuple) in enumerate(inserts):
            chosen_slots.insert(ins_pos + offset, item_tuple)

    # Materialize final itinerary with full ZTM/OSRM segment geometries
    items: list[PlanItem] = []
    position = origin
    available = lower
    known_cost = 0.0
    has_unknown_prices = False
    total_leg_km = 0.0
    return_leg: ReturnLeg | None = None
    return_routes: dict[tuple[float, float], TransitLeg] = {}

    async def route_home(destination: tuple[float, float]) -> TransitLeg:
        if destination not in return_routes:
            return_routes[destination] = await build_transit_leg(
                *destination, *origin, senior_mode=senior, transport_mode=transport_mode,
                avoid_transfers=request.avoid_transfers, route_date=day,
            )
        return return_routes[destination]

    chosen_ids = {idx for idx, *_ in chosen_slots}
    alternatives = [slot for slot in single_slots if slot[0] not in chosen_ids]
    for index, (idx, slot_start, slot_end, is_filler) in enumerate(chosen_slots + alternatives):
        if index >= len(chosen_slots) and items:
            break
        event = nodes[idx]["event"]
        price = catalog.known_price(event)
        destination = event.lat, event.lng
        leg = await build_transit_leg(
            *position, *destination,
            senior_mode=senior,
            transport_mode=transport_mode,
            avoid_transfers=request.avoid_transfers,
            route_date=day,
        )
        if max_leg_minutes is not None and leg.duration_min > max_leg_minutes:
            continue
        if transport_mode == "transit" and request.avoid_transfers and leg.mode != "walk" and leg.distance_km > 5.5:
            continue

        is_first_item = len(items) == 0
        depart_floor = (lower - timedelta(minutes=25)) if is_first_item else available
        arrival = depart_floor + timedelta(minutes=leg.duration_min)

        actual_start = slot_start
        actual_end = slot_end
        if arrival > actual_start:
            if _is_flexible_entry(event):
                actual_start = arrival
                dur = max(30, event.estimated_duration_min or 90)
                actual_end = db.event_datetime(event.end_time) if event.end_time else min(upper, actual_start + timedelta(minutes=dur))
                if (actual_end - actual_start) < timedelta(minutes=45):
                    continue
            else:
                continue

        home = await route_home(destination)
        if nodes[idx]["flexible"] and event.end_time is None:
            actual_end = min(actual_end, upper - timedelta(minutes=home.duration_min))
            if actual_end - actual_start < timedelta(minutes=min(45, nodes[idx]["duration_min"])):
                continue
        candidate_return = schedule_return_leg(home, actual_end, upper)
        if candidate_return is None:
            continue

        if is_first_item:
            ideal_depart = max(lower - timedelta(minutes=25), actual_start - timedelta(minutes=leg.duration_min))
            leg.departure_time = ideal_depart.strftime("%H:%M")
            break_min = 0
        else:
            leg.departure_time = available.strftime("%H:%M")
            break_min = max(0, int((actual_start - arrival).total_seconds() // 60))

        event_with_dist = event.model_copy(
            update={"distance_km": round(haversine_km(*origin, event.lat, event.lng), 2)}
        )
        reason = (
            "Propozycja po drodze w wolnym oknie"
            if is_filler
            else ("Pasuje do Twoich zainteresowań" if anchor_mode else None)
        )
        items.append(PlanItem(
            order=len(items) + 1,
            scheduled_start=actual_start.strftime("%H:%M"),
            scheduled_end_est=actual_end.strftime("%H:%M"),
            event=event_with_dist,
            transit_from_prev=leg,
            break_before_min=break_min,
            is_filler=is_filler,
            match_reason=reason,
        ))
        known_cost = round(known_cost + (price or 0), 2)
        has_unknown_prices |= price is None
        total_leg_km += leg.distance_km
        return_leg = candidate_return
        position, available = destination, actual_end
        if event in candidates:
            candidates.remove(event)

    if not items and not only_events and (requested_place or not anchor_mode):
        place_visit = await schedule_place(
            place_query if requested_place else None, request, modifiers,
            excluded_event_ids, origin, lower, upper, transport_mode, max_leg_minutes,
            preferences,
        )
        if place_visit:
            place_item, candidate_return_leg = place_visit
            place_price = catalog.known_price(place_item.event)
            place_transport_cost = _estimate_transport_cost(
                transport_mode, [place_item], origin, request.age, request.has_transit_pass, request.transit_discount_pct,
            )
            if request.max_budget is None or round((place_price or 0) + place_transport_cost, 2) <= request.max_budget:
                items.append(place_item)
                return_leg = candidate_return_leg
                known_cost = place_price or 0
                has_unknown_prices = place_price is None
                if place_item.transit_from_prev:
                    total_leg_km = place_item.transit_from_prev.distance_km

    # C4 Rain Plan B attachment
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
        is_last = idx == len(items) - 1
        backup_options: list[tuple[float, Event, datetime]] = []
        for backup in candidates:
            if backup.is_indoor is not True:
                continue
            dist_from_item = haversine_km(item.event.lat, item.event.lng, backup.lat, backup.lng)
            if dist_from_item > 5.0:
                continue
            b_start = db.event_datetime(backup.start_time)
            b_end = _backup_end(backup, upper)
            if b_start < slot_lower or b_end <= b_start or b_end > slot_upper:
                continue
            backup_price = catalog.known_price(backup)
            if request.max_budget is not None and (
                backup_price is None
                or round(known_cost - (current_price or 0) + backup_price, 2) > request.max_budget
            ):
                continue
            backup_options.append((dist_from_item, backup, b_end))
        for _, backup, b_end in sorted(backup_options, key=lambda option: option[0]):
            if is_last:
                home = await route_home((backup.lat, backup.lng))
                item.backup_return_leg = schedule_return_leg(home, b_end, upper)
                if item.backup_return_leg is None:
                    continue
            item.backup_indoor_event = backup.model_copy(
                update={"distance_km": round(haversine_km(*origin, backup.lat, backup.lng), 2)}
            )
            candidates.remove(backup)
            break

    if return_leg:
        total_leg_km += return_leg.distance_km
    advisory, suggested = _compute_advisory(
        transport_mode, weather, senior, request.accessibility_needed, total_leg_km,
    )
    transport_cost = _estimate_transport_cost(
        transport_mode, items, origin, request.age, request.has_transit_pass, request.transit_discount_pct,
    )
    known_total = round(known_cost + transport_cost, 2)
    total = None if has_unknown_prices else known_total
    summary = build_voice_summary(
        items, weather, total, has_unknown_prices, request.user_mode, known_total,
        return_leg, transport_cost_pln=transport_cost,
    )
    if (
        not items
        and nodes
        and request.max_budget is not None
        and transport_mode in ("transit", "car")
        and not request.has_transit_pass
        and not (request.age is not None and request.age >= 70)
        and request.transit_discount_pct < 100
    ):
        advisory = (
            "Koszt dojazdu przekracza ustawiony budżet. "
            "Wybierz tryb pieszy lub rowerowy albo zaznacz posiadanie biletu w profilu."
        )
        suggested = "walk"
        summary = advisory
    elif requested_place and not items:
        summary = "Nie znalazłem stałego miejsca pasującego do prośby i ustawionych ograniczeń."
    elif not items and preferences.has_preferences:
        summary = "Nie znalazłem propozycji pasujących do Twoich preferencji i pozostałych ograniczeń."
    elif not items and modifiers.max_distance_km is not None:
        travel_limit = f" i z dojazdem do {max_leg_minutes} minut" if max_leg_minutes else ""
        summary = (
            f"Nie znalazłem propozycji w promieniu {modifiers.max_distance_km:g} km"
            f"{travel_limit} dla tych godzin i filtrów."
        )
    rain_plan: DayPlanResponse | None = None
    rain_plan_unavailable_reason: RainPlanUnavailableReason | None = None
    if include_rain_plan and items:
        if request.indoor_only or all(item.event.is_indoor is True for item in items):
            rain_plan_unavailable_reason = "already_indoor"
        else:
            candidate_rain_plan = await build_plan(
                f"{plan_id}:rain",
                request.model_copy(update={"indoor_only": True}),
                modifiers,
                excluded_event_ids,
                include_rain_plan=False,
                preloaded_weather=weather,
                preloaded_origin=(origin_name, origin),
            )
            if candidate_rain_plan.items:
                rain_plan = candidate_rain_plan
            else:
                rain_plan_unavailable_reason = "no_indoor_alternatives"

    return DayPlanResponse(
        plan_id=plan_id,
        origin_district=origin_name,
        origin_lat=origin[0],
        origin_lng=origin[1],
        date=day,
        start_time=request.start_time,
        end_time=request.end_time,
        transport_mode=transport_mode,
        transport_cost_pln=transport_cost,
        transport_advisory=advisory,
        suggested_mode=suggested,
        max_budget=request.max_budget,
        total_cost_pln=total,
        known_cost_sum_pln=known_total,
        has_unknown_prices=has_unknown_prices,
        weather=weather,
        items=items,
        return_leg=return_leg,
        rain_plan=rain_plan,
        rain_plan_unavailable_reason=rain_plan_unavailable_reason,
        voice_summary=summary,
    )
