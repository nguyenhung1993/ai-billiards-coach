from __future__ import annotations

from fastapi import APIRouter

from app.core.config import settings

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "ai-billiards-coach-backend",
        "geminiEnabled": bool(settings.gemini_api_key.strip()),
    }
