from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.common import TableSizeKey


SessionStatus = Literal["draft", "calibrated", "analyzed"]


class SessionCreateRequestSchema(BaseModel):
    title: str = Field(default="Phiên phân tích mới", min_length=1, max_length=160)
    table_size_key: TableSizeKey = Field(default="9ft", alias="tableSizeKey")
    image_id: str | None = Field(default=None, alias="imageId")
    image_url: str | None = Field(default=None, alias="imageUrl")
    calibration: dict[str, Any] | None = None
    table: dict[str, Any] | None = None
    balls: list[dict[str, Any]] = Field(default_factory=list)
    note: str | None = None

    model_config = {"populate_by_name": True}


class SessionUpdateRequestSchema(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    status: SessionStatus | None = None
    table_size_key: TableSizeKey | None = Field(default=None, alias="tableSizeKey")
    image_id: str | None = Field(default=None, alias="imageId")
    image_url: str | None = Field(default=None, alias="imageUrl")
    calibration: dict[str, Any] | None = None
    table: dict[str, Any] | None = None
    balls: list[dict[str, Any]] | None = None
    note: str | None = None

    model_config = {"populate_by_name": True}


class SessionShotRefSchema(BaseModel):
    analysis_id: str = Field(alias="analysisId")
    status: str
    candidate_count: int = Field(alias="candidateCount")
    created_at: datetime = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class SessionResponseSchema(BaseModel):
    session_id: str = Field(alias="sessionId")
    title: str
    status: SessionStatus
    table_size_key: TableSizeKey = Field(alias="tableSizeKey")
    image_id: str | None = Field(default=None, alias="imageId")
    image_url: str | None = Field(default=None, alias="imageUrl")
    calibration: dict[str, Any] | None = None
    table: dict[str, Any] | None = None
    balls: list[dict[str, Any]]
    note: str | None = None
    shots: list[SessionShotRefSchema]
    created_at: datetime = Field(alias="createdAt")
    updated_at: datetime = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class SessionListResponseSchema(BaseModel):
    items: list[SessionResponseSchema]
    total: int
