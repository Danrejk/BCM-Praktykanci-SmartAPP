"""Scraper for Wojewódzka i Miejska Biblioteka Publiczna w Gdańsku (wbpg.org.pl)."""

from __future__ import annotations

import asyncio
import re
from datetime import date, timedelta

import httpx
from bs4 import BeautifulSoup

from app.schemas import Event
from app.services.data.normalization import (
    classify_indoor,
    extract_image_url,
    make_event_id,
    map_category,
    parse_accessibility_strict,
    parse_price_strict,
    resolve_venue_location,
)

SOURCE_NAME = "WiMBP w Gdańsku"
SOURCE_SLUG = "wbp"
CALENDAR_URL = "https://wbpg.org.pl/nadchodzace-wydarzenia/"

_ENTRY_RE = re.compile(r"\{text:'((?:\\'|[^'])*)',link:'(https://wbpg\.org\.pl/wydarzenia/[^']+)',?\s*\}")
_HOUR_RE = re.compile(r"(\d{1,2}:\d{2})")
_DESC_HOUR_RE = re.compile(r"(?:godz\.?|o\s+)(\d{1,2}:\d{2})", re.IGNORECASE)


def parse_calendar_js(html: str, target_dates: set[str]) -> list[tuple[str, str, str]]:
    """Extract (date_iso, title_hint, url) entries from WBP's embedded JS calendar object."""
    idx = html.find("var data = {")
    if idx == -1:
        return []
    end_idx = html.find("</script>", idx)
    script = html[idx:end_idx] if end_idx != -1 else html[idx:]

    entries: list[tuple[str, str, str]] = []
    seen: set[tuple[str, str]] = set()
    for target in sorted(target_dates):
        year, month, day = target.split("-")
        y_idx = script.find(f"{year}:{{")
        if y_idx == -1:
            continue
        # Bound search to this year block
        next_y = script.find(f"{int(year) + 1}:{{", y_idx)
        y_block = script[y_idx:next_y] if next_y != -1 else script[y_idx:]
        m_match = re.search(rf"\b{month}\s*:\s*\{{", y_block)
        if not m_match:
            continue
        m_block = y_block[m_match.end():]
        d_match = re.search(rf"\b{day}\s*:\s*\[(.*?)\]", m_block, re.S)
        if not d_match:
            continue
        for text_raw, link in _ENTRY_RE.findall(d_match.group(1)):
            key = (target, link)
            if key not in seen:
                seen.add(key)
                entries.append((target, text_raw.replace("\\'", "'"), link))
    return entries


def parse_detail_html(html: str, event_date: str, source_url: str, title_hint: str = "") -> dict | None:
    """Parse a single WBP event detail page. Returns None if no concrete HH:MM hour exists."""
    soup = BeautifulSoup(html, "lxml")
    title_el = soup.select_one("h1.post-title")
    title = title_el.get_text(" ", strip=True) if title_el else title_hint
    if not title:
        return None

    short_el = soup.select_one("div.post-short-desc")
    short_desc = short_el.get_text(" ", strip=True) if short_el else ""
    body_el = soup.select_one("div.content-place-left")
    body_text = body_el.get_text(" ", strip=True) if body_el else ""
    description = short_desc or (body_text[:280] if body_text else None)

    hour_el = soup.select_one(".sidebar-post-hour")
    hour_text = hour_el.get_text(" ", strip=True) if hour_el else ""
    hour_match = _HOUR_RE.search(hour_text) or _DESC_HOUR_RE.search(f"{short_desc} {body_text}")
    if not hour_match:
        return None

    hhmm = hour_match.group(1).zfill(5)
    start_iso = f"{event_date}T{hhmm}:00"

    filia_el = soup.select_one(".sidebar-post-filia a")
    venue_name = filia_el.get_text(" ", strip=True) if filia_el else "WiMBP w Gdańsku"

    full_text = f"{title} {short_desc} {body_text}"
    price_pln, is_free = parse_price_strict(full_text)
    image_url = extract_image_url(
        soup,
        source_url,
        selectors=("img.wp-post-image", ".post-thumbnail img", "div.content-place-left img"),
    )

    return {
        "title": title,
        "description": description,
        "category": map_category(f"{title} {short_desc}"),
        "start_time": start_iso,
        "end_time": None,
        "price_pln": price_pln,
        "is_free": is_free,
        "venue_name": venue_name,
        "address": None,
        "source_url": source_url,
        "image_url": image_url,
        "full_text": full_text,
    }


async def fetch_events(start_date: date, days: int, client: httpx.AsyncClient) -> list[Event]:
    """Fetch events from WiMBP w Gdańsku for [start_date .. start_date + days - 1]."""
    target_dates = {(start_date + timedelta(days=i)).isoformat() for i in range(days)}
    resp = await client.get(CALENDAR_URL)
    resp.raise_for_status()
    entries = parse_calendar_js(resp.text, target_dates)

    sem = asyncio.Semaphore(5)

    async def _fetch_one(day_iso: str, hint: str, url: str) -> dict | None:
        async with sem:
            try:
                r = await client.get(url)
                r.raise_for_status()
            except httpx.HTTPError:
                return None
            return parse_detail_html(r.text, day_iso, url, title_hint=hint)

    raw_results = await asyncio.gather(*(_fetch_one(d, h, u) for d, h, u in entries))
    events: list[Event] = []
    for item in raw_results:
        if item is None:
            continue
        lat, lng, district, address = await resolve_venue_location(
            item["venue_name"], item["address"], client=client,
        )
        events.append(
            Event(
                id=make_event_id(SOURCE_SLUG, item["source_url"], item["start_time"]),
                title=item["title"],
                description=item["description"],
                category=item["category"],
                start_time=item["start_time"],
                end_time=item["end_time"],
                price_pln=item["price_pln"],
                is_free=item["is_free"],
                venue_name=item["venue_name"],
                address=address,
                district=district,
                lat=lat,
                lng=lng,
                is_indoor=classify_indoor(item["title"], item["description"], item["venue_name"]),
                accessibility=parse_accessibility_strict(item["full_text"], item["venue_name"]),
                source_name=SOURCE_NAME,
                source_url=item["source_url"],
                image_url=item.get("image_url"),
            )
        )
    return events
