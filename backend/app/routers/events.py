from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import db
from app.config import get_settings
from app.schemas import Event, EventSearchRequest, EventSearchResponse
from app.services import event_catalog as catalog
from app.services.data.embeddings import EventPreferences
from app.services.data.ingest import WEB_SOURCE_NAMES
from app.services.data.sources.allevents import SOURCE
from app.services.voice_formatter import build_events_voice_summary

router = APIRouter(prefix="/api/events", tags=["events"])


class EventSourceStatus(BaseModel):
    source_name: str
    auto_refresh: bool
    status: Literal["fresh", "stale", "unavailable"]
    last_success_at: datetime | None
    last_failure_at: datetime | None
    expires_at: datetime | None


@router.get("/sources", response_model=list[EventSourceStatus])
def event_sources() -> list[EventSourceStatus]:
    """List visible catalog sources and the status of the AllEvents feed."""
    settings = get_settings()
    success, failure, expires = db.event_refresh_times(SOURCE)
    status = "unavailable"
    if expires is not None and expires > datetime.now(UTC).timestamp():
        status = "stale" if failure is not None and (success is None or failure > success) else "fresh"
    allevents = EventSourceStatus(
        source_name=SOURCE,
        auto_refresh=settings.ae_auto_refresh and bool(settings.ae_api_key.get_secret_value()),
        status=status,
        last_success_at=datetime.fromtimestamp(success, UTC) if success is not None else None,
        last_failure_at=datetime.fromtimestamp(failure, UTC) if failure is not None else None,
        expires_at=datetime.fromtimestamp(expires, UTC) if expires is not None else None,
    )
    sources = [allevents]
    visible_sources = set(db.list_event_sources())
    web_sources = set(WEB_SOURCE_NAMES.values())
    for source in sorted((visible_sources | web_sources) - {SOURCE}, key=str.casefold):
        success, failure, _ = db.event_refresh_times(source)
        failed = failure is not None and (success is None or failure > success)
        status = ("stale" if failed else "fresh") if source in visible_sources else "unavailable"
        sources.append(EventSourceStatus(
            source_name=source,
            auto_refresh=settings.events_auto_refresh and source in web_sources,
            status=status,
            last_success_at=datetime.fromtimestamp(success, UTC) if success is not None else None,
            last_failure_at=datetime.fromtimestamp(failure, UTC) if failure is not None else None,
            expires_at=None,
        ))
    return sources


@router.post("/search", response_model=EventSearchResponse)
def search_events(request: EventSearchRequest) -> EventSearchResponse:
    catalog.validate_nonnegative(request.max_budget, "Budżet")
    lower, upper = catalog.local_window(request.date, request.start_time, request.end_time)
    candidates = catalog.matching_events(request, lower, upper)
    preferences = EventPreferences.parse(
        request.query, include_categories=(request.category,) if request.category else (),
    )
    ranked = [(score, event) for event in candidates if (score := preferences.score(event)) is not None]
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
