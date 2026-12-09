from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.repositories.session_repository import SessionRepository
from app.schemas.session import (
    SessionCreateRequestSchema,
    SessionListResponseSchema,
    SessionResponseSchema,
    SessionUpdateRequestSchema,
)
from app.services.session_service import SessionNotFoundError, SessionService

router = APIRouter(prefix="/sessions", tags=["sessions"])


def get_session_service(db: Session = Depends(get_db)) -> SessionService:
    return SessionService(repo=SessionRepository(db))


@router.post(
    "",
    response_model=SessionResponseSchema,
    status_code=status.HTTP_201_CREATED,
)
def create_session(
    payload: SessionCreateRequestSchema,
    service: SessionService = Depends(get_session_service),
) -> SessionResponseSchema:
    return service.create_session(payload)


@router.get("", response_model=SessionListResponseSchema)
def list_sessions(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service: SessionService = Depends(get_session_service),
) -> SessionListResponseSchema:
    return service.list_sessions(limit=limit, offset=offset)


@router.get("/{session_id}", response_model=SessionResponseSchema)
def get_session(
    session_id: str,
    service: SessionService = Depends(get_session_service),
) -> SessionResponseSchema:
    try:
        return service.get_session(session_id)
    except SessionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "SESSION_NOT_FOUND", "message": str(exc)},
        ) from exc


@router.patch("/{session_id}", response_model=SessionResponseSchema)
def update_session(
    session_id: str,
    payload: SessionUpdateRequestSchema,
    service: SessionService = Depends(get_session_service),
) -> SessionResponseSchema:
    try:
        return service.update_session(session_id, payload)
    except SessionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "SESSION_NOT_FOUND", "message": str(exc)},
        ) from exc


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: str,
    service: SessionService = Depends(get_session_service),
) -> None:
    try:
        service.delete_session(session_id)
    except SessionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "SESSION_NOT_FOUND", "message": str(exc)},
        ) from exc
