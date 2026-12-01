from functools import lru_cache
from pathlib import Path
from pydantic import Field, SecretStr

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            str(REPO_ROOT / ".env"),
            str(BACKEND_DIR / ".env"),
            ".env",
        ),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # ElevenLabs Agents (C2)
    elevenlabs_api_key: str = ""
    elevenlabs_agent_id: str = ""

    # Optional persona voice IDs (returned with WebRTC token so frontend needs no duplicate .env)
    elevenlabs_voice_standard: str = ""
    elevenlabs_voice_senior: str = ""
    elevenlabs_voice_family: str = ""
    elevenlabs_voice_en_ua: str = ""

    # Optional stretch goal: TypeSafe Jev API key
    typesafe_api_key: str = ""

    ae_api_key: SecretStr = SecretStr("")
    ae_city: str = "Gdansk"
    ae_state: str = ""
    ae_cache_minutes: int = Field(default=60, gt=0, le=360)
    ae_auto_refresh: bool = False
    places_auto_refresh: bool = True
    events_auto_refresh: bool = True
    events_refresh_interval_seconds: int = Field(default=3600, ge=60, le=86400)
    events_refresh_days: int = Field(default=7, ge=1, le=30)
    ors_api_key: SecretStr = SecretStr("")

    # App & CORS
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # Local cache folder for ZTM stops, Nominatim geocoding, and OSRM walking routes
    cache_dir: Path = BACKEND_DIR / "data" / "cache"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.cache_dir.mkdir(parents=True, exist_ok=True)
    return settings
