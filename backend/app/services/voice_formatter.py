"""Deterministic, zero-hallucination voice_summary builder for ElevenLabs Client Tools.

Guarantees compliance with task-desc.md:
- Never invents prices, end hours, or accessibility details.
- Explicitly marks missing source fields as "brak danych".
"""

from app.schemas import Event, PlanItem, ReturnLeg, UserMode, WeatherSummary


def _extract_hhmm(iso_or_hhmm: str) -> str:
    if "T" in iso_or_hhmm:
        return iso_or_hhmm.split("T", 1)[1][:5]
    return iso_or_hhmm[:5]


def _format_price_pl(event: Event) -> str:
    if event.price_pln is None:
        return "cena: brak danych"
    if event.price_pln == 0 or event.is_free:
        return "bezpłatnie (0 zł)"
    if float(event.price_pln).is_integer():
        return f"{int(event.price_pln)} zł"
    return f"{event.price_pln:.2f} zł"


def _format_accessibility_pl(event: Event) -> str:
    acc = event.accessibility
    parts: list[str] = []
    if acc.step_free is True:
        parts.append("brak schodów")
    elif acc.step_free is False:
        parts.append("uwaga: są schody")
    if acc.elevator is True:
        parts.append("jest winda")
    if acc.accessible_toilet is True:
        parts.append("toaleta dostępna")
    if acc.induction_loop is True:
        parts.append("pętla indukcyjna")
    if not parts:
        return "dostępność barier: brak danych"
    return ", ".join(parts)


def build_events_voice_summary(events: list[Event], user_mode: UserMode = "standard") -> str:
    """Concise factual summary of search results for ElevenLabs `search_events` client tool."""
    if not events:
        return "Nie znaleziono żadnych potwierdzonych wydarzeń spełniających te kryteria."

    top = events[:3]
    lines: list[str] = [f"Znaleziono {len(events)} propozycji (pokazuję na ekranie). Najlepsze z nich:"]
    for idx, ev in enumerate(top, start=1):
        start_hhmm = _extract_hhmm(ev.start_time)
        end_label = _extract_hhmm(ev.end_time) if ev.end_time else "godzina zakończenia: brak danych"
        loc = f"{ev.venue_name} ({ev.district})" if ev.district else ev.venue_name
        price_str = _format_price_pl(ev)
        extra = f", {_format_accessibility_pl(ev)}" if user_mode == "senior" else ""
        lines.append(f"{idx}) {ev.title} — start {start_hhmm} ({end_label}), {loc}, {price_str}{extra}.")
    return " ".join(lines)


def build_voice_summary(
    items: list[PlanItem],
    weather: WeatherSummary,
    total_cost_pln: float | None,
    has_unknown_prices: bool,
    user_mode: UserMode = "standard",
    known_cost_sum_pln: float = 0.0,
    return_leg: ReturnLeg | None = None,
    transport_cost_pln: float = 0.0,
) -> str:
    """Concise factual summary of a full DayPlan for ElevenLabs `build_day_plan` / `modify_day_plan`."""
    if not items:
        return (
            "Nie udało się ułożyć planu dla podanych ograniczeń. "
            "Spróbuj zwiększyć budżet, rozszerzyć godziny lub obszar."
        )

    parts: list[str] = [f"Gotowy plan dnia ({len(items)} pkt, widoczny już na mapie). {weather.description}"]

    for item in items:
        ev = item.event
        end_info = (
            f"do {_extract_hhmm(ev.end_time)}"
            if ev.end_time
            else "godzina zakończenia: brak danych"
        )
        transit_str = ""
        if item.transit_from_prev:
            leg = item.transit_from_prev
            if leg.mode == "walk":
                transit_str = f"dojście pieszo {leg.duration_min} min; "
            elif leg.mode in ("bike", "car"):
                mode_label = "rowerem" if leg.mode == "bike" else "autem"
                transit_str = f"dojazd {mode_label} {leg.duration_min} min; "
            else:
                stops_hint = (
                    f" ({leg.from_stop} -> {leg.to_stop})"
                    if leg.from_stop and leg.to_stop
                    else ""
                )
                transit_str = f"dojazd komunikacją {leg.duration_min} min{stops_hint}; "

        backup_str = (
            f" [Plan B na deszcz: {item.backup_indoor_event.title}]"
            if item.backup_indoor_event
            else ""
        )
        acc_str = f", {_format_accessibility_pl(ev)}" if user_mode == "senior" else ""

        if item.place_kind:
            hours_note = " Przed wyjściem sprawdź godziny dostępu." if ev.is_free is not True or item.place_opening_hours else ""
            parts.append(
                f"Punkt {item.order}: {ev.title}. Proponowana pora {item.scheduled_start}–{item.scheduled_end_est}, "
                f"{transit_str}{_format_price_pl(ev)}.{hours_note}"
            )
            continue

        parts.append(
            f"Punkt {item.order}: od {item.scheduled_start} ({end_info}) — {ev.title} w {ev.venue_name}, "
            f"{transit_str}{_format_price_pl(ev)}{acc_str}{backup_str}."
        )

    if return_leg:
        parts.append(
            f"Powrót do punktu startu: wyjście o {return_leg.departure_time}, "
            f"dotarcie około {return_leg.arrival_time}."
        )

    if weather.will_rain and any(
        item.event.is_indoor is not True and not item.backup_indoor_event for item in items
    ):
        parts.append("Dla części punktów nie znalazłem pasującego zamiennika pod dachem.")

    transport_note = ""
    if transport_cost_pln > 0:
        t_str = f"{int(transport_cost_pln)}" if float(transport_cost_pln).is_integer() else f"{transport_cost_pln:.2f}"
        transport_note = f" (w tym szacowany dojazd: {t_str} zł)"

    if has_unknown_prices or total_cost_pln is None:
        parts.append(
            f"Suma znanych cen: {known_cost_sum_pln:.0f} zł{transport_note} (dla części punktów brakuje ceny)."
        )
    else:
        parts.append(f"Łączny koszt planu: {total_cost_pln:.0f} zł{transport_note}.")

    return " ".join(parts)
