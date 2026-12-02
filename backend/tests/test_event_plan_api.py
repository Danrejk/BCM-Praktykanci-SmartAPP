import asyncio

import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app
from app.schemas import Event, TransitLeg, WeatherSummary
from app.services import place_itinerary, planner
from app.services.data.places import Place
from app.services.external.geocoding import GeocodedPoint

DAY = "2026-12-10"


def example_event(event_id, start, end=None, price=None):
    return Event(
        id=event_id, title=f"Warsztaty {event_id}", category="warsztaty",
        start_time=f"{DAY}T{start}", end_time=f"{DAY}T{end}" if end else None,
        price_pln=price, venue_name="Sala testowa", district="Wrzeszcz",
        lat=54.38, lng=18.61, source_name="Fixture", source_url=f"https://example.test/{event_id}",
    )


@pytest.mark.parametrize("change", [
    {"user_utterance": "Budżet bez limitu", "max_budget": 20},
    {"max_budget": None},
])
def test_clear_budget_on_an_active_plan(tmp_path, monkeypatch, change):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    with TestClient(app) as client:
        db.upsert_events([example_event("visit", "13:00", "13:30", 5)])
        before = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "transport_mode": "walk", "max_budget": 20,
        }).json()
        assert before["max_budget"] == 20
        response = client.post("/api/plan/modify", json={"plan_id": before["plan_id"], **change})
        assert response.status_code == 200
        after = response.json()
        assert after["modification_applied"] is True
        assert after["max_budget"] is None
        assert after["items"] == before["items"]
        assert client.get(f"/api/plan/{before['plan_id']}").json()["max_budget"] is None


def test_generate_plan_applies_explicit_radius_with_separate_interests(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    with TestClient(app) as client:
        db.upsert_events([
            example_event("close", "13:00", "13:30", 0).model_copy(update={"is_indoor": True}),
            example_event("far", "14:00", "14:30", 0).model_copy(update={"is_indoor": True, "lng": 18.64}),
        ])
        response = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "origin_lat": 54.38, "origin_lng": 18.61,
            "transport_mode": "walk", "interests": "warsztaty", "distance_preference": "closer",
            "max_distance_km": 0.8,
        })
        assert response.status_code == 200
        plan = response.json()
        assert [item["event"]["id"] for item in plan["items"]] == ["close"]
        state = db.get_plan(plan["plan_id"])
        assert state.request.interests == "warsztaty"
        assert state.modifiers.max_distance_km == 0.8


def test_plan_date_changes_even_when_the_selected_day_has_no_events(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    with TestClient(app) as client:
        db.upsert_events([example_event("first-day", "13:00", "14:00", 0).model_copy(update={"is_indoor": True})])
        initial = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "start_time": "12:00",
            "end_time": "16:00", "transport_mode": "walk", "interests": "tylko wydarzenia",
        })
        assert initial.status_code == 200
        plan = initial.json()
        assert plan["items"]

        payload = {"plan_id": plan["plan_id"], "date": "2026-12-11"}
        preview = client.post("/api/plan/modify", json={**payload, "preview": True}).json()
        assert preview["date"] == payload["date"] and not preview["modification_applied"]
        assert client.get(f"/api/plan/{plan['plan_id']}").json()["date"] == DAY

        updated = client.post("/api/plan/modify", json=payload).json()
        assert updated["date"] == payload["date"]
        assert updated["modification_applied"] is True
        assert updated["items"] == []
        assert updated["return_leg"] is None
        assert "Nie ma propozycji" in updated["voice_summary"]
        assert client.get(f"/api/plan/{plan['plan_id']}").json() == updated


@pytest.mark.parametrize(("command", "removed", "remaining"), [
    ("Usuń pierwszy punkt", 1, ["second", "third"]),
    ("Usuń drugi punkt", 2, ["first", "third"]),
    ("Usuń punkt 3", 3, ["first", "second"]),
])
def test_delete_plan_stop_keeps_other_visits_and_rebuilds_one_leg(tmp_path, monkeypatch, command, removed, remaining):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")
    origin = (54.38, 18.60)
    events = [
        example_event(event_id, start, end, price).model_copy(update={
            "lat": 54.38, "lng": lng, "is_indoor": True,
        })
        for event_id, start, end, price, lng in [
            ("first", "12:30", "13:00", 5, 18.61),
            ("second", "13:20", "13:50", 10, 18.62),
            ("third", "14:10", "14:40", 15, 18.63),
        ]
    ]
    routes = []

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def route(*coords, **kwargs):
        routes.append(coords)
        return TransitLeg(mode="walk", duration_min=5, distance_km=0.5, route_url="https://example.test/route")

    async def stalled_route(*coords, **kwargs):
        routes.append(coords)
        await asyncio.sleep(10)

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "estimate_transit_fast", lambda *args, **kwargs: (5, 0.5))
    monkeypatch.setattr(planner, "build_transit_leg", route)
    with TestClient(app) as client:
        db.upsert_events(events)
        created = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "origin_lat": origin[0], "origin_lng": origin[1],
            "start_time": "12:00", "end_time": "16:00", "transport_mode": "walk", "interests": "tylko wydarzenia",
        })
        assert created.status_code == 200
        plan = created.json()
        assert [item["event"]["id"] for item in plan["items"]] == ["first", "second", "third"]
        routes.clear()
        for preview in ((True, False) if removed == 2 else (False,)):
            if removed == 2 and not preview:
                monkeypatch.setattr(planner, "REMOVE_STOP_ROUTE_TIMEOUT_SECONDS", 0.01)
                monkeypatch.setattr(planner, "build_transit_leg", stalled_route)
            res = client.post("/api/plan/modify", json={
                "plan_id": plan["plan_id"], "user_utterance": command,
                "instruction": "Wymień punkt", "remove_item_order": 1 if removed == 2 else None,
                "preview": preview,
            })
            assert res.status_code == 200
            updated = res.json()
            assert [item["event"]["id"] for item in updated["items"]] == remaining
            assert [item["order"] for item in updated["items"]] == [1, 2]
            assert [(item["scheduled_start"], item["scheduled_end_est"]) for item in updated["items"]] == [
                (item["scheduled_start"], item["scheduled_end_est"])
                for item in plan["items"] if item["event"]["id"] in remaining
            ]
            if not updated["modification_applied"]:
                assert client.get(f"/api/plan/{plan['plan_id']}").json() == plan
        assert updated["modification_applied"] is True
        assert updated["voice_summary"].startswith(f"Usunąłem punkt {removed}")
        assert updated["known_cost_sum_pln"] == 30 - events[removed - 1].price_pln
        previous = events[removed - 2] if removed > 1 else None
        following = events[removed] if removed < 3 else None
        expected_route = (
            *((previous.lat, previous.lng) if previous else origin),
            *((following.lat, following.lng) if following else origin),
        )
        assert routes == [expected_route] * (2 if removed == 2 else 1)
        if removed == 3:
            assert updated["return_leg"]["arrival_time"] == "13:55"
        else:
            assert updated["return_leg"] == plan["return_leg"]
        assert client.get(f"/api/plan/{plan['plan_id']}").json() == updated

        if removed == 2:
            assert updated["items"][1]["transit_from_prev"]["route_url"].startswith("https://www.google.com/maps/")
            assert updated["items"][1]["transit_from_prev"]["departure_time"] == "13:00"
            assert "Czas nowego odcinka jest szacunkowy." in updated["voice_summary"]
            monkeypatch.setattr(planner, "build_transit_leg", route)
            for count in (1, 0):
                last = client.post("/api/plan/modify", json={
                    "plan_id": plan["plan_id"], "instruction": "Usuń ostatni punkt",
                }).json()
                assert len(last["items"]) == count
            assert last["modification_applied"] is True
            assert last["return_leg"] is None
            assert last["total_cost_pln"] == 0

        if removed == 1:
            saved = db.get_plan(plan["plan_id"])
            rain = saved.response.model_copy(update={"plan_id": f"{plan['plan_id']}:rain"})
            assert db.replace_plan(saved.model_copy(update={
                "response": saved.response.model_copy(update={"rain_plan": rain}),
            }))
            result = client.post("/api/plan/modify", json={
                "plan_id": plan["plan_id"], "instruction": "Usuń drugi punkt", "target_variant": "B",
            }).json()
            assert result["items"] == updated["items"]
            assert [item["event"]["id"] for item in result["rain_plan"]["items"]] == ["second"]
            assert result["rain_plan"]["return_leg"]["arrival_time"] == "13:55"


@pytest.mark.parametrize(("query", "expected"), [
    ("Mam ochotę na jakiś sport", {"training"}),
    ("live music", {"jazz"}),
    ("warsztaty bez muzyki", {"pottery"}),
    ("діти", {"family"}),
    ("kùltura", {"exhibition", "sports-exhibition"}),
    ("spotkania", {"discussion"}),
    ("muzyka lub sport", {"training", "jazz", "music-workshop"}),
    ("pływanie", set()),
    ("Zaskocz czymś. Nie chce mi się myśleć. Zrób mi niespodziankę.", None),
])
def test_search_plan_and_indoor_plan_share_preferences(tmp_path, monkeypatch, query, expected):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def weather(*args):
        return WeatherSummary(will_rain=True, description="Deszcz.")

    async def walk(*args, **kwargs):
        return TransitLeg(mode="walk", duration_min=5, distance_km=0.3, route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", walk)
    options = [
        ("training", "Trening koszykówki", "sport", False),
        ("jazz", "Koncert jazzowy", "muzyka", True),
        ("pottery", "Warsztaty ceramiczne", "warsztaty", True),
        ("music-workshop", "Warsztaty muzyczne", "warsztaty", True),
        ("family", "Rodzinne zabawy dla dzieci", "rodzina", True),
        ("exhibition", "Wystawa malarstwa", "kultura", True),
        ("sports-exhibition", "Wystawa sportowych fotografii", "sport", True),
        ("discussion", "Spotkanie dyskusyjne", "spotkania", True),
    ]
    with TestClient(app) as client:
        db.upsert_events([
            example_event(event_id, f"{12 + index}:00", f"{12 + index}:30", 0).model_copy(update={
                "title": title, "category": category, "is_indoor": indoor,
            })
            for index, (event_id, title, category, indoor) in enumerate(options)
        ])
        window = {"date": DAY, "start_time": "12:00", "end_time": "21:00"}
        search = client.post("/api/events/search", json={**window, "query": query}).json()
        plan = client.post("/api/plan", json={**window, "origin_district": "Wrzeszcz", "interests": query}).json()
        assert plan["items"] is not None
        if expected is None:
            assert len(search["events"]) == len(options)
            assert plan["items"]
            return

        assert {event["id"] for event in search["events"]} == expected
        planned_ids = {item["event"]["id"] for item in plan["items"]}
        assert planned_ids <= expected
        assert bool(planned_ids) == bool(expected)
        assert all(
            item["backup_indoor_event"] is None or item["backup_indoor_event"]["id"] in expected
            for item in plan["items"]
        )
        if not expected:
            assert "nie znaleziono" in search["voice_summary"].lower()
            assert "nie znalazłem" in plan["voice_summary"].lower()
        if expected == {"training"}:
            assert plan["items"][0]["backup_indoor_event"] is None
            assert "nie znalazłem pasującego zamiennika" in plan["voice_summary"].lower()
            indoor = client.post("/api/plan/modify", json={
                "plan_id": plan["plan_id"], "indoor_only": True,
            }).json()
            assert indoor["modification_applied"] is False
            assert "nie znalazłem" in indoor["voice_summary"].lower()
            assert [item["event"]["id"] for item in indoor["items"]] == ["training"]
            revised = client.post("/api/plan/modify", json={
                "plan_id": plan["plan_id"], "instruction": "Wolę jazz.",
            }).json()
            assert revised["modification_applied"] is True
            assert [item["event"]["id"] for item in revised["items"]] == ["jazz"]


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
        assert plan["return_leg"]["departure_time"] == "17:30"
        assert plan["return_leg"]["arrival_time"] == "17:40"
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
        assert calls == [
            (54.381, 18.600, 54.38, 18.61),
            (54.38, 18.61, 54.381, 18.600),
        ]
        assert route["items"][0]["transit_from_prev"]["departure_time"] == "13:40"
        assert route["return_leg"]["arrival_time"] == "15:20"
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

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def walk(lat1, lng1, lat2, lng2, **kwargs):
        duration = 20 if lat1 == 54.3512 else 10
        return TransitLeg(mode="walk", duration_min=duration, distance_km=0.5, route_url=f"https://example.test/{lat1}/{lat2}")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", walk)
    monkeypatch.setattr(planner, "estimate_transit_fast", lambda *args, **kwargs: (
        5 if args[2] == 54.3611 else 10, 0.5,
    ))

    with TestClient(app) as client:
        outdoor = Event(
            id="out1", title="Spacer po Stoczni", category="kultura",
            start_time=f"{DAY}T12:00:00", end_time=f"{DAY}T13:30:00",
            price_pln=0, venue_name="Brama nr 2", district="Śródmieście",
            lat=54.3611, lng=18.6493, is_indoor=False,
            source_name="Fixture", source_url="https://example.test/out1",
        )
        indoor_nearby = Event(
            id="in1", title="Spacer z przewodnikiem po Kunszcie", category="kultura",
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
        assert res.json()["return_leg"]["arrival_time"] == "13:40"
        assert items[0]["backup_return_leg"]["departure_time"] == "13:45"
        assert items[0]["backup_return_leg"]["arrival_time"] == "14:05"
        assert "/54.3512/" in items[0]["backup_return_leg"]["route_url"]

        tight = client.post("/api/plan/modify", json={
            "plan_id": res.json()["plan_id"], "end_time": "14:00",
        })
        assert tight.status_code == 200
        assert tight.json()["items"][0]["event"]["id"] == "out1"
        assert tight.json()["items"][0]["backup_indoor_event"] is None
        assert tight.json()["return_leg"]["arrival_time"] == "13:40"


def test_plan_reserves_time_for_the_detailed_return_route(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")
    origin = (54.38, 18.60)

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def route(lat1, lng1, lat2, lng2, *, transport_mode, **kwargs):
        returning = (lat2, lng2) == origin
        duration = {"transit": 25, "bike": 10}[transport_mode] if returning else 5
        return TransitLeg(
            mode=transport_mode, duration_min=duration, distance_km=1,
            route_url=f"https://example.test/{lat1}/{lng1}/{lat2}/{lng2}",
        )

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "estimate_transit_fast", lambda *args, **kwargs: (5, 1))
    monkeypatch.setattr(planner, "build_transit_leg", route)
    with TestClient(app) as client:
        db.upsert_events([
            example_event("early", "18:00", "19:00", 0),
            example_event("late", "19:10", "19:45", 0),
        ])
        response = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "origin_lat": origin[0], "origin_lng": origin[1],
            "start_time": "17:00", "end_time": "20:00", "interests": "tylko wydarzenia",
        })
        assert response.status_code == 200
        plan = response.json()
        assert [item["event"]["id"] for item in plan["items"]] == ["early"]
        assert plan["return_leg"]["departure_time"] == "19:00"
        assert plan["return_leg"]["arrival_time"] == "19:25"

        updated = client.post("/api/plan/modify", json={"plan_id": plan["plan_id"], "transport_mode": "bike"})
        assert updated.status_code == 200
        assert [item["event"]["id"] for item in updated.json()["items"]] == ["early"]
        assert updated.json()["return_leg"]["mode"] == "bike"
        assert updated.json()["return_leg"]["arrival_time"] == "19:10"

        rejected = client.post("/api/plan/modify", json={"plan_id": plan["plan_id"], "end_time": "19:05"})
        assert rejected.status_code == 200
        assert rejected.json()["modification_applied"] is False
        assert client.get(f"/api/plan/{plan['plan_id']}").json() == updated.json()


def test_permanent_place_visit_leaves_time_for_the_return(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")
    park = Place(
        id="park-1", name="Park testowy", kind="park", lat=54.38, lng=18.61,
        source_url="https://example.test/park",
    )

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def walk(lat1, *args, **kwargs):
        duration = 20 if lat1 == park.lat else 10
        return TransitLeg(mode="walk", duration_min=duration, distance_km=1, route_url="https://example.test/walk")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(place_itinerary, "list_places", lambda: [park])
    monkeypatch.setattr(place_itinerary, "build_transit_leg", walk)
    with TestClient(app) as client:
        response = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "origin_lat": 54.377, "origin_lng": 18.60,
            "start_time": "12:00", "end_time": "12:55", "interests": "parki miejskie",
        })
        assert response.status_code == 200
        plan = response.json()
        assert plan["items"][0]["scheduled_start"] == "12:10"
        assert plan["items"][0]["scheduled_end_est"] == "12:35"
        assert plan["return_leg"]["arrival_time"] == "12:55"


@pytest.mark.parametrize("retry", [
    "W promieniu kilometra od tego parku.",
    "W promieniu dwóch kilometrów.",
    "Jakąś najbliższą. Olej kilometry.",
])
def test_add_cafe_retries_from_the_park_without_replacing_the_plan(tmp_path, monkeypatch, retry):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")
    park = Place(id="park", name="Park testowy", kind="park", lat=54.399, lng=18.601,
                 source_url="https://example.test/park")
    cafe = Place(id="cafe", name="Kawiarnia przy parku", kind="cafe", lat=54.399, lng=18.613,
                 opening_hours="10:00-20:00", source_url="https://example.test/cafe")
    near_start = Place(id="near-start", name="Kawiarnia przy starcie", kind="cafe",
                       lat=54.38, lng=18.601, source_url="https://example.test/near-start")
    routes = []

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def walk(*coords, **kwargs):
        routes.append(coords)
        return TransitLeg(mode="walk", duration_min=10, distance_km=0.8, route_url="https://example.test/walk")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(place_itinerary, "list_places", lambda: [park, cafe, near_start])
    monkeypatch.setattr(place_itinerary, "build_transit_leg", walk)
    with TestClient(app) as client:
        created = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Przymorze Małe", "origin_lat": 54.38, "origin_lng": 18.601,
            "start_time": "09:00", "end_time": "13:00", "interests": "parki miejskie", "max_budget": 0,
        }).json()
        plan_id = created["plan_id"]

        rejected = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "instruction": "Kawiarnia w pobliżu",
            "user_utterance": "Po tym parku poszedłbym na kawę. Możesz dorzucić kawiarnię obok tego parku?",
        }).json()
        assert rejected["modification_applied"] is False
        assert "nie potwierdza bezpłatnej" in rejected["voice_summary"]
        assert rejected["items"] == created["items"]
        assert db.get_plan(plan_id).pending_place_addition.after_event_id == park.id

        too_close = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "instruction": "Olej budżet. Poszukaj w promieniu 0,5 kilometra.",
        }).json()
        assert too_close["modification_applied"] is False
        assert "w promieniu 0.5 km" in too_close["voice_summary"]
        assert db.get_plan(plan_id).request.max_budget is None

        routes.clear()
        updated = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "user_utterance": retry, "max_budget": 0,
        }).json()
        assert updated["modification_applied"] is True
        assert [item["event"]["id"] for item in updated["items"]] == [park.id, cafe.id]
        assert updated["items"][0] == created["items"][0]
        assert updated["items"][1]["scheduled_start"] == "10:05"
        assert updated["items"][1]["event"]["price_pln"] is None
        assert updated["return_leg"]["arrival_time"] == "10:45"
        assert routes == [
            (park.lat, park.lng, cafe.lat, cafe.lng),
            (cafe.lat, cafe.lng, 54.38, 18.601),
        ]
        assert client.get(f"/api/plan/{plan_id}").json() == updated
        assert db.get_plan(plan_id).pending_place_addition is None


@pytest.mark.parametrize(("instruction", "retry"), [
    ("Odpalę guzik. Może być wystawa.", "Rozszerz obszar poszukiwań."),
    ("Z-zam-zamień ten drugi spacer na wystawę.", "Nie musisz być blisko mnie. Rozszerz obszar poszukiwań."),
])
def test_exhibition_edit_retries_without_replanning_the_walk(tmp_path, monkeypatch, instruction, retry):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")
    park = Place(id="park", name="Park testowy", kind="park", lat=54.38, lng=18.61,
                 source_url="https://example.test/park")
    second_park = Place(id="second-park", name="Drugi park", kind="park", lat=54.38, lng=18.62,
                        source_url="https://example.test/second-park")

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def route(*coords, transport_mode="walk", **kwargs):
        return TransitLeg(mode=transport_mode, duration_min=10, distance_km=1, route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", route)
    monkeypatch.setattr(place_itinerary, "build_transit_leg", route)
    monkeypatch.setattr(place_itinerary, "list_places", lambda: [park, second_park])
    with TestClient(app) as client:
        db.upsert_events([
            example_event("lecture", "11:00", "19:00", 0).model_copy(update={
                "title": "Wykład o malarstwie", "category": "kultura", "is_indoor": True,
            }),
            example_event("exhibition", "10:00", "20:00", 0).model_copy(update={
                "title": "Wystawa malarstwa", "category": "kultura", "is_indoor": True, "lat": 54.32,
            }),
        ])
        plan = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Wrzeszcz", "origin_lat": 54.38, "origin_lng": 18.61,
            "start_time": "12:00", "end_time": "16:00", "interests": "park", "transport_mode": "car",
        }).json()
        plan_id = plan["plan_id"]
        nearby_request = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "max_distance_km": 2,
        })
        assert nearby_request.status_code == 200
        plan = nearby_request.json()
        if "drugi spacer" in instruction:
            plan = client.post("/api/plan/modify", json={"plan_id": plan_id, "instruction": "Dodaj park"}).json()
            assert [item["event"]["id"] for item in plan["items"]] == [park.id, second_park.id]

        rejected = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "user_utterance": instruction, "instruction": "Dodaj park po spacerze",
        }).json()
        assert rejected["modification_applied"] is False
        assert "Nie znalazłem wystawy w promieniu 2 km" in rejected["voice_summary"]
        assert rejected["items"] == plan["items"]
        assert client.get(f"/api/plan/{plan_id}").json() == plan

        preview = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "user_utterance": retry, "preview": True,
        }).json()
        assert preview["modification_applied"] is False
        assert [item["event"]["id"] for item in preview["items"]] == [park.id, "exhibition"]
        assert client.get(f"/api/plan/{plan_id}").json() == plan

        result = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "user_utterance": retry, "instruction": "Dodaj wystawę po spacerze",
            "closer": True,
        }).json()
        assert result["modification_applied"] is True
        assert result["items"][0] == plan["items"][0]
        assert [item["event"]["id"] for item in result["items"]] == [park.id, "exhibition"]
        assert result["items"][1]["scheduled_start"] == "13:05"
        assert result["items"][1]["transit_from_prev"]["mode"] == "car"
        assert result["return_leg"]["arrival_time"] == "14:45"
        saved = db.get_plan(plan_id)
        assert saved.modifiers.max_distance_km == 2
        assert saved.pending_exhibition_edit is None


@pytest.mark.parametrize("add_cafe", [
    "Dobra, weź mi dodaj po tym parku kawiarnię.",
    "Chcę po parku pójść się napić kawy. Dodaj mi kawę do parku.",
])
def test_walk_mode_keeps_the_park_and_cafe_and_recalculates_all_legs(tmp_path, monkeypatch, add_cafe):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")
    origin = (54.396, 18.606)
    park = Place(id="park", name="Park im. Jana Pawła II", kind="park", lat=54.399, lng=18.601,
                 source_url="https://example.test/park")
    cafe = Place(id="cafe", name="Antidotum", kind="cafe", lat=54.399, lng=18.613,
                 opening_hours="09:00-20:00", source_url="https://example.test/cafe")
    other_park = Place(id="other-park", name="Park Millenium", kind="park", lat=54.398, lng=18.614,
                       source_url="https://example.test/other-park")
    routes = []

    async def weather(*args):
        return WeatherSummary(will_rain=False, description="Pogodnie.")

    async def route(lat1, lng1, lat2, lng2, *, transport_mode, **kwargs):
        routes.append((transport_mode, (lat1, lng1), (lat2, lng2)))
        duration = {"transit": 8, "walk": 18, "bike": 40}[transport_mode]
        return TransitLeg(mode=transport_mode, duration_min=duration, distance_km=0.8,
                          route_url="https://example.test/route")

    monkeypatch.setattr(planner, "get_weather_for_window", weather)
    monkeypatch.setattr(planner, "build_transit_leg", route)
    monkeypatch.setattr(place_itinerary, "build_transit_leg", route)
    monkeypatch.setattr(place_itinerary, "list_places", lambda: [park, cafe, other_park])
    with TestClient(app) as client:
        initial = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Przymorze Małe", "origin_lat": origin[0], "origin_lng": origin[1],
            "start_time": "12:00", "end_time": "15:00", "interests": "park Jana Pawła",
        }).json()
        plan_id = initial["plan_id"]
        added = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "user_utterance": add_cafe,
        }).json()
        assert added["modification_applied"] is True
        assert [item["event"]["id"] for item in added["items"]] == [park.id, cafe.id]
        assert added["items"][0] == initial["items"][0]

        routes.clear()
        on_foot = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "instruction": "Zmień trasę",
            "user_utterance": "Wszystko chcę przejść pieszo. Nie wrzucaj mi autobusu.",
        }).json()
        assert on_foot["modification_applied"] is True
        assert on_foot["transport_mode"] == "walk"
        assert [item["event"]["id"] for item in on_foot["items"]] == [park.id, cafe.id]
        assert [item["scheduled_start"] for item in on_foot["items"]] == ["12:18", "13:21"]
        assert [item["transit_from_prev"]["mode"] for item in on_foot["items"]] == ["walk", "walk"]
        assert on_foot["return_leg"]["mode"] == "walk"
        assert on_foot["return_leg"]["arrival_time"] == "14:09"
        assert routes == [
            ("walk", origin, (park.lat, park.lng)),
            ("walk", (park.lat, park.lng), (cafe.lat, cafe.lng)),
            ("walk", (cafe.lat, cafe.lng), origin),
        ]

        repeated = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "instruction": "Dodaj mi kawę do parku.",
        }).json()
        assert repeated["items"] == on_foot["items"]
        assert "Antidotum" in repeated["voice_summary"]

        too_slow = client.post("/api/plan/modify", json={
            "plan_id": plan_id, "transport_mode": "bike",
        }).json()
        assert too_slow["modification_applied"] is False
        assert "przed 15:00" in too_slow["voice_summary"]
        assert client.get(f"/api/plan/{plan_id}").json() == on_foot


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


def test_music_plan_leaves_a_gap_rather_than_adding_unrelated_art(tmp_path, monkeypatch):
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
        assert [i["event"]["id"] for i in res.json()["items"]] == ["evening-jazz"]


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
            "start_time": "12:00", "end_time": "21:00", "interests": "kultura, muzyka",
        })
        assert res.status_code == 200
        items = res.json()["items"]
        assert [i["event"]["id"] for i in items] == ["ex1", "con1"]
        assert items[0]["scheduled_end_est"] == "13:30"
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


def test_full_rain_plan_generated_upfront_and_independent_stop_replacement(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def rainy_weather(*args):
        return WeatherSummary(will_rain=True, temp_c=11.0, max_precip_prob_pct=85, description="Deszcz.")

    monkeypatch.setattr(planner, "get_weather_for_window", rainy_weather)

    with TestClient(app) as client:
        outdoor = Event(
            id="out-park", title="Spacer po parku", category="rodzina",
            start_time=f"{DAY}T12:30:00", end_time=f"{DAY}T13:30:00",
            price_pln=0, is_free=True, venue_name="Park Śródmiejski", district="Śródmieście",
            lat=54.3520, lng=18.6466, is_indoor=False,
            source_name="Fixture", source_url="https://example.test/out-park",
        )
        indoor_1 = Event(
            id="in-museum", title="Wystawa w muzeum", category="kultura",
            start_time=f"{DAY}T14:00:00", end_time=f"{DAY}T15:15:00",
            price_pln=20, is_free=False, venue_name="Muzeum Gdańska", district="Śródmieście",
            lat=54.3512, lng=18.6512, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/in-museum",
        )
        indoor_2 = Event(
            id="in-concert", title="Koncert kameralny", category="muzyka",
            start_time=f"{DAY}T16:00:00", end_time=f"{DAY}T17:30:00",
            price_pln=15, is_free=False, venue_name="Filharmonia", district="Śródmieście",
            lat=54.3522, lng=18.6599, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/in-concert",
        )
        db.upsert_events([outdoor, indoor_1, indoor_2])

        # 1. Plan A has an outdoor event -> full indoor Plan B is generated upfront
        res = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Śródmieście",
            "start_time": "12:00", "end_time": "19:00",
            "transport_mode": "walk", "interests": "tylko wydarzenia",
        })
        assert res.status_code == 200
        plan = res.json()
        assert any(it["event"]["id"] == "out-park" for it in plan["items"])
        assert plan["rain_plan"] is not None
        assert plan["rain_plan_unavailable_reason"] is None
        rain_plan = plan["rain_plan"]
        assert len(rain_plan["items"]) >= 1
        assert all(it["event"]["is_indoor"] is True for it in rain_plan["items"])
        assert rain_plan["items"][0]["transit_from_prev"] is not None
        assert rain_plan["return_leg"] is not None

        # 2. Replacing a stop on Plan B (target_variant="B") updates only rain_plan, preserving Plan A
        plan_a_ids = [it["event"]["id"] for it in plan["items"]]
        first_rain_id = rain_plan["items"][0]["event"]["id"]
        mod_b = client.post("/api/plan/modify", json={
            "plan_id": plan["plan_id"],
            "target_variant": "B",
            "remove_item_order": 1,
            "exclude_event_ids": [first_rain_id],
        })
        assert mod_b.status_code == 200
        updated = mod_b.json()
        assert [it["event"]["id"] for it in updated["items"]] == plan_a_ids
        assert updated["rain_plan"] is not None
        assert first_rain_id not in [it["event"]["id"] for it in updated["rain_plan"]["items"]]
        assert all(it["event"]["is_indoor"] is True for it in updated["rain_plan"]["items"])

        # 3. Changing transport mode updates both Plan A and Plan B, including transport_cost_pln
        assert plan["transport_cost_pln"] == 0.0
        assert plan["rain_plan"]["transport_cost_pln"] == 0.0
        mod_car = client.post("/api/plan/modify", json={
            "plan_id": plan["plan_id"],
            "transport_mode": "car",
        })
        assert mod_car.status_code == 200
        car_plan = mod_car.json()
        assert car_plan["transport_mode"] == "car"
        assert car_plan["transport_cost_pln"] > 0.0
        assert car_plan["rain_plan"] is not None
        assert car_plan["rain_plan"]["transport_mode"] == "car"
        assert car_plan["rain_plan"]["transport_cost_pln"] > 0.0

        # 4. Replacing stop on Plan A (target_variant="A") so Plan A becomes 100% indoor clears rain_plan
        mod_a = client.post("/api/plan/modify", json={
            "plan_id": plan["plan_id"],
            "target_variant": "A",
            "remove_item_order": 1,
            "exclude_event_ids": ["out-park"],
        })
        assert mod_a.status_code == 200
        all_indoor_a = mod_a.json()
        assert all(it["event"]["is_indoor"] is True for it in all_indoor_a["items"])
        assert all_indoor_a["rain_plan"] is None
        assert all_indoor_a["rain_plan_unavailable_reason"] == "already_indoor"


def test_rain_plan_unavailable_reasons(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def sunny_weather(*args):
        return WeatherSummary(will_rain=False, temp_c=18.0, max_precip_prob_pct=10, description="Słonecznie.")

    monkeypatch.setattr(planner, "get_weather_for_window", sunny_weather)

    with TestClient(app) as client:
        # Case A: Plan A is already 100% indoor -> rain_plan is None, reason == "already_indoor"
        indoor_only_ev = Event(
            id="in-only", title="Wystawa pod dachem", category="kultura",
            start_time=f"{DAY}T13:00:00", end_time=f"{DAY}T14:30:00",
            price_pln=0, is_free=True, venue_name="ECS", district="Śródmieście",
            lat=54.3611, lng=18.6495, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/in-only",
        )
        db.upsert_events([indoor_only_ev])
        res_indoor = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Śródmieście",
            "start_time": "12:00", "end_time": "18:00",
            "transport_mode": "walk", "interests": "tylko wydarzenia",
        })
        assert res_indoor.status_code == 200
        body_indoor = res_indoor.json()
        assert body_indoor["rain_plan"] is None
        assert body_indoor["rain_plan_unavailable_reason"] == "already_indoor"

    # Case B: Only outdoor event exists -> rain_plan is None, reason == "no_indoor_alternatives"
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events_outdoor.db")
    with TestClient(app) as client:
        outdoor_only_ev = Event(
            id="out-only", title="Piknik w parku", category="rodzina",
            start_time=f"{DAY}T13:00:00", end_time=f"{DAY}T14:30:00",
            price_pln=0, is_free=True, venue_name="Park Reagana", district="Przymorze",
            lat=54.412, lng=18.605, is_indoor=False,
            source_name="Fixture", source_url="https://example.test/out-only",
        )
        db.upsert_events([outdoor_only_ev])
        res_outdoor = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Przymorze",
            "start_time": "12:00", "end_time": "18:00",
            "transport_mode": "walk", "interests": "tylko wydarzenia",
        })
        assert res_outdoor.status_code == 200
        body_outdoor = res_outdoor.json()
        assert body_outdoor["rain_plan"] is None
        assert body_outdoor["rain_plan_unavailable_reason"] == "no_indoor_alternatives"


def test_target_variant_a_preserves_existing_rain_plan_when_outdoor_remains(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "events.db")

    async def sunny_weather(*args):
        return WeatherSummary(will_rain=False, temp_c=19.0, max_precip_prob_pct=5, description="Słonecznie.")

    monkeypatch.setattr(planner, "get_weather_for_window", sunny_weather)

    with TestClient(app) as client:
        out_1 = Event(
            id="out-1", title="Spacer nad Motławą", category="rodzina",
            start_time=f"{DAY}T12:30:00", end_time=f"{DAY}T13:30:00",
            price_pln=0, is_free=True, venue_name="Długie Pobrzeże", district="Śródmieście",
            lat=54.3505, lng=18.6566, is_indoor=False,
            source_name="Fixture", source_url="https://example.test/out-1",
        )
        out_2 = Event(
            id="out-2", title="Rejs po kanale", category="rodzina",
            start_time=f"{DAY}T12:30:00", end_time=f"{DAY}T13:30:00",
            price_pln=0, is_free=True, venue_name="Przystań", district="Śródmieście",
            lat=54.3510, lng=18.6570, is_indoor=False,
            source_name="Fixture", source_url="https://example.test/out-2",
        )
        in_1 = Event(
            id="in-1", title="Wystawa bursztynu", category="kultura",
            start_time=f"{DAY}T14:00:00", end_time=f"{DAY}T15:30:00",
            price_pln=15, is_free=False, venue_name="Muzeum Bursztynu", district="Śródmieście",
            lat=54.3540, lng=18.6500, is_indoor=True,
            source_name="Fixture", source_url="https://example.test/in-1",
        )
        db.upsert_events([out_1, out_2, in_1])

        res = client.post("/api/plan", json={
            "date": DAY, "origin_district": "Śródmieście",
            "start_time": "12:00", "end_time": "18:00",
            "transport_mode": "walk", "interests": "tylko wydarzenia",
        })
        assert res.status_code == 200
        plan = res.json()
        assert plan["rain_plan"] is not None
        original_rain_ids = [it["event"]["id"] for it in plan["rain_plan"]["items"]]
        first_a_id = plan["items"][0]["event"]["id"]
        assert first_a_id in ("out-1", "out-2")

        mod_a = client.post("/api/plan/modify", json={
            "plan_id": plan["plan_id"],
            "target_variant": "A",
            "remove_item_order": 1,
            "exclude_event_ids": [first_a_id],
        })
        assert mod_a.status_code == 200
        updated = mod_a.json()
        assert first_a_id not in [it["event"]["id"] for it in updated["items"]]
        assert updated["rain_plan"] is not None
        assert [it["event"]["id"] for it in updated["rain_plan"]["items"]] == original_rain_ids
