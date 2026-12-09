from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import balls, health, images, sessions, shots, tables

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(sessions.router)
api_router.include_router(images.router)
api_router.include_router(tables.router)
api_router.include_router(balls.router)
api_router.include_router(shots.router)
