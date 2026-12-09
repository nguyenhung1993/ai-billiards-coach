from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.db_models import AnalysisSessionORM


class SessionRepository:
    def __init__(self, db: Session) -> None:
        self._db = db

    def create(self, session_obj: AnalysisSessionORM) -> AnalysisSessionORM:
        self._db.add(session_obj)
        self._db.commit()
        self._db.refresh(session_obj)
        return session_obj

    def list_all(self, limit: int = 50, offset: int = 0) -> list[AnalysisSessionORM]:
        stmt = (
            select(AnalysisSessionORM)
            .options(selectinload(AnalysisSessionORM.shots))
            .order_by(AnalysisSessionORM.updated_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(self._db.scalars(stmt).all())

    def get_by_id(self, session_id: str) -> AnalysisSessionORM | None:
        stmt = (
            select(AnalysisSessionORM)
            .options(selectinload(AnalysisSessionORM.shots))
            .where(AnalysisSessionORM.id == session_id)
        )
        return self._db.scalar(stmt)

    def update(
        self,
        session_obj: AnalysisSessionORM,
        updates: dict[str, Any],
    ) -> AnalysisSessionORM:
        for field_name, value in updates.items():
            setattr(session_obj, field_name, value)
        session_obj.updated_at = datetime.now(timezone.utc)
        self._db.add(session_obj)
        self._db.commit()
        self._db.refresh(session_obj)
        return session_obj

    def delete(self, session_obj: AnalysisSessionORM) -> None:
        self._db.delete(session_obj)
        self._db.commit()
