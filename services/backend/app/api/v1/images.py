from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse

from app.core.config import settings
from app.schemas.image import ImageUploadResponseSchema
from app.services.image_service import ImageService, ImageValidationError
from app.services.storage import ImageStorage, LocalImageStorage

router = APIRouter(prefix="/images", tags=["images"])


def get_storage() -> ImageStorage:
    return LocalImageStorage(settings.storage_path)


def get_image_service(storage: ImageStorage = Depends(get_storage)) -> ImageService:
    return ImageService(storage=storage)


@router.post(
    "",
    response_model=ImageUploadResponseSchema,
    status_code=status.HTTP_201_CREATED,
)
async def upload_image(
    file: UploadFile = File(...),
    service: ImageService = Depends(get_image_service),
) -> ImageUploadResponseSchema:
    raw_bytes = await file.read()
    try:
        return service.process_and_store_upload(
            data=raw_bytes,
            filename=file.filename or "table.jpg",
            content_type=file.content_type or "",
        )
    except ImageValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_IMAGE", "message": str(exc)},
        ) from exc


@router.get("/{image_id}")
def get_image(
    image_id: str,
    storage: ImageStorage = Depends(get_storage),
) -> FileResponse:
    path = storage.get_path(image_id)
    if path is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "IMAGE_NOT_FOUND", "message": "Không tìm thấy ảnh yêu cầu."},
        )
    return FileResponse(path)


@router.delete("/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_image(
    image_id: str,
    storage: ImageStorage = Depends(get_storage),
) -> None:
    deleted = storage.delete(image_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "IMAGE_NOT_FOUND", "message": "Không tìm thấy ảnh để xóa."},
        )
