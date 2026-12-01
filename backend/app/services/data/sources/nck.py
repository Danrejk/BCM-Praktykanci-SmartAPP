"""Scraper for Nadbałtyckie Centrum Kultury w Gdańsku (nck.org.pl)."""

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

SOURCE_NAME = "Nadbałtyckie Centrum Kultury"
SOURCE_SLUG = "nck"
KALENDARIUM_URL = "https://www.nck.org.pl/pl/kalendarium"

_TERMIN_RE = re.compile(
    r"(\d{2})\.(\d{2})\.(\d{4}),?\s*godz\.?\s*(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?",
    re.IGNORECASE,
)


def parse_kalendarium_html(html: str) -> list[dict]:
    """Extract teaser items from NCK kalendarium listing."""
    soup = BeautifulSoup(html, "lxml")
    items: list[dict] = []
    seen_urls: set[str] = set()
    for art in soup.select("article.c-event--teaser"):
        link_el = art.select_one("h2 a, a[href*='/pl/wydarzenie/']")
        if not link_el:
            continue
        href = str(link_el.get("href") or "").strip()
        if not href:
            continue
        url = href if href.startswith("http") else f"https://www.nck.org.pl{href}"
        if url in seen_urls:
            continue
        seen_urls.add(url)

        date_el = art.select_one("span.c-event--teaser__date")
        date_str = date_el.get_text(" ", strip=True) if date_el else ""
        tags = [li.get_text(" ", strip=True) for li in art.select(".c-event--teaser__tags li")]
        place_el = art.select_one(".c-event--teaser__place")
        place = place_el.get_text(" ", strip=True) if place_el else ""
        teaser_image = extract_image_url(art, url, selectors=("img",))
        items.append({"url": url, "date_str": date_str, "tags": tags, "place": place, "image_url": teaser_image})
    return items


def parse_detail_html(
    html: str,
    source_url: str,
    teaser_tags: list[str] | None = None,
    teaser_place: str = "",
    teaser_image: str | None = None,
) -> dict | None:
    """Parse a single NCK event detail page."""
    soup = BeautifulSoup(html, "lxml")
    main = soup.select_one("main") or soup
    full_text = main.get_text(" ", strip=True)

    title_el = main.select_one("h1")
    title = title_el.get_text(" ", strip=True) if title_el else ""
    if not title:
        return None

    m_term = _TERMIN_RE.search(full_text)
    if not m_term:
        return None
    day_s, month_s, year_s, start_raw, end_raw = m_term.groups()
    date_iso = f"{year_s}-{month_s}-{day_s}"
    start_hhmm = start_raw.zfill(5)
    end_hhmm = end_raw.zfill(5) if end_raw else None
    start_iso = f"{date_iso}T{start_hhmm}:00"
    end_iso = f"{date_iso}T{end_hhmm}:00" if end_hhmm and end_hhmm > start_hhmm else None

    venue_name = teaser_place or "Nadbałtyckie Centrum Kultury"
    m_place = re.search(r"Miejsce wydarzenia:\s*(.+?)(?:Wstęp:|Udogodnienia:|Dodaj do|$)", full_text)
    if m_place:
        raw_place = m_place.group(1).strip(" ,|")
        if raw_place:
            venue_name = raw_place.split(",")[0].strip()

    wstep_text = ""
    m_wstep = re.search(r"Wstęp:\s*(.+?)(?:Udogodnienia:|Miejsce|Dodaj do|$)", full_text)
    if m_wstep:
        wstep_text = m_wstep.group(1).strip()

    tag_str = " ".join(teaser_tags or [])
    price_pln, is_free = parse_price_strict(f"{wstep_text} {tag_str}")

    udog_text = ""
    m_udog = re.search(r"Udogodnienia:\s*(.+?)(?:\n|$)", full_text)
    if m_udog:
        udog_text = m_udog.group(1).strip()

    paragraphs = [p.get_text(" ", strip=True) for p in main.select("p") if len(p.get_text(strip=True)) > 25]
    description = " ".join(paragraphs[:2])[:320] if paragraphs else None
    image_url = extract_image_url(soup, source_url, selectors=("main img", "article img")) or teaser_image

    return {
        "title": title,
        "description": description,
        "category": map_category(f"{tag_str} {title}"),
        "start_time": start_iso,
        "end_time": end_iso,
        "price_pln": price_pln,
        "is_free": is_free,
        "venue_name": venue_name,
        "address": None,
        "source_url": source_url,
        "image_url": image_url,
        "acc_text": f"{udog_text} {description or ''}",
    }


async def fetch_events(start_date: date, days: int, client: httpx.AsyncClient) -> list[Event]:
    """Fetch upcoming events from NCK kalendarium."""
    resp = await client.get(KALENDARIUM_URL)
    resp.raise_for_status()
    teasers = parse_kalendarium_html(resp.text)

    # NCK publishes a curated monthly calendar; include up to max(days, 35) days from start_date
    horizon = start_date + timedelta(days=max(days, 35))
    filtered: list[dict] = []
    for t in teasers:
        m_d = re.search(r"(\d{2})/(\d{2})/(\d{4})", t["date_str"])
        if m_d:
            d_obj = date(int(m_d.group(3)), int(m_d.group(2)), int(m_d.group(1)))
            if d_obj < start_date or d_obj > horizon:
                continue
        filtered.append(t)

    sem = asyncio.Semaphore(5)

    async def _fetch_one(t: dict) -> dict | None:
        async with sem:
            try:
                r = await client.get(t["url"])
                r.raise_for_status()
            except httpx.HTTPError:
                return None
            return parse_detail_html(
                r.text,
                t["url"],
                teaser_tags=t["tags"],
                teaser_place=t["place"],
                teaser_image=t.get("image_url"),
            )

    raw_results = await asyncio.gather(*(_fetch_one(t) for t in filtered[:30]))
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
                accessibility=parse_accessibility_strict(item["acc_text"], item["venue_name"]),
                source_name=SOURCE_NAME,
                source_url=item["source_url"],
                image_url=item.get("image_url"),
            )
        )
    return events
