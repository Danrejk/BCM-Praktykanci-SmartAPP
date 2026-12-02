import re
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from app import db
from app.schemas import DayPlanResponse, PlaceAddition, PlanGenerateRequest, PlanModifiers, PlanModifyRequest
from app.services.data.embeddings import EventPreferences
from app.services.event_catalog import local_window, normalized, validate_nonnegative
from app.services.external.intent_service import (
    NEARBY_RADIUS_KM,
    ignores_budget,
    ignores_distance,
    parse_distance_preference,
    parse_modify_instruction,
    parse_plan_rules,
    parse_transport_mode,
)
from app.services.place_itinerary import addition_anchor, events_only_intent, place_addition_intent, place_intent, places_only_intent
from app.services.planner import add_place_to_plan, build_plan, change_plan_transport, reroute_plan

router = APIRouter(prefix="/api/plan", tags=["plan"])
REQUEST_FILTERS = {
    "date",
    "start_time",
    "end_time",
    "max_budget",
    "indoor_only",
    "avoid_transfers",
    "accessibility_needed",
    "transport_mode",
    "has_transit_pass",
    "transit_discount_pct",
    "interests",
}
START_CHANGE = re.compile(
    r"^(?:proszę\s+)?(?:zmie[nń](?:my)?\s+(?:punkt\s+)?start(?:owy)?\s+na\s+"
    r"|(?:start|punkt startowy)\s*:\s*|(?:ruszam|startuj[eę])\s+(?:z|ze|od)\s+)"
    r"(?P<address>.+?)(?:\s*[,.;]?\s+(?:ale\s+)?(?:zachowaj|zostaw|bez zmiany|do tego samego)\b.*)?[.!?]?$",
    re.IGNORECASE,
)
PREFERENCE_CHANGE = re.compile(
    r"\b(?:mam ochote na|interesuje mnie|wole|zamiast tego|zmien temat na)\b"
)
MENTIONS_BUDGET = re.compile(r"\b(?:budzet\w*|zl(?:ot\w*)?|darmow\w*|bezplat\w*)\b")
REPLAN_FILTERS = {
    "date", "start_time", "end_time", "max_budget", "max_distance_km",
    "indoor_only", "accessibility_needed", "cheaper", "closer", "different_plan",
}


async def _apply_place_addition(
    state: db.PlanState, request: PlanModifyRequest, addition: PlaceAddition,
    clear_budget: bool, explicit_budget: bool,
) -> DayPlanResponse:
    active_request = state.request
    if clear_budget or explicit_budget:
        active_request = active_request.model_copy(update={"max_budget": None if clear_budget else request.max_budget})
    validate_nonnegative(active_request.max_budget, "Budżet")
    validate_nonnegative(addition.max_distance_km, "Promień")
    result = await add_place_to_plan(active_request, state.response, addition, state.excluded_event_ids)
    if isinstance(result, str):
        response = state.response.model_copy(update={
            "modification_applied": False,
            "voice_summary": f"{result} Zachowałem dotychczasowe punkty.",
            "max_budget": active_request.max_budget,
        })
        if request.preview:
            return response
        updated = state.model_copy(update={
            "request": active_request, "pending_place_addition": addition,
            "response": state.response.model_copy(update={"max_budget": active_request.max_budget}),
        })
    else:
        response = result
        if (
            not request.preview
            and response.rain_plan is None
            and any(item.event.is_indoor is not True for item in response.items)
        ):
            candidate_rain = await build_plan(
                f"{response.plan_id}:rain",
                active_request.model_copy(update={"indoor_only": True}),
                state.modifiers,
                state.excluded_event_ids,
                include_rain_plan=False,
                preloaded_weather=response.weather,
                preloaded_origin=(response.origin_district, (response.origin_lat, response.origin_lng)),
            )
            if candidate_rain.items:
                response = response.model_copy(update={
                    "rain_plan": candidate_rain,
                    "rain_plan_unavailable_reason": None,
                })
            else:
                response = response.model_copy(update={
                    "rain_plan_unavailable_reason": "no_indoor_alternatives",
                })
        if request.preview:
            previous_ids = {item.event.id for item in state.response.items}
            visit = next(item for item in result.items if item.event.id not in previous_ids)
            return response.model_copy(update={
                "modification_applied": False,
                "voice_summary": f"Pasuje {visit.event.venue_name} od {visit.scheduled_start} do {visit.scheduled_end_est}.",
            })
        updated = state.model_copy(update={
            "request": active_request, "response": response, "pending_place_addition": None,
        })
    if not await run_in_threadpool(db.replace_plan, updated):
        raise HTTPException(409, "Plan został już zmieniony. Odśwież go i spróbuj ponownie.")
    return response


@router.post("", response_model=DayPlanResponse)
async def generate_plan(request: PlanGenerateRequest) -> DayPlanResponse:
    lower, _ = local_window(request.date, request.start_time, request.end_time)
    active_request = request.model_copy(update={"date": lower.date().isoformat()})
    plan_id = uuid4().hex
    modifiers = PlanModifiers()
    if request.distance_preference == "closer":
        modifiers.closer = True
    elif request.distance_preference == "farther":
        modifiers.farther = True
    distance = parse_distance_preference(request.interests or "")
    if distance is not None:
        modifiers.closer, modifiers.max_distance_km = distance
        if modifiers.closer:
            modifiers.farther = False
    response = await build_plan(plan_id, active_request, modifiers, [])
    await run_in_threadpool(db.insert_plan, db.PlanState(
        original_request=request, request=active_request, response=response, modifiers=modifiers,
    ))
    return response


@router.post("/modify", response_model=DayPlanResponse)
async def modify_plan(request: PlanModifyRequest) -> DayPlanResponse:
    state = await run_in_threadpool(db.get_plan, request.plan_id)
    if state is None:
        raise HTTPException(404, "Nie znaleziono planu.")

    if request.target_variant == "B" and request.remove_item_order is not None:
        current_rain = state.response.rain_plan
        if current_rain is None:
            return state.response.model_copy(update={
                "modification_applied": False,
                "voice_summary": "Ten plan nie ma osobnego Planu B pod dachem.",
            })
        item = next((it for it in current_rain.items if it.order == request.remove_item_order), None)
        if item is None:
            raise HTTPException(422, "Wybierz istniejący punkt Planu B.")
        rain_excluded = set(state.excluded_rain_event_ids) | set(request.exclude_event_ids) | {item.event.id}
        new_rain = await build_plan(
            current_rain.plan_id,
            state.request.model_copy(update={"indoor_only": True}),
            state.modifiers,
            sorted(rain_excluded),
            include_rain_plan=False,
            preloaded_weather=state.response.weather,
            preloaded_origin=(state.response.origin_district, (state.response.origin_lat, state.response.origin_lng)),
        )
        if not new_rain.items:
            return state.response.model_copy(update={
                "modification_applied": False,
                "voice_summary": "Nie znalazłem innego wydarzenia pod dachem w tych godzinach. Zostawiam obecny Plan B.",
            })
        response = state.response.model_copy(update={
            "rain_plan": new_rain,
            "rain_plan_unavailable_reason": None,
            "modification_applied": True,
            "voice_summary": new_rain.voice_summary,
        })
        if request.preview:
            return response.model_copy(update={"modification_applied": False})
        updated = state.model_copy(update={
            "response": response,
            "excluded_rain_event_ids": sorted(rain_excluded),
        })
        if not await run_in_threadpool(db.replace_plan, updated):
            raise HTTPException(409, "Plan został już zmieniony. Odśwież go i spróbuj ponownie.")
        return response

    utterance = request.user_utterance or ""
    instruction = request.instruction or ""
    addition_intent = place_addition_intent(utterance) or place_addition_intent(instruction)
    clear_budget = ignores_budget(utterance) or ignores_budget(instruction)
    clear_distance = ignores_distance(utterance) or ignores_distance(instruction)
    explicit_budget = "max_budget" in request.model_fields_set and (
        not utterance or bool(MENTIONS_BUDGET.search(normalized(utterance)))
    )
    parsed_distance = parse_distance_preference(utterance or instruction)
    radius = parsed_distance[1] if parsed_distance is not None else (request.max_distance_km if not utterance else None)
    pending = state.pending_place_addition
    retrying_addition = pending is not None and (
        clear_budget or clear_distance or radius is not None or explicit_budget
    )
    start_change = START_CHANGE.fullmatch((request.instruction or "").strip())
    origin = request.origin_district if request.origin_district is not None else (
        start_change["address"] if start_change else None
    )
    origin_changed = origin is not None and normalized(origin) not in {
        normalized(state.request.origin_district), normalized(state.response.origin_district),
    }
    transport_text = utterance or instruction
    spoken_mode = parse_transport_mode(transport_text)
    mode = spoken_mode or request.transport_mode
    if mode and state.response.items and not (addition_intent or retrying_addition or start_change):
        transport_rules = parse_plan_rules(transport_text)
        route_filters = transport_rules.model_dump(exclude_defaults=True)
        if not spoken_mode:
            route_filters.update(request.model_dump(exclude_defaults=True, exclude_none=True))
        other_filters = any(
            name in REPLAN_FILTERS and value != getattr(state.request, name, getattr(state.modifiers, name, None))
            for name, value in route_filters.items()
        )
        if not (other_filters or origin_changed or request.remove_item_order is not None or request.exclude_event_ids):
            route_updates: dict[str, object] = {"transport_mode": mode}
            if request.avoid_transfers is not None:
                route_updates["avoid_transfers"] = request.avoid_transfers
            elif transport_rules.avoid_transfers is not None:
                route_updates["avoid_transfers"] = transport_rules.avoid_transfers
            active_request = state.request.model_copy(update=route_updates)
            response = await change_plan_transport(active_request, state.response, mode, preview=request.preview)
            if isinstance(response, str):
                return state.response.model_copy(update={
                    "modification_applied": False,
                    "voice_summary": f"{response} Zachowałem dotychczasową trasę i punkty.",
                })
            if not request.preview and not await run_in_threadpool(db.replace_plan, state.model_copy(update={
                "request": active_request, "response": response,
            })):
                raise HTTPException(409, "Plan został już zmieniony. Odśwież go i spróbuj ponownie.")
            return response

    if origin is not None and not (addition_intent or retrying_addition):
        active_request = state.request.model_copy(update={
            "origin_district": origin, "origin_lat": None, "origin_lng": None,
        })
        plan = state.response
        if request.start_time is not None:
            active_request = active_request.model_copy(update={"start_time": request.start_time})
            plan = plan.model_copy(update={"start_time": request.start_time})
        response = await reroute_plan(active_request, plan)
        if request.preview:
            return response.model_copy(update={"modification_applied": False})
        updated = state.model_copy(update={"request": active_request, "response": response})
        if not await run_in_threadpool(db.replace_plan, updated):
            raise HTTPException(409, "Plan został już zmieniony. Odśwież go i spróbuj ponownie.")
        return response

    if addition_intent or retrying_addition:
        if addition_intent:
            kind, reference = addition_intent
            anchor = addition_anchor(state.response.items, reference)
            if anchor is None:
                return state.response.model_copy(update={
                    "modification_applied": False,
                    "voice_summary": "Wskaż punkt planu, po którym mam dodać wizytę.",
                })
            following = next((item for item in state.response.items if item.order == anchor.order + 1), None)
            if following and following.place_kind == kind:
                return state.response.model_copy(update={
                    "modification_applied": False,
                    "voice_summary": f"Po punkcie {anchor.event.venue_name} masz już zaplanowaną wizytę: {following.event.venue_name}.",
                })
            pending = PlaceAddition(kind=kind, after_event_id=anchor.event.id)
        if pending is not None:
            if clear_distance or radius is not None:
                pending = pending.model_copy(update={"max_distance_km": None if clear_distance else radius})
            return await _apply_place_addition(state, request, pending, clear_budget, explicit_budget)

    asks_for_place = bool(place_intent(request.instruction)) or places_only_intent(request.instruction)
    asks_for_events = events_only_intent(request.instruction)
    if asks_for_place:
        parsed = PlanModifiers(place_query=request.instruction)
    elif not asks_for_events:
        parsed = await parse_modify_instruction(request.instruction) if request.instruction else PlanModifiers()
    else:
        parsed = PlanModifiers()
    changes = parsed.model_dump(exclude_defaults=True)
    if asks_for_place:
        changes["place_query"] = request.instruction
        changes["include_categories"] = []
        changes["interests"] = request.instruction
    elif asks_for_events:
        changes["place_query"] = ""
        if place_intent(state.request.interests) or places_only_intent(state.request.interests):
            changes["interests"] = None
    elif request.instruction:
        preferences = EventPreferences.parse(request.instruction)
        if preferences.has_known_topic or (
            preferences.alternatives and PREFERENCE_CHANGE.search(normalized(request.instruction))
        ):
            changes["interests"] = request.instruction
            changes["include_categories"] = []
            changes["exclude_categories"] = []
            changes["place_query"] = None
        elif preferences.excluded_terms:
            changes["interests"] = ", ".join(filter(None, (state.request.interests, request.instruction)))
            changes["exclude_categories"] = []
    if parsed.max_distance_km is not None:
        changes["closer"] = parsed.closer
    explicit = request.model_dump(
        exclude={"plan_id", "preview", "instruction", "user_utterance", "exclude_event_ids", "remove_item_order", "target_variant"}, exclude_none=True,
    )
    if "different_plan" not in request.model_fields_set:
        explicit.pop("different_plan", None)
    changes.update(explicit)
    if clear_budget:
        changes["max_budget"] = None
    date_changed = "date" in changes and changes["date"] != state.request.date
    different_plan = changes.pop("different_plan", False)
    if changes.get("closer") and "max_distance_km" not in changes:
        changes["max_distance_km"] = NEARBY_RADIUS_KM
    if request.max_distance_km is not None and "closer" not in explicit:
        changes["closer"] = request.max_distance_km <= NEARBY_RADIUS_KM
    if changes.get("cheaper") and "max_budget" not in changes and state.response.known_cost_sum_pln > 0:
        cur_sum = state.response.known_cost_sum_pln
        changes["max_budget"] = 0.0 if cur_sum <= 15 else round(cur_sum * 0.5, 2)

    current_ids = {item.event.id for item in state.response.items}
    requested_exclusions = set(request.exclude_event_ids)
    # Older clients implement "Inny plan" by sending their accumulated history.
    legacy_different_plan = (
        request.remove_item_order is None
        and bool(current_ids)
        and current_ids <= requested_exclusions
        and "different_plan" not in request.model_fields_set
    )
    different_plan = different_plan or legacy_different_plan
    if date_changed:
        excluded = set() if legacy_different_plan else requested_exclusions.copy()
    else:
        excluded = set(state.excluded_event_ids) | requested_exclusions
    if different_plan and not date_changed:
        excluded.update(current_ids)
    if request.remove_item_order is not None:
        item = next((item for item in state.response.items if item.order == request.remove_item_order), None)
        if item is None:
            raise HTTPException(422, "Wybierz istniejący punkt planu.")
        excluded.add(item.event.id)
    if not different_plan and not changes and excluded == set(state.excluded_event_ids):
        return state.response.model_copy(update={
            "modification_applied": False,
            "voice_summary": "Co mam zmienić w planie, na przykład godzinę zakończenia, budżet lub odległość?",
        })

    filters = {name: value for name, value in changes.items() if name in REQUEST_FILTERS}
    active_request = state.request.model_copy(update=filters)
    if clear_budget and changes.keys() == {"max_budget"} and not different_plan and excluded == set(state.excluded_event_ids):
        response = state.response.model_copy(update={
            "max_budget": None, "modification_applied": not request.preview,
            "voice_summary": "Zdjąłem limit budżetu." if not request.preview else "Możesz zdjąć limit budżetu.",
        })
        if not request.preview and not await run_in_threadpool(db.replace_plan, state.model_copy(update={
            "request": active_request, "response": response,
        })):
            raise HTTPException(409, "Plan został już zmieniony. Odśwież go i spróbuj ponownie.")
        return response
    modifiers = state.modifiers.model_copy(update=changes)
    keep_existing_rain = (
        request.target_variant == "A"
        and request.remove_item_order is not None
        and not different_plan
        and not changes
    )
    response = await build_plan(
        request.plan_id,
        active_request,
        modifiers,
        sorted(excluded),
        include_rain_plan=not keep_existing_rain,
    )
    if keep_existing_rain and response.items:
        if active_request.indoor_only or all(it.event.is_indoor is True for it in response.items):
            response = response.model_copy(update={
                "rain_plan": None,
                "rain_plan_unavailable_reason": "already_indoor",
            })
        elif state.response.rain_plan is not None:
            response = response.model_copy(update={
                "rain_plan": state.response.rain_plan,
                "rain_plan_unavailable_reason": None,
            })
        else:
            fallback_rain = await build_plan(
                f"{request.plan_id}:rain",
                active_request.model_copy(update={"indoor_only": True}),
                modifiers,
                sorted(excluded),
                include_rain_plan=False,
                preloaded_weather=response.weather,
                preloaded_origin=(response.origin_district, (response.origin_lat, response.origin_lng)),
            )
            response = response.model_copy(update={
                "rain_plan": fallback_rain if fallback_rain.items else None,
                "rain_plan_unavailable_reason": None if fallback_rain.items else "no_indoor_alternatives",
            })
    if request.preview:
        item = response.items[0] if response.items else None
        summary = response.voice_summary
        if item and item.place_kind:
            cost = "Opcja bezpłatna." if item.event.is_free else "Koszt niepotwierdzony."
            summary = (
                f"Propozycja: {item.event.title}. Proponowana pora "
                f"{item.scheduled_start}–{item.scheduled_end_est}. {cost} "
                "Godziny dostępu sprawdź przed wyjściem. Zapytaj, czy zapisać tę propozycję w planie."
            )
        return response.model_copy(update={"modification_applied": False, "voice_summary": summary})
    if date_changed:
        if not response.items:
            return state.response.model_copy(update={
                "modification_applied": False,
                "voice_summary": (
                    f"Na {response.date} nie ma propozycji w tych godzinach i z tymi filtrami. "
                    "Zostawiam obecny plan."
                ),
            })
        response = response.model_copy(update={
            "voice_summary": f"Plan na {response.date}. {response.voice_summary}",
        })
    elif different_plan and not response.items:
        # Cycle back to previous suggestions, keeping the visible plan excluded.
        retry_excluded = current_ids | (set() if legacy_different_plan else requested_exclusions)
        if retry_excluded != excluded:
            response = await build_plan(
                request.plan_id, active_request, modifiers, sorted(retry_excluded),
            )
            excluded = retry_excluded
        if not response.items:
            return state.response.model_copy(update={
                "modification_applied": False,
                "voice_summary": (
                    "Nie ma innych propozycji w tych godzinach i z tymi filtrami. "
                    "Zostawiam obecny plan."
                ),
            })
    if not response.items and (state.response.items or asks_for_place or asks_for_events or "max_distance_km" in changes):
        return state.response.model_copy(update={
            "modification_applied": False,
            "voice_summary": f"{response.voice_summary} Zostawiam obecny plan.",
        })
    updated = state.model_copy(update={
        "request": active_request, "response": response, "modifiers": modifiers,
        "excluded_event_ids": sorted(excluded),
        "pending_place_addition": pending if pending and any(
            item.event.id == pending.after_event_id for item in response.items
        ) else None,
    })
    if not await run_in_threadpool(db.replace_plan, updated):
        raise HTTPException(409, "Plan został już zmieniony. Odśwież go i spróbuj ponownie.")
    return response


@router.get("/{plan_id}", response_model=DayPlanResponse)
def get_plan(plan_id: str) -> DayPlanResponse:
    state = db.get_plan(plan_id)
    if state is None:
        raise HTTPException(404, "Nie znaleziono planu.")
    return db.refresh_plan_images(state.response.model_copy(update={"max_budget": state.request.max_budget}))
