"""ElevenLabs Agents WebRTC token router."""

from fastapi import APIRouter

from app.schemas import ConversationTokenResponse
from app.services.external.elevenlabs import fetch_conversation_token

router = APIRouter(prefix="/api/elevenlabs", tags=["voice"])


@router.get("/token", response_model=ConversationTokenResponse)
async def get_elevenlabs_webrtc_token() -> ConversationTokenResponse:
    """Return a short-lived WebRTC conversation token without exposing ELEVENLABS_API_KEY."""
    return await fetch_conversation_token()
