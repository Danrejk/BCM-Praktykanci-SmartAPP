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


def test_unknown_end_time_allows_subsequent_events(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def walk(*args, **kwargs):
        return TransitLeg(mode="walk", duration_min=10, distance_km=0.6, route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", walk)

    with TestClient(app) as client:
        ev1 = example_event("ev1", "12:00", end=None, price=0)
        ev2 = example_event("ev2", "14:30", end="16:00", price=15)
        db.upsert_events([ev1, ev2])

        res = client.post("/api/plan", json={"date": DAY, "origin_district": "Wrzeszcz", "start_time": "11:00", "end_time": "20:00"})
        assert res.status_code == 200
        items = res.json()["items"]
        assert [i["event"]["id"] for i in items] == ["ev1", "ev2"]
        assert items[0]["event"]["end_time"] is None
        assert items[0]["scheduled_end_est"] == "13:30"
        assert items[0]["event"]["distance_km"] is not None


def test_rain_backup_from_nearby_venue(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def rainy_weather(*args):
        return WeatherSummary(will_rain=True, max_precip_prob_pct=85, description="Możliwy deszcz.")

    async def walk(*args, **kwargs):
        return TransitLeg(mode="walk", duration_min=10, distance_km=0.5, route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", rainy_weather)
    monkeypatch.setattr(planner, "build_transit_leg", walk)

    with TestClient(app) as client:
        outdoor = Event(
            id="out1", title="Spacer po Stoczni", category="kultura",
            start_time=f"{DAY}T12:00:00", end_time=f"{DAY}T13:30:00",
            price_pln=0, venue_name="Brama nr 2", district="Śródmieście",
            lat=54.3611, lng=18.6493, is_indoor=False,
            source_name="Fixture", source_url="https://example.test/out1",
        )
        indoor_nearby = Event(
            id="in1", title="Wystawa w Kunszcie", category="kultura",
            start_time=f"{DAY}T12:15:00", end_time=None,
            price_pln=0, venue_name="IKM Kunszt Wodny", district="Śródmieście",
            lat=54.3512, lng=18.6458, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/in1",
        )
        db.upsert_events([outdoor, indoor_nearby])

        res = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Śródmieście",
            "start_time": "11:00", "end_time": "18:00", "interests": "spacer",
        })
        assert res.status_code == 200
        items = res.json()["items"]
        assert len(items) == 1
        assert items[0]["event"]["id"] == "out1"
        assert items[0]["backup_indoor_event"] is not None
        assert items[0]["backup_indoor_event"]["id"] == "in1"


def test_avoid_transfers_allows_short_direct_transit(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def transit_leg(lat1, lng1, lat2, lng2, **kwargs):
        dist = 3.5 if lat2 < 54.36 else 8.0
        return TransitLeg(mode="transit", duration_min=15, distance_km=dist, from_stop="A", to_stop="B", route_url="https://example.test/t")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", transit_leg)

    with TestClient(app) as client:
        near_ev = Event(
            id="near", title="Spotkanie w Śródmieściu", category="spotkania",
            start_time=f"{DAY}T14:00:00", price_pln=0, venue_name="Ratusz",
            district="Śródmieście", lat=54.3547, lng=18.6484,
            source_name="Fixture", source_url="https://example.test/near",
        )
        far_ev = Event(
            id="far", title="Daleki koncert w Oliwie", category="muzyka",
            start_time=f"{DAY}T16:00:00", price_pln=0, venue_name="Oliwa",
            district="Oliwa", lat=54.4105, lng=18.5608,
            source_name="Fixture", source_url="https://example.test/far",
        )
        db.upsert_events([near_ev, far_ev])

        res = client.post("/api/plan", json={"date": DAY, "origin_district": "Orunia", "start_time": "12:00", "end_time": "20:00", "avoid_transfers": True})
        assert res.status_code == 200
        assert [i["event"]["id"] for i in res.json()["items"]] == ["near"]


def test_multistop_fills_earlier_slots_before_high_relevance_evening(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def walk(*args, **kwargs):
        return TransitLeg(mode="walk", duration_min=10, distance_km=0.5, route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", walk)

    with TestClient(app) as client:
        afternoon = Event(
            id="afternoon-art", title="Wystawa malarstwa", category="kultura",
            start_time=f"{DAY}T12:30:00", end_time=f"{DAY}T14:00:00",
            price_pln=0, venue_name="Galeria", district="Wrzeszcz",
            lat=54.377, lng=18.606, source_name="Fixture", source_url="https://example.test/a",
        )
        evening_jazz = Event(
            id="evening-jazz", title="Koncert jazzowy", category="muzyka",
            start_time=f"{DAY}T18:00:00", end_time=f"{DAY}T19:30:00",
            price_pln=0, venue_name="Klub", district="Wrzeszcz",
            lat=54.378, lng=18.607, source_name="Fixture", source_url="https://example.test/b",
        )
        db.upsert_events([afternoon, evening_jazz])

        res = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "start_time": "12:00", "end_time": "20:00", "interests": "muzyka",
        })
        assert res.status_code == 200
        assert [i["event"]["id"] for i in res.json()["items"]] == ["afternoon-art", "evening-jazz"]
