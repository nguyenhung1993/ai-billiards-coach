from __future__ import annotations

from datetime import datetime, timezone
import uuid
from typing import Any

from app.models.db_models import AnalysisSessionORM
from app.repositories.session_repository import SessionRepository
from app.schemas.session import (
    SessionCreateRequestSchema,
    SessionListResponseSchema,
    SessionResponseSchema,
    SessionShotRefSchema,
    SessionUpdateRequestSchema,
)


class SessionNotFoundError(LookupError):
    """Raised when a session ID is not found in the database."""


class SessionService:
    def __init__(self, repo: SessionRepository) -> None:
        self._repo = repo

    def _to_schema(self, orm: AnalysisSessionORM) -> SessionResponseSchema:
        shot_refs = [
            SessionShotRefSchema(
                analysisId=shot.id,
                status=shot.status,
                candidateCount=len(shot.candidates_json or []),
                createdAt=shot.created_at,
            )
            for shot in (orm.shots or [])
        ]
        status_val = orm.status if orm.status in ("draft", "calibrated", "analyzed") else "draft"
        size_val = orm.table_size_key if orm.table_size_key in ("7ft", "8ft", "9ft") else "9ft"
        return SessionResponseSchema(
            sessionId=orm.id,
            title=orm.title,
            status=status_val,  # type: ignore[arg-type]
            tableSizeKey=size_val,  # type: ignore[arg-type]
            imageId=orm.image_id,
            imageUrl=orm.image_url,
            calibration=orm.calibration_json,
            table=orm.table_json,
            balls=list(orm.balls_json or []),
            note=orm.note,
            shots=shot_refs,
            createdAt=orm.created_at,
            updatedAt=orm.updated_at,
        )

    def create_session(self, payload: SessionCreateRequestSchema) -> SessionResponseSchema:
        now = datetime.now(timezone.utc)
        initial_status = "calibrated" if payload.calibration is not None else "draft"
        orm = AnalysisSessionORM(
            id=f"sess_{uuid.uuid4().hex[:12]}",
            title=payload.title,
            status=initial_status,
            table_size_key=payload.table_size_key,
            image_id=payload.image_id,
            image_url=payload.image_url,
            calibration_json=payload.calibration,
            table_json=payload.table,
            balls_json=payload.balls,
            note=payload.note,
            created_at=now,
            updated_at=now,
        )
        created = self._repo.create(orm)
        return self._to_schema(created)

    def list_sessions(self, limit: int = 50, offset: int = 0) -> SessionListResponseSchema:
        records = self._repo.list_all(limit=limit, offset=offset)
        items = [self._to_schema(r) for r in records]
        return SessionListResponseSchema(items=items, total=len(items))

    def get_session(self, session_id: str) -> SessionResponseSchema:
        record = self._repo.get_by_id(session_id)
        if record is None:
            raise SessionNotFoundError(f"Không tìm thấy phiên phân tích '{session_id}'.")
        return self._to_schema(record)

    def update_session(
        self,
        session_id: str,
        payload: SessionUpdateRequestSchema,
    ) -> SessionResponseSchema:
        record = self._repo.get_by_id(session_id)
        if record is None:
            raise SessionNotFoundError(f"Không tìm thấy phiên phân tích '{session_id}'.")

        updates: dict[str, Any] = {}
        if payload.title is not None:
            updates["title"] = payload.title
        if payload.status is not None:
            updates["status"] = payload.status
        if payload.table_size_key is not None:
            updates["table_size_key"] = payload.table_size_key
        if payload.image_id is not None:
            updates["image_id"] = payload.image_id
        if payload.image_url is not None:
            updates["image_url"] = payload.image_url
        if payload.calibration is not None:
            updates["calibration_json"] = payload.calibration
            if payload.status is None and record.status == "draft":
                updates["status"] = "calibrated"
        if payload.table is not None:
            updates["table_json"] = payload.table
        if payload.balls is not None:
            updates["balls_json"] = payload.balls
        if payload.note is not None:
            updates["note"] = payload.note

        updated = self._repo.update(record, updates)
        return self._to_schema(updated)

    def delete_session(self, session_id: str) -> None:
        record = self._repo.get_by_id(session_id)
        if record is None:
            raise SessionNotFoundError(f"Không tìm thấy phiên phân tích '{session_id}'.")
        self._repo.delete(record)
