from __future__ import annotations

from app.schemas.common import TABLE_PRESETS_MM
from app.schemas.detection import (
    BallDetectionRequestSchema,
    BallDetectionResponseSchema,
    DetectedBallSchema,
)
from app.services.storage import ImageStorage
from app.vision.calibration.perspective import Point2DData, validate_corners
from app.vision.detection.ball_detector import detect_balls_from_original_image
from app.vision.detection.gemini_ball_detector import detect_balls_with_gemini_vision
from app.vision.preprocessing.quality import decode_image_bytes


class ImageNotFoundError(LookupError):
    """Raised when the referenced imageId does not exist in storage."""


class DetectionService:
    def __init__(self, storage: ImageStorage) -> None:
        self._storage = storage

    def detect_balls(self, request: BallDetectionRequestSchema) -> BallDetectionResponseSchema:
        raw_bytes = self._storage.read_bytes(request.image_id)
        if raw_bytes is None:
            raise ImageNotFoundError(
                "Không tìm thấy ảnh bàn bi-a đã tải lên. Vui lòng chụp lại hoặc đặt bi thủ công."
            )

        image_bgr = decode_image_bytes(raw_bytes)
        img_h, img_w = int(image_bgr.shape[0]), int(image_bgr.shape[1])

        preset_w, preset_h = TABLE_PRESETS_MM[request.size_key]
        width_mm = request.table_width_mm or preset_w
        height_mm = request.table_height_mm or preset_h

        corners = [
            Point2DData(x=request.corners.top_left.x, y=request.corners.top_left.y),
            Point2DData(x=request.corners.top_right.x, y=request.corners.top_right.y),
            Point2DData(x=request.corners.bottom_right.x, y=request.corners.bottom_right.y),
            Point2DData(x=request.corners.bottom_left.x, y=request.corners.bottom_left.y),
        ]
        validate_corners(corners, image_width=img_w, image_height=img_h)

        labels_by_id: dict[str, str] = {}
        detection_method = "opencv-hough-contour"
        extra_warnings: list[str] = []

        if request.use_gemini_vision:
            gemini_out = detect_balls_with_gemini_vision(
                image_bgr=image_bgr,
                corners=corners,
                table_width_mm=width_mm,
                table_height_mm=height_mm,
                ball_radius_mm=request.ball_radius_mm,
            )
            if gemini_out is not None and len(gemini_out[0].balls) > 0:
                result, labels_by_id, detection_method = gemini_out
            else:
                extra_warnings.append(
                    "Gemini Vision chưa khả dụng hoặc không trả kết quả — đã tự động chuyển về OpenCV."
                )
                result = detect_balls_from_original_image(
                    image_bgr=image_bgr,
                    corners=corners,
                    table_width_mm=width_mm,
                    table_height_mm=height_mm,
                    ball_radius_mm=request.ball_radius_mm,
                )
        else:
            result = detect_balls_from_original_image(
                image_bgr=image_bgr,
                corners=corners,
                table_width_mm=width_mm,
                table_height_mm=height_mm,
                ball_radius_mm=request.ball_radius_mm,
            )

        return BallDetectionResponseSchema(
            imageId=request.image_id,
            tableWidthMm=width_mm,
            tableHeightMm=height_mm,
            balls=[
                DetectedBallSchema(
                    id=b.ball_id,
                    type=b.ball_type,
                    label=labels_by_id.get(b.ball_id),
                    position={"x": b.position_mm.x, "y": b.position_mm.y},
                    radius=b.radius_mm,
                    confidence=b.confidence,
                    lowConfidence=b.low_confidence,
                    classificationUncertain=b.classification_uncertain,
                    manuallyAdjusted=False,
                    meanRgb=list(b.mean_rgb),
                )
                for b in result.balls
            ],
            rawCandidateCount=result.raw_candidate_count,
            filteredDuplicateCount=result.filtered_duplicate_count,
            detectionMethod=detection_method,
            warnings=[*extra_warnings, *result.warnings],
        )
