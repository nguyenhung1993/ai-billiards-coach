from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Literal, Sequence

import cv2
import numpy as np

from app.schemas.common import DEFAULT_BALL_RADIUS_MM, build_standard_pockets
from app.vision.calibration.perspective import Point2DData, warp_table_image


BallType = Literal["cue", "solid", "stripe", "eight"]

LOW_CONFIDENCE_THRESHOLD = 0.65
DUPLICATE_DISTANCE_FACTOR = 1.65  # Two balls cannot be closer than ~1.65 * radius (2*r is touching)
POCKET_EXCLUSION_EXTRA_MM = 12.0


@dataclass(frozen=True)
class DetectedBallData:
    ball_id: str
    ball_type: BallType
    position_mm: Point2DData
    radius_mm: float
    confidence: float
    low_confidence: bool
    classification_uncertain: bool
    mean_rgb: tuple[int, int, int]


@dataclass(frozen=True)
class BallDetectionResult:
    balls: list[DetectedBallData]
    raw_candidate_count: int
    filtered_duplicate_count: int
    warnings: list[str]


def _estimate_cloth_hsv(warped_bgr: np.ndarray) -> np.ndarray:
    """Estimate dominant billiards felt HSV color from the interior playing surface."""
    h, w = warped_bgr.shape[:2]
    margin_y = max(int(h * 0.1), 1)
    margin_x = max(int(w * 0.1), 1)
    interior = warped_bgr[margin_y : h - margin_y, margin_x : w - margin_x]
    if interior.size == 0:
        interior = warped_bgr
    hsv = cv2.cvtColor(interior, cv2.COLOR_BGR2HSV)
    median_hsv = np.median(hsv.reshape(-1, 3), axis=0)
    return median_hsv.astype(np.float32)


def _build_non_cloth_mask(warped_bgr: np.ndarray, cloth_hsv: np.ndarray) -> np.ndarray:
    """Segment foreground objects (balls) that differ meaningfully from dominant cloth color."""
    hsv = cv2.cvtColor(warped_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)

    # Circular hue distance in OpenCV [0, 180)
    dh = np.abs(hsv[:, :, 0] - cloth_hsv[0])
    dh = np.minimum(dh, 180.0 - dh)
    ds = np.abs(hsv[:, :, 1] - cloth_hsv[1])
    dv = np.abs(hsv[:, :, 2] - cloth_hsv[2])

    # A pixel belongs to cloth if close in Hue + Sat + Val
    is_cloth = (dh < 16.0) & (ds < 58.0) & (dv < 58.0)
    fg_mask = np.where(is_cloth, 0, 255).astype(np.uint8)

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_OPEN, kernel, iterations=1)
    fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_CLOSE, kernel, iterations=1)
    return fg_mask


def _is_near_pocket(
    pos_mm: Point2DData,
    table_width_mm: float,
    table_height_mm: float,
) -> bool:
    pockets = build_standard_pockets(table_width_mm, table_height_mm)
    for pocket in pockets:
        dist = math.hypot(pos_mm.x - pocket.position.x, pos_mm.y - pocket.position.y)
        if dist < pocket.radius + POCKET_EXCLUSION_EXTRA_MM:
            return True
    return False


def _is_inside_playing_surface(
    pos_mm: Point2DData,
    table_width_mm: float,
    table_height_mm: float,
    ball_radius_mm: float,
) -> bool:
    margin = ball_radius_mm * 0.55
    return (
        margin <= pos_mm.x <= table_width_mm - margin
        and margin <= pos_mm.y <= table_height_mm - margin
    )


def _sample_ball_appearance(
    warped_bgr: np.ndarray,
    fg_mask: np.ndarray,
    cx: float,
    cy: float,
    radius_px: float,
) -> tuple[float, tuple[int, int, int], float, float, float]:
    """
    Sample pixels inside the candidate ball circle.
    Returns (foreground_ratio, mean_rgb, white_ratio, dark_ratio, mean_saturation).
    """
    h, w = warped_bgr.shape[:2]
    r_inner = max(int(round(radius_px * 0.82)), 2)
    x0 = max(int(round(cx)) - r_inner, 0)
    y0 = max(int(round(cy)) - r_inner, 0)
    x1 = min(int(round(cx)) + r_inner + 1, w)
    y1 = min(int(round(cy)) + r_inner + 1, h)

    if x1 <= x0 or y1 <= y0:
        return 0.0, (0, 0, 0), 0.0, 0.0, 0.0

    roi_bgr = warped_bgr[y0:y1, x0:x1]
    roi_fg = fg_mask[y0:y1, x0:x1]

    yy, xx = np.ogrid[y0:y1, x0:x1]
    circle_mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= r_inner**2
    pixel_count = int(np.sum(circle_mask))
    if pixel_count == 0:
        return 0.0, (0, 0, 0), 0.0, 0.0, 0.0

    fg_pixels = int(np.sum(circle_mask & (roi_fg > 0)))
    fg_ratio = fg_pixels / float(pixel_count)

    bgr_pixels = roi_bgr[circle_mask]
    mean_b, mean_g, mean_r = np.mean(bgr_pixels, axis=0)
    mean_rgb = (int(round(mean_r)), int(round(mean_g)), int(round(mean_b)))

    roi_hsv = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2HSV)
    hsv_pixels = roi_hsv[circle_mask]
    sat = hsv_pixels[:, 1].astype(np.float32)
    val = hsv_pixels[:, 2].astype(np.float32)

    white_ratio = float(np.mean((sat < 55.0) & (val > 185.0)))
    dark_ratio = float(np.mean(val < 65.0))
    mean_sat = float(np.mean(sat))
    return fg_ratio, mean_rgb, white_ratio, dark_ratio, mean_sat


def _classify_ball_appearance(
    white_ratio: float,
    dark_ratio: float,
    mean_sat: float,
    confidence: float,
) -> tuple[BallType, float, bool]:
    """
    Heuristically classify ball type when confidence is sufficient.
    Returns (ball_type, cue_score, classification_uncertain).
    """
    cue_score = white_ratio * (1.0 - min(mean_sat / 180.0, 1.0))

    if confidence < LOW_CONFIDENCE_THRESHOLD:
        return "solid", cue_score, True

    if white_ratio >= 0.62 and mean_sat < 60.0:
        return "cue", cue_score, False
    if dark_ratio >= 0.55 and white_ratio < 0.35:
        return "eight", cue_score, False
    if 0.22 <= white_ratio < 0.62 and mean_sat >= 45.0:
        return "stripe", cue_score, False
    return "solid", cue_score, False


def filter_duplicate_detections(
    candidates: Sequence[tuple[Point2DData, float, float, BallType, float, bool, tuple[int, int, int]]],
    ball_radius_mm: float,
) -> tuple[
    list[tuple[Point2DData, float, float, BallType, float, bool, tuple[int, int, int]]],
    int,
]:
    """
    Non-maximum suppression in calibrated mm space so overlapping detections collapse
    to the highest-confidence ball center.
    """
    min_dist_mm = ball_radius_mm * DUPLICATE_DISTANCE_FACTOR
    # Sort descending by confidence
    sorted_candidates = sorted(candidates, key=lambda item: item[2], reverse=True)
    kept: list[tuple[Point2DData, float, float, BallType, float, bool, tuple[int, int, int]]] = []
    filtered_count = 0

    for cand in sorted_candidates:
        pos_mm = cand[0]
        is_dup = any(
            math.hypot(pos_mm.x - existing[0].x, pos_mm.y - existing[0].y) < min_dist_mm
            for existing in kept
        )
        if is_dup:
            filtered_count += 1
        else:
            kept.append(cand)

    return kept, filtered_count


def detect_balls_in_warped_table(
    warped_bgr: np.ndarray,
    table_width_mm: float,
    table_height_mm: float,
    ball_radius_mm: float = DEFAULT_BALL_RADIUS_MM,
    max_balls: int = 16,
) -> BallDetectionResult:
    """
    Detect billiards balls from a top-down calibrated table image and return centers
    in canonical table coordinates (mm, origin top-left).
    """
    if warped_bgr.ndim != 3 or warped_bgr.shape[0] < 50 or warped_bgr.shape[1] < 50:
        raise ValueError("Ảnh bàn đã hiệu chuẩn không hợp lệ.")

    img_h, img_w = warped_bgr.shape[:2]
    px_per_mm_x = img_w / table_width_mm
    px_per_mm_y = img_h / table_height_mm
    px_per_mm = 0.5 * (px_per_mm_x + px_per_mm_y)

    expected_r_px = max(ball_radius_mm * px_per_mm, 5.0)
    min_r_px = max(int(math.floor(expected_r_px * 0.72)), 4)
    max_r_px = max(int(math.ceil(expected_r_px * 1.32)), min_r_px + 2)

    cloth_hsv = _estimate_cloth_hsv(warped_bgr)
    fg_mask = _build_non_cloth_mask(warped_bgr, cloth_hsv)

    # Candidate pool: (cx_px, cy_px, r_px, source_score)
    raw_circles: list[tuple[float, float, float, float]] = []

    # Method 1: Contour-based circular foreground blobs (robust on clean felt contrast)
    contours, _ = cv2.findContours(fg_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    min_area_px = math.pi * (min_r_px**2) * 0.55
    max_area_px = math.pi * (max_r_px**2) * 2.2
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < min_area_px or area > max_area_px:
            continue
        perimeter = cv2.arcLength(cnt, True)
        if perimeter <= 1e-6:
            continue
        circularity = (4.0 * math.pi * area) / (perimeter**2)
        if circularity < 0.58:
            continue
        (cx, cy), enc_r = cv2.minEnclosingCircle(cnt)
        if min_r_px <= enc_r <= max_r_px:
            radius_fit = max(0.0, 1.0 - abs(enc_r - expected_r_px) / max(expected_r_px * 0.5, 1.0))
            score = min(1.0, 0.55 * min(circularity, 1.0) + 0.45 * radius_fit)
            raw_circles.append((float(cx), float(cy), float(enc_r), float(score)))

    # Method 2: Hough Circle Transform on blurred grayscale (handles touching or low-contrast balls)
    gray = cv2.cvtColor(warped_bgr, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 1.2)
    hough_circles = cv2.HoughCircles(
        blurred,
        cv2.HOUGH_GRADIENT,
        dp=1.2,
        minDist=max(expected_r_px * 1.55, 8.0),
        param1=90,
        param2=22,
        minRadius=min_r_px,
        maxRadius=max_r_px,
    )
    if hough_circles is not None:
        for c in hough_circles[0]:
            cx, cy, r = float(c[0]), float(c[1]), float(c[2])
            radius_fit = max(0.0, 1.0 - abs(r - expected_r_px) / max(expected_r_px * 0.5, 1.0))
            raw_circles.append((cx, cy, r, float(0.45 + 0.4 * radius_fit)))

    # Score & validate each raw circle in mm coordinates
    validated: list[
        tuple[Point2DData, float, float, BallType, float, bool, tuple[int, int, int]]
    ] = []

    for cx, cy, r_px, geom_score in raw_circles:
        pos_mm = Point2DData(x=cx / px_per_mm_x, y=cy / px_per_mm_y)
        r_mm = r_px / px_per_mm

        if not _is_inside_playing_surface(pos_mm, table_width_mm, table_height_mm, ball_radius_mm):
            continue
        if _is_near_pocket(pos_mm, table_width_mm, table_height_mm):
            continue

        fg_ratio, mean_rgb, white_ratio, dark_ratio, mean_sat = _sample_ball_appearance(
            warped_bgr, fg_mask, cx, cy, r_px
        )
        # Reject empty cloth circles that Hough might falsely pick up
        if fg_ratio < 0.32:
            continue

        confidence = round(min(0.99, max(0.15, 0.55 * fg_ratio + 0.45 * geom_score)), 3)
        ball_type, cue_score, uncertain = _classify_ball_appearance(
            white_ratio=white_ratio,
            dark_ratio=dark_ratio,
            mean_sat=mean_sat,
            confidence=confidence,
        )
        validated.append(
            (pos_mm, round(r_mm, 2), confidence, ball_type, cue_score, uncertain, mean_rgb)
        )

    deduped, filtered_duplicates = filter_duplicate_detections(validated, ball_radius_mm)

    # Cap at max_balls (Pool has at most 16 balls on table)
    deduped = deduped[:max_balls]

    # Ensure at most ONE ball is automatically marked as cue ball (highest cue_score)
    cue_indices = [idx for idx, item in enumerate(deduped) if item[3] == "cue"]
    best_cue_idx: int | None = None
    if cue_indices:
        best_cue_idx = max(cue_indices, key=lambda idx: deduped[idx][4])

    # Sort deterministically left-to-right, top-to-bottom for clean IDs
    indexed = list(enumerate(deduped))
    indexed.sort(key=lambda pair: (round(pair[1][0].x, 1), round(pair[1][0].y, 1)))

    balls: list[DetectedBallData] = []
    for order_idx, (orig_idx, item) in enumerate(indexed):
        pos_mm, r_mm, confidence, b_type, _cue_score, uncertain, mean_rgb = item
        resolved_type: BallType = b_type
        if b_type == "cue" and orig_idx != best_cue_idx:
            resolved_type = "stripe" if confidence >= LOW_CONFIDENCE_THRESHOLD else "solid"
            uncertain = True

        balls.append(
            DetectedBallData(
                ball_id=f"ball_{order_idx + 1}",
                ball_type=resolved_type,
                position_mm=Point2DData(x=round(pos_mm.x, 2), y=round(pos_mm.y, 2)),
                radius_mm=ball_radius_mm,
                confidence=confidence,
                low_confidence=confidence < LOW_CONFIDENCE_THRESHOLD,
                classification_uncertain=uncertain,
                mean_rgb=mean_rgb,
            )
        )

    warnings: list[str] = []
    if len(balls) == 0:
        warnings.append(
            "Không phát hiện được bi nào tự động. Bạn có thể thêm và đặt vị trí bi thủ công trực tiếp trên bàn 2D."
        )
    else:
        low_conf_count = sum(1 for b in balls if b.low_confidence)
        if low_conf_count > 0:
            warnings.append(
                f"Có {low_conf_count} bi có độ tin cậy thấp (viền vàng). Hãy kiểm tra lại vị trí hoặc xóa nếu là nhận diện nhầm."
            )
        if not any(b.ball_type == "cue" for b in balls):
            warnings.append(
                "Chưa xác định chắc chắn bi cái (bi trắng). Hãy chạm vào bi cái trên bàn để gán thủ công."
            )

    return BallDetectionResult(
        balls=balls,
        raw_candidate_count=len(validated),
        filtered_duplicate_count=filtered_duplicates,
        warnings=warnings,
    )


def detect_balls_from_original_image(
    image_bgr: np.ndarray,
    corners: Sequence[Point2DData],
    table_width_mm: float,
    table_height_mm: float,
    ball_radius_mm: float = DEFAULT_BALL_RADIUS_MM,
    pixels_per_mm: float = 0.5,
) -> BallDetectionResult:
    """
    Warp the original calibrated photograph into top-down space and detect balls,
    returning coordinates directly in calibrated table space (mm).
    """
    warped = warp_table_image(
        image_bgr=image_bgr,
        corners=corners,
        table_width_mm=table_width_mm,
        table_height_mm=table_height_mm,
        pixels_per_mm=pixels_per_mm,
    )
    return detect_balls_in_warped_table(
        warped_bgr=warped,
        table_width_mm=table_width_mm,
        table_height_mm=table_height_mm,
        ball_radius_mm=ball_radius_mm,
    )
