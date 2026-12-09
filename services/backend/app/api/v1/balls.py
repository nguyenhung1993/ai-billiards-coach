from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.v1.images import get_storage
from app.schemas.detection import (
    BallDetectionRequestSchema,
    BallDetectionResponseSchema,
)
from app.services.detection_service import DetectionService, ImageNotFoundError
from app.services.storage import ImageStorage
from app.vision.calibration.perspective import CalibrationValidationError

router = APIRouter(prefix="/balls", tags=["balls"])


def get_detection_service(storage: ImageStorage = Depends(get_storage)) -> DetectionService:
    return DetectionService(storage=storage)


@router.post("/detect", response_model=BallDetectionResponseSchema)
def detect_balls(
    payload: BallDetectionRequestSchema,
    service: DetectionService = Depends(get_detection_service),
) -> BallDetectionResponseSchema:
    try:
        return service.detect_balls(payload)
    except ImageNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "IMAGE_NOT_FOUND", "message": str(exc)},
        ) from exc
    except CalibrationValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "INVALID_CALIBRATION_CORNERS", "message": str(exc)},
        ) from exc
