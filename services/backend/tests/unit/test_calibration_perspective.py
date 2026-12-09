from __future__ import annotations

import math

import cv2
import numpy as np
import pytest

from app.vision.calibration.perspective import (
    CalibrationValidationError,
    Point2DData,
    compute_table_homography,
    image_point_to_table_mm,
    order_corners_clockwise,
    table_mm_to_image_point,
    warp_table_image,
)

TABLE_W = 2540.0  # 9-foot table width (mm)
TABLE_H = 1270.0  # 9-foot table height (mm)


def _apply_homography_np(h: np.ndarray, x: float, y: float) -> Point2DData:
    v = h @ np.array([x, y, 1.0], dtype=np.float64)
    return Point2DData(x=float(v[0] / v[2]), y=float(v[1] / v[2]))


class TestCalibrationPerspective:
    """Covers all 5 mandatory Phase 3 calibration scenarios."""

    def test_case_1_perfectly_top_down_image(self) -> None:
        corners = [
            Point2DData(100.0, 100.0),
            Point2DData(1100.0, 100.0),
            Point2DData(1100.0, 600.0),
            Point2DData(100.0, 600.0),
        ]
        result = compute_table_homography(
            corners=corners,
            table_width_mm=TABLE_W,
            table_height_mm=TABLE_H,
            image_width=1280,
            image_height=720,
        )

        assert result.reprojection_error_mm < 1e-4
        assert result.perspective_distortion_score == pytest.approx(1.0, abs=1e-4)
        assert result.warnings == []

        # Center of image rectangle (600, 350) must map to center of 9ft table (1270, 635)
        center_mm = image_point_to_table_mm(Point2DData(600.0, 350.0), result.homography_matrix)
        assert center_mm.x == pytest.approx(TABLE_W / 2.0, abs=1e-3)
        assert center_mm.y == pytest.approx(TABLE_H / 2.0, abs=1e-3)

        # Round-trip back to image space
        back_px = table_mm_to_image_point(center_mm, result.inverse_homography_matrix)
        assert back_px.x == pytest.approx(600.0, abs=1e-3)
        assert back_px.y == pytest.approx(350.0, abs=1e-3)

    def test_case_2_mild_perspective_distortion(self) -> None:
        # Trapezoid simulating camera slightly angled from the bottom rail
        corners = [
            Point2DData(220.0, 140.0),
            Point2DData(1060.0, 140.0),
            Point2DData(1160.0, 600.0),
            Point2DData(120.0, 600.0),
        ]
        result = compute_table_homography(
            corners=corners,
            table_width_mm=TABLE_W,
            table_height_mm=TABLE_H,
            image_width=1280,
            image_height=720,
        )

        assert result.reprojection_error_mm < 1e-3
        assert 1.1 < result.perspective_distortion_score < 1.5

        # Verify ground-truth interior points transformed by inverse homography recover exact mm coords
        sample_mm_points = [
            Point2DData(635.0, 317.5),
            Point2DData(1270.0, 635.0),
            Point2DData(1905.0, 952.5),
        ]
        for expected in sample_mm_points:
            img_pt = table_mm_to_image_point(expected, result.inverse_homography_matrix)
            recovered = image_point_to_table_mm(img_pt, result.homography_matrix)
            assert recovered.x == pytest.approx(expected.x, abs=1e-3)
            assert recovered.y == pytest.approx(expected.y, abs=1e-3)

    def test_case_3_stronger_perspective_distortion_emits_warning(self) -> None:
        # Steep camera angle where top edge is less than half of bottom edge
        corners = [
            Point2DData(420.0, 120.0),
            Point2DData(860.0, 120.0),
            Point2DData(1220.0, 660.0),
            Point2DData(60.0, 660.0),
        ]
        result = compute_table_homography(
            corners=corners,
            table_width_mm=TABLE_W,
            table_height_mm=TABLE_H,
            image_width=1280,
            image_height=720,
        )

        assert result.reprojection_error_mm < 1e-3
        assert result.perspective_distortion_score > 1.85
        assert len(result.warnings) >= 1

        # Top-right corner must still map accurately to (TABLE_W, 0)
        tr = image_point_to_table_mm(corners[1], result.homography_matrix)
        assert tr.x == pytest.approx(TABLE_W, abs=1e-3)
        assert tr.y == pytest.approx(0.0, abs=1e-3)

    def test_case_4_rotated_photograph(self) -> None:
        # Rotate a canonical rectangle by 35 degrees around image center (640, 360)
        theta = math.radians(35.0)
        cos_t, sin_t = math.cos(theta), math.sin(theta)
        cx, cy = 640.0, 360.0
        half_w, half_h = 340.0, 170.0
        local_corners = [
            (-half_w, -half_h),
            (half_w, -half_h),
            (half_w, half_h),
            (-half_w, half_h),
        ]
        rotated_corners = [
            Point2DData(
                x=cx + lx * cos_t - ly * sin_t,
                y=cy + lx * sin_t + ly * cos_t,
            )
            for lx, ly in local_corners
        ]

        result = compute_table_homography(
            corners=rotated_corners,
            table_width_mm=TABLE_W,
            table_height_mm=TABLE_H,
            image_width=1280,
            image_height=720,
        )

        assert result.reprojection_error_mm < 1e-3

        # Center of rotation must map to table center
        center_mm = image_point_to_table_mm(Point2DData(cx, cy), result.homography_matrix)
        assert center_mm.x == pytest.approx(TABLE_W / 2.0, abs=1e-2)
        assert center_mm.y == pytest.approx(TABLE_H / 2.0, abs=1e-2)

        # Synthetic image warp produces expected landscape dimensions
        blank = np.zeros((720, 1280, 3), dtype=np.uint8)
        warped = warp_table_image(blank, rotated_corners, TABLE_W, TABLE_H, pixels_per_mm=0.25)
        assert warped.shape[1] == round(TABLE_W * 0.25)
        assert warped.shape[0] == round(TABLE_H * 0.25)

    def test_case_5_invalid_corner_selections_rejected(self) -> None:
        # 5a. Self-intersecting (bow-tie) quad
        bowtie = [
            Point2DData(100.0, 100.0),
            Point2DData(1100.0, 600.0),
            Point2DData(1100.0, 100.0),
            Point2DData(100.0, 600.0),
        ]
        with pytest.raises(CalibrationValidationError):
            compute_table_homography(bowtie, TABLE_W, TABLE_H, 1280, 720)

        # 5b. Collinear points
        collinear = [
            Point2DData(100.0, 100.0),
            Point2DData(500.0, 100.0),
            Point2DData(900.0, 100.0),
            Point2DData(100.0, 600.0),
        ]
        with pytest.raises(CalibrationValidationError):
            compute_table_homography(collinear, TABLE_W, TABLE_H, 1280, 720)

        # 5c. Counter-clockwise (flipped) winding
        reversed_winding = [
            Point2DData(100.0, 100.0),
            Point2DData(100.0, 600.0),
            Point2DData(1100.0, 600.0),
            Point2DData(1100.0, 100.0),
        ]
        with pytest.raises(CalibrationValidationError):
            compute_table_homography(reversed_winding, TABLE_W, TABLE_H, 1280, 720)

        # 5d. Out-of-bounds corner
        out_of_bounds = [
            Point2DData(-10.0, 100.0),
            Point2DData(1100.0, 100.0),
            Point2DData(1100.0, 600.0),
            Point2DData(100.0, 600.0),
        ]
        with pytest.raises(CalibrationValidationError):
            compute_table_homography(out_of_bounds, TABLE_W, TABLE_H, 1280, 720)

        # 5e. Area too small
        tiny = [
            Point2DData(100.0, 100.0),
            Point2DData(130.0, 100.0),
            Point2DData(130.0, 130.0),
            Point2DData(100.0, 130.0),
        ]
        with pytest.raises(CalibrationValidationError):
            compute_table_homography(tiny, TABLE_W, TABLE_H, 1280, 720)

    def test_order_corners_clockwise_normalizes_shuffled_points(self) -> None:
        shuffled = [
            Point2DData(1100.0, 600.0),
            Point2DData(100.0, 100.0),
            Point2DData(100.0, 600.0),
            Point2DData(1100.0, 100.0),
        ]
        ordered = order_corners_clockwise(shuffled)
        assert ordered[0] == Point2DData(100.0, 100.0)
        assert ordered[1] == Point2DData(1100.0, 100.0)
        assert ordered[2] == Point2DData(1100.0, 600.0)
        assert ordered[3] == Point2DData(100.0, 600.0)
