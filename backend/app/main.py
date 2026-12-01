"""FastAPI entrypoint for SmartApp: Gdańsk na dziś."""

import asyncio
import os
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import db
from app.config import get_settings
from app.routers import events, places, plan, voice, weather
from app.services.data.ingest import run_allevents_refresh, run_web_events_refresh
from app.services.data.places import refresh_places_periodically

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    tasks: list[asyncio.Task[None]] = []
    if settings.events_auto_refresh and "PYTEST_CURRENT_TEST" not in os.environ:
        tasks.append(
            asyncio.create_task(
                run_web_events_refresh(
                    interval_seconds=settings.events_refresh_interval_seconds,
                    days=settings.events_refresh_days,
                )
            )
        )
    if settings.ae_auto_refresh and settings.ae_api_key.get_secret_value():
        tasks.append(asyncio.create_task(run_allevents_refresh()))
    if settings.places_auto_refresh and "PYTEST_CURRENT_TEST" not in os.environ:
        tasks.append(asyncio.create_task(refresh_places_periodically()))
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        for task in tasks:
            with suppress(asyncio.CancelledError):
                await task


app = FastAPI(
    title="SmartApp: Gdańsk na dziś API",
    version="0.1.0",
    description="Daily activity & full-day itinerary assistant for Gdańsk residents.",
    lifespan=lifespan,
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

app.include_router(events.router)
app.include_router(places.router)
app.include_router(plan.router)


@app.get("/api/health", tags=["system"])
async def health_check() -> dict[str, str]:
    return {"status": "ok"}
