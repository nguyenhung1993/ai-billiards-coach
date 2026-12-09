from __future__ import annotations

from pathlib import Path

import cv2
from fastapi.testclient import TestClient
import numpy as np
import pytest

from app.api.v1.images import get_storage
from app.main import create_app
from app.services.storage import LocalImageStorage


def _encode_synthetic_table_jpeg() -> bytes:
    img = np.full((720, 1280, 3), (35, 115, 50), dtype=np.uint8)
    # Add crisp table frame, pockets, rail markings and balls
    cv2.rectangle(img, (100, 80), (1180, 640), (40, 75, 135), thickness=12)
    cv2.rectangle(img, (112, 92), (1168, 628), (235, 235, 235), thickness=2)
    for px in (112, 640, 1168):
        for py in (92, 628):
            cv2.circle(img, (px, py), 24, (15, 15, 15), -1)
    cv2.circle(img, (400, 360), 20, (245, 245, 245), -1)
    cv2.circle(img, (860, 360), 20, (25, 45, 225), -1)
    cv2.circle(img, (720, 240), 20, (25, 210, 240), -1)
    ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 95])
    assert ok
    return buf.tobytes()


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    app = create_app()
    storage = LocalImageStorage(tmp_path / "storage")
    app.dependency_overrides[get_storage] = lambda: storage
    return TestClient(app)


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_upload_and_calibrate_flow(client: TestClient) -> None:
    jpeg_bytes = _encode_synthetic_table_jpeg()
    upload_resp = client.post(
        "/api/v1/images",
        files={"file": ("table.jpg", jpeg_bytes, "image/jpeg")},
    )
    assert upload_resp.status_code == 201
    upload_data = upload_resp.json()
    assert upload_data["quality"]["isAcceptable"] is True
    image_id = upload_data["imageId"]

    # Uploaded image can be retrieved
    fetch_resp = client.get(f"/api/v1/images/{image_id}")
    assert fetch_resp.status_code == 200
    assert len(fetch_resp.content) > 0

    # Calibrate 8-foot table using the uploaded image
    calibrate_resp = client.post(
        "/api/v1/tables/calibrate",
        json={
            "imageId": image_id,
            "imageWidth": 1280,
            "imageHeight": 720,
            "sizeKey": "8ft",
            "corners": {
                "topLeft": {"x": 140, "y": 100},
                "topRight": {"x": 1140, "y": 100},
                "bottomRight": {"x": 1180, "y": 640},
                "bottomLeft": {"x": 100, "y": 640},
            },
            "generateWarpedPreview": True,
        },
    )
    assert calibrate_resp.status_code == 200
    cal_data = calibrate_resp.json()
    assert cal_data["table"]["width"] == 2235.0
    assert cal_data["table"]["height"] == 1118.0
    assert len(cal_data["table"]["pockets"]) == 6
    assert cal_data["reprojectionErrorMm"] < 0.01
    assert cal_data["warpedImageUrl"] is not None

    # Warped preview image exists
    warped_resp = client.get(cal_data["warpedImageUrl"])
    assert warped_resp.status_code == 200


def test_upload_rejects_unsupported_file_type(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/images",
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"]["code"] == "INVALID_IMAGE"


def test_calibrate_rejects_invalid_corners(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/tables/calibrate",
        json={
            "imageWidth": 1280,
            "imageHeight": 720,
            "sizeKey": "9ft",
            "corners": {
                "topLeft": {"x": 100, "y": 100},
                "topRight": {"x": 1100, "y": 600},
                "bottomRight": {"x": 1100, "y": 100},
                "bottomLeft": {"x": 100, "y": 600},
            },
        },
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["code"] == "INVALID_CALIBRATION_CORNERS"
