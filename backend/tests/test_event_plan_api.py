from fastapi.testclient import TestClient

from app import db
from app.main import app
from app.schemas import Event, TransitLeg, WeatherSummary
from app.services import planner
from app.services.external.geocoding import GeocodedPoint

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

        async def geocode(query):
            assert query == "al. Grunwaldzką 141"
            return GeocodedPoint(54.381, 18.600, display_name="al. Grunwaldzka 141, Gdańsk")

        calls = []

        async def reroute(*coords, **kwargs):
            calls.append(coords)
            return TransitLeg(mode="walk", duration_min=20, distance_km=1.2, route_url="https://example.test/new")

        monkeypatch.setattr(planner, "geocode_gdansk", geocode)
        monkeypatch.setattr(planner, "build_transit_leg", reroute)
        changed = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "instruction": "Zmień start na al. Grunwaldzką 141, ale zachowaj cel.",
        })
        assert changed.status_code == 200
        route = changed.json()
        assert route["origin_district"] == "al. Grunwaldzka 141, Gdańsk"
        assert [item["event"]["id"] for item in route["items"]] == [
            item["event"]["id"] for item in modified.json()["items"]
        ]
        assert calls == [(54.381, 18.600, 54.38, 18.61)]
        assert route["items"][0]["transit_from_prev"]["departure_time"] == "13:40"
        assert client.get(f"/api/plan/{plan_id}").json() == route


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
            id="in1", title="Warsztaty w Kunszcie", category="kultura",
            start_time=f"{DAY}T12:15:00", end_time=None,
            price_pln=0, venue_name="IKM Kunszt Wodny", district="Śródmieście",
            lat=54.3512, lng=18.6458, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/in1",
        )
        db.upsert_events([outdoor, indoor_nearby])

        res = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Śródmieście",
            "start_time": "11:00", "end_time": "18:00", "interests": "zorganizowany spacer",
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


def test_four_transport_modes_and_modify_switch(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def rainy_weather(*args):
        return WeatherSummary(will_rain=True, temp_c=1.0, max_precip_prob_pct=80, description="Deszcz i chłodno.")

    monkeypatch.setattr(planner, "get_weather_for_window", rainy_weather)

    with TestClient(app) as client:
        ev = Event(
            id="ev-srod", title="Koncert w Ratuszu", category="muzyka",
            start_time=f"{DAY}T16:00:00", end_time=f"{DAY}T17:30:00",
            price_pln=0, venue_name="NCK Ratusz", district="Śródmieście",
            lat=54.3547, lng=18.6484, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/srod",
        )
        db.upsert_events([ev])

        r_tr = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "start_time": "12:00", "end_time": "20:00", "transport_mode": "transit",
        })
        assert r_tr.status_code == 200
        p_tr = r_tr.json()
        assert p_tr["transport_mode"] == "transit"
        leg_tr = p_tr["items"][0]["transit_from_prev"]
        assert leg_tr["mode"] == "transit"
        assert leg_tr["line_label"] is not None
        assert len(leg_tr["segments"]) >= 3

        for mode in ("bike", "car", "walk"):
            r_mod = client.post("/api/plan/modify", json={"plan_id": p_tr["plan_id"], "transport_mode": mode})
            assert r_mod.status_code == 200
            pm = r_mod.json()
            assert pm["transport_mode"] == mode
            assert pm["items"][0]["transit_from_prev"]["mode"] == mode
            assert len(pm["items"][0]["transit_from_prev"]["segments"]) == 1
            if mode == "bike":
                assert pm["suggested_mode"] == "transit"
                assert pm["transport_advisory"] is not None
            if mode == "car":
                assert pm["items"][0]["transit_from_prev"]["parking_buffer_min"] == 8


def test_flexible_exhibition_and_anchor_filler_gap(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, temp_c=15.0, description="Pogodnie.")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)

    with TestClient(app) as client:
        exhibition = Event(
            id="ex1", title="Wystawa malarstwa gdańskiego", category="kultura",
            start_time=f"{DAY}T12:00:00", end_time=None,
            price_pln=0, venue_name="GCSW", district="Śródmieście",
            lat=54.352, lng=18.6466, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/ex1",
        )
        concert = Event(
            id="con1", title="Wieczorny koncert jazzowy", category="muzyka",
            start_time=f"{DAY}T18:00:00", end_time=f"{DAY}T19:30:00",
            price_pln=0, venue_name="Klub", district="Śródmieście",
            lat=54.355, lng=18.649, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/con1",
        )
        db.upsert_events([exhibition, concert])

        res = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "start_time": "12:00", "end_time": "21:00", "interests": "muzyka",
        })
        assert res.status_code == 200
        items = res.json()["items"]
        assert [i["event"]["id"] for i in items] == ["ex1", "con1"]
        assert items[0]["is_filler"] is True
        assert items[1]["is_filler"] is False


def test_transport_cost_and_budget_enforcement(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, temp_c=15.0, description="Pogodnie.")

    async def transit_leg(*args, **kwargs):
        mode = kwargs.get("transport_mode", "transit")
        if mode in ("walk", "bike"):
            return TransitLeg(mode=mode, duration_min=15, distance_km=4.0, route_url="https://example.test/route")
        if mode == "car":
            return TransitLeg(mode="car", duration_min=10, distance_km=4.0, route_url="https://example.test/route")
        return TransitLeg(mode="transit", duration_min=15, distance_km=4.0, from_stop="A", to_stop="B", route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", transit_leg)

    with TestClient(app) as client:
        ev = Event(
            id="free-srod", title="Darmowy koncert", category="muzyka",
            start_time=f"{DAY}T14:00:00", end_time=f"{DAY}T15:30:00",
            price_pln=0, venue_name="IKM", district="Śródmieście",
            lat=54.3512, lng=18.6458, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/free-srod",
        )
        db.upsert_events([ev])

        # 1. Transit without pass: 2 rides * 4.80 = 9.60 PLN
        res_full = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "transport_mode": "transit", "has_transit_pass": False, "transit_discount_pct": 0,
        })
        assert res_full.status_code == 200
        assert res_full.json()["transport_cost_pln"] == 9.6
        assert res_full.json()["total_cost_pln"] == 9.6

        # 2. Transit with 50% discount: 4.80 PLN
        res_disc = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "transport_mode": "transit", "has_transit_pass": False, "transit_discount_pct": 50,
        })
        assert res_disc.status_code == 200
        assert res_disc.json()["transport_cost_pln"] == 4.8
        assert res_disc.json()["total_cost_pln"] == 4.8

        # 3. Transit with pass -> 0 PLN
        res_pass = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "transport_mode": "transit", "has_transit_pass": True, "max_budget": 0,
        })
        assert res_pass.status_code == 200
        assert len(res_pass.json()["items"]) == 1
        assert res_pass.json()["transport_cost_pln"] == 0.0
        assert res_pass.json()["total_cost_pln"] == 0.0

        # 4. Senior 70+ -> automatic 0 PLN on transit
        res_senior = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "transport_mode": "transit", "age": 72, "max_budget": 0,
        })
        assert res_senior.status_code == 200
        assert len(res_senior.json()["items"]) == 1
        assert res_senior.json()["transport_cost_pln"] == 0.0

        # 5. Budget 0 PLN without pass -> transit exceeds budget -> empty items + advisory
        res_zero = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "interests": "tylko wydarzenia",
            "transport_mode": "transit", "has_transit_pass": False, "max_budget": 0,
        })
        assert res_zero.status_code == 200
        assert res_zero.json()["items"] == []
        assert res_zero.json()["suggested_mode"] == "walk"
        assert "budżet" in (res_zero.json()["transport_advisory"] or "").lower()

        # 6. Car mode -> fuel cost > 0
        res_car = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz",
            "transport_mode": "car",
        })
        assert res_car.status_code == 200
        assert res_car.json()["transport_cost_pln"] > 0

        # 7. Walk / Bike -> 0 PLN
        for free_mode in ("walk", "bike"):
            res_free = client.post("/api/plan", json={
                "date": DAY, "origin_district": "Wrzeszcz",
                "transport_mode": free_mode, "max_budget": 0,
            })
            assert res_free.status_code == 200
            assert len(res_free.json()["items"]) == 1
            assert res_free.json()["transport_cost_pln"] == 0.0
