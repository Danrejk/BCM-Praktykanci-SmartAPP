"""Gdańsk hourly weather forecast router (supports UI weather widget & C4 Plan B)."""

from fastapi import APIRouter, Query

from app.schemas import WeatherSummary
from app.services.external.weather import get_weather_for_window

router = APIRouter(prefix="/api/weather", tags=["weather"])


@router.get("", response_model=WeatherSummary)
async def get_gdansk_weather(
    date: str | None = Query(default=None, description="YYYY-MM-DD (defaults to today in Gdańsk)"),
    start_time: str = Query(default="12:00", description="Start hour HH:MM"),
    end_time: str = Query(default="20:00", description="End hour HH:MM"),
) -> WeatherSummary:
    return await get_weather_for_window(date_str=date, start_time=start_time, end_time=end_time)
