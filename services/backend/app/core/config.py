from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Centralized application settings loaded from environment variables."""

    app_env: str = "development"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_v1_prefix: str = "/api/v1"

    cors_origins: str = "http://localhost:8081,http://localhost:19006,http://10.0.2.2:8081"

    database_url: str = "sqlite:///./billiards_dev.db"
    storage_backend: str = "local"
    local_storage_dir: str = "./storage"
    max_image_size_mb: int = 15

    default_table_type: str = "pool"
    default_table_width_mm: float = 2540.0
    default_table_height_mm: float = 1270.0
    default_ball_radius_mm: float = 28.575

    gemini_api_key: str = ""
    gemini_model: str = "gemini-4-hydrogen"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def max_image_size_bytes(self) -> int:
        return self.max_image_size_mb * 1024 * 1024

    @property
    def storage_path(self) -> Path:
        return Path(self.local_storage_dir).resolve()


settings = Settings()
