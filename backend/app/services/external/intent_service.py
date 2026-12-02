"""Non-LLM intent parser for Polish/English/Ukrainian itinerary modifications (with optional Jev slot)."""

import re
import unicodedata
from datetime import date, datetime, timedelta

from app.config import get_settings
from app.db import WARSAW
from app.schemas import PlanModifiers, TransportMode


def _norm(text: str) -> str:
    lowered = text.lower().replace("ł", "l")
    return "".join(
        ch for ch in unicodedata.normalize("NFD", lowered) if unicodedata.category(ch) != "Mn"
    )


_CATEGORY_SYNONYMS: dict[str, list[str]] = {
    "sport": ["sport", "ruch", "biegan", "spacer", "rower", "joga", "silown", "basen", "gym"],
    "muzyka": ["muzyk", "koncert", "jazz", "rock", "spiew", "music", "concert"],
    "kultura": ["kultur", "muzeum", "wystaw", "teatr", "spektakl", "kino", "film", "museum"],
    "warsztaty": ["warsztat", "rekodziel", "kurs", "ceramik", "workshop"],
    "rodzina": ["dziec", "rodzin", "kids", "family", "bajk"],
}

_WEEKDAYS = (
    ("poniedzialek", "monday"),
    ("wtorek", "tuesday"),
    ("srode", "sroda", "wednesday"),
    ("czwartek", "thursday"),
    ("piatek", "friday"),
    ("sobote", "sobota", "saturday"),
    ("niedziele", "niedziela", "sunday"),
)

NEARBY_RADIUS_KM = 2.0
MEDIUM_RADIUS_KM = 5.0
WIDER_RADIUS_KM = 10.0
_NEARBY = re.compile(
    r"\b(?:blisko|blizej|za daleko|nie\s*daleko|w poblizu|w okolicy|obok|closer|nearby|ближче)\b"
)
_WIDER = re.compile(
    r"\b(?:daleko|dalej od (?:mnie|startu)|moze byc dalej|szersz\w* (?:obszar|promien)|farther away)\b"
)
_EXPAND_AREA = re.compile(r"\b(?:rozszerz\w*|powieksz\w*|zwieksz\w*)\s+(?:obszar|promien)\b")
_MEDIUM = re.compile(
    r"\b(?:srednio blisko|sredni\w* (?:odleglosc\w*|promien)|troche dalej|posrodku|po srodku)\b"
)
_RADIUS = re.compile(r"\b(\d+(?:[.,]\d+)?)\s*(?:km|kilometr\w*)\b")
_SPOKEN_RADIUS = re.compile(r"\bpromieniu\s+(?:(jednego|jeden|dwoch|dwa|trzech|trzy)\s+)?kilometr\w*\b")
_RADIUS_NUMBERS = {"jednego": 1.0, "jeden": 1.0, "dwoch": 2.0, "dwa": 2.0, "trzech": 3.0, "trzy": 3.0}
_IGNORE_BUDGET = re.compile(
    r"\b(?:(?:olej|pomin|zignoruj|odpusc|zdejmij|usun|znies|ignore|remove)\s+(?:limit\s+)?budzet\w*"
    r"|budzet\w*\s*[:=]?\s*(?:bez\s+(?:limitu|ograniczen)\b|nieograniczon\w*\b|200\s*\+)"
    r"|bez limitu\b(?!\s+(?:odleglosc\w*|promien\w*|czasu)\b)|bez ograniczen budzet\w*\b"
    r"|ignore (?:the )?budget\b|no budget limit\b|unlimited budget\b)"
)
_IGNORE_DISTANCE = re.compile(
    r"\b(?:najblizsz\w*|nearest|bez limitu odleglosci|bez limitu promienia"
    r"|nie (?:musi\w*|trzeba) (?:byc )?blisko(?: mnie)?"
    r"|(?:olej|pomin|zignoruj|ignore)\s+(?:the\s+)?(?:kilometr\w*|odleglosc|promien|distance))\b"
)


def ignores_budget(text: str) -> bool:
    return bool(_IGNORE_BUDGET.search(_norm(text)))


def ignores_distance(text: str) -> bool:
    return bool(_IGNORE_DISTANCE.search(_norm(text)))


_TRANSPORT = re.compile(
    r"\b(?:(?P<walk>pieszo|piechota|spacerem|na nogach|walk|on foot)"
    r"|(?P<bike>rowerem|na rowerze|rower|bike|bicycle)"
    r"|(?P<car>autem|samochodem|samochod|car|drive)"
    r"|(?P<transit>tramwajem|autobusem|komunikacj\w*|ztm|transit))\b"
)
_NEGATIVE_TRANSPORT = re.compile(
    r"\b(?:bez|no|without|nie\s+(?:chce|bede|wrzucaj(?: mi)?|jade|ide)"
    r"(?:\s+(?:jechac|isc|podrozowac))?)\s*$"
)


def parse_transport_mode(text: str) -> TransportMode | None:
    normalized = _norm(text)
    modes: tuple[TransportMode, ...] = ("walk", "bike", "car", "transit")
    for match in reversed(list(_TRANSPORT.finditer(normalized))):
        if not _NEGATIVE_TRANSPORT.search(normalized[:match.start()]):
            return next(mode for mode in modes if match[mode] is not None)
    return None


def parse_distance_preference(text: str) -> tuple[bool, float] | None:
    norm = _norm(text)
    medium = bool(_MEDIUM.search(norm))
    nearby = not medium and bool(_NEARBY.search(norm))
    radius = _RADIUS.search(norm)
    if radius:
        distance = float(radius[1].replace(",", "."))
        return distance <= NEARBY_RADIUS_KM, distance
    if spoken := _SPOKEN_RADIUS.search(norm):
        distance = _RADIUS_NUMBERS.get(spoken[1], 1.0)
        return distance <= NEARBY_RADIUS_KM, distance
    if _EXPAND_AREA.search(norm):
        return False, WIDER_RADIUS_KM
    if ignores_distance(norm):
        return None
    if nearby:
        return True, NEARBY_RADIUS_KM
    if medium:
        return False, MEDIUM_RADIUS_KM
    if _WIDER.search(norm):
        return False, WIDER_RADIUS_KM
    return None


def _parse_plan_date(norm: str, today: date) -> date | None:
    explicit = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", norm)
    if explicit:
        try:
            return date.fromisoformat(explicit[1])
        except ValueError:
            return None

    short_date = re.search(
        r"(?:^\s*|\b(?:na|dnia)\s+)(\d{1,2})\.(\d{2})(?![.\d]|\s*(?:zl|pln|km)\b)",
        norm,
    )
    if short_date:
        for year in (today.year, today.year + 1):
            try:
                target = date(year, int(short_date[2]), int(short_date[1]))
            except ValueError:
                continue
            if target >= today:
                return target

    if re.search(r"\b(?:pojutrze|day after tomorrow)\b", norm):
        return today + timedelta(days=2)
    if re.search(r"\b(?:jutro|tomorrow|завтра)\b", norm):
        return today + timedelta(days=1)
    if re.search(r"\b(?:dzis|dzisiaj|today)\b", norm):
        return today

    for weekday, names in enumerate(_WEEKDAYS):
        if re.search(rf"\b(?:{'|'.join(names)})\b", norm):
            days_ahead = (weekday - today.weekday()) % 7 or 7
            return today + timedelta(days=days_ahead)
    return None


def parse_plan_rules(instruction: str) -> PlanModifiers:
    """Parse without the optional external intent service."""
    norm = _norm(instruction)
    mods = PlanModifiers()

    target_date = _parse_plan_date(norm, datetime.now(WARSAW).date())
    if target_date is not None:
        mods.date = target_date.isoformat()

    if re.search(r"\b(?:inny plan|cos innego|inne propozycje|wymien plan|another plan)\b", norm):
        mods.different_plan = True

    distance = parse_distance_preference(norm)
    if distance is not None:
        mods.closer, mods.max_distance_km = distance

    # 2. Budget ("za darmo", "bezpłatnie", "nie mam kasy", "taniej", "do 30 zł", "free")
    if any(
        kw in norm
        for kw in ("za darmo", "bezplat", "darmow", "0 zl", "zero zl", "nie mam kasy", "bez kasy", "free", "bezkoshtovno")
    ):
        mods.cheaper = True
        mods.max_budget = 0.0
    elif any(kw in norm for kw in ("taniej", "za drogo", "mniejszy budzet", "cheaper")):
        mods.cheaper = True

    budget_match = re.search(r"(?:maks(?:ymalnie)?|max|budzet)\s*(\d+(?:[.,]\d+)?)(?![\d:.,])(?:\s*(?:zl|pln))?(?!\s*km)", norm)
    if budget_match:
        mods.max_budget = float(budget_match.group(1).replace(",", "."))
        mods.cheaper = True
    else:
        zl_match = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:zl|pln)", norm)
        if zl_match:
            mods.max_budget = float(zl_match.group(1).replace(",", "."))

    # 3. Time window cuts ("bez wieczoru", "bez rana", "do 17", "od 14")
    if any(kw in norm for kw in ("bez wieczor", "wczesniej skoncz", "nie wieczor", "no evening")):
        mods.end_time = "17:30"
    if any(kw in norm for kw in ("bez rana", "bez porank", "pozniej zacz", "no morning")):
        mods.start_time = "12:00"

    until_match = re.search(r"\bdo\s+(\d{1,2})(?::(\d{2}))?(?:\s*godz|\b)", norm)
    if until_match and "zl" not in norm[until_match.start() : until_match.end() + 5]:
        hour = int(until_match.group(1))
        minute = until_match.group(2) or "00"
        if 6 <= hour <= 23:
            mods.end_time = f"{hour:02d}:{minute}"

    from_match = re.search(r"\bod\s+(\d{1,2})(?::(\d{2}))?\b", norm)
    if from_match:
        hour = int(from_match.group(1))
        minute = from_match.group(2) or "00"
        if 5 <= hour <= 23:
            mods.start_time = f"{hour:02d}:{minute}"

    # 4. Rain / Indoor ("pod dachem", "pada", "deszcz", "indoor", "plan b")
    if any(
        kw in norm
        for kw in ("pod dachem", "w srodku", "w budynku", "deszcz", "pada", "plan b", "indoor", "rain", "doshch")
    ):
        mods.indoor_only = True

    # 5. Transfers & Accessibility ("bez przesiadek", "winda", "bez schodów", "wózek", "o lasce")
    if any(kw in norm for kw in ("bez przesiad", "jednym tramwaj", "jednym autobus", "no transfer")):
        mods.avoid_transfers = True

    if any(
        kw in norm
        for kw in ("bez schod", "wind", "wozek", "wozkiem", "o lasce", "barier", "niepelnosprawn", "petla indukcyjn")
    ):
        mods.accessibility_needed = True

    mods.transport_mode = parse_transport_mode(norm)

    # 6. Category inclusions & negations ("bez sportu", "nie chcę muzyki" vs "więcej muzyki")
    for cat, stems in _CATEGORY_SYNONYMS.items():
        for stem in stems:
            if re.search(rf"(?:bez|nie\s+\w*\s*|no|without)\s+{stem}", norm):
                if cat not in mods.exclude_categories:
                    mods.exclude_categories.append(cat)
            elif stem in norm and cat not in mods.exclude_categories:
                if cat not in mods.include_categories:
                    mods.include_categories.append(cat)

    return mods


async def _try_parse_with_jev(instruction: str, base_mods: PlanModifiers) -> PlanModifiers | None:
    """Optional stretch-goal hook: activates only if TYPESAFE_API_KEY and typesafe-sdk are installed."""
    api_key = get_settings().typesafe_api_key
    if not api_key:
        return None
    try:
        from typesafe_sdk import Noul, TypeSafeClient  # type: ignore[import-not-found]
    except ImportError:
        return None

    try:
        client = TypeSafeClient(api_key=api_key)
        resp = client.system_one(
            state=instruction,
            questions={
                "closer": Noul(instructions="User wants activities closer to their location or shorter travel"),
                "cheaper": Noul(instructions="User wants cheaper or free activities"),
                "remove_evening": Noul(instructions="User wants to remove evening activities or finish earlier"),
                "indoor_only": Noul(instructions="User wants indoor activities or mentions rain/bad weather"),
                "avoid_transfers": Noul(instructions="User wants to avoid public transport transfers"),
            },
        )
        merged = base_mods.model_copy(deep=True)
        if merged.max_distance_km is None and resp.nouls["closer"].noul >= 0.65:
            merged.closer = True
            merged.max_distance_km = NEARBY_RADIUS_KM
        if resp.nouls["cheaper"].noul >= 0.65:
            merged.cheaper = True
        if resp.nouls["remove_evening"].noul >= 0.65 and not merged.end_time:
            merged.end_time = "17:30"
        if resp.nouls["indoor_only"].noul >= 0.65:
            merged.indoor_only = True
        if resp.nouls["avoid_transfers"].noul >= 0.65:
            merged.avoid_transfers = True
        return merged
    except Exception:
        return None


async def parse_modify_instruction(instruction: str) -> PlanModifiers:
    """Parse free-text plan modification command into typed PlanModifiers (0% generative LLM)."""
    cleaned = instruction.strip()
    if not cleaned:
        return PlanModifiers()

    rule_mods = parse_plan_rules(cleaned)
    jev_mods = await _try_parse_with_jev(cleaned, rule_mods)
    return jev_mods or rule_mods
