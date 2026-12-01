"""CLI ingestion pipeline for Gdańsk event sources (B1 — >= 3 real sources) + AllEvents hook."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
from collections import Counter
from datetime import date, datetime, timedelta

import httpx
from bs4 import BeautifulSoup

from app import db
from app.schemas import Event
from app.services.data.normalization import extract_image_url, strip_accents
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
    "backfill_missing_images",
    "deduplicate_events",
    "normalize_event",
    "refresh_allevents",
    "run_allevents_refresh",
    "run_ingestion",
    "run_web_events_refresh",
]

logger = logging.getLogger(__name__)

SOURCES = {
    "trojmiasto": trojmiasto.fetch_events,
    "wbp": wbp.fetch_events,
    "gdansk_pl": gdansk_pl.fetch_events,
    "nck": nck.fetch_events,
}
WEB_SOURCE_NAMES = {
    "trojmiasto": trojmiasto.SOURCE_NAME,
    "wbp": wbp.SOURCE_NAME,
    "gdansk_pl": gdansk_pl.SOURCE_NAME,
    "nck": nck.SOURCE_NAME,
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
    if ev.image_url:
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
        if existing is None:
            by_key[key] = ev
        elif _richness_score(ev) > _richness_score(existing):
            if not ev.image_url and existing.image_url:
                ev = ev.model_copy(update={"image_url": existing.image_url})
            by_key[key] = ev
        elif not existing.image_url and ev.image_url:
            by_key[key] = existing.model_copy(update={"image_url": ev.image_url})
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
    for name in per_source_raw:
        if name in errors:
            db.record_event_refresh_failure(WEB_SOURCE_NAMES[name])
        elif per_source_raw[name] > 0:
            db.record_event_refresh_success(WEB_SOURCE_NAMES[name])
        else:
            # Empty pages can also mean an upstream markup change. Keep the last data.
            db.record_event_refresh_failure(WEB_SOURCE_NAMES[name])

    async with httpx.AsyncClient(
        timeout=15.0,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT},
    ) as backfill_client:
        images_filled = await backfill_missing_images(
            backfill_client,
            target_date,
            target_date + timedelta(days=max(days - 1, 35)),
        )

    by_source = dict(Counter(ev.source_name for ev in deduped))
    by_date = dict(sorted(Counter(ev.start_time[:10] for ev in deduped).items()))
    return {
        "start_date": target_date.isoformat(),
        "days": days,
        "raw_counts": per_source_raw,
        "stored_total": len(deduped),
        "images_filled": images_filled,
        "by_source": by_source,
        "by_date": by_date,
        "errors": errors,
    }


async def backfill_missing_images(client: httpx.AsyncClient, start: date, end: date) -> int:
    """Populate missing image_url on existing SQLite rows from sibling rows or source_url."""
    events = db.web_events_for_image_backfill(start.isoformat(), end.isoformat())
    by_source_url: dict[str, str] = {
        ev.source_url: ev.image_url
        for ev in events
        if ev.image_url
    }

    missing = [ev for ev in events if not ev.image_url]
    if not missing:
        return 0

    updated: list[Event] = []
    to_fetch: list[Event] = []
    for ev in missing:
        known_img = by_source_url.get(ev.source_url)
        if known_img:
            updated.append(ev.model_copy(update={"image_url": known_img}))
        else:
            to_fetch.append(ev)

    if to_fetch:
        sem = asyncio.Semaphore(5)

        async def _fetch_one(ev: Event) -> Event | None:
            async with sem:
                try:
                    resp = await client.get(ev.source_url)
                    resp.raise_for_status()
                except httpx.HTTPError:
                    return None
                soup = BeautifulSoup(resp.text, "lxml")
                img_url = extract_image_url(
                    soup,
                    ev.source_url,
                    selectors=("article img", "main img", "img.wp-post-image"),
                )
                if not img_url:
                    return None
                return ev.model_copy(update={"image_url": img_url})

        fetched = await asyncio.gather(*(_fetch_one(ev) for ev in to_fetch))
        updated.extend(ev for ev in fetched if ev is not None)

    return db.fill_event_images(updated)


async def run_web_events_refresh(
    interval_seconds: int = 3600,
    days: int = 7,
) -> None:
    """Continuously refresh all web event sources (and image URLs) on startup and periodically."""
    loop = asyncio.get_running_loop()
    while True:
        started_at = loop.time()
        try:
            summary = await run_ingestion(days=days)
            logger.info(
                "Web events auto-refresh finished: stored=%s images_filled=%s errors=%s",
                summary.get("stored_total"),
                summary.get("images_filled"),
                summary.get("errors"),
            )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Web events auto-refresh failed (%s: %s)", type(exc).__name__, exc)
        elapsed = loop.time() - started_at
        await asyncio.sleep(max(1.0, interval_seconds - elapsed))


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
