from fastapi.testclient import TestClient

from app import db
from app.main import app
from app.schemas import Event, TransitLeg, WeatherSummary
from app.services import planner

DAY = "2026-12-10"


def example_event(event_id, start, end=None, price=None):
    return Event(
        id=event_id, title=f"Warsztaty {event_id}", category="warsztaty",
        start_time=f"{DAY}T{start}", end_time=f"{DAY}T{end}" if end else None,
        price_pln=price, venue_name="Sala testowa", district="Wrzeszcz",
        lat=54.38, lng=18.61, source_name="Fixture", source_url=f"https://example.test/{event_id}",
    )


def test_search_and_plan_round_trip(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Brak danych pogodowych.")

    async def walk(*args, **kwargs):
        return TransitLeg(mode="walk", duration_min=10, distance_km=0.6, route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", walk)

    with TestClient(app) as client:
        known = example_event("known", "14:00", "15:00", 0)
        unknown_end = example_event("unknown-end", "16:00", price=10)
        unknown_price = example_event("unknown-price", "13:00", "13:30")
        db.upsert_events([known, unknown_end, unknown_price])
        db.upsert_events([known])

        search = client.post("/api/events/search", json={"date": DAY, "free_only": True})
        assert search.status_code == 200
        assert [event["id"] for event in search.json()["events"]] == ["known"]
        details = client.get("/api/events/unknown-price")
        assert details.json()["price_pln"] is None

        generated = client.post("/api/plan", json={"date": DAY, "origin_district": "Wrzeszcz", "max_budget": 20})
        assert generated.status_code == 200
        plan = generated.json()
        assert [item["event"]["id"] for item in plan["items"]] == ["known", "unknown-end"]
        assert plan["items"][-1]["event"]["end_time"] is None
        assert plan["total_cost_pln"] == 10
        plan_id = plan["plan_id"]
        assert client.get(f"/api/plan/{plan_id}").json() == plan

        unclear = client.post("/api/plan/modify", json={"plan_id": plan_id, "instruction": "Zrób inaczej"})
        assert unclear.status_code == 200
        assert unclear.json()["voice_summary"].endswith("?")
        assert client.get(f"/api/plan/{plan_id}").json() == plan

        modified = client.post("/api/plan/modify", json={"plan_id": plan_id, "instruction": "do 17"})
        assert modified.status_code == 200
        assert modified.json()["end_time"] == "17:00"
        assert db.get_plan(plan_id).request.max_budget == 20
        assert client.get(f"/api/plan/{plan_id}").json() == modified.json()
