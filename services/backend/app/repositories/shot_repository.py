from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.db_models import ShotAnalysisORM


class ShotRepository:
    def __init__(self, db: Session) -> None:
        self._db = db

    def create(self, shot_obj: ShotAnalysisORM) -> ShotAnalysisORM:
        self._db.add(shot_obj)
        self._db.commit()
        self._db.refresh(shot_obj)
        return shot_obj

    def get_by_id(self, shot_id: str) -> ShotAnalysisORM | None:
        stmt = select(ShotAnalysisORM).where(ShotAnalysisORM.id == shot_id)
        return self._db.scalar(stmt)

    def list_by_session(self, session_id: str) -> list[ShotAnalysisORM]:
        stmt = (
            select(ShotAnalysisORM)
            .where(ShotAnalysisORM.session_id == session_id)
            .order_by(ShotAnalysisORM.created_at.desc())
        )
        return list(self._db.scalars(stmt).all())
