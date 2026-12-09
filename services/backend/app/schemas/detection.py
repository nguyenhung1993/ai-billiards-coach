from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.calibration import CalibrationCornersSchema
from app.schemas.common import BallType, DEFAULT_BALL_RADIUS_MM, Point2D, TableSizeKey


class DetectedBallSchema(BaseModel):
    id: str
    type: BallType
    label: str | None = None
    position: Point2D
    radius: float = Field(gt=0)
    confidence: float = Field(ge=0.0, le=1.0)
    low_confidence: bool = Field(alias="lowConfidence")
    classification_uncertain: bool = Field(alias="classificationUncertain")
    manually_adjusted: bool = Field(default=False, alias="manuallyAdjusted")
    mean_rgb: list[int] = Field(alias="meanRgb")

    model_config = {"populate_by_name": True}


class BallDetectionRequestSchema(BaseModel):
    image_id: str = Field(alias="imageId")
    size_key: TableSizeKey = Field(default="9ft", alias="sizeKey")
    table_width_mm: float | None = Field(default=None, gt=0, alias="tableWidthMm")
    table_height_mm: float | None = Field(default=None, gt=0, alias="tableHeightMm")
    ball_radius_mm: float = Field(default=DEFAULT_BALL_RADIUS_MM, gt=0, alias="ballRadiusMm")
    corners: CalibrationCornersSchema
    use_gemini_vision: bool = Field(default=False, alias="useGeminiVision")

    model_config = {"populate_by_name": True}


class BallDetectionResponseSchema(BaseModel):
    image_id: str = Field(alias="imageId")
    table_width_mm: float = Field(alias="tableWidthMm")
    table_height_mm: float = Field(alias="tableHeightMm")
    balls: list[DetectedBallSchema]
    raw_candidate_count: int = Field(ge=0, alias="rawCandidateCount")
    filtered_duplicate_count: int = Field(ge=0, alias="filteredDuplicateCount")
    detection_method: str = Field(default="opencv-hough-contour", alias="detectionMethod")
    warnings: list[str]

    model_config = {"populate_by_name": True}
