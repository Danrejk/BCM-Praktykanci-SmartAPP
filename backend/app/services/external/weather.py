"""Open-Meteo hourly weather forecast for Gdańsk (supports C4 Plan B)."""

from datetime import datetime
import time
from zoneinfo import ZoneInfo

import httpx

from app.schemas import WeatherSummary

GDANSK_LAT = 54.3520
GDANSK_LNG = 18.6466
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
WARSAW_TZ = ZoneInfo("Europe/Warsaw")

# WMO weather codes indicating drizzle, rain, snow, showers, or thunderstorms
PRECIP_WEATHER_CODES = {
    51, 53, 55, 56, 57,
    61, 63, 65, 66, 67,
    71, 73, 75, 77,
    80, 81, 82, 85, 86,
    95, 96, 99,
}

_CACHE_TTL_SECONDS = 900  # 15 minutes
_forecast_cache: tuple[float, dict] | None = None


def clear_weather_cache() -> None:
    global _forecast_cache
    _forecast_cache = None


def _parse_hour(hhmm: str, default: int) -> int:
    try:
        return max(0, min(23, int(hhmm.strip().split(":")[0])))
    except (ValueError, IndexError, AttributeError):
        return default


async def _fetch_raw_forecast(client: httpx.AsyncClient | None = None) -> dict | None:
    global _forecast_cache
    now = time.monotonic()
    if _forecast_cache is not None and (now - _forecast_cache[0]) < _CACHE_TTL_SECONDS:
        return _forecast_cache[1]

    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=6.0)
    try:
        resp = await http.get(
            OPEN_METEO_URL,
            params={
                "latitude": GDANSK_LAT,
                "longitude": GDANSK_LNG,
                "hourly": "temperature_2m,precipitation,precipitation_probability,weather_code",
                "timezone": "Europe/Warsaw",
                "forecast_days": 7,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        _forecast_cache = (now, data)
        return data
    except (httpx.HTTPError, ValueError):
        return None
    finally:
        if owns_client:
            await http.aclose()


async def get_weather_for_window(
    date_str: str | None = None,
    start_time: str = "12:00",
    end_time: str = "20:00",
    client: httpx.AsyncClient | None = None,
) -> WeatherSummary:
    """Return Gdańsk weather summary for a specific date and [start_time, end_time] window."""
    target_date = date_str or datetime.now(WARSAW_TZ).strftime("%Y-%m-%d")
    start_hour = _parse_hour(start_time, 12)
    end_hour = _parse_hour(end_time, 20)
    if end_hour < start_hour:
        end_hour = 23

    raw = await _fetch_raw_forecast(client=client)
    if not raw or "hourly" not in raw:
        return WeatherSummary(
            will_rain=False,
            temp_c=None,
            max_precip_prob_pct=None,
            rain_hours=[],
            description="Brak danych pogodowych (serwis pogodowy niedostępny).",
        )

    hourly = raw["hourly"]
    times: list[str] = hourly.get("time", [])
    temps: list[float | None] = hourly.get("temperature_2m", [])
    precips: list[float | None] = hourly.get("precipitation", [])
    probs: list[int | None] = hourly.get("precipitation_probability", [])
    codes: list[int | None] = hourly.get("weather_code", [])

    window_temps: list[float] = []
    window_probs: list[int] = []
    rain_hours: list[str] = []

    for idx, iso_ts in enumerate(times):
        if not iso_ts.startswith(target_date) or "T" not in iso_ts:
            continue
        hhmm = iso_ts.split("T", 1)[1][:5]
        hour = _parse_hour(hhmm, -1)
        if hour < start_hour or hour > end_hour:
            continue

        temp = temps[idx] if idx < len(temps) else None
        precip = precips[idx] if idx < len(precips) else None
        prob = probs[idx] if idx < len(probs) else None
        code = codes[idx] if idx < len(codes) else None

        if temp is not None:
            window_temps.append(float(temp))
        if prob is not None:
            window_probs.append(int(prob))

        is_wet = (
            (precip is not None and precip >= 0.2)
            or (prob is not None and prob >= 50)
            or (code is not None and code in PRECIP_WEATHER_CODES)
        )
        if is_wet:
            rain_hours.append(hhmm)

    if not window_temps and not window_probs and not rain_hours:
        return WeatherSummary(
            will_rain=False,
            temp_c=None,
            max_precip_prob_pct=None,
            rain_hours=[],
            description=f"Prognoza na dzień {target_date}: brak danych.",
        )

    avg_temp = round(sum(window_temps) / len(window_temps), 1) if window_temps else None
    max_prob = max(window_probs) if window_probs else None
    will_rain = len(rain_hours) > 0

    temp_label = f"ok. {avg_temp}°C" if avg_temp is not None else "temperatura: brak danych"
    if will_rain:
        hours_preview = ", ".join(rain_hours[:4])
        if len(rain_hours) > 4:
            hours_preview += "..."
        description = (
            f"Możliwe opady w godzinach {hours_preview} ({temp_label}) — "
            "uwzględniono aktywności pod dachem (Plan B)."
        )
    else:
        description = f"Bez opadów w zaplanowanych godzinach ({temp_label})."

    return WeatherSummary(
        will_rain=will_rain,
        temp_c=avg_temp,
        max_precip_prob_pct=max_prob,
        rain_hours=rain_hours,
        description=description,
    )
