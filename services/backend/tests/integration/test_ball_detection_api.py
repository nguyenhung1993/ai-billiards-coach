from __future__ import annotations

from pathlib import Path

import cv2
from fastapi.testclient import TestClient
import numpy as np
import pytest

from app.api.v1.images import get_storage
from app.main import create_app
from app.services.storage import LocalImageStorage


def _build_table_photo_with_two_balls() -> bytes:
    img = np.full((720, 1280, 3), (22, 22, 26), dtype=np.uint8)
    # Playing surface rectangle: (140, 110) -> (1140, 610) (1000 x 500 px = 2:1 ratio)
    cv2.rectangle(img, (140, 110), (1140, 610), (42, 118, 32), -1)
    # Cue ball at center-left of playing surface -> (390, 360) => (635mm, 635mm) on 9ft
    cv2.circle(img, (390, 360), 12, (248, 248, 248), -1, lineType=cv2.LINE_AA)
    # Target red ball at (840, 360) => (1778mm, 635mm)
    cv2.circle(img, (840, 360), 12, (20, 45, 235), -1, lineType=cv2.LINE_AA)
    ok, encoded = cv2.imencode(".png", img)
    assert ok
    return encoded.tobytes()


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    app = create_app()
    storage = LocalImageStorage(tmp_path / "storage")
    app.dependency_overrides[get_storage] = lambda: storage
    return TestClient(app)


def test_detect_balls_endpoint_returns_calibrated_coordinates(client: TestClient) -> None:
    png_bytes = _build_table_photo_with_two_balls()
    upload = client.post(
        "/api/v1/images",
        files={"file": ("table.png", png_bytes, "image/png")},
    )
    assert upload.status_code == 201
    image_id = upload.json()["imageId"]

    detect = client.post(
        "/api/v1/balls/detect",
        json={
            "imageId": image_id,
            "sizeKey": "9ft",
            "corners": {
                "topLeft": {"x": 140, "y": 110},
                "topRight": {"x": 1140, "y": 110},
                "bottomRight": {"x": 1140, "y": 610},
                "bottomLeft": {"x": 140, "y": 610},
            },
        },
    )
    assert detect.status_code == 200
    body = detect.json()
    assert body["tableWidthMm"] == 2540.0
    assert body["tableHeightMm"] == 1270.0
    assert len(body["balls"]) == 2
    types = {b["type"] for b in body["balls"]}
    assert "cue" in types
    assert "solid" in types


def test_detect_balls_returns_404_for_missing_image(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/balls/detect",
        json={
            "imageId": "non_existent_image.png",
            "sizeKey": "9ft",
            "corners": {
                "topLeft": {"x": 140, "y": 110},
                "topRight": {"x": 1140, "y": 110},
                "bottomRight": {"x": 1140, "y": 610},
                "bottomLeft": {"x": 140, "y": 610},
            },
        },
    )
    assert resp.status_code == 404
    assert resp.json()["detail"]["code"] == "IMAGE_NOT_FOUND"
