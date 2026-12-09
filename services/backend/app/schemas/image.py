from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


ImageQualityIssueCode = Literal[
    "LOW_RESOLUTION",
    "BLURRY",
    "TOO_DARK",
    "TOO_BRIGHT",
    "POOR_ASPECT_RATIO",
    "FILE_TOO_LARGE",
]

ImageQualitySeverity = Literal["warning", "error"]


class ImageQualityIssueSchema(BaseModel):
    code: ImageQualityIssueCode
    severity: ImageQualitySeverity
    message: str
    suggestion: str


class ImageQualityMetricsSchema(BaseModel):
    width: int = Field(ge=0)
    height: int = Field(ge=0)
    file_size_bytes: int = Field(ge=0, alias="fileSizeBytes")
    aspect_ratio: float = Field(ge=0, alias="aspectRatio")
    brightness_mean: float = Field(ge=0, le=255, alias="brightnessMean")
    sharpness_score: float = Field(ge=0, alias="sharpnessScore")

    model_config = {"populate_by_name": True}


class ImageQualityReportSchema(BaseModel):
    is_acceptable: bool = Field(alias="isAcceptable")
    metrics: ImageQualityMetricsSchema
    issues: list[ImageQualityIssueSchema]

    model_config = {"populate_by_name": True}


class ImageUploadResponseSchema(BaseModel):
    image_id: str = Field(alias="imageId")
    filename: str
    content_type: str = Field(alias="contentType")
    image_url: str = Field(alias="imageUrl")
    quality: ImageQualityReportSchema

    model_config = {"populate_by_name": True}
