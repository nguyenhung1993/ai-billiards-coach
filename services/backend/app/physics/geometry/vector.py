from __future__ import annotations

import math
from typing import Sequence

from app.physics.models import PhysicsBall, PhysicsTable, PhysicsValidationError, Vec2

EPSILON = 1e-9


def vec_add(a: Vec2, b: Vec2) -> Vec2:
    return Vec2(a.x + b.x, a.y + b.y)


def vec_sub(a: Vec2, b: Vec2) -> Vec2:
    return Vec2(a.x - b.x, a.y - b.y)


def vec_scale(v: Vec2, scalar: float) -> Vec2:
    return Vec2(v.x * scalar, v.y * scalar)


def vec_dot(a: Vec2, b: Vec2) -> float:
    return a.x * b.x + a.y * b.y


def vec_cross(a: Vec2, b: Vec2) -> float:
    """2D scalar cross product (z-component of a x b)."""
    return a.x * b.y - a.y * b.x


def vec_length(v: Vec2) -> float:
    return math.hypot(v.x, v.y)


def vec_distance(a: Vec2, b: Vec2) -> float:
    return math.hypot(b.x - a.x, b.y - a.y)


def vec_normalize(v: Vec2) -> Vec2:
    length = vec_length(v)
    if length < EPSILON:
        raise ValueError("Cannot normalize a zero-length vector.")
    return Vec2(v.x / length, v.y / length)


def vec_rotate(v: Vec2, angle_rad: float) -> Vec2:
    c = math.cos(angle_rad)
    s = math.sin(angle_rad)
    return Vec2(v.x * c - v.y * s, v.x * s + v.y * c)


def angle_between(a: Vec2, b: Vec2) -> float:
    """Unsigned angle in radians in [0, pi] between two non-zero vectors."""
    len_a = vec_length(a)
    len_b = vec_length(b)
    if len_a < EPSILON or len_b < EPSILON:
        raise ValueError("Cannot compute angle with zero-length vector.")
    cos_val = vec_dot(a, b) / (len_a * len_b)
    cos_clamped = max(-1.0, min(1.0, cos_val))
    return math.acos(cos_clamped)


def vector_angle_rad(v: Vec2) -> float:
    """Signed direction angle in radians (-pi, pi] relative to +X axis."""
    return math.atan2(v.y, v.x)


def project_point_onto_segment(
    point: Vec2,
    seg_start: Vec2,
    seg_end: Vec2,
) -> tuple[Vec2, float]:
    """
    Project point onto segment [seg_start, seg_end].
    Returns (closest_point, t) where t in [0.0, 1.0].
    """
    ab = vec_sub(seg_end, seg_start)
    ab_len_sq = vec_dot(ab, ab)
    if ab_len_sq < EPSILON:
        return seg_start, 0.0
    t_raw = vec_dot(vec_sub(point, seg_start), ab) / ab_len_sq
    t = max(0.0, min(1.0, t_raw))
    return vec_add(seg_start, vec_scale(ab, t)), t


def line_circle_intersections(
    line_point: Vec2,
    line_dir: Vec2,
    circle_center: Vec2,
    radius: float,
) -> list[Vec2]:
    """
    Compute intersection points between an infinite line (line_point + t * unit_dir)
    and a circle (circle_center, radius). Returns 0, 1, or 2 points ordered by t.
    """
    if radius < 0:
        raise ValueError("Circle radius must be non-negative.")
    d = vec_normalize(line_dir)
    f = vec_sub(line_point, circle_center)
    b = 2.0 * vec_dot(f, d)
    c = vec_dot(f, f) - radius * radius
    discriminant = b * b - 4.0 * c

    if discriminant < -EPSILON:
        return []
    if abs(discriminant) <= EPSILON:
        t = -b / 2.0
        return [vec_add(line_point, vec_scale(d, t))]

    sqrt_disc = math.sqrt(discriminant)
    t1 = (-b - sqrt_disc) / 2.0
    t2 = (-b + sqrt_disc) / 2.0
    return [
        vec_add(line_point, vec_scale(d, t1)),
        vec_add(line_point, vec_scale(d, t2)),
    ]


def segment_circle_collision(
    seg_start: Vec2,
    seg_end: Vec2,
    circle_center: Vec2,
    radius: float,
) -> tuple[bool, float, Vec2]:
    """
    Check if segment [seg_start, seg_end] intersects or passes within `radius` of `circle_center`.
    Returns (collides, min_distance, closest_point_on_segment).
    """
    closest, _t = project_point_onto_segment(circle_center, seg_start, seg_end)
    dist = vec_distance(closest, circle_center)
    return dist < radius - 1e-6, dist, closest


def segments_intersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2) -> bool:
    """Check whether closed segments [a1, a2] and [b1, b2] intersect."""
    def orientation(p: Vec2, q: Vec2, r: Vec2) -> float:
        return vec_cross(vec_sub(q, p), vec_sub(r, p))

    def on_segment(p: Vec2, q: Vec2, r: Vec2) -> bool:
        return (
            min(p.x, r.x) - EPSILON <= q.x <= max(p.x, r.x) + EPSILON
            and min(p.y, r.y) - EPSILON <= q.y <= max(p.y, r.y) + EPSILON
        )

    o1 = orientation(a1, a2, b1)
    o2 = orientation(a1, a2, b2)
    o3 = orientation(b1, b2, a1)
    o4 = orientation(b1, b2, a2)

    if (o1 > EPSILON and o2 < -EPSILON or o1 < -EPSILON and o2 > EPSILON) and (
        o3 > EPSILON and o4 < -EPSILON or o3 < -EPSILON and o4 > EPSILON
    ):
        return True
    if abs(o1) <= EPSILON and on_segment(a1, b1, a2):
        return True
    if abs(o2) <= EPSILON and on_segment(a1, b2, a2):
        return True
    if abs(o3) <= EPSILON and on_segment(b1, a1, b2):
        return True
    if abs(o4) <= EPSILON and on_segment(b1, a2, b2):
        return True
    return False


def find_ball_overlaps(balls: Sequence[PhysicsBall], tolerance_mm: float = 0.5) -> list[tuple[str, str]]:
    """Detect overlapping ball pairs where center distance < r_a + r_b - tolerance."""
    overlaps: list[tuple[str, str]] = []
    n = len(balls)
    for i in range(n):
        for j in range(i + 1, n):
            b1 = balls[i]
            b2 = balls[j]
            min_dist = b1.radius + b2.radius - tolerance_mm
            if vec_distance(b1.position, b2.position) < min_dist:
                overlaps.append((b1.id, b2.id))
    return overlaps


def is_point_inside_playable_surface(
    point: Vec2,
    table: PhysicsTable,
    ball_radius: float,
    margin_tolerance_mm: float = 0.5,
) -> bool:
    """Verify a ball center lies within [r, width - r] x [r, height - r]."""
    r = ball_radius - margin_tolerance_mm
    return (
        r <= point.x <= table.width - r
        and r <= point.y <= table.height - r
    )


def validate_table_and_balls(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball_id: str,
    target_ball_id: str,
    target_pocket_id: str,
) -> tuple[PhysicsBall, PhysicsBall]:
    """
    Validate all geometric preconditions before running ghost-ball or physics simulation.
    Raises PhysicsValidationError with Vietnamese explanation on any invalid setup (Scenario H).
    """
    if table.width <= 0 or table.height <= 0 or table.ball_radius <= 0:
        raise PhysicsValidationError(
            "Kích thước bàn bi-a hoặc bán kính bi không hợp lệ.",
            code="INVALID_TABLE_DIMENSIONS",
        )

    if len(table.pockets) != 6:
        raise PhysicsValidationError(
            "Bàn Pool MVP yêu cầu đúng 6 lỗ tiêu chuẩn.",
            code="INVALID_POCKET_COUNT",
        )

    if cue_ball_id == target_ball_id:
        raise PhysicsValidationError(
            "Bi cái (A) và bi mục tiêu (B) không được trùng nhau.",
            code="IDENTICAL_CUE_AND_TARGET",
        )

    if not any(p.id == target_pocket_id for p in table.pockets):
        raise PhysicsValidationError(
            f"Lỗ đích '{target_pocket_id}' không tồn tại trên bàn.",
            code="UNKNOWN_TARGET_POCKET",
        )

    seen_ids: set[str] = set()
    cue_ball: PhysicsBall | None = None
    target_ball: PhysicsBall | None = None

    for ball in balls:
        if ball.id in seen_ids:
            raise PhysicsValidationError(
                f"Trùng mã bi '{ball.id}' trên mặt bàn.",
                code="DUPLICATE_BALL_ID",
            )
        seen_ids.add(ball.id)

        if not (math.isfinite(ball.position.x) and math.isfinite(ball.position.y)):
            raise PhysicsValidationError(
                f"Tọa độ của bi '{ball.id}' không hợp lệ.",
                code="NON_FINITE_COORDINATE",
            )
        if ball.radius <= 0:
            raise PhysicsValidationError(
                f"Bán kính bi '{ball.id}' phải lớn hơn 0.",
                code="INVALID_BALL_RADIUS",
            )
        if not is_point_inside_playable_surface(ball.position, table, ball.radius):
            raise PhysicsValidationError(
                f"Bi '{ball.id}' đang nằm ngoài vùng mặt vải hợp lệ của bàn.",
                code="BALL_OUT_OF_BOUNDS",
            )
        if ball.id == cue_ball_id:
            cue_ball = ball
        if ball.id == target_ball_id:
            target_ball = ball

    if cue_ball is None:
        raise PhysicsValidationError(
            "Không tìm thấy bi cái (A) trên mặt bàn.",
            code="MISSING_CUE_BALL",
        )
    if target_ball is None:
        raise PhysicsValidationError(
            "Không tìm thấy bi mục tiêu (B) trên mặt bàn.",
            code="MISSING_TARGET_BALL",
        )

    overlaps = find_ball_overlaps(balls)
    if overlaps:
        a_id, b_id = overlaps[0]
        raise PhysicsValidationError(
            f"Bi '{a_id}' và bi '{b_id}' đang bị chồng đè lên nhau. Vui lòng tách hai bi ra trước khi phân tích.",
            code="OVERLAPPING_BALLS",
        )

    return cue_ball, target_ball
