from __future__ import annotations

from collections.abc import Generator
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    """SQLAlchemy 2 declarative base for all database models."""


def normalize_database_url(database_url: str) -> str:
    """Normalize Neon/Supabase/Render postgres:// URLs to SQLAlchemy psycopg v3 format."""
    url = database_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://") and "+psycopg" not in url and "+psycopg2" not in url:
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def build_engine(database_url: str) -> Engine:
    normalized_url = normalize_database_url(database_url)
    connect_args: dict[str, Any] = {}
    if normalized_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
        # Ensure parent directory exists for file-backed SQLite paths (e.g. /home/user/app/data/billiards.db)
        if normalized_url.startswith("sqlite:///") and ":memory:" not in normalized_url:
            db_path_str = normalized_url[len("sqlite:///") :]
            if db_path_str:
                Path(db_path_str).parent.mkdir(parents=True, exist_ok=True)

    engine = create_engine(
        normalized_url,
        connect_args=connect_args,
        pool_pre_ping=True,
    )

    if normalized_url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


engine = build_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db(target_engine: Engine = engine) -> None:
    """Create tables if they do not exist (convenient for dev/test alongside Alembic)."""
    import app.models.db_models  # noqa: F401

    Base.metadata.create_all(bind=target_engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
