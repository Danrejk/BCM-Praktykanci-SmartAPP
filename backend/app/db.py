"""SQLite persistence for normalized events and active itinerary snapshots."""

import sqlite3
from collections.abc import Iterable
from contextlib import closing
from datetime import datetime
from time import time
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field

from app.config import BACKEND_DIR
from app.schemas import DayPlanResponse, Event, ExhibitionEdit, PlaceAddition, PlanGenerateRequest, PlanModifiers

DB_PATH = BACKEND_DIR / "gdansk.db"
WARSAW = ZoneInfo("Europe/Warsaw")


class PlanState(BaseModel):
    original_request: PlanGenerateRequest
    request: PlanGenerateRequest
    response: DayPlanResponse
    modifiers: PlanModifiers = Field(default_factory=PlanModifiers)
    excluded_event_ids: list[str] = Field(default_factory=list)
    pending_place_addition: PlaceAddition | None = None
    pending_exhibition_edit: ExhibitionEdit | None = None
    excluded_rain_event_ids: list[str] = Field(default_factory=list)
    revision: int = 0


def _connect() -> sqlite3.Connection:
    return sqlite3.connect(DB_PATH, timeout=5)


def init_db() -> None:
    with closing(_connect()) as conn, conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS events (
                id TEXT PRIMARY KEY,
                event_date TEXT NOT NULL,
                payload TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS events_by_date ON events (event_date);
            CREATE TABLE IF NOT EXISTS event_snapshots (
                source TEXT PRIMARY KEY,
                expires_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS snapshot_events (
                id TEXT PRIMARY KEY,
                source TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS snapshot_events_by_source ON snapshot_events (source);
            CREATE TABLE IF NOT EXISTS event_refresh_status (
                source TEXT PRIMARY KEY,
                last_success_at REAL,
                last_failure_at REAL
            );
            CREATE TABLE IF NOT EXISTS plans (
                id TEXT PRIMARY KEY,
                revision INTEGER NOT NULL,
                payload TEXT NOT NULL
            );
        """)


def event_datetime(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    if "T" not in value and " " not in value:
        raise ValueError("An event timestamp must include a time")
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=WARSAW)
    return parsed.astimezone(WARSAW)


def upsert_events(events: Iterable[Event]) -> None:
    """Store an import atomically, accepting local and offset-aware timestamps."""
    with closing(_connect()) as conn, conn:
        _upsert_events(conn, events)


def _upsert_events(conn: sqlite3.Connection, events: Iterable[Event]) -> None:
    rows = []
    for event in events:
        start = event_datetime(event.start_time)
        end = event_datetime(event.end_time) if event.end_time else None
        if end is not None and end.timestamp() <= start.timestamp():
            raise ValueError(f"Event {event.id} must end after it starts")
        normalized = event.model_copy(update={
            "start_time": start.isoformat(),
            "end_time": end.isoformat() if end is not None else None,
        })
        rows.append((event.id, start.date().isoformat(), normalized.model_dump_json()))
    conn.executemany("""
        INSERT INTO events (id, event_date, payload) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            event_date = excluded.event_date,
            payload = CASE
                WHEN nullif(json_extract(excluded.payload, '$.image_url'), '') IS NULL
                    AND json_extract(events.payload, '$.source_url') = json_extract(excluded.payload, '$.source_url')
                    AND nullif(json_extract(events.payload, '$.image_url'), '') IS NOT NULL
                THEN json_set(excluded.payload, '$.image_url', json_extract(events.payload, '$.image_url'))
                ELSE excluded.payload
            END
    """, rows)


def replace_event_snapshot(
    source: str, events: list[Event], fetched_at: datetime, expires_at: datetime,
) -> None:
    with closing(_connect()) as conn, conn:
        conn.execute("DELETE FROM events WHERE id IN (SELECT id FROM snapshot_events WHERE source = ?)", (source,))
        conn.execute("DELETE FROM snapshot_events WHERE source = ?", (source,))
        _upsert_events(conn, events)
        conn.executemany("INSERT INTO snapshot_events VALUES (?, ?)", [(event.id, source) for event in events])
        conn.execute("""
            INSERT INTO event_snapshots VALUES (?, ?)
            ON CONFLICT(source) DO UPDATE SET expires_at = excluded.expires_at
        """, (source, expires_at.timestamp()))
        conn.execute("""
            INSERT INTO event_refresh_status (source, last_success_at) VALUES (?, ?)
            ON CONFLICT(source) DO UPDATE SET last_success_at = excluded.last_success_at
        """, (source, fetched_at.timestamp()))


def record_event_refresh_failure(source: str) -> None:
    with closing(_connect()) as conn, conn:
        conn.execute("""
            INSERT INTO event_refresh_status (source, last_failure_at) VALUES (?, ?)
            ON CONFLICT(source) DO UPDATE SET last_failure_at = excluded.last_failure_at
        """, (source, time()))


def record_event_refresh_success(source: str) -> None:
    with closing(_connect()) as conn, conn:
        conn.execute("""
            INSERT INTO event_refresh_status (source, last_success_at) VALUES (?, ?)
            ON CONFLICT(source) DO UPDATE SET last_success_at = excluded.last_success_at
        """, (source, time()))


def event_refresh_times(source: str) -> tuple[float | None, float | None, float | None]:
    with closing(_connect()) as conn:
        row = conn.execute("""
            SELECT last_success_at, last_failure_at, expires_at
            FROM (SELECT ? AS source)
            LEFT JOIN event_refresh_status USING (source)
            LEFT JOIN event_snapshots USING (source)
        """, (source,)).fetchone()
    return row


_VISIBLE_EVENT_ROWS = """
    FROM events
    LEFT JOIN snapshot_events ON snapshot_events.id = events.id
    LEFT JOIN event_snapshots ON event_snapshots.source = snapshot_events.source
    WHERE (snapshot_events.id IS NULL OR event_snapshots.expires_at > ?)
"""
_VISIBLE_EVENTS = "SELECT events.payload " + _VISIBLE_EVENT_ROWS


def list_event_sources() -> list[str]:
    with closing(_connect()) as conn:
        rows = conn.execute(
            "SELECT DISTINCT json_extract(events.payload, '$.source_name') AS source_name "
            + _VISIBLE_EVENT_ROWS
            + " AND source_name IS NOT NULL AND source_name <> '' ORDER BY source_name COLLATE NOCASE",
            (time(),),
        ).fetchall()
    return [source for (source,) in rows]


def list_events(event_date: str) -> list[Event]:
    with closing(_connect()) as conn:
        rows = conn.execute(_VISIBLE_EVENTS + " AND events.event_date = ?", (time(), event_date)).fetchall()
    return [Event.model_validate_json(payload) for (payload,) in rows]


def web_events_for_image_backfill(start_date: str, end_date: str) -> list[Event]:
    with closing(_connect()) as conn:
        rows = conn.execute(
            _VISIBLE_EVENTS + " AND snapshot_events.id IS NULL AND event_date BETWEEN ? AND ?",
            (time(), start_date, end_date),
        ).fetchall()
    return [Event.model_validate_json(payload) for (payload,) in rows]


def fill_event_images(events: Iterable[Event]) -> int:
    """Update only image metadata, leaving concurrent changes and deleted rows intact."""
    with closing(_connect()) as conn, conn:
        result = conn.executemany("""
            UPDATE events SET payload = json_set(payload, '$.image_url', ?)
            WHERE id = ? AND json_extract(payload, '$.source_url') = ?
                AND nullif(json_extract(payload, '$.image_url'), '') IS NULL
        """, [(event.image_url, event.id, event.source_url) for event in events if event.image_url])
        return result.rowcount


def refresh_plan_images(plan: DayPlanResponse) -> DayPlanResponse:
    """Attach current catalog photos without changing the saved itinerary."""
    entries = [event for item in plan.items for event in (item.event, item.backup_indoor_event) if event]
    source_urls = sorted({event.source_url for event in entries})
    if not source_urls:
        return plan
    placeholders = ", ".join("?" for _ in source_urls)
    with closing(_connect()) as conn:
        rows = conn.execute("""
            SELECT events.id, json_extract(payload, '$.source_url'), json_extract(payload, '$.image_url')
        """ + _VISIBLE_EVENT_ROWS + f"""
            AND nullif(json_extract(payload, '$.image_url'), '') IS NOT NULL
            AND json_extract(payload, '$.source_url') IN ({placeholders})
            ORDER BY event_date DESC, events.id
        """, (time(), *source_urls)).fetchall()
    by_id = {(event_id, source_url): image for event_id, source_url, image in rows}
    by_url = {source_url: image for _, source_url, image in reversed(rows)}

    def apply_image(event: Event) -> Event:
        image = by_id.get((event.id, event.source_url)) or by_url.get(event.source_url)
        return event.model_copy(update={"image_url": image}) if image and image != event.image_url else event

    refreshed = plan.model_copy(update={"items": [
        item.model_copy(update={
            "event": apply_image(item.event),
            "backup_indoor_event": apply_image(item.backup_indoor_event) if item.backup_indoor_event else None,
        })
        for item in plan.items
    ]})
    if refreshed.rain_plan is not None:
        refreshed = refreshed.model_copy(update={"rain_plan": refresh_plan_images(refreshed.rain_plan)})
    return refreshed


def get_event(event_id: str) -> Event | None:
    with closing(_connect()) as conn:
        row = conn.execute(_VISIBLE_EVENTS + " AND events.id = ?", (time(), event_id)).fetchone()
    return Event.model_validate_json(row[0]) if row else None


def insert_plan(state: PlanState) -> None:
    with closing(_connect()) as conn, conn:
        conn.execute("INSERT INTO plans VALUES (?, ?, ?)", (
            state.response.plan_id, state.revision, state.model_dump_json(),
        ))


def get_plan(plan_id: str) -> PlanState | None:
    with closing(_connect()) as conn:
        row = conn.execute("SELECT payload FROM plans WHERE id = ?", (plan_id,)).fetchone()
    return PlanState.model_validate_json(row[0]) if row else None


def replace_plan(state: PlanState) -> bool:
    """Write only if no concurrent request has modified the same plan."""
    updated = state.model_copy(update={"revision": state.revision + 1})
    with closing(_connect()) as conn, conn:
        result = conn.execute("""
            UPDATE plans SET revision = ?, payload = ? WHERE id = ? AND revision = ?
        """, (updated.revision, updated.model_dump_json(), state.response.plan_id, state.revision))
        return result.rowcount == 1
