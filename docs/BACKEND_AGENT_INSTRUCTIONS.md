# Backend & Data Teammate — AI Agent Instructions

Give this file directly to the AI coding agent of the **Backend & Data** teammate (`read docs/BACKEND_AGENT_INSTRUCTIONS.md`).

---

## 1. Project Context & Zero-Point Anti-Hallucination Rules

We are building **SmartApp: Gdańsk na dziś** (**React + FastAPI + SQLite + ElevenLabs Agents**) per `task-desc.md`.

### Hard Hackathon Rules (0 pts if broken!)
1. **Real Gdańsk Data Only (`B1`):** Events MUST come from **at least 3 real Gdańsk sources** and every `Event` MUST have a working `source_url`.
2. **Never Guess Missing Fields:** Do NOT invent prices, end hours, or accessibility details. If the source page doesn't specify a price or end time, leave `price_pln=None` / `end_time=None` (`null` in JSON → `"brak danych"` in UI & voice).
3. **Zero Generative LLM on Backend:** Use **local multilingual embeddings** (PL/EN/UK) + a **deterministic Python scheduler** (`backend/app/services/planner.py`).

---

## 2. Strict File Ownership (No Git Conflicts)

### Already Implemented by API & ElevenLabs Partner (DO NOT overwrite):
- `backend/app/schemas.py` — **Frozen Pydantic models.** Import all types from here.
- `backend/app/config.py` — Loads `.env` settings safely.
- `backend/app/routers/voice.py` — `GET /api/elevenlabs/token`
- `backend/app/routers/weather.py` — `GET /api/weather`
- `backend/app/services/external/elevenlabs.py` — ElevenLabs WebRTC token client.
- `backend/app/services/external/weather.py` — Open-Meteo hourly Gdańsk weather forecast (15m cached).
- `backend/app/services/external/geocoding.py` — 35+ Gdańsk districts (inflection-aware) + cached OSM Nominatim geocoder.
- `backend/app/services/external/transit.py` — ZTM Gdańsk `stopsingdansk.json` stop matcher + OSRM walking routes + Google Maps Transit deep-links.
- `backend/app/services/external/intent_service.py` — Multilingual (PL/EN/UK) text modification parser (`PlanModifiers`) + optional Jev hook.
- `backend/app/services/voice_formatter.py` — Deterministic, zero-hallucination `voice_summary` builder.
- `frontend/src/types/api.ts` & `frontend/src/hooks/useVoiceAssistant.ts` — Headless ElevenLabs hook for the React team.

### Files Owned by YOU (Backend & Data Person):
1. `backend/app/db.py` — SQLite (`backend/gdansk.db`) tables:
   - `events` (normalized events from 3+ sources + `source_url` + `accessibility` + `is_indoor`)
   - `plans` (stores active `plan_id`, serialized `DayPlanResponse`, and original `PlanGenerateRequest` filters so `/api/plan/modify` is stateful!)
2. `backend/app/services/data/ingest.py` & `backend/app/services/data/sources/*` — CLI ingestion script (`python -m app.services.data.ingest`) fetching & normalizing **3+ Gdańsk sources** (e.g. Gdański Archipelag Kultury, Otwarty IKM, Wojewódzka Biblioteka Publiczna, Trójmiasto.pl Kultura, Jestem z Gdańska).
3. `backend/app/services/data/embeddings.py` — Local multilingual semantic search (`paraphrase-multilingual-MiniLM-L12-v2` or `intfloat/multilingual-e5-small`).
4. `backend/app/routers/events.py` (`prefix="/api/events"`):
   - `POST /api/events/search` (`EventSearchRequest -> EventSearchResponse`)
   - `GET /api/events/{event_id}` (`-> Event`)
   - *Note:* `backend/app/main.py` already auto-mounts `app.routers.events` and `app.routers.plan` as soon as you create them!
5. `backend/app/routers/plan.py` (`prefix="/api/plan"`):
   - `POST /api/plan` (`PlanGenerateRequest -> DayPlanResponse`)
   - `POST /api/plan/modify` (`PlanModifyRequest -> DayPlanResponse`)
   - `GET /api/plan/{plan_id}` (`-> DayPlanResponse`)
6. **Co-owned:** `backend/app/services/planner.py` — Non-overlapping itinerary scheduler (`C1`) + indoor rain backup (`C4`).

---

## 3. Exact Python Calls to Connect to Our External API Modules

All external modules (`weather`, `geocoding`, `transit`, `intent_service`) work **without any API keys**!

```python
from app.services.external.geocoding import geocode_gdansk, resolve_district_coords
from app.services.external.weather import get_weather_for_window
from app.services.external.transit import estimate_transit_fast, build_transit_leg
from app.services.external.intent_service import parse_modify_instruction
from app.services.voice_formatter import build_events_voice_summary, build_voice_summary

# 1) Instant (0ms) district coordinates (handles Polish inflections like "na Zaspie", "we Wrzeszczu"):
origin_lat, origin_lng = resolve_district_coords(req.origin_district)

# 2) Geocode venue addresses during scraping/ingestion (disk-cached + Nominatim 1 req/s rate limit):
geo = await geocode_gdansk(f"{venue_name}, {address}")
# -> GeocodedPoint(lat, lng, district, display_name) | None

# 3) Hourly Gdańsk weather for C4 Plan B:
weather = await get_weather_for_window(req.date, req.start_time, req.end_time)
# -> WeatherSummary(will_rain, temp_c, max_precip_prob_pct, rain_hours, description)

# 4) Fast (<0.1ms) travel estimator inside candidate scoring loops:
minutes, km = estimate_transit_fast(
    lat1, lng1, lat2, lng2,
    senior_mode=(req.user_mode == "senior"),
    avoid_transfers=req.avoid_transfers,
)

# 5) Full TransitLeg (OSRM foot route or real ZTM Gdańsk stop names + Google Maps URL)
# Call ONLY for the final 3-5 items chosen for DayPlanResponse.items:
leg = await build_transit_leg(lat1, lng1, lat2, lng2, senior_mode=(req.user_mode == "senior"))

# 6) Parse free-text UI modification command in POST /api/plan/modify:
if modify_req.instruction:
    mods = await parse_modify_instruction(modify_req.instruction)

# 7) Always build hallucination-free `voice_summary` for responses:
search_voice = build_events_voice_summary(events, user_mode=req.user_mode)
plan_voice = build_voice_summary(
    items=plan_items,
    weather=weather,
    total_cost_pln=total_cost_pln,
    has_unknown_prices=has_unknown_prices,
    user_mode=req.user_mode,
    known_cost_sum_pln=known_cost_sum_pln,
)
```

---

## 4. Remaining Team Decisions to Confirm Quickly

1. **3+ Gdańsk Data Sources (`B1`):** Confirm which 3–4 sources you are scraping and run `ingest.py` once to commit/share a sample seed script so everyone has realistic Gdańsk events immediately.
2. **Embedding Model in `backend/requirements.txt`:** Pick one (`sentence-transformers` with `paraphrase-multilingual-MiniLM-L12-v2` recommended) and append it under the marked section in `backend/requirements.txt`.
3. **Handling `end_time=None` in `planner.py`:** Keep `Event.end_time = None` in JSON (so UI shows `"brak danych"`), and use `Event.estimated_duration_min` (default `90` min) internally to prevent schedule overlaps, populating `PlanItem.scheduled_end_est`.
4. **Frontend Dev Proxy:** Backend runs on `http://127.0.0.1:8000`; configure Vite (`frontend/vite.config.ts`) to proxy `/api` → `http://127.0.0.1:8000`.
