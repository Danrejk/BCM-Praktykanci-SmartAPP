from uuid import uuid4

from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from app import db
from app.schemas import DayPlanResponse, PlanGenerateRequest, PlanModifiers, PlanModifyRequest
from app.services.event_catalog import local_window
from app.services.external.intent_service import parse_modify_instruction
from app.services.place_itinerary import events_only_intent, place_intent, places_only_intent
from app.services.planner import build_plan

router = APIRouter(prefix="/api/plan", tags=["plan"])
REQUEST_FILTERS = {
    "start_time",
    "end_time",
    "max_budget",
    "indoor_only",
    "avoid_transfers",
    "accessibility_needed",
    "transport_mode",
}


@router.post("", response_model=DayPlanResponse)
async def generate_plan(request: PlanGenerateRequest) -> DayPlanResponse:
    lower, _ = local_window(request.date, request.start_time, request.end_time)
    active_request = request.model_copy(update={"date": lower.date().isoformat()})
    plan_id = uuid4().hex
    response = await build_plan(plan_id, active_request, PlanModifiers(), [])
    await run_in_threadpool(db.insert_plan, db.PlanState(
        original_request=request, request=active_request, response=response,
    ))
    return response


@router.post("/modify", response_model=DayPlanResponse)
async def modify_plan(request: PlanModifyRequest) -> DayPlanResponse:
    state = await run_in_threadpool(db.get_plan, request.plan_id)
    if state is None:
        raise HTTPException(404, "Nie znaleziono planu.")

    asks_for_place = bool(place_intent(request.instruction)) or places_only_intent(request.instruction)
    asks_for_events = events_only_intent(request.instruction)
    if asks_for_place:
        parsed = PlanModifiers(place_query=request.instruction)
    elif not asks_for_events:
        parsed = await parse_modify_instruction(request.instruction) if request.instruction else PlanModifiers()
    else:
        parsed = PlanModifiers()
    changes = parsed.model_dump(exclude_defaults=True)
    if asks_for_events:
        changes["place_query"] = ""
    explicit = request.model_dump(
        exclude={"plan_id", "preview", "instruction", "exclude_event_ids", "remove_item_order"}, exclude_none=True,
    )
    changes.update(explicit)
    if changes.get("closer") and "max_distance_km" not in changes:
        changes["max_distance_km"] = 2.5
    if changes.get("cheaper") and "max_budget" not in changes and state.response.known_cost_sum_pln > 0:
        cur_sum = state.response.known_cost_sum_pln
        changes["max_budget"] = 0.0 if cur_sum <= 15 else round(cur_sum * 0.5, 2)

    excluded = set(state.excluded_event_ids)
    excluded.update(request.exclude_event_ids)
    if request.remove_item_order is not None:
        item = next((item for item in state.response.items if item.order == request.remove_item_order), None)
        if item is None:
            raise HTTPException(422, "Wybierz istniejący punkt planu.")
        excluded.add(item.event.id)
    if not changes and excluded == set(state.excluded_event_ids):
        return state.response.model_copy(update={
            "voice_summary": "Co mam zmienić w planie, na przykład godzinę zakończenia, budżet lub odległość?",
        })

    filters = {name: value for name, value in changes.items() if name in REQUEST_FILTERS}
    active_request = state.request.model_copy(update=filters)
    modifiers = state.modifiers.model_copy(update=changes)
    response = await build_plan(request.plan_id, active_request, modifiers, sorted(excluded))
    if request.preview:
        if response.items and response.items[0].place_kind:
            item = response.items[0]
            free = " Wstęp jest bezpłatny." if item.event.is_free else " Koszt: brak potwierdzenia."
            summary = (
                f"Propozycja z katalogu miejsc: {item.event.title}, "
                f"proponowana pora {item.scheduled_start}–{item.scheduled_end_est}.{free} "
                "Plan na mapie jeszcze się nie zmienił. Zapytaj, czy dodać to miejsce zamiast dotychczasowych punktów."
            )
            return response.model_copy(update={"voice_summary": summary, "modification_applied": False})
        return response.model_copy(update={"modification_applied": False})
    if asks_for_place and not response.items and state.response.items:
        return state.response.model_copy(update={
            "voice_summary": f"{response.voice_summary} Dotychczasowy plan pozostał bez zmian.",
            "modification_applied": False,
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
