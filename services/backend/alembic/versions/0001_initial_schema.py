"""Initial schema for analysis_sessions and shot_analyses

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-08 00:00:00
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "analysis_sessions",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("table_size_key", sa.String(length=16), nullable=False),
        sa.Column("image_id", sa.String(length=128), nullable=True),
        sa.Column("image_url", sa.String(length=256), nullable=True),
        sa.Column("calibration_json", sa.JSON(), nullable=True),
        sa.Column("table_json", sa.JSON(), nullable=True),
        sa.Column("balls_json", sa.JSON(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "shot_analyses",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "session_id",
            sa.String(length=64),
            sa.ForeignKey("analysis_sessions.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("request_json", sa.JSON(), nullable=False),
        sa.Column("ghost_ball_json", sa.JSON(), nullable=False),
        sa.Column("candidates_json", sa.JSON(), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("warnings_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_shot_analyses_session_id", "shot_analyses", ["session_id"])


def downgrade() -> None:
    op.drop_index("ix_shot_analyses_session_id", table_name="shot_analyses")
    op.drop_table("shot_analyses")
    op.drop_table("analysis_sessions")
