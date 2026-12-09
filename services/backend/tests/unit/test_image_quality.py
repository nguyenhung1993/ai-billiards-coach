from __future__ import annotations

import cv2
import numpy as np

from app.vision.preprocessing.quality import evaluate_image_quality


def _make_sharp_table_image(width: int = 1280, height: int = 720) -> np.ndarray:
    """Create a synthetic billiards table image with crisp edges and good lighting."""
    img = np.full((height, width, 3), (30, 110, 45), dtype=np.uint8)
    # Draw crisp rail border and pockets so Laplacian sharpness is realistic
    cv2.rectangle(img, (80, 60), (width - 80, height - 60), (45, 70, 120), thickness=12)
    cv2.rectangle(img, (95, 75), (width - 95, height - 75), (220, 220, 220), thickness=2)
    for px in (95, width // 2, width - 95):
        for py in (75, height - 75):
            cv2.circle(img, (px, py), 24, (15, 15, 15), -1)
    # Draw a few crisp balls
    cv2.circle(img, (380, 360), 18, (245, 245, 245), -1)
    cv2.circle(img, (760, 280), 18, (30, 50, 230), -1)
    cv2.circle(img, (900, 420), 18, (20, 200, 240), -1)
    return img


def test_sharp_well_lit_image_is_acceptable() -> None:
    img = _make_sharp_table_image()
    report = evaluate_image_quality(img, file_size_bytes=250_000, max_file_size_bytes=15 * 1024 * 1024)
    assert report.is_acceptable is True
    assert report.metrics.width == 1280
    assert report.metrics.height == 720
    assert report.issues == []


def test_dark_blurry_low_res_image_reports_vietnamese_issues() -> None:
    dark_low_res = np.full((300, 400, 3), 12, dtype=np.uint8)
    report = evaluate_image_quality(dark_low_res, file_size_bytes=50_000)
    assert report.is_acceptable is False
    codes = {issue.code for issue in report.issues}
    assert "LOW_RESOLUTION" in codes
    assert "TOO_DARK" in codes
    assert "BLURRY" in codes
    assert all(len(issue.suggestion) > 10 for issue in report.issues)
