"""Deterministic normalization, anti-hallucination parsers, and venue lookup for Gdańsk."""

from __future__ import annotations

import hashlib
import re
import unicodedata
from typing import Any
from urllib.parse import urljoin, urlsplit

import httpx

from app.schemas import AccessibilityInfo
from app.services.external.geocoding import (
    GDANSK_CENTER,
    GDANSK_DISTRICTS,
    geocode_gdansk,
    match_district_name,
    nearest_district_name,
    resolve_district_coords,
)

# Canonical Gdańsk venues: lowercased name -> (lat, lng, district, street_address)
KNOWN_VENUES_GDANSK: dict[str, tuple[float, float, str, str]] = {
    "biblioteka oliwska": (54.4108, 18.5621, "Oliwa", "ul. Opata J. Rybińskiego 9"),
    "biblioteka manhattan": (54.3768, 18.6062, "Wrzeszcz", "al. Grunwaldzka 82"),
    "biblioteka morenowa": (54.3562, 18.5815, "Morena", "ul. Wyrobka 5A"),
    "biblioteka pilotów": (54.3941, 18.6042, "Zaspa", "ul. Pilotów 3"),
    "biblioteka chełm": (54.3315, 18.6152, "Chełm", "ul. Dragana 26"),
    "biblioteka kokoszki": (54.3561, 18.4872, "Kokoszki", "ul. Azaliowa 18"),
    "biblioteka pod żółwiem": (54.3492, 18.6512, "Śródmieście", "ul. Św. Ducha 111/113"),
    "biblioteka na stogach": (54.3694, 18.7145, "Stogi", "ul. Szpaki 1"),
    "biblioteka przeróbka": (54.3649, 18.6881, "Przeróbka", "ul. Kryniczna 20"),
    "biblioteka suchanino": (54.3578, 18.6042, "Suchanino", "ul. Paderewskiego 11"),
    "biblioteka żabianka": (54.4198, 18.5754, "Żabianka", "ul. Gospody 3b"),
    "biblioteka na fali": (54.4106, 18.6031, "Przymorze", "ul. Jagiellońska 8"),
    "biblioteka na wyspie": (54.3342, 18.8285, "Wyspa Sobieszewska", "ul. Turystyczna 3"),
    "biblioteka na strzyży": (54.3879, 18.5835, "Strzyża", "ul. Kisielewskiego 12"),
    "biblioteka główna": (54.3547, 18.6470, "Śródmieście", "Targ Rakowy 5/6"),
    "biblioteka bez barier": (54.3842, 18.6184, "Wrzeszcz Dolny", "ul. Czerwony Dwór 11"),
    "biblioteka niedźwiednik": (54.3665, 18.5802, "Morena", "ul. Góralska 3"),
    "biblioteka lawendowa": (54.3165, 18.5901, "Ujeścisko-Łostowice", "ul. Lawendowe Wzgórze 5"),
    "biblioteka kolonia": (54.3736, 18.6410, "Młyniska", "ul. Manifestu Połanieckiego 32"),
    "biblioteka przy rynku": (54.4079, 18.5955, "Przymorze", "ul. Rzeczypospolitej 1"),
    "biblioteka na grobli": (54.3485, 18.6532, "Główne Miasto", "ul. Grobla IV 1/5"),
    "biblioteka ratuszowa": (54.3547, 18.6484, "Śródmieście", "ul. Korzenna 33/35"),
    "biblioteka dobry moment": (54.3568, 18.5794, "Morena", "ul. Piecewska 17"),
    "biblioteka pod kotem i myszą": (54.3774, 18.6056, "Wrzeszcz", "ul. Lelewela 21/22"),
    "filia gdańska": (54.3499, 18.6531, "Śródmieście", "ul. Mariacka 42"),
    "filia naukowa": (54.3774, 18.6056, "Wrzeszcz", "ul. Obrońców Wybrzeża 2"),
    "dział regionalny": (54.3547, 18.6470, "Śródmieście", "Targ Rakowy 5/6"),
    "nck – ratusz staromiejski": (54.3547, 18.6484, "Śródmieście", "ul. Korzenna 33/35"),
    "nck - ratusz staromiejski": (54.3547, 18.6484, "Śródmieście", "ul. Korzenna 33/35"),
    "ratusz staromiejski": (54.3547, 18.6484, "Śródmieście", "ul. Korzenna 33/35"),
    "nck - centrum św. jana": (54.3522, 18.6560, "Śródmieście", "ul. Świętojańska 50"),
    "nck – centrum św. jana": (54.3522, 18.6560, "Śródmieście", "ul. Świętojańska 50"),
    "centrum św. jana": (54.3522, 18.6560, "Śródmieście", "ul. Świętojańska 50"),
    "europejskie centrum solidarności": (54.3611, 18.6493, "Śródmieście", "pl. Solidarności 1"),
    "ecs": (54.3611, 18.6493, "Śródmieście", "pl. Solidarności 1"),
    "gdański teatr szekspirowski": (54.3474, 18.6467, "Śródmieście", "ul. Bogusławskiego 1"),
    "instytut kultury miejskiej": (54.3512, 18.6458, "Śródmieście", "Targ Rakowy 11"),
    "kunszt wodny": (54.3512, 18.6458, "Śródmieście", "Targ Rakowy 11"),
    "gak plama": (54.3941, 18.6042, "Zaspa", "ul. Pilotów 11"),
    "gak. plama": (54.3941, 18.6042, "Zaspa", "ul. Pilotów 11"),
    "plama": (54.3941, 18.6042, "Zaspa", "ul. Pilotów 11"),
    "gak stacja orunia": (54.3245, 18.6388, "Orunia", "ul. Dworcowa 9"),
    "gak. stacja orunia": (54.3245, 18.6388, "Orunia", "ul. Dworcowa 9"),
    "gak wyspa skarbów": (54.3342, 18.8285, "Wyspa Sobieszewska", "ul. Turystyczna 3"),
    "gak projektornia": (54.4076, 18.6305, "Brzeźno", "ul. Dworska 29a"),
    "gak. projektornia": (54.4076, 18.6305, "Brzeźno", "ul. Dworska 29a"),
    "projektornia": (54.4076, 18.6305, "Brzeźno", "ul. Dworska 29a"),
    "gak winda": (54.3820, 18.6130, "Wrzeszcz", "ul. Racławicka 17"),
    "gak. winda": (54.3820, 18.6130, "Wrzeszcz", "ul. Racławicka 17"),
    "winda": (54.3820, 18.6130, "Wrzeszcz", "ul. Racławicka 17"),
    "gak scena muzyczna": (54.3270, 18.6350, "Orunia", "ul. Nowiny 2b"),
    "gak. scena muzyczna": (54.3270, 18.6350, "Orunia", "ul. Nowiny 2b"),
    "scena muzyczna": (54.3270, 18.6350, "Orunia", "ul. Nowiny 2b"),
    "polska filharmonia bałtycka": (54.3523, 18.6598, "Śródmieście", "ul. Ołowianka 1"),
    "filharmonia bałtycka": (54.3523, 18.6598, "Śródmieście", "ul. Ołowianka 1"),
    "teatr wybrane": (54.3496, 18.6479, "Śródmieście", "ul. Św. Ducha 2"),
    "teatr wybrzeże": (54.3496, 18.6479, "Śródmieście", "ul. Św. Ducha 2"),
    "malarnia": (54.3499, 18.6476, "Śródmieście", "ul. Teatralna 2"),
    "stara apteka": (54.3501, 18.6478, "Śródmieście", "ul. Teatralna 2"),
    "teatr mini": (54.3774, 18.6056, "Wrzeszcz", "al. Grunwaldzka 16"),
    "teatr miniatura": (54.3774, 18.6056, "Wrzeszcz", "al. Grunwaldzka 16"),
    "stary maneż": (54.3802, 18.5960, "Wrzeszcz", "ul. Juliusza Słowackiego 23"),
    "klub żak": (54.3865, 18.6045, "Wrzeszcz", "al. Grunwaldzka 195/197"),
    "muzeum ii wojny światowej": (54.3563, 18.6602, "Śródmieście", "pl. Władysława Bartoszewskiego 1"),
    "muzeum narodowe": (54.3455, 18.6481, "Śródmieście", "ul. Toruńska 1"),
    "hevelianum": (54.3578, 18.6401, "Śródmieście", "ul. Gradowa 6"),
    "olivia star": (54.4032, 18.5714, "Oliwa", "al. Grunwaldzka 472C"),
    "polsat plus arena gdańsk": (54.3898, 18.6416, "Letnica", "ul. Pokoleń Lechii Gdańsk 1"),
    "i like chopin": (54.3556, 18.6494, "Śródmieście", "ul. Rajska 4C"),
    "scena teatralna not": (54.3558, 18.6489, "Śródmieście", "ul. Rajska 6"),
    "gcsw piwna": (54.3497, 18.6512, "Główne Miasto", "ul. Piwna 27/29"),
    "gcsw szeroka": (54.3514, 18.6525, "Główne Miasto", "ul. Szeroka 37"),
    "gcsw powroźnicza": (54.3484, 18.6548, "Główne Miasto", "ul. Powroźnicza 13/15"),
    "stacja food hall": (54.3812, 18.6042, "Wrzeszcz", "ul. Jana Kilińskiego 4"),
    "peron 5": (54.3812, 18.6042, "Wrzeszcz", "ul. Jana Kilińskiego 4"),
    "helios metropolia": (54.3812, 18.6042, "Wrzeszcz", "ul. Jana Kilińskiego 4"),
    "helios forum gdańsk": (54.3504, 18.6442, "Śródmieście", "ul. Targ Sienny 7"),
    "drizzly grizzly": (54.3646, 18.6502, "Młyniska", "ul. Elektryków 1"),
    "doki 4": (54.3618, 18.6499, "Młyniska", "ul. Doki 4"),
    "parlament": (54.3495, 18.6484, "Główne Miasto", "ul. Świętego Ducha 2"),
    "patio asp": (54.3500, 18.6472, "Główne Miasto", "Targ Węglowy 6"),
    "pałac opatów": (54.4112, 18.5624, "Oliwa", "ul. Cystersów 18"),
    "scena monk": (54.3536, 18.6498, "Stare Miasto", "ul. Garncarska 18/20"),
    "nomus": (54.3612, 18.6531, "Młyniska", "ul. Stefana Jaracza 14"),
    "american corner": (54.3547, 18.6470, "Śródmieście", "Targ Rakowy 5/6"),
    "dwór bractwa św. jerzego": (54.3496, 18.6480, "Główne Miasto", "Targ Węglowy 27"),
    "paszcza lwa": (54.4092, 18.5646, "Oliwa", "ul. Kwietna 39"),
    "oria magic house": (54.3566, 18.6579, "Śródmieście", "ul. Stara Stocznia 4/1"),
    "fundacja palma": (54.3772, 18.6033, "Wrzeszcz", "ul. Jaśkowa Dolina 4/11"),
    "wydział nauk społecznych ug": (54.3982, 18.5735, "Oliwa", "ul. Jana Bażyńskiego 4"),
    "nck": (54.3547, 18.6484, "Śródmieście", "ul. Korzenna 33/35"),
}

# Verified public-institution accessibility declarations (C3)
VENUE_ACCESSIBILITY_FACTS: dict[str, dict[str, bool | str]] = {
    "nck – ratusz staromiejski": {"step_free": True, "elevator": True, "accessible_toilet": True},
    "nck - ratusz staromiejski": {"step_free": True, "elevator": True, "accessible_toilet": True},
    "ratusz staromiejski": {"step_free": True, "elevator": True, "accessible_toilet": True},
    "nck - centrum św. jana": {"step_free": True, "accessible_toilet": True},
    "nck – centrum św. jana": {"step_free": True, "accessible_toilet": True},
    "centrum św. jana": {"step_free": True, "accessible_toilet": True},
    "europejskie centrum solidarności": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True},
    "ecs": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True},
    "gdański teatr szekspirowski": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True},
    "instytut kultury miejskiej": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True},
    "kunszt wodny": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True},
    "biblioteka manhattan": {"step_free": True, "elevator": True, "accessible_toilet": True},
    "biblioteka oliwska": {"step_free": True, "accessible_toilet": True},
    "biblioteka chełm": {"step_free": True, "accessible_toilet": True},
    "biblioteka morenowa": {"step_free": True, "accessible_toilet": True},
    "biblioteka kokoszki": {"step_free": True, "accessible_toilet": True},
    "biblioteka bez barier": {"step_free": True, "accessible_toilet": True},
    "polska filharmonia bałtycka": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True},
    "hevelianum": {"step_free": True, "elevator": True, "accessible_toilet": True},
    "muzeum ii wojny światowej": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True},
}

# Match these separately and exactly: the institution name may also appear in
# listings for off-site events or for rooms with different access.
_SCOPED_ACCESSIBILITY: dict[str, dict[str, bool | str]] = {
    # https://operabaltycka.pl/dostepnosc
    "opera bałtycka": {"elevator": True, "accessible_toilet": True, "induction_loop": True},
    "opera bałtycka w gdańsku": {"elevator": True, "accessible_toilet": True, "induction_loop": True},
    # https://teatrminiatura.pl/deklaracja-dostepnosci/
    "teatr miniatura": {"accessible_toilet": True, "notes": "Dostęp zależy od sali. Podnośnik obsługiwany przez personel prowadzi do Dużej Sceny."},
    "miejski teatr miniatura": {"accessible_toilet": True, "notes": "Dostęp zależy od sali. Podnośnik obsługiwany przez personel prowadzi do Dużej Sceny."},
    "teatr miniatura – duża scena": {"step_free": True, "elevator": True, "accessible_toilet": True, "induction_loop": True, "notes": "Podnośnik obsługuje personel teatru."},
    # https://teatrwybrzeze.pl/strefa-dostepnosci
    "teatr wybrzeże – duża scena": {"accessible_toilet": True, "induction_loop": False},
}

_FREE_RE = re.compile(
    r"\b(wstęp wolny|wstep wolny|bezpłatn\w*|bezplatn\w*|za darmo|0\s*zł|0\s*pln|wydarzenia bezpłatne)\b",
    re.IGNORECASE,
)
_PRICE_RE = re.compile(r"(\d+(?:[.,]\d{1,2})?)\s*(?:zł|pln)\b", re.IGNORECASE)

_OUTDOOR_RE = re.compile(
    r"\b(spacer\w*|plener\w*|park\b|plaż\w*|las\b|podwórk\w*|jarmark\b|marsz\b|bieg\b|na świeżym powietrzu)\b",
    re.IGNORECASE,
)
_INDOOR_RE = re.compile(
    r"\b(?:bibliotek\w*|filia\b|teatr\w*|filharmoni\w*|muzeum\b|centrum\b|ratusz\b|sala\b|klub\b|kino\b|helios\b|galeria\b|"
    r"gcsw\b|wystaw\w*|fortepian\w*|scena\b|pałac\b|nck\b|ecs\b|ikm\b|gak\b|opera\b|kościół\b|hala\b|kunszt\b|maneż\b|"
    r"food hall\b|akademia\b|wydział\b|dwór artusa|kawiarni\w*|pub\w*|pływalni\w*|kryty (?:basen|lodowisko)|dom kultury)\b",
    re.IGNORECASE,
)
_EXPLICIT_INDOOR_RE = re.compile(
    r"\b(?:w sali|we wnętrzu|w pomieszczeniu|pod dachem|w kawiarni|w galerii|w domu kultury|"
    r"na krytym (?:basenie|lodowisku))\b",
    re.IGNORECASE,
)
_EXPLICIT_OUTDOOR_RE = re.compile(r"\b(?:w plenerze|na świeżym powietrzu|na zewnątrz)\b", re.IGNORECASE)


def strip_accents(text: str) -> str:
    lowered = text.casefold().replace("ł", "l")
    return "".join(ch for ch in unicodedata.normalize("NFKD", lowered) if not unicodedata.combining(ch))


def make_event_id(source_slug: str, source_url: str, start_iso: str) -> str:
    digest = hashlib.sha1(f"{source_url}|{start_iso}".encode("utf-8")).hexdigest()[:12]
    return f"{source_slug}-{digest}"


def map_category(raw_text: str) -> str:
    norm = strip_accents(raw_text)
    if any(k in norm for k in ("koncert", "muzyk", "jazz", "chor", "recital", "filharmoni", "opera", "jam", "piosenk")):
        return "muzyka"
    if any(k in norm for k in ("warsztat", "rekodziel", "kurs", "pracowni", "szkoleni", "ceramik", "amigurumi", "zrob")):
        return "warsztaty"
    if any(k in norm for k in ("dziec", "rodzin", "bajk", "bajeczk", "mikolajk", "teatrzyk", "najmlodsz", "mlodziez")):
        return "rodzina"
    if any(k in norm for k in ("sport", "bieg", "spacer", "rower", "joga", "ruch", "trening", "szach", "planszow", "taniec", "plywan")):
        return "sport"
    if any(k in norm for k in ("spotkani", "wyklad", "prelekcj", "dyskusj", "klub ksiazki", "rozmow", "debat", "panel", "filozof")):
        return "spotkania"
    return "kultura"


def parse_price_strict(text: str | None) -> tuple[float | None, bool | None]:
    """Return (price_pln, is_free) strictly from explicit source text; never guess."""
    if not text or not text.strip():
        return None, None
    if _FREE_RE.search(text):
        return 0.0, True
    matches = _PRICE_RE.findall(text)
    if matches:
        values = [float(m.replace(",", ".")) for m in matches]
        min_val = min(values)
        return min_val, (min_val == 0.0)
    return None, None


def classify_indoor(title: str, description: str | None, venue_name: str) -> bool | None:
    """Classify indoor/outdoor only when clear clues exist, else None."""
    for text in (title, venue_name, description or ""):
        indoors = bool(_EXPLICIT_INDOOR_RE.search(text))
        outdoors = bool(_EXPLICIT_OUTDOOR_RE.search(text))
        if indoors or outdoors:
            return indoors if indoors != outdoors else None
    if _OUTDOOR_RE.search(f"{title} {venue_name}"):
        return False
    if _INDOOR_RE.search(venue_name):
        return True
    return None


def parse_accessibility_strict(text: str | None, venue_name: str) -> AccessibilityInfo:
    """Build AccessibilityInfo from verified public venue declarations and explicit text."""
    kwargs: dict[str, bool | str | None] = {}
    v_low = venue_name.strip().lower().replace(" - ", " – ")
    kwargs.update(_SCOPED_ACCESSIBILITY.get(v_low, {}))
    for key, facts in VENUE_ACCESSIBILITY_FACTS.items():
        if key in v_low:
            kwargs.update(facts)
            break

    if text:
        low = text.lower()
        normalized = strip_accents(low)
        if re.search(r"\b(?:brak|bez) petli indukcyjnej\b", normalized):
            kwargs["induction_loop"] = False
        elif "petla indukcyjna" in normalized:
            kwargs["induction_loop"] = True
        if "winda" in low and "brak windy" not in low:
            kwargs["elevator"] = True
        if any(k in low for k in ("brak barier", "bez barier", "podjazd", "parter bez schodów", "dostępne dla wózków")):
            kwargs["step_free"] = True
        if "tylko schody" in low:
            kwargs["step_free"] = False
        if "brak windy" in low:
            kwargs["elevator"] = False
        if "toaleta dla osób z niepełnosprawnościami" in low or "toaleta dostępna" in low:
            kwargs["accessible_toilet"] = True

    return AccessibilityInfo(**kwargs)


_venue_mem_cache: dict[tuple[str, str], tuple[float, float, str | None, str | None]] = {}
_GDANSK_PREFIX_RE = re.compile(r"^.*?,\s*gda[ńn]sk\s*,\s*(.+)$", re.IGNORECASE)


def extract_clean_street_address(address: str | None, venue_name: str = "") -> str | None:
    """Strip Trójmiasto-style '<Venue>, Gdańsk, <Street>' prefixes into a clean street address."""
    if not address or not address.strip():
        return None
    cleaned = address.strip()
    m = _GDANSK_PREFIX_RE.match(cleaned)
    if m:
        cleaned = m.group(1).strip()
    elif venue_name and cleaned.lower().startswith(venue_name.strip().lower() + ","):
        cleaned = cleaned[len(venue_name.strip()) + 1 :].strip()
    return cleaned or None


def _nominatim_street_variants(clean_street: str) -> list[str]:
    """Generate clean Nominatim query variants (dropping parentheticals and slash ranges)."""
    base = re.sub(r"\([^)]*\)", "", clean_street).strip(" ,")
    variants = [base] if base else []
    no_slash = re.sub(r"(\d+)\s*/\s*\d+", r"\1", base).strip()
    if no_slash and no_slash not in variants:
        variants.append(no_slash)
    return variants


def _venue_search_queries(venue_name: str, address: str | None) -> list[str]:
    venue = venue_name.strip()
    parts = [part.strip() for part in (address or "").split(",") if part.strip()]
    # JSON-LD sometimes includes the venue and city before the actual street.
    street_parts = [
        part for part in parts
        if strip_accents(part) not in {strip_accents(venue), "gdansk", "polska", "poland"}
    ]
    street = ", ".join(street_parts)
    queries = []
    if re.search(r"\d", street):
        queries.append(f"{street}, Gdańsk")
    if venue:
        queries.append(", ".join(filter(None, (venue, street, "Gdańsk"))))
        queries.append(f"{venue}, Gdańsk")
    if street:
        queries.append(f"{street}, Gdańsk")
    return list(dict.fromkeys(queries))


async def resolve_venue_location(
    venue_name: str,
    address: str | None = None,
    client: httpx.AsyncClient | None = None,
) -> tuple[float, float, str | None, str | None]:
    """Resolve (lat, lng, district, clean_address) using known venues, clean-street Nominatim, or district fallback."""
    v_low = venue_name.strip().lower()
    clean_street = extract_clean_street_address(address, venue_name)
    cache_key = (v_low, (clean_street or "").lower())
    if cache_key in _venue_mem_cache:
        return _venue_mem_cache[cache_key]

    combined_low = f"{v_low} {(address or '').strip().lower()}"
    # Prefer longest matching venue key so specific names beat short aliases like "nck"
    for key in sorted(KNOWN_VENUES_GDANSK.keys(), key=len, reverse=True):
        if key in v_low or (len(key) >= 6 and key in combined_low):
            lat, lng, dist, known_addr = KNOWN_VENUES_GDANSK[key]
            res = (lat, lng, dist, clean_street or known_addr)
            _venue_mem_cache[cache_key] = res
            return res

    # Geocode clean street address first (avoids Nominatim failing on duplicated venue prefixes!)
    if clean_street:
        for variant in _nominatim_street_variants(clean_street):
            geo_addr = await geocode_gdansk(f"{variant}, Gdańsk", client=client)
            if geo_addr is not None:
                res = (geo_addr.lat, geo_addr.lng, geo_addr.district or nearest_district_name(geo_addr.lat, geo_addr.lng), clean_street)
                _venue_mem_cache[cache_key] = res
                return res

    # Fallback to venue name in Gdańsk
    geo = await geocode_gdansk(f"{venue_name}, Gdańsk", client=client)
    if geo is not None:
        res = (geo.lat, geo.lng, geo.district or nearest_district_name(geo.lat, geo.lng), clean_street)
        _venue_mem_cache[cache_key] = res
        return res

    matched_dist = match_district_name(f"{venue_name} {clean_street or ''} {address or ''}")
    if matched_dist:
        lat, lng = resolve_district_coords(matched_dist)
        res = (lat, lng, matched_dist, clean_street)
        _venue_mem_cache[cache_key] = res
        return res

    res = (GDANSK_CENTER[0], GDANSK_CENTER[1], "Śródmieście", clean_street)
    _venue_mem_cache[cache_key] = res
    return res


_BAD_IMAGE_SUBSTRINGS = (
    ".svg",
    "favicon",
    "placeholder",
    "sprite",
    "1x1",
    "pixel",
    "blank.",
    "/logo",
    "logo.",
)


def normalize_image_url(raw: str | None, base_url: str) -> str | None:
    """Resolve and validate an event image URL strictly as http(s); reject icons/trackers."""
    if not raw or not isinstance(raw, str):
        return None
    candidate = raw.strip()
    if not candidate:
        return None
    # Handle srcset values like "https://.../a.jpg 1x, https://.../b.jpg 2x"
    if "," in candidate and " " in candidate.split(",", 1)[0]:
        candidate = candidate.split(",", 1)[0].strip()
    if " " in candidate and not candidate.startswith("http"):
        candidate = candidate.split(" ", 1)[0].strip()
    elif " " in candidate:
        first, rest = candidate.split(" ", 1)
        if re.fullmatch(r"\d+(?:w|x)", rest.strip()):
            candidate = first.strip()

    low_raw = candidate.lower()
    if low_raw.startswith(("data:", "javascript:", "mailto:", "tel:")):
        return None

    resolved = urljoin(base_url, candidate)
    parsed = urlsplit(resolved)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return None

    low_path = parsed.path.lower()
    if any(bad in low_path for bad in _BAD_IMAGE_SUBSTRINGS):
        return None
    return resolved


def _extract_jsonld_image(jsonld: dict[str, Any] | None, base_url: str) -> str | None:
    if not isinstance(jsonld, dict):
        return None
    img = jsonld.get("image")
    candidates: list[str] = []
    if isinstance(img, str):
        candidates.append(img)
    elif isinstance(img, list):
        for entry in img:
            if isinstance(entry, str):
                candidates.append(entry)
            elif isinstance(entry, dict) and isinstance(entry.get("url"), str):
                candidates.append(entry["url"])
    elif isinstance(img, dict) and isinstance(img.get("url"), str):
        candidates.append(img["url"])

    for cand in candidates:
        normalized = normalize_image_url(cand, base_url)
        if normalized:
            return normalized
    return None


def _extract_img_tag_url(img_el: Any, base_url: str) -> str | None:
    if img_el is None:
        return None
    for attr in ("data-src", "data-lazy-src", "data-original", "src", "data-srcset", "srcset"):
        val = img_el.get(attr)
        if isinstance(val, str) and val.strip():
            normalized = normalize_image_url(val, base_url)
            if normalized:
                return normalized
    return None


def extract_image_url(
    soup_or_tag: Any,
    base_url: str,
    *,
    jsonld: dict[str, Any] | None = None,
    selectors: tuple[str, ...] = (),
) -> str | None:
    """Extract the best real image URL from JSON-LD, OpenGraph/Twitter meta, or CSS selectors."""
    from_ld = _extract_jsonld_image(jsonld, base_url)
    if from_ld:
        return from_ld

    if soup_or_tag is not None:
        for meta_sel in (
            "meta[property='og:image']",
            "meta[property='og:image:secure_url']",
            "meta[name='twitter:image']",
        ):
            meta_el = soup_or_tag.select_one(meta_sel)
            if meta_el is not None:
                content = meta_el.get("content")
                if isinstance(content, str):
                    normalized = normalize_image_url(content, base_url)
                    if normalized:
                        return normalized

        for sel in selectors:
            for img_el in soup_or_tag.select(sel):
                normalized = _extract_img_tag_url(img_el, base_url)
                if normalized:
                    return normalized

    return None
