"""Scraper for Trójmiasto.pl (Gdańsk events calendar)."""

from __future__ import annotations

import asyncio
import json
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

SOURCE_NAME = "Trójmiasto.pl"
SOURCE_SLUG = "trm"
_HOUR_RE = re.compile(r"(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?")


def _extract_jsonld_map(soup: BeautifulSoup) -> dict[str, dict]:
    by_url: dict[str, dict] = {}
    for script in soup.find_all("script", attrs={"type": "application/ld+json"}):
        raw = script.string or script.get_text()
        if not raw or '"Event"' not in raw:
            continue
        try:
            data = json.loads(raw)
        except ValueError:
            continue
        items = data if isinstance(data, list) else [data]
        for obj in items:
            if isinstance(obj, dict) and obj.get("@type") == "Event" and obj.get("url"):
                by_url[str(obj["url"]).strip()] = obj
    return by_url


def parse_listing_html(html: str, expected_date: str | None = None) -> list[dict]:
    """Parse Trójmiasto.pl listing HTML into raw normalized dicts (ignoring JSON-LD T00:00:00 trap)."""
    soup = BeautifulSoup(html, "lxml")
    ld_map = _extract_jsonld_map(soup)
    results: list[dict] = []

    for card in soup.select("article.event__item__container"):
        title_el = card.select_one("a.event__item__title")
        if not title_el:
            continue
        title = title_el.get_text(" ", strip=True)
        source_url = str(title_el.get("href") or "").strip()
        if not title or not source_url.startswith("http"):
            continue

        date_el = card.select_one("p.event__item__date")
        date_iso = str(date_el.get("content") or "").strip() if date_el else ""
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_iso):
            continue
        if expected_date and date_iso != expected_date:
            continue

        hour_el = card.select_one("span.event__item__date__hour")
        hour_text = hour_el.get_text(" ", strip=True) if hour_el else ""
        hour_match = _HOUR_RE.search(hour_text)
        if not hour_match:
            continue  # Skip events without concrete HH:MM start time

        start_hhmm = hour_match.group(1).zfill(5)
        end_hhmm = hour_match.group(2).zfill(5) if hour_match.group(2) else None
        start_iso = f"{date_iso}T{start_hhmm}:00"
        end_iso = f"{date_iso}T{end_hhmm}:00" if end_hhmm and end_hhmm > start_hhmm else None

        city_el = card.select_one("span.event__item__location__city")
        city_text = city_el.get_text(" ", strip=True) if city_el else ""
        if city_text and "gdańsk" not in city_text.lower():
            continue

        venue_el = card.select_one("a.event__item__location__place")
        venue_name = venue_el.get_text(" ", strip=True) if venue_el else "Gdańsk"

        ld = ld_map.get(source_url, {})
        description = ld.get("description") if isinstance(ld.get("description"), str) else None
        address: str | None = None
        loc = ld.get("location")
        if isinstance(loc, dict):
            addr = loc.get("address")
            if isinstance(addr, dict):
                street = addr.get("streetAddress")
                if isinstance(street, str) and street.strip():
                    address = street.strip()

        cat_parts = [el.get_text(" ", strip=True) for el in card.select("div.event__item__category a, a.event__item__types__link")]
        category = map_category(" ".join(cat_parts) + " " + title)

        price_el = card.select_one("div.event__item__offers__price")
        price_text = price_el.get_text(" ", strip=True) if price_el else None
        price_pln, is_free = parse_price_strict(price_text)
        image_url = extract_image_url(
            card,
            source_url,
            jsonld=ld,
            selectors=("img.event__item__image", "picture img", "img"),
        )

        results.append({
            "title": title,
            "description": description,
            "category": category,
            "start_time": start_iso,
            "end_time": end_iso,
            "price_pln": price_pln,
            "is_free": is_free,
            "venue_name": venue_name,
            "address": address,
            "source_url": source_url,
            "image_url": image_url,
        })
    return results


async def fetch_events(start_date: date, days: int, client: httpx.AsyncClient) -> list[Event]:
    """Fetch Gdańsk events from Trójmiasto.pl for [start_date .. start_date + days - 1]."""
    raw_items: list[dict] = []
    seen_keys: set[tuple[str, str]] = set()

    for offset in range(days):
        day_str = (start_date + timedelta(days=offset)).isoformat()
        for page in (1, 2):
            base_url = f"https://www.trojmiasto.pl/imprezy/dni,{day_str}_{day_str},miasto,gda%C5%84sk.html"
            url = base_url if page == 1 else f"{base_url}?strona={page}"
            try:
                resp = await client.get(url)
                resp.raise_for_status()
            except httpx.HTTPError:
                break
            parsed = parse_listing_html(resp.text, expected_date=day_str)
            for item in parsed:
                key = (item["source_url"], item["start_time"])
                if key not in seen_keys:
                    seen_keys.add(key)
                    raw_items.append(item)
            if len(parsed) < 20:
                break

    # Fallback: fetch detail page og:image only for items missing an image on the listing page
    missing_indices = [idx for idx, item in enumerate(raw_items) if not item.get("image_url")]
    if missing_indices:
        sem = asyncio.Semaphore(5)

        async def _fill_missing_image(idx: int) -> None:
            item = raw_items[idx]
            async with sem:
                try:
                    resp = await client.get(item["source_url"])
                    resp.raise_for_status()
                except httpx.HTTPError:
                    return
                detail_soup = BeautifulSoup(resp.text, "lxml")
                item["image_url"] = extract_image_url(
                    detail_soup,
                    item["source_url"],
                    selectors=("article img", "main img"),
                )

        await asyncio.gather(*(_fill_missing_image(idx) for idx in missing_indices))

    events: list[Event] = []
    for item in raw_items:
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
                accessibility=parse_accessibility_strict(item["description"], item["venue_name"]),
                source_name=SOURCE_NAME,
                source_url=item["source_url"],
                image_url=item.get("image_url"),
            )
        )
    return events
