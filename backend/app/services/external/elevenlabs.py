"""ElevenLabs Conversational AI (Agents) WebRTC token integration."""

import httpx
from fastapi import HTTPException

from app.config import Settings, get_settings
from app.schemas import ConversationTokenResponse

ELEVENLABS_TOKEN_URL = "https://api.elevenlabs.io/v1/convai/conversation/token"


def _configured_voices(settings: Settings) -> dict[str, str]:
    voices: dict[str, str] = {}
    if settings.elevenlabs_voice_standard:
        voices["standard"] = settings.elevenlabs_voice_standard
    if settings.elevenlabs_voice_senior:
        voices["senior"] = settings.elevenlabs_voice_senior
    if settings.elevenlabs_voice_family:
        voices["family"] = settings.elevenlabs_voice_family
    if settings.elevenlabs_voice_en_ua:
        voices["en_ua"] = settings.elevenlabs_voice_en_ua
    return voices


async def fetch_conversation_token(
    settings: Settings | None = None,
    client: httpx.AsyncClient | None = None,
) -> ConversationTokenResponse:
    """Exchange secret ELEVENLABS_API_KEY for a short-lived WebRTC conversation token."""
    cfg = settings or get_settings()
    if not cfg.elevenlabs_api_key or not cfg.elevenlabs_agent_id:
        raise HTTPException(
            status_code=503,
            detail=(
                "Brak konfiguracji ElevenLabs w pliku .env "
                "(ustaw ELEVENLABS_API_KEY oraz ELEVENLABS_AGENT_ID)."
            ),
        )

    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=10.0)
    try:
        resp = await http.get(
            ELEVENLABS_TOKEN_URL,
            params={"agent_id": cfg.elevenlabs_agent_id},
            headers={"xi-api-key": cfg.elevenlabs_api_key},
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Błąd połączenia z API ElevenLabs: {exc.__class__.__name__}",
        ) from exc
    finally:
        if owns_client:
            await http.aclose()

    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"ElevenLabs API zwróciło status {resp.status_code} przy pobieraniu tokenu WebRTC.",
        )

    payload = resp.json()
    token = payload.get("token")
    if not token:
        raise HTTPException(
            status_code=502,
            detail="Odpowiedź ElevenLabs nie zawiera pola 'token'.",
        )

    return ConversationTokenResponse(
        token=token,
        agent_id=cfg.elevenlabs_agent_id,
        voices=_configured_voices(cfg),
    )
