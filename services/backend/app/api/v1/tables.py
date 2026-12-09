from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.v1.images import get_storage
from app.schemas.calibration import (
    TableCalibrationRequestSchema,
    TableCalibrationResponseSchema,
)
from app.services.calibration_service import CalibrationService
from app.services.storage import ImageStorage
from app.vision.calibration.perspective import CalibrationValidationError

router = APIRouter(prefix="/tables", tags=["tables"])


def get_calibration_service(storage: ImageStorage = Depends(get_storage)) -> CalibrationService:
    return CalibrationService(storage=storage)


@router.post("/calibrate", response_model=TableCalibrationResponseSchema)
def calibrate_table(
    payload: TableCalibrationRequestSchema,
    service: CalibrationService = Depends(get_calibration_service),
) -> TableCalibrationResponseSchema:
    try:
        return service.calibrate_table(payload)
    except CalibrationValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "INVALID_CALIBRATION_CORNERS", "message": str(exc)},
        ) from exc
