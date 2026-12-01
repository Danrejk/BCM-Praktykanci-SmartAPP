"""Zero-LLM multilingual semantic search (PL / EN / UK / CSB) for Gdańsk events."""

from __future__ import annotations

import os
import re
from typing import Any

from app.schemas import Event
from app.services.data.normalization import strip_accents

# Cross-lingual concept clusters covering Polish, English, Ukrainian, and Kashubian stems
CONCEPT_CLUSTERS: dict[str, tuple[str, ...]] = {
    "muzyka": (
        "muzyk", "koncert", "jazz", "rock", "pop", "spiew", "chor", "filharmoni",
        "opera", "recital", "jam", "music", "concert", "live", "song",
        "музик", "концерт", "спів", "джаз", "пісн",
        "muzyk", "koncert", "spiew", "mùzyk", "kòncert", "spiéw",
    ),
    "sport": (
        "sport", "ruch", "spacer", "bieg", "rower", "joga", "taniec", "trening",
        "aktywn", "szach", "planszow", "walk", "run", "yoga", "dance", "fitness",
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
}

_WORD_RE = re.compile(r"\w+")
_embedder: Any = None
_embedder_failed = False
_event_vec_cache: dict[str, Any] = {}
_query_vec_cache: dict[str, Any] = {}


def _tokens(text: str) -> list[str]:
    norm = strip_accents(text)
    return [tok for tok in _WORD_RE.findall(norm) if len(tok) >= 2 and tok not in _STOPWORDS]


def _prefix_match(q_tok: str, text: str, text_tokens: list[str]) -> bool:
    if q_tok in text:
        return True
    if len(q_tok) >= 5:
        stem = q_tok[:5]
        return any(t.startswith(stem) for t in text_tokens)
    return False


def _lexical_score(event: Event, query: str) -> float:
    q_tokens = _tokens(query)
    if not q_tokens:
        return 0.0

    title_norm = strip_accents(event.title)
    cat_norm = strip_accents(event.category)
    desc_norm = strip_accents(event.description or "")
    venue_norm = strip_accents(event.venue_name)
    all_norm = f"{title_norm} {cat_norm} {desc_norm} {venue_norm}"
    all_tokens = _tokens(all_norm)
    title_tokens = _tokens(title_norm)

    score = 0.0
    for tok in q_tokens:
        if _prefix_match(tok, title_norm, title_tokens):
            score += 2.0
        elif tok in cat_norm:
            score += 1.8
        elif _prefix_match(tok, desc_norm, all_tokens):
            score += 1.0
        elif tok in venue_norm:
            score += 0.8

    # Cross-lingual concept cluster expansion
    q_norm = strip_accents(query)
    for cat, stems in _NORMALIZED_CLUSTERS.items():
        if any(s in q_norm or any(t.startswith(s[:4]) for t in q_tokens if len(s) >= 4) for s in stems):
            if cat_norm == cat or any(s in all_norm for s in stems):
                score += 1.5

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
    """Compute multilingual relevance score for search & planner ranking (0.0 if unrelated)."""
    if not query or not query.strip():
        return 0.0
    lex = _lexical_score(event, query)
    dense = _dense_score(event, query)
    return round(lex + dense, 4)
