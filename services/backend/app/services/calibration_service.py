from __future__ import annotations

import uuid

import cv2

from app.core.config import settings
from app.schemas.calibration import (
    TableCalibrationRequestSchema,
    TableCalibrationResponseSchema,
)
from app.schemas.common import (
    DEFAULT_BALL_RADIUS_MM,
    TABLE_PRESETS_MM,
    TableSchema,
    build_standard_pockets,
)
from app.services.storage import ImageStorage
from app.vision.calibration.perspective import (
    Point2DData,
    compute_table_homography,
    warp_table_image,
)
from app.vision.preprocessing.quality import decode_image_bytes


class CalibrationService:
    def __init__(self, storage: ImageStorage) -> None:
        self._storage = storage

    def calibrate_table(
        self,
        request: TableCalibrationRequestSchema,
        api_prefix: str = settings.api_v1_prefix,
    ) -> TableCalibrationResponseSchema:
        preset_width, preset_height = TABLE_PRESETS_MM[request.size_key]
        width_mm = request.custom_width_mm or preset_width
        height_mm = request.custom_height_mm or preset_height

        corners = [
            Point2DData(x=request.corners.top_left.x, y=request.corners.top_left.y),
            Point2DData(x=request.corners.top_right.x, y=request.corners.top_right.y),
            Point2DData(x=request.corners.bottom_right.x, y=request.corners.bottom_right.y),
            Point2DData(x=request.corners.bottom_left.x, y=request.corners.bottom_left.y),
        ]

        result = compute_table_homography(
            corners=corners,
            table_width_mm=width_mm,
            table_height_mm=height_mm,
            image_width=request.image_width,
            image_height=request.image_height,
        )

        warped_url: str | None = None
        if request.image_id and request.generate_warped_preview:
            raw_bytes = self._storage.read_bytes(request.image_id)
            if raw_bytes is not None:
                image_bgr = decode_image_bytes(raw_bytes)
                warped_bgr = warp_table_image(
                    image_bgr=image_bgr,
                    corners=corners,
                    table_width_mm=width_mm,
                    table_height_mm=height_mm,
                    pixels_per_mm=0.5,
                )
                ok, encoded = cv2.imencode(".jpg", warped_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
                if ok:
                    warped_id, _ = self._storage.save_bytes(
                        data=encoded.tobytes(),
                        extension="jpg",
                        prefix="warped",
                    )
                    warped_url = f"{api_prefix}/images/{warped_id}"

        calibration_id = f"cal_{uuid.uuid4().hex[:12]}"
        table = TableSchema(
            id=f"table_{calibration_id}",
            type="pool",
            sizeKey=request.size_key,
            width=width_mm,
            height=height_mm,
            unit="mm",
            ballRadius=DEFAULT_BALL_RADIUS_MM,
            pockets=build_standard_pockets(width_mm, height_mm),
            calibrationMatrix=result.homography_matrix,
        )

        return TableCalibrationResponseSchema(
            calibrationId=calibration_id,
            table=table,
            homographyMatrix=result.homography_matrix,
            inverseHomographyMatrix=result.inverse_homography_matrix,
            warpedImageUrl=warped_url,
            reprojectionErrorMm=result.reprojection_error_mm,
            perspectiveDistortionScore=result.perspective_distortion_score,
            warnings=result.warnings,
        )
