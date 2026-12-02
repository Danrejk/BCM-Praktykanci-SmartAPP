import re
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from app import db
from app.schemas import DayPlanResponse, PlanGenerateRequest, PlanModifiers, PlanModifyRequest
from app.services.data.embeddings import EventPreferences
from app.services.event_catalog import local_window, normalized
from app.services.external.intent_service import (
    NEARBY_RADIUS_KM,
    parse_distance_preference,
    parse_modify_instruction,
)
from app.services.place_itinerary import events_only_intent, place_intent, places_only_intent
from app.services.planner import build_plan, reroute_plan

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

    start_change = START_CHANGE.fullmatch((request.instruction or "").strip())
    origin = request.origin_district if request.origin_district is not None else (
        start_change["address"] if start_change else None
    )
    if origin is not None:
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
        exclude={"plan_id", "preview", "instruction", "exclude_event_ids", "remove_item_order"}, exclude_none=True,
    )
    if "different_plan" not in request.model_fields_set:
        explicit.pop("different_plan", None)
    changes.update(explicit)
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
    modifiers = state.modifiers.model_copy(update=changes)
    response = await build_plan(request.plan_id, active_request, modifiers, sorted(excluded))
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
    })
    if not await run_in_threadpool(db.replace_plan, updated):
        raise HTTPException(409, "Plan został już zmieniony. Odśwież go i spróbuj ponownie.")
    return response


@router.get("/{plan_id}", response_model=DayPlanResponse)
def get_plan(plan_id: str) -> DayPlanResponse:
    state = db.get_plan(plan_id)
    if state is None:
        raise HTTPException(404, "Nie znaleziono planu.")
    return db.refresh_plan_images(state.response)
