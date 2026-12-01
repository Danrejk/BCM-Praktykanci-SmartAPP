"""FastAPI entrypoint for SmartApp: Gdańsk na dziś."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import voice, weather

settings = get_settings()

app = FastAPI(
    title="SmartApp: Gdańsk na dziś API",
    version="0.1.0",
    description="Daily activity & full-day itinerary assistant for Gdańsk residents.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Person 1 (API & ElevenLabs) routers
app.include_router(voice.router)
app.include_router(weather.router)

# TODO(backend-teammate): Create app/routers/events.py and app/routers/plan.py.
# They will be mounted automatically as soon as those modules exist:
try:
    from app.routers import events  # type: ignore[attr-defined]

    app.include_router(events.router)
except ImportError:
    pass

try:
    from app.routers import plan  # type: ignore[attr-defined]

    app.include_router(plan.router)
except ImportError:
    pass


@app.get("/api/health", tags=["system"])
async def health_check() -> dict[str, str]:
    return {"status": "ok"}
