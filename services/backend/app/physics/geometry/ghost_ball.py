from __future__ import annotations

import math
from typing import Sequence

from app.physics.geometry.vector import (
    angle_between,
    is_point_inside_playable_surface,
    segment_circle_collision,
    vec_distance,
    vec_dot,
    vec_normalize,
    vec_scale,
    vec_sub,
    vector_angle_rad,
)
from app.physics.models import (
    GhostBallGeometry,
    PhysicsBall,
    PhysicsPocket,
    PhysicsTable,
    Vec2,
)

# Physical upper bound for a practical direct cut shot (~82 degrees; 90 degrees is zero normal impulse)
MAX_POSSIBLE_CUT_ANGLE_RAD = math.radians(82.0)


def compute_ghost_ball(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball: PhysicsBall,
    target_ball: PhysicsBall,
    target_pocket: PhysicsPocket,
) -> GhostBallGeometry:
    """
    Compute idealized ghost-ball contact position and validate geometric feasibility.

    Formula (Section 6.2):
        object_dir = normalize(P - B)
        ghost_ball = B - (2 * r * object_dir)

    Validates:
    1. Ghost-ball center lies inside the playable surface.
    2. Cut angle < MAX_POSSIBLE_CUT_ANGLE_RAD (cue ball approaches from behind the contact plane).
    3. Cue-ball path A -> ghost_ball is not blocked by any other ball (or by target ball itself).
    4. Object-ball path B -> target_pocket is not blocked by any other ball.
    """
    r = cue_ball.radius
    combined_radius = cue_ball.radius + target_ball.radius

    to_pocket = vec_sub(target_pocket.position, target_ball.position)
    target_to_pocket_dist = math.hypot(to_pocket.x, to_pocket.y)
    if target_to_pocket_dist < 1e-6:
        return GhostBallGeometry(
            ghost_ball_position=target_ball.position,
            aim_direction=Vec2(1.0, 0.0),
            aim_angle_rad=0.0,
            object_direction=Vec2(1.0, 0.0),
            cut_angle_rad=0.0,
            cue_to_ghost_distance_mm=0.0,
            target_to_pocket_distance_mm=0.0,
            is_valid=False,
            is_cue_path_blocked=False,
            is_object_path_blocked=False,
            rejection_reason="Bi mục tiêu đã nằm ngay tại tâm lỗ.",
        )

    object_dir = vec_normalize(to_pocket)
    ghost_pos = vec_sub(target_ball.position, vec_scale(object_dir, combined_radius))

    cue_to_ghost = vec_sub(ghost_pos, cue_ball.position)
    cue_to_ghost_dist = math.hypot(cue_to_ghost.x, cue_to_ghost.y)

    if cue_to_ghost_dist < 1e-6:
        aim_dir = object_dir
    else:
        aim_dir = vec_normalize(cue_to_ghost)

    aim_angle_rad = vector_angle_rad(aim_dir)
    cut_angle_rad = angle_between(aim_dir, object_dir)

    # 1. Check ghost-ball inside table bounds
    if not is_point_inside_playable_surface(ghost_pos, table, r, margin_tolerance_mm=1.0):
        return GhostBallGeometry(
            ghost_ball_position=ghost_pos,
            aim_direction=aim_dir,
            aim_angle_rad=aim_angle_rad,
            object_direction=object_dir,
            cut_angle_rad=cut_angle_rad,
            cue_to_ghost_distance_mm=cue_to_ghost_dist,
            target_to_pocket_distance_mm=target_to_pocket_dist,
            is_valid=False,
            is_cue_path_blocked=False,
            is_object_path_blocked=False,
            rejection_reason="Điểm tiếp xúc (ghost ball) nằm ngoài băng bàn — không thể đánh thẳng vào lỗ này.",
        )

    # 2. Check cut angle feasibility (back-cut / > 82° impossible for direct shot)
    if cut_angle_rad > MAX_POSSIBLE_CUT_ANGLE_RAD or vec_dot(aim_dir, object_dir) <= 0.0:
        return GhostBallGeometry(
            ghost_ball_position=ghost_pos,
            aim_direction=aim_dir,
            aim_angle_rad=aim_angle_rad,
            object_direction=object_dir,
            cut_angle_rad=cut_angle_rad,
            cue_to_ghost_distance_mm=cue_to_ghost_dist,
            target_to_pocket_distance_mm=target_to_pocket_dist,
            is_valid=False,
            is_cue_path_blocked=False,
            is_object_path_blocked=False,
            rejection_reason=f"Góc cắt quá mỏng ({math.degrees(cut_angle_rad):.1f}°), không thể đưa bi B thẳng vào lỗ đã chọn.",
        )

    # 3. Check obstructions along cue -> ghost path AND target -> pocket path
    cue_blockers: list[str] = []
    object_blockers: list[str] = []

    # Check if cue ball would graze target ball before reaching ghost_ball (back-side obstruction)
    # Note: at the exact endpoint ghost_pos, distance to target_ball is 2*r, so check interior up to 99%
    if cue_to_ghost_dist > 1.0:
        pre_ghost = vec_sub(ghost_pos, vec_scale(aim_dir, 1.0))
        hits_target_early, _, _ = segment_circle_collision(
            cue_ball.position,
            pre_ghost,
            target_ball.position,
            combined_radius - 0.5,
        )
        if hits_target_early:
            cue_blockers.append(target_ball.id)

    for obstacle in balls:
        if obstacle.id in (cue_ball.id, target_ball.id):
            continue

        # Swept-circle collision along cue ball path A -> ghost_ball
        cue_clearance_radius = cue_ball.radius + obstacle.radius - 0.5
        cue_blocked, _, _ = segment_circle_collision(
            cue_ball.position,
            ghost_pos,
            obstacle.position,
            cue_clearance_radius,
        )
        if cue_blocked:
            cue_blockers.append(obstacle.id)

        # Swept-circle collision along object ball path B -> target_pocket
        obj_clearance_radius = target_ball.radius + obstacle.radius - 0.5
        obj_blocked, _, _ = segment_circle_collision(
            target_ball.position,
            target_pocket.position,
            obstacle.position,
            obj_clearance_radius,
        )
        if obj_blocked:
            object_blockers.append(obstacle.id)

    is_cue_blocked = len(cue_blockers) > 0
    is_obj_blocked = len(object_blockers) > 0
    all_blockers = tuple(dict.fromkeys([*cue_blockers, *object_blockers]))

    rejection_reason: str | None = None
    if is_cue_blocked and is_obj_blocked:
        rejection_reason = "Cả đường đi của bi cái và đường vào lỗ của bi mục tiêu đều bị bi khác chắn."
    elif is_cue_blocked:
        rejection_reason = f"Đường đi của bi cái tới điểm chạm bị chắn bởi bi ({', '.join(cue_blockers)})."
    elif is_obj_blocked:
        rejection_reason = f"Đường bi mục tiêu vào lỗ bị chắn bởi bi ({', '.join(object_blockers)})."

    # Extra sanity check: cue ball should not already be closer to pocket than ghost ball on reverse side
    if rejection_reason is None and vec_distance(cue_ball.position, ghost_pos) < 1e-3:
        rejection_reason = "Bi cái đã sát điểm tiếp xúc ghost ball."

    return GhostBallGeometry(
        ghost_ball_position=ghost_pos,
        aim_direction=aim_dir,
        aim_angle_rad=aim_angle_rad,
        object_direction=object_dir,
        cut_angle_rad=cut_angle_rad,
        cue_to_ghost_distance_mm=cue_to_ghost_dist,
        target_to_pocket_distance_mm=target_to_pocket_dist,
        is_valid=(rejection_reason is None),
        is_cue_path_blocked=is_cue_blocked,
        is_object_path_blocked=is_obj_blocked,
        blocking_ball_ids=all_blockers,
        rejection_reason=rejection_reason,
    )
