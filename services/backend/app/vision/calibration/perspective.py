from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

import cv2
import numpy as np


MIN_EDGE_LENGTH_PX = 20.0
MIN_AREA_RATIO = 0.015
HIGH_DISTORTION_THRESHOLD = 1.85


class CalibrationValidationError(ValueError):
    """Raised when the selected 4 table corners are geometrically invalid."""


@dataclass(frozen=True)
class Point2DData:
    x: float
    y: float


@dataclass(frozen=True)
class CalibrationComputationResult:
    homography_matrix: list[list[float]]
    inverse_homography_matrix: list[list[float]]
    reprojection_error_mm: float
    perspective_distortion_score: float
    warnings: list[str]


def _distance(p1: Point2DData, p2: Point2DData) -> float:
    return math.hypot(p2.x - p1.x, p2.y - p1.y)


def _cross_2d(o: Point2DData, a: Point2DData, b: Point2DData) -> float:
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)


def _polygon_signed_area(points: Sequence[Point2DData]) -> float:
    area = 0.0
    n = len(points)
    for i in range(n):
        j = (i + 1) % n
        area += points[i].x * points[j].y - points[j].x * points[i].y
    return 0.5 * area


def order_corners_clockwise(points: Sequence[Point2DData]) -> list[Point2DData]:
    """
    Order 4 points clockwise in image coordinates (Y down), starting from top-left-most
    corner along the longer edge so landscape tables stay consistently oriented.
    """
    if len(points) != 4:
        raise CalibrationValidationError("Cần đúng 4 điểm góc để hiệu chuẩn bàn bi-a.")

    cx = sum(p.x for p in points) / 4.0
    cy = sum(p.y for p in points) / 4.0

    # Sort by angle around centroid in image coords (X right, Y down -> ascending atan2 is clockwise)
    ordered = sorted(points, key=lambda p: math.atan2(p.y - cy, p.x - cx))

    # Rotate starting vertex so index 0 is the corner closest to top-left (min x + y)
    start_idx = min(range(4), key=lambda idx: ordered[idx].x + ordered[idx].y)
    rotated = ordered[start_idx:] + ordered[:start_idx]
    return rotated


def validate_corners(
    corners: Sequence[Point2DData],
    image_width: int,
    image_height: int,
) -> None:
    """
    Strictly validate 4 ordered table corners (TL, TR, BR, BL) in image pixel space.
    Raises CalibrationValidationError with Vietnamese explanation on any invalid geometry.
    """
    if len(corners) != 4:
        raise CalibrationValidationError("Cần chọn đủ 4 điểm góc mặt bàn bi-a.")

    if image_width <= 0 or image_height <= 0:
        raise CalibrationValidationError("Kích thước ảnh không hợp lệ.")

    for idx, corner in enumerate(corners):
        if not (math.isfinite(corner.x) and math.isfinite(corner.y)):
            raise CalibrationValidationError(f"Tọa độ góc thứ {idx + 1} không hợp lệ.")
        if corner.x < 0 or corner.x > image_width or corner.y < 0 or corner.y > image_height:
            raise CalibrationValidationError(
                "Có điểm hiệu chuẩn nằm ngoài phạm vi ảnh. Vui lòng kéo tất cả 4 góc vào trong khung ảnh."
            )

    # Check edge lengths
    for i in range(4):
        p1 = corners[i]
        p2 = corners[(i + 1) % 4]
        if _distance(p1, p2) < MIN_EDGE_LENGTH_PX:
            raise CalibrationValidationError(
                "Hai điểm góc quá gần hoặc trùng nhau. Vui lòng tách rõ 4 góc mặt bàn."
            )

    # Check convexity and clockwise winding (in image coords where Y increases downward,
    # TL -> TR -> BR -> BL produces strictly positive cross products)
    crosses = [
        _cross_2d(corners[i], corners[(i + 1) % 4], corners[(i + 2) % 4])
        for i in range(4)
    ]

    if any(abs(c) < 1e-3 for c in crosses):
        raise CalibrationValidationError(
            "Có ít nhất 3 điểm góc thẳng hàng. Không thể tính biến đổi phối cảnh mặt bàn."
        )

    all_positive = all(c > 0 for c in crosses)
    all_negative = all(c < 0 for c in crosses)

    if not (all_positive or all_negative):
        raise CalibrationValidationError(
            "Bốn điểm góc bị cắt chéo hoặc tạo thành hình lõm. Hãy sắp xếp theo thứ tự: Trên-Trái → Trên-Phải → Dưới-Phải → Dưới-Trái."
        )

    if all_negative:
        raise CalibrationValidationError(
            "Thứ tự 4 điểm góc đang bị ngược chiều kim đồng hồ. Hãy sắp xếp theo thứ tự: Trên-Trái → Trên-Phải → Dưới-Phải → Dưới-Trái."
        )

    quad_area = abs(_polygon_signed_area(corners))
    image_area = float(image_width * image_height)
    if quad_area / image_area < MIN_AREA_RATIO:
        raise CalibrationValidationError(
            "Vùng bàn được chọn quá nhỏ so với khung ảnh. Hãy chụp gần hơn hoặc kéo rộng 4 góc bàn."
        )


def estimate_perspective_distortion(corners: Sequence[Point2DData]) -> float:
    """
    Estimate perspective foreshortening ratio >= 1.0 using opposite edge length ratios.
    1.0 indicates an ideal top-down rectangle.
    """
    top = _distance(corners[0], corners[1])
    right = _distance(corners[1], corners[2])
    bottom = _distance(corners[2], corners[3])
    left = _distance(corners[3], corners[0])

    horiz_ratio = max(top, bottom) / max(min(top, bottom), 1e-6)
    vert_ratio = max(left, right) / max(min(left, right), 1e-6)
    return round(max(horiz_ratio, vert_ratio), 4)


def compute_table_homography(
    corners: Sequence[Point2DData],
    table_width_mm: float,
    table_height_mm: float,
    image_width: int,
    image_height: int,
) -> CalibrationComputationResult:
    """
    Compute 3x3 homography mapping image pixel coordinates -> calibrated table coordinates (mm).
    Origin (0, 0) is top-left of playing surface; X right, Y down.
    """
    if table_width_mm <= 0 or table_height_mm <= 0:
        raise CalibrationValidationError("Kích thước bàn bi-a (mm) phải lớn hơn 0.")

    validate_corners(corners, image_width, image_height)

    src = np.array([[p.x, p.y] for p in corners], dtype=np.float64)
    dst = np.array(
        [
            [0.0, 0.0],
            [table_width_mm, 0.0],
            [table_width_mm, table_height_mm],
            [0.0, table_height_mm],
        ],
        dtype=np.float64,
    )

    homography, _ = cv2.findHomography(src, dst, method=0)
    if homography is None or not np.all(np.isfinite(homography)):
        raise CalibrationValidationError("Không thể tính ma trận phối cảnh từ 4 điểm đã chọn.")

    det = float(np.linalg.det(homography))
    if abs(det) < 1e-12:
        raise CalibrationValidationError("Ma trận biến đổi phối cảnh bị suy biến (không khả nghịch).")

    inverse_homography = np.linalg.inv(homography)

    # Measure reprojection error on the 4 control corners
    errors: list[float] = []
    for src_pt, dst_pt in zip(corners, dst):
        projected = image_point_to_table_mm(src_pt, homography)
        err = math.hypot(projected.x - float(dst_pt[0]), projected.y - float(dst_pt[1]))
        errors.append(err)
    reprojection_error_mm = float(np.mean(errors))

    distortion_score = estimate_perspective_distortion(corners)
    warnings: list[str] = []
    if distortion_score > HIGH_DISTORTION_THRESHOLD:
        warnings.append(
            "Góc chụp đang khá xiên (phối cảnh mạnh). Độ chính xác vị trí bi ở phía xa bàn có thể giảm — nên kiểm tra lại vị trí bi thủ công."
        )

    # Warn if user mapped short side to long width (portrait orientation on a landscape table)
    top_edge = _distance(corners[0], corners[1])
    left_edge = _distance(corners[0], corners[3])
    if top_edge * 1.15 < left_edge and table_width_mm > table_height_mm:
        warnings.append(
            "Cạnh trên ngắn hơn cạnh bên trái. Nếu bàn đang nằm dọc trong ảnh, hãy kiểm tra lại thứ tự 4 góc Trên-Trái → Trên-Phải."
        )

    return CalibrationComputationResult(
        homography_matrix=[[float(v) for v in row] for row in homography.tolist()],
        inverse_homography_matrix=[[float(v) for v in row] for row in inverse_homography.tolist()],
        reprojection_error_mm=round(reprojection_error_mm, 6),
        perspective_distortion_score=distortion_score,
        warnings=warnings,
    )


def image_point_to_table_mm(
    point: Point2DData,
    homography: np.ndarray | Sequence[Sequence[float]],
) -> Point2DData:
    """Project an image pixel point into calibrated table coordinates (mm)."""
    h = np.asarray(homography, dtype=np.float64)
    vec = np.array([point.x, point.y, 1.0], dtype=np.float64)
    mapped = h @ vec
    if abs(float(mapped[2])) < 1e-12:
        raise CalibrationValidationError("Điểm chiếu nằm ở vô cực trong không gian phối cảnh.")
    return Point2DData(x=float(mapped[0] / mapped[2]), y=float(mapped[1] / mapped[2]))


def table_mm_to_image_point(
    point_mm: Point2DData,
    inverse_homography: np.ndarray | Sequence[Sequence[float]],
) -> Point2DData:
    """Project a calibrated table point (mm) back into original image pixel coordinates."""
    h_inv = np.asarray(inverse_homography, dtype=np.float64)
    vec = np.array([point_mm.x, point_mm.y, 1.0], dtype=np.float64)
    mapped = h_inv @ vec
    if abs(float(mapped[2])) < 1e-12:
        raise CalibrationValidationError("Điểm chiếu ngược không hợp lệ.")
    return Point2DData(x=float(mapped[0] / mapped[2]), y=float(mapped[1] / mapped[2]))


def warp_table_image(
    image_bgr: np.ndarray,
    corners: Sequence[Point2DData],
    table_width_mm: float,
    table_height_mm: float,
    pixels_per_mm: float = 0.5,
) -> np.ndarray:
    """
    Warp the original table photograph into a normalized top-down view
    whose pixel dimensions are proportional to (table_width_mm, table_height_mm).
    """
    if pixels_per_mm <= 0:
        raise ValueError("pixels_per_mm phải lớn hơn 0.")

    out_width = max(int(round(table_width_mm * pixels_per_mm)), 100)
    out_height = max(int(round(table_height_mm * pixels_per_mm)), 50)

    src = np.array([[p.x, p.y] for p in corners], dtype=np.float32)
    dst = np.array(
        [
            [0.0, 0.0],
            [float(out_width - 1), 0.0],
            [float(out_width - 1), float(out_height - 1)],
            [0.0, float(out_height - 1)],
        ],
        dtype=np.float32,
    )

    matrix = cv2.getPerspectiveTransform(src, dst)
    return cv2.warpPerspective(image_bgr, matrix, (out_width, out_height), flags=cv2.INTER_LINEAR)
