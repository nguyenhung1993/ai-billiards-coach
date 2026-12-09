from __future__ import annotations

import math

import cv2
import numpy as np

from app.schemas.common import DEFAULT_BALL_RADIUS_MM, build_standard_pockets
from app.vision.calibration.perspective import Point2DData
from app.vision.detection.ball_detector import (
    detect_balls_from_original_image,
    detect_balls_in_warped_table,
    filter_duplicate_detections,
)

TABLE_W = 2540.0
TABLE_H = 1270.0


def _draw_synthetic_top_down_table(
    balls_spec: list[tuple[float, float, tuple[int, int, int]]],
    pixels_per_mm: float = 0.5,
) -> np.ndarray:
    """Render a synthetic top-down green Pool table with 6 dark pockets and balls."""
    w_px = int(round(TABLE_W * pixels_per_mm))
    h_px = int(round(TABLE_H * pixels_per_mm))
    img = np.full((h_px, w_px, 3), (42, 118, 32), dtype=np.uint8)  # Deep billiards green (BGR)

    # Draw 6 black pockets on boundaries (must NOT be falsely detected as balls)
    for pocket in build_standard_pockets(TABLE_W, TABLE_H):
        px = int(round(pocket.position.x * pixels_per_mm))
        py = int(round(pocket.position.y * pixels_per_mm))
        pr = int(round(pocket.radius * pixels_per_mm))
        cv2.circle(img, (px, py), pr, (10, 10, 10), -1)

    r_px = int(round(DEFAULT_BALL_RADIUS_MM * pixels_per_mm))
    for x_mm, y_mm, bgr in balls_spec:
        cx = int(round(x_mm * pixels_per_mm))
        cy = int(round(y_mm * pixels_per_mm))
        cv2.circle(img, (cx, cy), r_px, bgr, -1, lineType=cv2.LINE_AA)

    return img


def test_detect_cue_eight_and_solid_balls_in_calibrated_mm_space() -> None:
    expected = [
        (550.0, 635.0, (245, 245, 245), "cue"),    # White cue ball
        (1320.0, 480.0, (20, 20, 20), "eight"),    # Black 8-ball
        (1850.0, 820.0, (25, 45, 235), "solid"),   # Red solid ball
        (1580.0, 310.0, (20, 215, 245), "solid"),  # Yellow solid ball
    ]
    warped = _draw_synthetic_top_down_table([(x, y, bgr) for x, y, bgr, _ in expected])

    result = detect_balls_in_warped_table(warped, TABLE_W, TABLE_H)

    assert len(result.balls) == 4
    # Every expected ball must have a detected ball within 8 mm and matching type
    for ex_x, ex_y, _, ex_type in expected:
        closest = min(
            result.balls,
            key=lambda b: math.hypot(b.position_mm.x - ex_x, b.position_mm.y - ex_y),
        )
        dist_err = math.hypot(closest.position_mm.x - ex_x, closest.position_mm.y - ex_y)
        assert dist_err < 8.0
        assert closest.ball_type == ex_type
        assert closest.confidence >= 0.65
        assert closest.low_confidence is False


def test_empty_table_returns_zero_balls_and_manual_guidance_warning() -> None:
    warped = _draw_synthetic_top_down_table([])
    result = detect_balls_in_warped_table(warped, TABLE_W, TABLE_H)
    assert result.balls == []
    assert len(result.warnings) >= 1


def test_duplicate_detections_are_filtered_to_highest_confidence() -> None:
    raw = [
        (Point2DData(500.0, 500.0), 28.5, 0.72, "solid", 0.1, False, (200, 30, 30)),
        (Point2DData(506.0, 504.0), 28.6, 0.93, "solid", 0.1, False, (200, 30, 30)),
        (Point2DData(900.0, 500.0), 28.5, 0.88, "cue", 0.9, False, (245, 245, 245)),
    ]
    kept, filtered = filter_duplicate_detections(raw, DEFAULT_BALL_RADIUS_MM)
    assert filtered == 1
    assert len(kept) == 2
    assert kept[0][2] == 0.93
    assert kept[1][2] == 0.88


def test_detect_balls_from_perspective_distorted_original_photo() -> None:
    """Warp a synthetic top-down table into a perspective photo, then detect back to mm space."""
    expected_balls = [
        (640.0, 635.0, (248, 248, 248)),  # Cue ball
        (1700.0, 420.0, (20, 55, 235)),   # Red solid ball
    ]
    top_down = _draw_synthetic_top_down_table(expected_balls, pixels_per_mm=0.5)
    th, tw = top_down.shape[:2]

    # Place table into a 1280x720 photo with perspective tilt
    photo = np.full((720, 1280, 3), (25, 25, 28), dtype=np.uint8)
    dst_corners = [
        Point2DData(210.0, 130.0),
        Point2DData(1070.0, 130.0),
        Point2DData(1190.0, 620.0),
        Point2DData(90.0, 620.0),
    ]
    src_quad = np.array([[0, 0], [tw - 1, 0], [tw - 1, th - 1], [0, th - 1]], dtype=np.float32)
    dst_quad = np.array([[p.x, p.y] for p in dst_corners], dtype=np.float32)
    m = cv2.getPerspectiveTransform(src_quad, dst_quad)
    cv2.warpPerspective(top_down, m, (1280, 720), dst=photo, borderMode=cv2.BORDER_TRANSPARENT)

    result = detect_balls_from_original_image(
        image_bgr=photo,
        corners=dst_corners,
        table_width_mm=TABLE_W,
        table_height_mm=TABLE_H,
    )

    assert len(result.balls) == 2
    for ex_x, ex_y, _ in expected_balls:
        closest = min(
            result.balls,
            key=lambda b: math.hypot(b.position_mm.x - ex_x, b.position_mm.y - ex_y),
        )
        assert math.hypot(closest.position_mm.x - ex_x, closest.position_mm.y - ex_y) < 15.0
