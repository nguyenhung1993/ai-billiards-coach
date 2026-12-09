from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import DateTime, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AnalysisSessionORM(Base):
    __tablename__ = "analysis_sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False, default="Phiên phân tích mới")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    table_size_key: Mapped[str] = mapped_column(String(16), nullable=False, default="9ft")
    image_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(256), nullable=True)
    calibration_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    table_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    balls_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utcnow,
        onupdate=_utcnow,
    )

    shots: Mapped[list[ShotAnalysisORM]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="desc(ShotAnalysisORM.created_at)",
    )


class ShotAnalysisORM(Base):
    __tablename__ = "shot_analyses"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("analysis_sessions.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    request_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    ghost_ball_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    candidates_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    warnings_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)

    session: Mapped[AnalysisSessionORM | None] = relationship(back_populates="shots")
