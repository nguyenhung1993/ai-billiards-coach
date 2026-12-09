from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path
import uuid


class ImageStorage(ABC):
    """Storage abstraction supporting local filesystem now and S3-compatible storage later."""

    @abstractmethod
    def save_bytes(self, data: bytes, extension: str, prefix: str = "img") -> tuple[str, Path]:
        """Persist raw bytes and return (object_id, local_path)."""

    @abstractmethod
    def get_path(self, object_id: str) -> Path | None:
        """Resolve stored object path if it exists."""

    @abstractmethod
    def read_bytes(self, object_id: str) -> bytes | None:
        """Read stored bytes or return None if missing."""

    @abstractmethod
    def delete(self, object_id: str) -> bool:
        """Delete stored object. Returns True if deleted."""


class LocalImageStorage(ImageStorage):
    """Local filesystem implementation of ImageStorage for MVP development."""

    def __init__(self, base_dir: Path) -> None:
        self._base_dir = base_dir
        self._base_dir.mkdir(parents=True, exist_ok=True)

    @property
    def base_dir(self) -> Path:
        return self._base_dir

    def _safe_filename(self, object_id: str) -> str:
        # Prevent path traversal by allowing only safe characters
        cleaned = "".join(ch for ch in object_id if ch.isalnum() or ch in ("-", "_", "."))
        if not cleaned or ".." in cleaned:
            raise ValueError("Mã tệp không hợp lệ.")
        return cleaned

    def save_bytes(self, data: bytes, extension: str, prefix: str = "img") -> tuple[str, Path]:
        ext = extension.lower().lstrip(".")
        if ext not in {"jpg", "jpeg", "png", "webp"}:
            raise ValueError("Định dạng ảnh không được hỗ trợ.")
        object_id = f"{prefix}_{uuid.uuid4().hex}.{ext}"
        target = self._base_dir / self._safe_filename(object_id)
        target.write_bytes(data)
        return object_id, target

    def get_path(self, object_id: str) -> Path | None:
        try:
            safe_name = self._safe_filename(object_id)
        except ValueError:
            return None
        path = self._base_dir / safe_name
        if path.exists() and path.is_file():
            return path
        return None

    def read_bytes(self, object_id: str) -> bytes | None:
        path = self.get_path(object_id)
        if path is None:
            return None
        return path.read_bytes()

    def delete(self, object_id: str) -> bool:
        path = self.get_path(object_id)
        if path is None:
            return False
        path.unlink(missing_ok=True)
        return True
