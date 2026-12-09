from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import cv2
import numpy as np


IssueCode = Literal[
    "LOW_RESOLUTION",
    "BLURRY",
    "TOO_DARK",
    "TOO_BRIGHT",
    "POOR_ASPECT_RATIO",
    "FILE_TOO_LARGE",
]
IssueSeverity = Literal["warning", "error"]

MIN_RECOMMENDED_WIDTH = 800
MIN_RECOMMENDED_HEIGHT = 450
MIN_SHARPNESS_LAPLACIAN = 45.0
MIN_BRIGHTNESS_MEAN = 45.0
MAX_BRIGHTNESS_MEAN = 225.0
MIN_ASPECT_RATIO = 0.5
MAX_ASPECT_RATIO = 2.6


@dataclass(frozen=True)
class QualityIssue:
    code: IssueCode
    severity: IssueSeverity
    message: str
    suggestion: str


@dataclass(frozen=True)
class QualityMetrics:
    width: int
    height: int
    file_size_bytes: int
    aspect_ratio: float
    brightness_mean: float
    sharpness_score: float


@dataclass(frozen=True)
class QualityReport:
    is_acceptable: bool
    metrics: QualityMetrics
    issues: list[QualityIssue]


def decode_image_bytes(image_bytes: bytes) -> np.ndarray:
    """Decode raw image bytes into an OpenCV BGR array. Raises ValueError if invalid."""
    if not image_bytes:
        raise ValueError("Dữ liệu ảnh trống.")
    buffer = np.frombuffer(image_bytes, dtype=np.uint8)
    image = cv2.imdecode(buffer, cv2.IMREAD_COLOR)
    if image is None or image.size == 0:
        raise ValueError("Không thể giải mã tệp ảnh. Vui lòng chọn ảnh JPEG, PNG hoặc WebP hợp lệ.")
    return image


def evaluate_image_quality(
    image_bgr: np.ndarray,
    file_size_bytes: int,
    max_file_size_bytes: int | None = None,
) -> QualityReport:
    """
    Evaluate image suitability for billiards table calibration and ball detection.
    Checks resolution, aspect ratio, average brightness, and Laplacian sharpness.
    """
    if image_bgr.ndim < 2 or image_bgr.shape[0] == 0 or image_bgr.shape[1] == 0:
        raise ValueError("Ảnh đầu vào không hợp lệ.")

    height, width = int(image_bgr.shape[0]), int(image_bgr.shape[1])
    aspect_ratio = round(width / float(height), 3)

    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY) if image_bgr.ndim == 3 else image_bgr
    brightness_mean = float(np.mean(gray))
    sharpness_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    issues: list[QualityIssue] = []

    if max_file_size_bytes is not None and file_size_bytes > max_file_size_bytes:
        max_mb = max_file_size_bytes / (1024 * 1024)
        issues.append(
            QualityIssue(
                code="FILE_TOO_LARGE",
                severity="error",
                message=f"Dung lượng ảnh vượt quá giới hạn {max_mb:.0f} MB.",
                suggestion="Hãy nén ảnh hoặc giảm độ phân giải camera trước khi tải lên.",
            )
        )

    if width < MIN_RECOMMENDED_WIDTH or height < MIN_RECOMMENDED_HEIGHT:
        issues.append(
            QualityIssue(
                code="LOW_RESOLUTION",
                severity="error",
                message=f"Độ phân giải ảnh quá thấp ({width}×{height} px).",
                suggestion="Vui lòng chụp ảnh ở độ phân giải tối thiểu 800×450 px để thấy rõ cả 6 lỗ và bi.",
            )
        )

    if aspect_ratio < MIN_ASPECT_RATIO or aspect_ratio > MAX_ASPECT_RATIO:
        issues.append(
            QualityIssue(
                code="POOR_ASPECT_RATIO",
                severity="warning",
                message=f"Tỷ lệ khung hình bất thường ({aspect_ratio:.2f}).",
                suggestion="Hãy giữ điện thoại ngang hoặc chếch nhẹ từ trên cao để lấy trọn toàn bộ bàn bi-a.",
            )
        )

    if brightness_mean < MIN_BRIGHTNESS_MEAN:
        issues.append(
            QualityIssue(
                code="TOO_DARK",
                severity="error",
                message="Ảnh chụp quá tối, khó phân biệt bi và cạnh băng.",
                suggestion="Hãy bật đèn bàn bi-a hoặc bật đèn flash rồi chụp lại.",
            )
        )
    elif brightness_mean > MAX_BRIGHTNESS_MEAN:
        issues.append(
            QualityIssue(
                code="TOO_BRIGHT",
                severity="warning",
                message="Ảnh bị chói sáng mạnh, có thể làm lóa màu bi.",
                suggestion="Hãy đổi góc chụp tránh ánh đèn chiếu thẳng vào mặt vải hoặc giảm sáng camera.",
            )
        )

    if sharpness_score < MIN_SHARPNESS_LAPLACIAN:
        issues.append(
            QualityIssue(
                code="BLURRY",
                severity="error",
                message="Ảnh bị mờ hoặc rung tay.",
                suggestion="Giữ chắc điện thoại 1–2 giây, chạm vào mặt bàn để lấy nét rồi chụp lại.",
            )
        )

    has_blocking_error = any(issue.severity == "error" for issue in issues)

    return QualityReport(
        is_acceptable=not has_blocking_error,
        metrics=QualityMetrics(
            width=width,
            height=height,
            file_size_bytes=file_size_bytes,
            aspect_ratio=aspect_ratio,
            brightness_mean=round(brightness_mean, 2),
            sharpness_score=round(sharpness_score, 2),
        ),
        issues=issues,
    )
