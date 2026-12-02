"""Automated unit & contract tests for the API & ElevenLabs layer."""

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app
from app.schemas import AccessibilityInfo, Event, PlanItem, TransitLeg, WeatherSummary
from app.services.external.elevenlabs import fetch_conversation_token
from app.services.external.geocoding import match_district_name, resolve_district_coords
from app.services.external.intent_service import parse_modify_instruction
from app.services.external.transit import (
    FALLBACK_ZTM_STOPS,
    build_transit_leg,
    estimate_transit_fast,
)
from app.services.external.weather import clear_weather_cache, get_weather_for_window
from app.services.voice_formatter import build_events_voice_summary, build_voice_summary


def test_polish_inflected_gdansk_districts() -> None:
    assert match_district_name("Mieszkam na Zaspie") == "Zaspa"
    assert match_district_name("we Wrzeszczu") == "Wrzeszcz"
    assert match_district_name("na Oruni") == "Orunia"
    assert match_district_name("Morena") == "Morena"
    assert match_district_name("na Przymorzu") == "Przymorze"
    assert match_district_name("w Śródmieściu") == "Śródmieście"

    zaspa_lat, zaspa_lng = resolve_district_coords("na Zaspie")
    assert 54.38 < zaspa_lat < 54.41
    assert 18.59 < zaspa_lng < 18.62


async def test_intent_service_polish_negations_and_constraints() -> None:
    mods = await parse_modify_instruction(
        "Poproszę coś bliżej domu, bez wieczoru, za darmo i pod dachem"
    )
    assert mods.closer is True
    assert mods.end_time == "17:30"
    assert mods.max_budget == 0.0
    assert mods.cheaper is True
    assert mods.indoor_only is True

    mods2 = await parse_modify_instruction(
        "budżet do 45 zł, bez przesiadek, chodzę o lasce, nie chcę sportu"
    )
    assert mods2.max_budget == 45.0
    assert mods2.avoid_transfers is True
    assert mods2.accessibility_needed is True
    assert "sport" in mods2.exclude_categories


def test_voice_formatter_never_hallucinates_missing_fields() -> None:
    unknown_event = Event(
        id="ev-1",
        title="Spotkanie sąsiedzkie na Oruni",
        category="kultura",
        start_time="2026-12-01T16:00:00",
        end_time=None,
        price_pln=None,
        venue_name="Dom Sąsiedzki Gościnna Przystań",
        district="Orunia",
        lat=54.3245,
        lng=18.6388,
        is_indoor=True,
        accessibility=AccessibilityInfo(step_free=True, elevator=False),
        source_name="Kluby Sąsiedzkie Gdańsk",
        source_url="https://example.org/goscinna-przystan",
    )

    search_text = build_events_voice_summary([unknown_event], user_mode="senior")
    assert "cena: brak danych" in search_text
    assert "godzina zakończenia: brak danych" in search_text
    assert "0 zł" not in search_text
    assert "brak schodów" in search_text

    item = PlanItem(
        order=1,
        scheduled_start="16:00",
        scheduled_end_est="17:30",
        event=unknown_event,
        transit_from_prev=TransitLeg(
            mode="walk",
            duration_min=8,
            distance_km=0.45,
            route_url="https://www.google.com/maps/dir/?api=1&travelmode=walking",
        ),
    )
    weather = WeatherSummary(
        will_rain=False,
        temp_c=6.5,
        rain_hours=[],
        description="Bez opadów w zaplanowanych godzinach (ok. 6.5°C).",
    )
    plan_text = build_voice_summary(
        items=[item],
        weather=weather,
        total_cost_pln=None,
        has_unknown_prices=True,
        user_mode="senior",
        known_cost_sum_pln=0.0,
    )
    assert "cena: brak danych" in plan_text
    assert "godzina zakończenia: brak danych" in plan_text
    assert "dla części punktów brakuje ceny" in plan_text


async def test_transit_senior_walk_speed_and_ztm_stops(monkeypatch: pytest.MonkeyPatch) -> None:
    # Zaspa -> Śródmieście (~5.4 km straight line -> transit leg)
    std_min, _ = estimate_transit_fast(54.3941, 18.6042, 54.3965, 18.6050, senior_mode=False)
    sen_min, _ = estimate_transit_fast(54.3941, 18.6042, 54.3965, 18.6050, senior_mode=True)
    assert sen_min >= std_min

    async def _mock_stops(client=None):
        return FALLBACK_ZTM_STOPS

    monkeypatch.setattr("app.services.external.transit.ensure_ztm_stops_loaded", _mock_stops)

    leg = await build_transit_leg(54.3941, 18.6042, 54.3520, 18.6466, senior_mode=True)
    assert leg.mode == "transit"
    assert leg.from_stop is not None
    assert leg.to_stop is not None
    assert "travelmode=transit" in leg.route_url


async def test_weather_window_rain_detection() -> None:
    clear_weather_cache()
    mock_payload = {
        "hourly": {
            "time": [
                "2026-12-01T10:00",
                "2026-12-01T14:00",
                "2026-12-01T15:00",
                "2026-12-01T16:00",
            ],
            "temperature_2m": [5.0, 7.0, 6.0, 5.0],
            "precipitation": [0.9, 0.0, 0.8, 0.0],
            "precipitation_probability": [80, 10, 75, 20],
            "weather_code": [61, 1, 61, 2],
        }
    }
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json=mock_payload))
    async with httpx.AsyncClient(transport=transport) as mock_client:
        summary = await get_weather_for_window(
            date_str="2026-12-01",
            start_time="13:00",
            end_time="17:00",
            client=mock_client,
        )

    assert summary.will_rain is True
    assert summary.rain_hours == ["15:00"]
    assert summary.temp_c == 6.0
    clear_weather_cache()


async def test_elevenlabs_token_endpoint_and_key_safety(monkeypatch: pytest.MonkeyPatch) -> None:
    # 1) Without .env credentials, FastAPI health works and /api/elevenlabs/token returns clean 503
    monkeypatch.setattr(
        "app.services.external.elevenlabs.get_settings",
        lambda: Settings(_env_file=None, elevenlabs_api_key="", elevenlabs_agent_id=""),
    )
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        missing_res = client.get("/api/elevenlabs/token")
        assert missing_res.status_code == 503

    # 2) With valid settings & mocked ElevenLabs API, secret key is NEVER leaked in response
    secret_key = "sk_super_secret_do_not_leak"
    cfg = Settings(
        elevenlabs_api_key=secret_key,
        elevenlabs_agent_id="agent_gdansk_123",
        elevenlabs_voice_senior="voice_senior_abc",
    )

    def _handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("xi-api-key") == secret_key
        assert request.url.params.get("agent_id") == "agent_gdansk_123"
        return httpx.Response(200, json={"token": "webrtc_ephemeral_token_xyz"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as mock_http:
        resp = await fetch_conversation_token(settings=cfg, client=mock_http)

    serialized = resp.model_dump_json()
    assert resp.token == "webrtc_ephemeral_token_xyz"
    assert resp.agent_id == "agent_gdansk_123"
    assert resp.voices == {"senior": "voice_senior_abc"}
    assert secret_key not in serialized


async def test_ztm_transit_avoids_straight_line_fallbacks(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services.external import transit, ztm_routes

    # 1. Even in offline/test mode without CKAN shapes, ZTM connection uses intermediate stop polyline (> 2 pts)
    conn = await ztm_routes.find_best_ztm_connection(
        54.3156, 18.6012,  # Łostowice Świętokrzyska
        54.3806, 18.5999,  # Galeria Bałtycka (tram 6 has multiple stops between)
        stops=transit.FALLBACK_ZTM_STOPS,
    )
    assert conn is not None
    assert len(conn.legs[0].coordinates) > 2

    # 2. When no direct/1-transfer ZTM connection exists, build_transit_leg uses walk + road + walk OSRM segments
    async def fake_osrm(mode, lat1, lng1, lat2, lng2, senior_mode=False, client=None):
        mid_lat = (lat1 + lat2) / 2 + 0.001
        mid_lng = (lng1 + lng2) / 2 + 0.001
        return (5, 1.2, [(lat1, lng1), (mid_lat, mid_lng), (lat2, lng2)])

    monkeypatch.setattr(transit, "_fetch_osrm_route", fake_osrm)
    leg = await transit.build_transit_leg(
        54.3318, 18.6152,  # Chełm Witosa
        54.3735, 18.7290,  # Stogi Plaża
        transport_mode="transit",
        avoid_transfers=True,
    )
    assert leg.segments is not None
    assert [s.mode for s in leg.segments] == ["walk", "bus", "walk"] or [s.mode for s in leg.segments] == ["walk", "tram", "walk"]
    assert all(len(s.coordinates) >= 3 for s in leg.segments)
