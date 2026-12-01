from fastapi import APIRouter, HTTPException

from app import db
from app.schemas import Event, EventSearchRequest, EventSearchResponse
from app.services import event_catalog as catalog
from app.services.voice_formatter import build_events_voice_summary

router = APIRouter(prefix="/api/events", tags=["events"])


@router.post("/search", response_model=EventSearchResponse)
def search_events(request: EventSearchRequest) -> EventSearchResponse:
    catalog.validate_nonnegative(request.max_budget, "Budżet")
    lower, upper = catalog.local_window(request.date, request.start_time, request.end_time)
    candidates = catalog.matching_events(request, lower, upper)
    ranked = [(catalog.relevance(event, request.query), event) for event in candidates]
    if request.query and request.query.strip():
        ranked = [(score, event) for score, event in ranked if score]
    ranked.sort(key=lambda pair: (-pair[0], db.event_datetime(pair[1].start_time).timestamp(), pair[1].id))
    events = [event for _, event in ranked[:request.limit]]
    return EventSearchResponse(
        events=events,
        origin_district=request.district,
        voice_summary=build_events_voice_summary(events, request.user_mode),
    )


@router.get("/{event_id}", response_model=Event)
def get_event(event_id: str) -> Event:
    event = db.get_event(event_id)
    if event is None:
        raise HTTPException(404, "Nie znaleziono wydarzenia.")
    return event
