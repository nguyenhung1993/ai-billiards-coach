from __future__ import annotations

from app.core.config import settings
from app.schemas.image import (
    ImageQualityIssueSchema,
    ImageQualityMetricsSchema,
    ImageQualityReportSchema,
    ImageUploadResponseSchema,
)
from app.services.storage import ImageStorage
from app.vision.preprocessing.quality import decode_image_bytes, evaluate_image_quality


ALLOWED_CONTENT_TYPES: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


class ImageValidationError(ValueError):
    """Raised when uploaded file violates type, size, or image decoding rules."""


class ImageService:
    def __init__(self, storage: ImageStorage) -> None:
        self._storage = storage

    def process_and_store_upload(
        self,
        data: bytes,
        filename: str,
        content_type: str,
        api_prefix: str = settings.api_v1_prefix,
    ) -> ImageUploadResponseSchema:
        normalized_type = (content_type or "").lower().strip()
        if normalized_type not in ALLOWED_CONTENT_TYPES:
            raise ImageValidationError(
                "Định dạng ảnh không được hỗ trợ. Vui lòng dùng ảnh JPEG, PNG hoặc WebP."
            )

        if not data:
            raise ImageValidationError("Tệp ảnh trống.")

        if len(data) > settings.max_image_size_bytes:
            raise ImageValidationError(
                f"Dung lượng ảnh vượt quá giới hạn tối đa {settings.max_image_size_mb} MB."
            )

        try:
            image_bgr = decode_image_bytes(data)
        except ValueError as exc:
            raise ImageValidationError(str(exc)) from exc

        report = evaluate_image_quality(
            image_bgr=image_bgr,
            file_size_bytes=len(data),
            max_file_size_bytes=settings.max_image_size_bytes,
        )

        ext = ALLOWED_CONTENT_TYPES[normalized_type]
        image_id, _ = self._storage.save_bytes(data=data, extension=ext, prefix="table")

        return ImageUploadResponseSchema(
            imageId=image_id,
            filename=filename or f"{image_id}",
            contentType=normalized_type,
            imageUrl=f"{api_prefix}/images/{image_id}",
            quality=ImageQualityReportSchema(
                isAcceptable=report.is_acceptable,
                metrics=ImageQualityMetricsSchema(
                    width=report.metrics.width,
                    height=report.metrics.height,
                    fileSizeBytes=report.metrics.file_size_bytes,
                    aspectRatio=report.metrics.aspect_ratio,
                    brightnessMean=report.metrics.brightness_mean,
                    sharpnessScore=report.metrics.sharpness_score,
                ),
                issues=[
                    ImageQualityIssueSchema(
                        code=issue.code,
                        severity=issue.severity,
                        message=issue.message,
                        suggestion=issue.suggestion,
                    )
                    for issue in report.issues
                ],
            ),
        )
