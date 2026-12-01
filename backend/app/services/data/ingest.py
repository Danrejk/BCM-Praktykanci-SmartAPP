"""CLI ingestion pipeline for Gdańsk event sources (B1 — >= 3 real sources) + AllEvents hook."""

from __future__ import annotations

import argparse
import asyncio
import json
from collections import Counter
from datetime import date, datetime

import httpx

from app import db
from app.schemas import Event
from app.services.data.normalization import strip_accents
from app.services.data.sources import gdansk_pl, nck, trojmiasto, wbp
from app.services.data.sources.allevents import (
    SOURCE,
    normalize_event,
    refresh_allevents,
    run_allevents_refresh,
)
from app.services.external.geocoding import USER_AGENT

__all__ = [
    "SOURCE",
    "SOURCES",
    "deduplicate_events",
    "normalize_event",
    "refresh_allevents",
    "run_allevents_refresh",
    "run_ingestion",
]

SOURCES = {
    "trojmiasto": trojmiasto.fetch_events,
    "wbp": wbp.fetch_events,
    "gdansk_pl": gdansk_pl.fetch_events,
    "nck": nck.fetch_events,
}


def _richness_score(ev: Event) -> int:
    score = 0
    if ev.price_pln is not None:
        score += 2
    if ev.end_time is not None:
        score += 2
    if ev.description:
        score += 1
    if ev.address:
        score += 1
    if ev.is_indoor is not None:
        score += 1
    if any(
        v is not None
        for v in (
            ev.accessibility.step_free,
            ev.accessibility.elevator,
            ev.accessibility.accessible_toilet,
            ev.accessibility.induction_loop,
        )
    ):
        score += 1
    return score


def deduplicate_events(events: list[Event]) -> list[Event]:
    """Deduplicate cross-portal duplicates while keeping the most complete record."""
    by_key: dict[tuple[str, str], Event] = {}
    for ev in events:
        key = (strip_accents(ev.title)[:35], ev.start_time[:16])
        existing = by_key.get(key)
        if existing is None or _richness_score(ev) > _richness_score(existing):
            by_key[key] = ev
    return list(by_key.values())


async def run_ingestion(
    start_date: date | None = None,
    days: int = 7,
    selected_sources: list[str] | None = None,
) -> dict:
    """Fetch, normalize, deduplicate, and store events in SQLite."""
    target_date = start_date or datetime.now(db.WARSAW).date()
    names = selected_sources or list(SOURCES.keys())

    all_events: list[Event] = []
    errors: dict[str, str] = {}
    per_source_raw: dict[str, int] = {}

    async with httpx.AsyncClient(
        timeout=15.0,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT},
    ) as client:
        tasks = {name: SOURCES[name](target_date, days, client) for name in names if name in SOURCES}
        results = await asyncio.gather(*tasks.values(), return_exceptions=True)
        for name, res in zip(tasks.keys(), results):
            if isinstance(res, Exception):
                errors[name] = f"{type(res).__name__}: {res}"
                per_source_raw[name] = 0
            else:
                per_source_raw[name] = len(res)
                all_events.extend(res)

    deduped = deduplicate_events(all_events)
    db.init_db()
    if deduped:
        db.upsert_events(deduped)

    by_source = dict(Counter(ev.source_name for ev in deduped))
    by_date = dict(sorted(Counter(ev.start_time[:10] for ev in deduped).items()))
    return {
        "start_date": target_date.isoformat(),
        "days": days,
        "raw_counts": per_source_raw,
        "stored_total": len(deduped),
        "by_source": by_source,
        "by_date": by_date,
        "errors": errors,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest real Gdańsk events into SQLite.")
    parser.add_argument("--days", type=int, default=7, help="Number of days from start-date to fetch.")
    parser.add_argument("--start-date", type=str, default=None, help="YYYY-MM-DD (defaults to today in Warsaw).")
    parser.add_argument("--sources", type=str, default="all", help="Comma-separated source keys or 'all'.")
    args = parser.parse_args()

    start_d = date.fromisoformat(args.start_date) if args.start_date else None
    selected = None if args.sources == "all" else [s.strip() for s in args.sources.split(",") if s.strip()]
    summary = asyncio.run(run_ingestion(start_date=start_d, days=args.days, selected_sources=selected))
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
