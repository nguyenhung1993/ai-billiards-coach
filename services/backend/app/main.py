from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.database import init_db
from app.core.logging import configure_logging

logger = configure_logging()


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    init_db()
    logger.info("AI Billiards Coach API ready (env=%s)", settings.app_env)
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title="AI Billiards Coach API",
        version="0.1.0",
        description="Backend REST API cho phân tích bàn bi-a Pool, hiệu chuẩn phối cảnh, nhận diện bi và mô phỏng vật lý.",
        lifespan=_lifespan,
    )

    origins = settings.cors_origin_list or ["*"]
    allow_all = "*" in origins
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"] if allow_all else origins,
        allow_credentials=not allow_all,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/", tags=["health"])
    def root_status() -> dict[str, str]:
        """Root health endpoint required by Hugging Face Spaces & container probes."""
        return {
            "status": "ok",
            "service": "ai-billiards-coach-backend",
            "apiBase": settings.api_v1_prefix,
            "health": f"{settings.api_v1_prefix}/health",
            "docs": "/docs",
        }

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    logger.info("AI Billiards Coach API initialized (env=%s)", settings.app_env)
    return app


app = create_app()
