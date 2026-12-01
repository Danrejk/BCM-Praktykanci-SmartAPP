"""Zero-LLM multilingual semantic search (PL / EN / UK / CSB) for Gdańsk events."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from typing import Any

from app.schemas import Event
from app.services.data.normalization import strip_accents

# Cross-lingual concept clusters covering Polish, English, Ukrainian, and Kashubian stems
CONCEPT_CLUSTERS: dict[str, tuple[str, ...]] = {
    "muzyka": (
        "muzyk", "muzycz", "koncert", "jazz", "rock", "pop", "spiew", "filharmoni",
        "opera", "recital", "jam", "music", "concert", "live", "song",
        "музик", "концерт", "спів", "джаз", "пісн",
        "muzyk", "koncert", "spiew", "mùzyk", "kòncert", "spiéw",
    ),
    "sport": (
        "sport", "ruch", "spacer", "bieg", "rower", "joga", "taniec", "trening",
        "aktywn", "szach", "planszow", "walk", "run", "yoga", "dance", "fitness",
        "plywa", "basen", "swim", "pool", "cycling", "плаван", "велосипед",
        "active", "chess", "movement",
        "спорт", "рух", "прогулянк", "біг", "йога", "танц", "шах",
        "rëch", "szpacer", "spòrt",
    ),
    "kultura": (
        "kultur", "teatr", "spektakl", "wystaw", "muzeum", "kino", "film", "sztuk",
        "literatur", "ksiazk", "poezj", "culture", "theatre", "theater",
        "exhibition", "museum", "cinema", "movie", "art", "book",
        "культур", "театр", "виставк", "музей", "кіно", "мистецтв", "книг",
        "kùltur", "wëstaw",
    ),
    "warsztaty": (
        "warsztat", "rekodziel", "ceramik", "kurs", "pracowni", "tworcz",
        "plastycz", "diy", "amigurumi", "workshop", "craft", "pottery",
        "creative", "class",
        "майстер", "рукоділл", "керамік", "творч", "воркшоп",
        "wôrsztat",
    ),
    "rodzina": (
        "rodzin", "dziec", "bajk", "bajeczk", "mikolajk", "teatrzyk", "maluch",
        "rodzic", "family", "kids", "children", "toddler",
        "сім'я", "родин", "діт", "дит", "казк",
        "ròdzëzn", "dzec",
    ),
    "spotkania": (
        "spotkani", "wyklad", "prelekcj", "dyskusj", "klub", "rozmow", "ludzi",
        "integracj", "filozof", "meetup", "meeting", "lecture", "talk", "social",
        "people", "community",
        "зустріч", "лекці", "розмов", "люд", "спільнот",
        "spòtkani",
    ),
}

_NORMALIZED_CLUSTERS: dict[str, tuple[str, ...]] = {
    cat: tuple(strip_accents(stem) for stem in stems)
    for cat, stems in CONCEPT_CLUSTERS.items()
}

_STOPWORDS = {
    "i", "w", "z", "na", "do", "od", "po", "dla", "o", "lub", "and", "or",
    "in", "the", "a", "an", "for", "to", "with", "та", "і", "в", "на", "з", "для",
    "mam", "ochote", "chce", "wole", "szukam", "pokaz", "zaproponuj", "poprosze", "interesuje",
    "prosze", "zrob", "zaplanuj", "znajdz", "cos", "czegos", "czyms", "mi", "mnie", "sie",
    "jakis", "jakies", "jakiegos", "jakie", "jakas", "troche", "wiecej", "tylko",
    "tez", "zamiast", "tego", "tym", "zmien", "temat", "dzis", "dzisiaj", "jutro", "plan", "dzien", "czasu",
    "gdansk", "gdansku", "gdanska", "wydarzenia", "wydarzen", "eventy", "eventow", "atrakcje", "atrakcji",
    "miejsca", "miejsc", "miejskie", "ciekawe", "ciekawego", "interesujace", "inne",
    "dowolne", "dowolny", "dowolnie", "cokolwiek", "wszystko", "obojetnie", "niespodzianka", "niespodzianke",
    "zaskocz", "myslec", "nie", "wiem", "organizowany", "zorganizowany", "organizowane",
    "blisko", "blizej", "dalej", "poblizu", "okolicy", "km", "zl", "pln", "okolo",
    "pod", "dachem", "deszcz", "pada", "wieczoru", "rana", "barier", "przesiadek", "albo",
    "limit", "limitu", "budzet", "darmowe", "darmowych", "bezplatnie", "darmo",
    "which", "please", "want", "find", "show", "something", "anything", "today", "tomorrow",
    "interesting", "events", "surprise", "me", "live", "more", "some", "whatever",
    "хочу", "знайди", "щось", "будь", "ласка", "сьогодні", "завтра",
}

_GENERAL_TOPICS = {
    "muzyka": ("muzyk", "muzycz", "music", "музик"),
    "sport": ("sport", "ruch", "porusz", "pocwicz", "aktyw", "active", "movement", "спорт", "рух", "rech"),
    "kultura": ("kultur", "culture", "культур"),
    "warsztaty": ("warsztat", "workshop", "воркшоп"),
    "rodzina": ("rodzin", "dziec", "kids", "family", "children", "родин", "дит", "діт", "сім"),
    "spotkania": ("spotkani", "meeting", "meetup", "зустріч"),
}
_TERM_ALIASES = (
    ("koncert", "concert", "recital", "концерт"),
    ("jazz", "джаз"),
    ("joga", "jogi", "joge", "yoga", "йога"),
    ("bieg", "run", "running", "біг"),
    ("plywa", "basen", "swim", "pool", "плаван"),
    ("rower", "cycling", "велосипед"),
    ("ceram", "pottery", "керамік"),
    ("wystaw", "exhibition", "виставк"),
    ("spacer", "walk", "прогулянк", "szpacer"),
)
_OPEN_QUERY = re.compile(r"\b(?:co sie dzieje|co robic|co warto zobaczyc|what to do|what's on|що робити)\b")
_CULTURAL_FORMAT = re.compile(r"^(?:wystaw\w*|exhibition|вистав\w*|film|spektakl)\b")
_NEGATION = re.compile(
    r"\b(?:bez|nie chce|nie lubie|oprocz|without|no|без)\s+"
    r"(\w+(?:\s+(?:i|and|lub|or)\s+(?!(?:chce|wole|pokaz|zaproponuj|szukam)\b)\w+)*)"
)
_ALTERNATIVE = re.compile(r"[,;/]|\b(?:i|lub|albo|and|or|та|або)\b")
_WORD_RE = re.compile(r"\w+")
_embedder: Any = None
_embedder_failed = False
_event_vec_cache: dict[str, Any] = {}
_query_vec_cache: dict[str, Any] = {}


def _tokens(text: str) -> list[str]:
    norm = strip_accents(text)
    return [tok for tok in _WORD_RE.findall(norm) if len(tok) >= 2 and not tok.isdecimal() and tok not in _STOPWORDS]


def _has_stem(word: str, stem: str) -> bool:
    can_inflect = len(stem) >= 4 or (len(stem) == 3 and not stem.isascii())
    return word == stem or (can_inflect and word.startswith(stem))


def _topic(word: str) -> str | None:
    return next((topic for topic, stems in _GENERAL_TOPICS.items()
                 if any(_has_stem(word, stem) for stem in stems)), None)


def _concepts(words: list[str] | tuple[str, ...]) -> set[str]:
    return {topic for topic, stems in _NORMALIZED_CLUSTERS.items()
            if any(_has_stem(word, stem) for word in words for stem in stems)}


def _forms(word: str) -> tuple[str, ...]:
    return next((aliases for aliases in _TERM_ALIASES
                 if any(_has_stem(word, alias) for alias in aliases)), (word,))


def _matches_term(word: str, words: list[str]) -> bool:
    return any(
        _has_stem(candidate, alias) or
        (len(alias) >= 5 and len(candidate) >= 4 and candidate[:5] == alias[:5]) or
        (len(alias) >= 5 and len(candidate) == 4 and alias.startswith(candidate))
        for alias in _forms(word) for candidate in words
    )


@dataclass(frozen=True)
class EventPreferences:
    query: str = ""
    alternatives: tuple[tuple[str, ...], ...] = ()
    excluded_terms: tuple[str, ...] = ()
    include_categories: tuple[str, ...] = ()
    exclude_categories: tuple[str, ...] = ()

    @classmethod
    def parse(
        cls, query: str | None, *, include_categories: tuple[str, ...] = (),
        exclude_categories: tuple[str, ...] = (),
    ) -> EventPreferences:
        normalized = _OPEN_QUERY.sub(" ", strip_accents(query or ""))
        normalized = re.sub(r"\blive music\b", "koncert", normalized)
        exclusions = tuple(word for match in _NEGATION.finditer(normalized) for word in _tokens(match[1]))
        positive = _NEGATION.sub(" ", normalized)
        groups = [tuple(dict.fromkeys(tokens)) for part in _ALTERNATIVE.split(positive) if (tokens := _tokens(part))]
        # A specific request can arrive with a duplicate broad category from the notepad.
        if not re.search(r"\b(?:lub|albo|or|або)\b", positive):
            refined = _concepts(tuple(word for group in groups for word in group if _topic(word) is None))
            groups = [group for group in groups if not all(_topic(word) in refined for word in group)]
        return cls(positive, tuple(dict.fromkeys(groups)), exclusions, include_categories, exclude_categories)

    @property
    def has_preferences(self) -> bool:
        return bool(self.alternatives or self.excluded_terms or self.include_categories or self.exclude_categories)

    @property
    def has_known_topic(self) -> bool:
        return any(_topic(word) or _concepts((word,)) for group in self.alternatives for word in group)

    def match(self, title: str, category: str, description: str | None = None) -> float | None:
        title_words = _tokens(title)
        description_words = _tokens(description or "")
        category = strip_accents(category)
        category_words = _tokens(category)
        topics = _concepts(title_words) | {category}
        topics.update(topic for word in category_words if (topic := _topic(word)) is not None)
        is_cultural_format = bool(_CULTURAL_FORMAT.match(strip_accents(title).strip()))
        if is_cultural_format:
            topics.difference_update(("sport", "muzyka"))
            topics.add("kultura")
        if self.include_categories and not any(
            strip_accents(item) in topics or _topic(strip_accents(item)) in topics
            for item in self.include_categories
        ):
            return None
        if any(strip_accents(item) in topics or _topic(strip_accents(item)) in topics
               for item in self.exclude_categories):
            return None
        if any(
            _topic(word) in topics or _matches_term(word, title_words)
            for word in self.excluded_terms
        ):
            return None
        if not self.alternatives:
            return 0.0

        def term_score(word: str) -> float:
            if (topic := _topic(word)) is not None:
                return 2.0 if topic in topics else 0.0
            concepts = _concepts((word,))
            if is_cultural_format and concepts and not concepts & topics:
                return 0.0
            if _matches_term(word, title_words):
                return 3.0
            if _matches_term(word, category_words):
                return 2.0
            if (not concepts or concepts & topics) and _matches_term(word, description_words):
                return 1.0
            # Providers may give only a category for a generic concert listing.
            if _forms(word)[0] == "koncert" and "muzyka" in topics and "warsztaty" not in topics:
                return 1.0
            return 0.0

        scores = ([term_score(word) for word in group] for group in self.alternatives)
        return max((sum(group) for group in scores if all(group)), default=None)

    def score(self, event: Event) -> float | None:
        score = self.match(event.title, event.category, event.description)
        if score is not None and self.alternatives:
            return round(score + _dense_score(event, self.query), 4)
        return score


def _get_embedder() -> Any:
    global _embedder, _embedder_failed
    if _embedder_failed:
        return None
    if os.getenv("FASTEMBED_DISABLE") == "1" or "PYTEST_CURRENT_TEST" in os.environ:
        return None
    if _embedder is None:
        try:
            from fastembed import TextEmbedding

            _embedder = TextEmbedding("intfloat/multilingual-e5-small")
        except Exception:
            _embedder_failed = True
            return None
    return _embedder


def _dense_score(event: Event, query: str) -> float:
    embedder = _get_embedder()
    if embedder is None:
        return 0.0
    try:
        import numpy as np

        if event.id not in _event_vec_cache:
            passage = f"passage: {event.title}. {event.category}. {event.description or ''}. {event.venue_name}"
            _event_vec_cache[event.id] = next(iter(embedder.embed([passage])))

        q_key = query.strip().lower()
        if q_key not in _query_vec_cache:
            _query_vec_cache[q_key] = next(iter(embedder.embed([f"query: {query.strip()}"])))

        e_vec = _event_vec_cache[event.id]
        q_vec = _query_vec_cache[q_key]
        cos = float(np.dot(e_vec, q_vec))
        # Calibrate so unrelated pairs (~0.74) score 0.0 and genuine matches (>0.80) boost ranking
        return max(0.0, (cos - 0.80) / 0.20) * 1.5
    except Exception:
        return 0.0


def score_query_relevance(event: Event, query: str | None) -> float:
    """Compatibility score for callers that represent unrelated events as zero."""
    return EventPreferences.parse(query).score(event) or 0.0
