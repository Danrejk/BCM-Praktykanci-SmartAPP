"""Scraper for Gdańsk.pl official city events calendar (gdansk.pl/wydarzenia)."""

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

SOURCE_NAME = "Gdańsk.pl"
SOURCE_SLUG = "gdpl"

_URL_RE = re.compile(r"https://www\.gdansk\.pl/wydarzenia/[^\"'\s<>]+,w,\d+")
_KGODZ_RE = re.compile(r"var\s+kGodz\s*=\s*`(\d{2}:\d{2})")
_HOUR_RE = re.compile(r"\b(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?\b")
_PL_MONTHS = {
    "stycznia": 1, "lutego": 2, "marca": 3, "kwietnia": 4, "maja": 5, "czerwca": 6,
    "lipca": 7, "sierpnia": 8, "września": 9, "października": 10, "listopada": 11, "grudnia": 12,
}
_PL_DATE_RE = re.compile(
    r"(\d{1,2})\s+(stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)\s+(\d{4})",
    re.IGNORECASE,
)


def _extract_label_value(soup: BeautifulSoup, label: str) -> str | None:
    for node in soup.find_all(["div", "p", "span", "td", "th", "dt", "strong"]):
        txt = node.get_text(" ", strip=True)
        if txt.rstrip(":").lower() == label.lower():
            sib = node.find_next_sibling()
            if sib:
                val = sib.get_text(" ", strip=True)
                if val:
                    return val
    return None


def parse_detail_html(
    html: str,
    source_url: str,
    start_date: date | None = None,
    end_date: date | None = None,
) -> dict | None:
    """Parse a single Gdańsk.pl event page into a raw event dict."""
    soup = BeautifulSoup(html, "lxml")
    title_el = soup.select_one("h1")
    title = title_el.get_text(" ", strip=True) if title_el else ""
    if not title:
        return None

    date_raw = _extract_label_value(soup, "Data") or soup.get_text(" ", strip=True)
    d_match = _PL_DATE_RE.search(date_raw)
    if not d_match:
        return None
    day_num = int(d_match.group(1))
    month_num = _PL_MONTHS[d_match.group(2).lower()]
    year_num = int(d_match.group(3))
    try:
        ev_date = date(year_num, month_num, day_num)
    except ValueError:
        return None

    if start_date and ev_date < start_date:
        return None
    if end_date and ev_date > end_date:
        return None

    hour_raw = _extract_label_value(soup, "Godzina") or ""
    h_match = _HOUR_RE.search(hour_raw)
    if not h_match:
        kg_match = _KGODZ_RE.search(html)
        if not kg_match:
            return None
        start_hhmm = kg_match.group(1)
        end_hhmm = None
    else:
        start_hhmm = h_match.group(1).zfill(5)
        end_hhmm = h_match.group(2).zfill(5) if h_match.group(2) else None

    date_iso = ev_date.isoformat()
    start_iso = f"{date_iso}T{start_hhmm}:00"
    end_iso = f"{date_iso}T{end_hhmm}:00" if end_hhmm and end_hhmm > start_hhmm else None

    venue_name = _extract_label_value(soup, "Miejsce") or "Gdańsk"
    cat_hint = _extract_label_value(soup, "Kategoria") or ""
    paragraphs = [p.get_text(" ", strip=True) for p in soup.select("article p, main p") if len(p.get_text(strip=True)) > 20]
    description = " ".join(paragraphs[:2])[:320] if paragraphs else None
    full_text = f"{title} {cat_hint} {description or ''} {soup.get_text(' ', strip=True)[:2500]}"
    price_pln, is_free = parse_price_strict(full_text)
    image_url = extract_image_url(
        soup,
        source_url,
        selectors=("article img", "main img"),
    )

    return {
        "title": title,
        "description": description,
        "category": map_category(f"{cat_hint} {title}"),
        "start_time": start_iso,
        "end_time": end_iso,
        "price_pln": price_pln,
        "is_free": is_free,
        "venue_name": venue_name,
        "address": None,
        "source_url": source_url,
        "image_url": image_url,
        "full_text": full_text,
    }


async def fetch_events(start_date: date, days: int, client: httpx.AsyncClient) -> list[Event]:
    """Fetch events from Gdańsk.pl for [start_date .. start_date + days - 1]."""
    end_date = start_date + timedelta(days=max(days - 1, 0))
    list_url = f"https://www.gdansk.pl/wydarzenia?start={start_date.isoformat()}&stop={end_date.isoformat()}"
    resp = await client.get(list_url)
    resp.raise_for_status()

    urls = list(dict.fromkeys(_URL_RE.findall(resp.text)))[:45]
    sem = asyncio.Semaphore(6)

    async def _fetch_one(url: str) -> dict | None:
        async with sem:
            try:
                r = await client.get(url)
                r.raise_for_status()
            except httpx.HTTPError:
                return None
            return parse_detail_html(r.text, url, start_date=start_date, end_date=end_date)

    raw_results = await asyncio.gather(*(_fetch_one(u) for u in urls))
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
