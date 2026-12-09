from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.common import Point2D, TableSchema, TableSizeKey


class CalibrationCornersSchema(BaseModel):
    top_left: Point2D = Field(alias="topLeft")
    top_right: Point2D = Field(alias="topRight")
    bottom_right: Point2D = Field(alias="bottomRight")
    bottom_left: Point2D = Field(alias="bottomLeft")

    model_config = {"populate_by_name": True}


class TableCalibrationRequestSchema(BaseModel):
    image_id: str | None = Field(default=None, alias="imageId")
    image_width: int = Field(gt=0, alias="imageWidth")
    image_height: int = Field(gt=0, alias="imageHeight")
    size_key: TableSizeKey = Field(default="9ft", alias="sizeKey")
    custom_width_mm: float | None = Field(default=None, gt=0, alias="customWidthMm")
    custom_height_mm: float | None = Field(default=None, gt=0, alias="customHeightMm")
    corners: CalibrationCornersSchema
    generate_warped_preview: bool = Field(default=True, alias="generateWarpedPreview")

    model_config = {"populate_by_name": True}


class TableCalibrationResponseSchema(BaseModel):
    calibration_id: str = Field(alias="calibrationId")
    table: TableSchema
    homography_matrix: list[list[float]] = Field(alias="homographyMatrix")
    inverse_homography_matrix: list[list[float]] = Field(alias="inverseHomographyMatrix")
    warped_image_url: str | None = Field(default=None, alias="warpedImageUrl")
    reprojection_error_mm: float = Field(ge=0, alias="reprojectionErrorMm")
    perspective_distortion_score: float = Field(ge=0, alias="perspectiveDistortionScore")
    warnings: list[str]

    model_config = {"populate_by_name": True}
