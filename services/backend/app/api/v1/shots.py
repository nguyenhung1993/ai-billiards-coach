from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.coaching.gemini_coach import ask_billiards_coach
from app.core.database import get_db
from app.physics.models import PhysicsValidationError
from app.repositories.session_repository import SessionRepository
from app.repositories.shot_repository import ShotRepository
from app.schemas.shot import (
    CoachChatRequestSchema,
    CoachChatResponseSchema,
    ShotAnalysisRequestSchema,
    ShotAnalysisResponseSchema,
)
from app.services.shot_service import (
    SessionReferenceNotFoundError,
    ShotNotFoundError,
    ShotService,
)

router = APIRouter(prefix="/shots", tags=["shots"])


def get_shot_service(db: Session = Depends(get_db)) -> ShotService:
    return ShotService(
        shot_repo=ShotRepository(db),
        session_repo=SessionRepository(db),
    )


@router.post(
    "/analyze",
    response_model=ShotAnalysisResponseSchema,
    status_code=status.HTTP_200_OK,
)
def analyze_shot(
    payload: ShotAnalysisRequestSchema,
    service: ShotService = Depends(get_shot_service),
) -> ShotAnalysisResponseSchema:
    try:
        return service.analyze_and_persist(payload)
    except SessionReferenceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "SESSION_NOT_FOUND", "message": str(exc)},
        ) from exc
    except PhysicsValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc


@router.get("/{shot_id}", response_model=ShotAnalysisResponseSchema)
def get_shot_analysis(
    shot_id: str,
    service: ShotService = Depends(get_shot_service),
) -> ShotAnalysisResponseSchema:
    try:
        return service.get_by_id(shot_id)
    except ShotNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "SHOT_NOT_FOUND", "message": str(exc)},
        ) from exc


@router.post("/{shot_id}/coach-chat", response_model=CoachChatResponseSchema)
def coach_chat_for_shot(
    shot_id: str,
    payload: CoachChatRequestSchema,
    service: ShotService = Depends(get_shot_service),
) -> CoachChatResponseSchema:
    try:
        analysis = service.get_by_id(shot_id)
    except ShotNotFoundError as exc:
        if payload.analysis is not None:
            analysis = payload.analysis
        else:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "SHOT_NOT_FOUND", "message": str(exc)},
            ) from exc
    return ask_billiards_coach(
        analysis=analysis,
        question=payload.question,
        selected_candidate_index=payload.selected_candidate_index,
        history=payload.history,
    )
