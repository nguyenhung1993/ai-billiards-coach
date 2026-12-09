from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Literal, Sequence

from app.physics.geometry.vector import (
    EPSILON,
    angle_between,
    is_point_inside_playable_surface,
    segment_circle_collision,
    vec_add,
    vec_cross,
    vec_distance,
    vec_dot,
    vec_normalize,
    vec_scale,
    vec_sub,
    vector_angle_rad,
)
from app.physics.models import PhysicsBall, PhysicsPocket, PhysicsTable, Vec2

RailName = Literal["top", "bottom", "left", "right"]
ShotType = Literal["direct", "bank_1", "kick_1", "kick_2", "kick_3", "kick_4", "kick_contact"]

ALL_RAILS: tuple[RailName, ...] = ("top", "bottom", "left", "right")
MAX_INDIRECT_CUT_ANGLE_RAD = math.radians(76.0)


@dataclass(frozen=True)
class RailShotPlan:
    shot_type: ShotType
    rails: tuple[RailName, ...]
    aim_angle_rad: float
    ghost_ball_position: Vec2
    rail_contact_points: tuple[Vec2, ...]
    cut_angle_rad: float
    object_direction: Vec2
    total_path_length_mm: float
    preferred_horizontal_spin: float = 0.0


def classify_ball_thickness_vi(cut_angle_rad: float) -> str:
    """
    Map cut angle (rad) to standard Pool fractional ball contact fullness.
    overlap_fraction = cos(cut_angle) in [0, 1].
    """
    fullness = max(0.0, min(1.0, math.cos(cut_angle_rad)))
    if fullness >= 0.88:
        return "1/1 bi (đánh đầy)"
    if fullness >= 0.65:
        return "3/4 bi (đánh dày)"
    if fullness >= 0.42:
        return "1/2 bi (nửa bi)"
    if fullness >= 0.22:
        return "1/4 bi (đánh mỏng)"
    return "Rất mỏng (sượt bi)"


def compute_tangent_line_segment(
    ghost_ball: Vec2,
    aim_direction: Vec2,
    object_direction: Vec2,
    length_mm: float = 280.0,
) -> tuple[Vec2, Vec2]:
    """
    Compute the 90-degree stun tangent line departing from Ghost Ball along the
    side the cue ball naturally deflects toward after impact.
    """
    perp_a = Vec2(-object_direction.y, object_direction.x)
    perp_b = Vec2(object_direction.y, -object_direction.x)
    # Pick the perpendicular pointing in the same half-plane as cue approach
    tangent_dir = perp_a if vec_dot(aim_direction, perp_a) >= 0.0 else perp_b
    end_pt = vec_add(ghost_ball, vec_scale(tangent_dir, length_mm))
    return (
        Vec2(round(ghost_ball.x, 2), round(ghost_ball.y, 2)),
        Vec2(round(end_pt.x, 2), round(end_pt.y, 2)),
    )


def _rail_bounds(table: PhysicsTable, ball_radius: float) -> tuple[float, float, float, float]:
    """Effective cushion center-lines offset inward by ball_radius."""
    return (
        ball_radius,                # left   (min_x)
        table.width - ball_radius,  # right  (max_x)
        ball_radius,                # top    (min_y)
        table.height - ball_radius, # bottom (max_y)
    )


def reflect_point_across_rail(
    point: Vec2,
    rail: RailName,
    table: PhysicsTable,
    ball_radius: float,
) -> Vec2:
    """Mirror a point across the effective center-line of the specified cushion."""
    min_x, max_x, min_y, max_y = _rail_bounds(table, ball_radius)
    if rail == "top":
        return Vec2(point.x, 2.0 * min_y - point.y)
    if rail == "bottom":
        return Vec2(point.x, 2.0 * max_y - point.y)
    if rail == "left":
        return Vec2(2.0 * min_x - point.x, point.y)
    return Vec2(2.0 * max_x - point.x, point.y)


def _rail_segment(
    rail: RailName,
    table: PhysicsTable,
    ball_radius: float,
) -> tuple[Vec2, Vec2]:
    min_x, max_x, min_y, max_y = _rail_bounds(table, ball_radius)
    if rail == "top":
        return Vec2(min_x, min_y), Vec2(max_x, min_y)
    if rail == "bottom":
        return Vec2(min_x, max_y), Vec2(max_x, max_y)
    if rail == "left":
        return Vec2(min_x, min_y), Vec2(min_x, max_y)
    return Vec2(max_x, min_y), Vec2(max_x, max_y)


def _intersect_segment_with_rail(
    start: Vec2,
    end: Vec2,
    rail: RailName,
    table: PhysicsTable,
    ball_radius: float,
) -> tuple[Vec2, float] | None:
    """Intersect segment [start, end] with finite cushion segment."""
    c, d = _rail_segment(rail, table, ball_radius)
    r = vec_sub(end, start)
    s = vec_sub(d, c)
    denom = vec_cross(r, s)
    if abs(denom) < EPSILON:
        return None
    ca = vec_sub(c, start)
    t = vec_cross(ca, s) / denom
    u = vec_cross(ca, r) / denom
    if 1e-4 < t < 1.0 - 1e-4 and 0.0 <= u <= 1.0:
        hit = vec_add(start, vec_scale(r, t))
        return hit, t
    return None


def _is_in_pocket_mouth(point: Vec2, table: PhysicsTable, exclude_pocket_id: str | None = None) -> bool:
    for pocket in table.pockets:
        if exclude_pocket_id is not None and pocket.id == exclude_pocket_id:
            continue
        if vec_distance(point, pocket.position) <= pocket.radius * 1.15:
            return True
    return False


def _segment_is_obstructed(
    seg_start: Vec2,
    seg_end: Vec2,
    moving_radius: float,
    obstacles: Sequence[PhysicsBall],
) -> bool:
    for obs in obstacles:
        # Use standard WPA radii (28.575 mm) + 4 mm real safety margin
        clearance = moving_radius + obs.radius + 4.0
        collides, _, _ = segment_circle_collision(seg_start, seg_end, obs.position, clearance)
        if collides:
            return True
    return False


def solve_mirror_rail_path(
    start: Vec2,
    end: Vec2,
    rails: Sequence[RailName],
    table: PhysicsTable,
    ball_radius: float,
    obstacles: Sequence[PhysicsBall],
    exclude_pocket_id: str | None = None,
) -> list[Vec2] | None:
    """
    Solve an N-rail mirror path start -> C1 -> ... -> CN -> end using recursive unfolding.
    Validates that every rail contact point lies on a valid cushion outside pocket mouths,
    that segments do not prematurely hit unintended rails, and that no obstacle blocks the path.
    Returns [C1, ..., CN] or None if invalid.
    """
    if not rails:
        return []

    # Build reflected targets backwards: targets[k] is end reflected through rails[k..N-1]
    reflected_targets: list[Vec2] = [end]
    for rail in reversed(rails):
        reflected_targets.append(
            reflect_point_across_rail(reflected_targets[-1], rail, table, ball_radius)
        )
    # reflected_targets[-1] is the virtual target from start across all rails
    reflected_targets.reverse()

    contacts: list[Vec2] = []
    curr = start

    for idx, rail in enumerate(rails):
        virtual_target = reflected_targets[idx]
        hit_info = _intersect_segment_with_rail(curr, virtual_target, rail, table, ball_radius)
        if hit_info is None:
            return None
        hit_pt, _ = hit_info

        if _is_in_pocket_mouth(hit_pt, table, exclude_pocket_id=exclude_pocket_id):
            return None
        if vec_distance(curr, hit_pt) < ball_radius * 1.2:
            return None

        # Verify segment curr -> hit_pt does not hit another rail earlier
        for other_rail in ALL_RAILS:
            if other_rail == rail:
                continue
            other_hit = _intersect_segment_with_rail(curr, hit_pt, other_rail, table, ball_radius)
            if other_hit is not None:
                return None

        if _segment_is_obstructed(curr, hit_pt, ball_radius, obstacles):
            return None

        contacts.append(Vec2(round(hit_pt.x, 2), round(hit_pt.y, 2)))
        curr = hit_pt

    # Final segment CN -> end
    if vec_distance(curr, end) < ball_radius * 0.8:
        return None
    if _segment_is_obstructed(curr, end, ball_radius, obstacles):
        return None

    return contacts


def _generate_rail_sequences(max_rails: int) -> list[tuple[RailName, ...]]:
    sequences: list[tuple[RailName, ...]] = []
    # 1-rail (4 sequences)
    if max_rails >= 1:
        for r1 in ALL_RAILS:
            sequences.append((r1,))
    # 2-rail (12 non-consecutive sequences)
    if max_rails >= 2:
        for r1 in ALL_RAILS:
            for r2 in ALL_RAILS:
                if r2 != r1:
                    sequences.append((r1, r2))
    # 3-rail (canonical Pool long-short-long & perimeter Corner-5 patterns)
    if max_rails >= 3:
        three_rail_patterns: tuple[tuple[RailName, RailName, RailName], ...] = (
            ("top", "right", "bottom"),
            ("bottom", "right", "top"),
            ("top", "left", "bottom"),
            ("bottom", "left", "top"),
            ("left", "top", "right"),
            ("right", "top", "left"),
            ("left", "bottom", "right"),
            ("right", "bottom", "left"),
            ("top", "bottom", "top"),
            ("bottom", "top", "bottom"),
            ("left", "right", "left"),
            ("right", "left", "right"),
        )
        sequences.extend(three_rail_patterns)
    # 4-rail (full perimeter loops + Z / zig-zag escape patterns for hard snookered layouts)
    if max_rails >= 4:
        four_rail_patterns: tuple[tuple[RailName, RailName, RailName, RailName], ...] = (
            ("top", "right", "bottom", "left"),
            ("bottom", "right", "top", "left"),
            ("top", "left", "bottom", "right"),
            ("bottom", "left", "top", "right"),
            ("left", "top", "right", "bottom"),
            ("left", "bottom", "right", "top"),
            ("right", "top", "left", "bottom"),
            ("right", "bottom", "left", "top"),
            ("left", "top", "bottom", "right"),
            ("left", "bottom", "top", "right"),
            ("right", "top", "bottom", "left"),
            ("right", "bottom", "top", "left"),
            ("top", "bottom", "top", "right"),
            ("bottom", "top", "bottom", "right"),
            ("top", "bottom", "top", "left"),
            ("bottom", "top", "bottom", "left"),
        )
        sequences.extend(four_rail_patterns)
    return sequences


def solve_kick_shot_plans(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball: PhysicsBall,
    target_ball: PhysicsBall,
    target_pocket: PhysicsPocket,
    max_rails: int = 4,
) -> list[RailShotPlan]:
    """
    Find valid 1-rail, 2-rail, 3-rail, and 4-rail Kick Shot geometric plans:
        Cue Ball A -> C1 [-> C2 [-> C3 [-> C4]]] -> Ghost Ball -> Target Ball B -> Pocket
    """
    combined_r = cue_ball.radius + target_ball.radius
    to_pocket = vec_sub(target_pocket.position, target_ball.position)
    if math.hypot(to_pocket.x, to_pocket.y) < 1e-6:
        return []
    object_dir = vec_normalize(to_pocket)
    ghost_pos = vec_sub(target_ball.position, vec_scale(object_dir, combined_r))

    if not is_point_inside_playable_surface(ghost_pos, table, cue_ball.radius, margin_tolerance_mm=1.0):
        return []

    other_balls = [b for b in balls if b.id not in (cue_ball.id, target_ball.id)]

    # Verify target ball -> pocket path is clear
    if _segment_is_obstructed(target_ball.position, target_pocket.position, target_ball.radius, other_balls):
        return []

    # Obstacles for cue-ball pre-impact path also include target_ball on intermediate segments
    plans: list[RailShotPlan] = []
    for rails in _generate_rail_sequences(max_rails):
        contacts = solve_mirror_rail_path(
            start=cue_ball.position,
            end=ghost_pos,
            rails=rails,
            table=table,
            ball_radius=cue_ball.radius,
            obstacles=other_balls,
        )
        if not contacts:
            continue

        # Ensure cue ball does not clip target ball on any segment before reaching ghost_pos
        cue_hits_target_early = False
        waypoints = [cue_ball.position, *contacts, ghost_pos]
        for idx in range(len(waypoints) - 1):
            seg_a = waypoints[idx]
            seg_b = waypoints[idx + 1]
            # On final approach segment, check up to 2 mm before ghost_pos
            if idx == len(waypoints) - 2:
                d_final = vec_distance(seg_a, seg_b)
                if d_final <= 2.0:
                    continue
                approach_u = vec_normalize(vec_sub(seg_b, seg_a))
                seg_b_check = vec_sub(seg_b, vec_scale(approach_u, 2.0))
            else:
                seg_b_check = seg_b
            hit, _, _ = segment_circle_collision(
                seg_a, seg_b_check, target_ball.position, combined_r - 0.5
            )
            if hit:
                cue_hits_target_early = True
                break
        if cue_hits_target_early:
            continue

        final_approach = vec_sub(ghost_pos, contacts[-1])
        if math.hypot(final_approach.x, final_approach.y) < 1e-6:
            continue
        approach_dir = vec_normalize(final_approach)
        cut_rad = angle_between(approach_dir, object_dir)
        if cut_rad > MAX_INDIRECT_CUT_ANGLE_RAD or vec_dot(approach_dir, object_dir) <= 0.0:
            continue

        first_leg = vec_sub(contacts[0], cue_ball.position)
        aim_angle = vector_angle_rad(first_leg)

        total_len = sum(
            vec_distance(waypoints[i], waypoints[i + 1]) for i in range(len(waypoints) - 1)
        )
        shot_type: ShotType = (
            "kick_1"
            if len(rails) == 1
            else ("kick_2" if len(rails) == 2 else ("kick_3" if len(rails) == 3 else "kick_4"))
        )
        plans.append(
            RailShotPlan(
                shot_type=shot_type,
                rails=rails,
                aim_angle_rad=aim_angle,
                ghost_ball_position=ghost_pos,
                rail_contact_points=tuple(contacts),
                cut_angle_rad=cut_rad,
                object_direction=object_dir,
                total_path_length_mm=round(total_len, 1),
            )
        )

    # Sort shortest & cleanest rail plans first (fewer rails preferred, then shorter path)
    plans.sort(key=lambda p: (len(p.rails), p.cut_angle_rad, p.total_path_length_mm))
    return plans


def solve_bank_shot_plans(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball: PhysicsBall,
    target_ball: PhysicsBall,
    target_pocket: PhysicsPocket,
) -> list[RailShotPlan]:
    """
    Find valid 1-Rail Bank Shot geometric plans:
        Cue Ball A -> Ghost_Bank -> Target Ball B -> C_bank -> Target Pocket
    """
    combined_r = cue_ball.radius + target_ball.radius
    other_balls = [b for b in balls if b.id not in (cue_ball.id, target_ball.id)]

    plans: list[RailShotPlan] = []
    for rail in ALL_RAILS:
        # Solve B -> C_bank -> target_pocket across `rail`
        contacts = solve_mirror_rail_path(
            start=target_ball.position,
            end=target_pocket.position,
            rails=(rail,),
            table=table,
            ball_radius=target_ball.radius,
            obstacles=other_balls,
            exclude_pocket_id=target_pocket.id,
        )
        if not contacts:
            continue
        c_bank = contacts[0]

        to_bank = vec_sub(c_bank, target_ball.position)
        if math.hypot(to_bank.x, to_bank.y) < target_ball.radius * 1.5:
            continue
        obj_dir = vec_normalize(to_bank)
        ghost_bank = vec_sub(target_ball.position, vec_scale(obj_dir, combined_r))

        if not is_point_inside_playable_surface(
            ghost_bank, table, cue_ball.radius, margin_tolerance_mm=1.0
        ):
            continue

        cue_to_ghost = vec_sub(ghost_bank, cue_ball.position)
        cue_dist = math.hypot(cue_to_ghost.x, cue_to_ghost.y)
        if cue_dist < 1e-3:
            continue
        aim_dir = vec_normalize(cue_to_ghost)
        cut_rad = angle_between(aim_dir, obj_dir)
        if cut_rad > MAX_INDIRECT_CUT_ANGLE_RAD or vec_dot(aim_dir, obj_dir) <= 0.0:
            continue

        # Check cue -> ghost_bank clearance against other balls and target ball itself
        if _segment_is_obstructed(cue_ball.position, ghost_bank, cue_ball.radius, other_balls):
            continue
        pre_ghost = vec_sub(ghost_bank, vec_scale(aim_dir, 1.5))
        if cue_dist > 2.0:
            hits_target_early, _, _ = segment_circle_collision(
                cue_ball.position, pre_ghost, target_ball.position, combined_r - 0.5
            )
            if hits_target_early:
                continue

        total_len = (
            cue_dist
            + vec_distance(target_ball.position, c_bank)
            + vec_distance(c_bank, target_pocket.position)
        )
        plans.append(
            RailShotPlan(
                shot_type="bank_1",
                rails=(rail,),
                aim_angle_rad=vector_angle_rad(aim_dir),
                ghost_ball_position=ghost_bank,
                rail_contact_points=(c_bank,),
                cut_angle_rad=cut_rad,
                object_direction=obj_dir,
                total_path_length_mm=round(total_len, 1),
            )
        )

    plans.sort(key=lambda p: (p.cut_angle_rad, p.total_path_length_mm))
    return plans


def solve_kick_contact_plans(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball: PhysicsBall,
    target_ball: PhysicsBall,
    max_rails: int = 4,
) -> list[RailShotPlan]:
    """
    Snooker-escape Kick-to-Hit geometric plans:
        Cue Ball A -> C1 [-> C2 [-> C3 [-> C4]]] -> Target Ball B (center-to-center legal first hit).
    Used when snookered behind obstacles and no direct/bank/kick pot is available.
    """
    other_balls = [b for b in balls if b.id not in (cue_ball.id, target_ball.id)]
    plans: list[RailShotPlan] = []

    for rails in _generate_rail_sequences(max_rails):
        contacts = solve_mirror_rail_path(
            start=cue_ball.position,
            end=target_ball.position,
            rails=rails,
            table=table,
            ball_radius=cue_ball.radius,
            obstacles=other_balls,
        )
        if not contacts:
            continue

        waypoints = [cue_ball.position, *contacts, target_ball.position]
        first_leg = vec_sub(contacts[0], cue_ball.position)
        final_leg = vec_sub(target_ball.position, contacts[-1])
        if math.hypot(first_leg.x, first_leg.y) < 1e-6 or math.hypot(final_leg.x, final_leg.y) < 1e-6:
            continue

        approach_dir = vec_normalize(final_leg)
        contact_ghost = vec_sub(
            target_ball.position,
            vec_scale(approach_dir, cue_ball.radius + target_ball.radius),
        )
        total_len = sum(
            vec_distance(waypoints[i], waypoints[i + 1]) for i in range(len(waypoints) - 1)
        )
        plans.append(
            RailShotPlan(
                shot_type="kick_contact",
                rails=rails,
                aim_angle_rad=vector_angle_rad(first_leg),
                ghost_ball_position=contact_ghost,
                rail_contact_points=tuple(contacts),
                cut_angle_rad=0.0,
                object_direction=approach_dir,
                total_path_length_mm=round(total_len, 1),
            )
        )

    plans.sort(key=lambda p: (len(p.rails), p.total_path_length_mm))
    return plans


def _compute_required_english_for_rail(
    rail: RailName,
    incoming_dir: Vec2,
    outgoing_dir: Vec2,
) -> float | None:
    """
    Compute the physically matching horizontal spin (English in [-0.85, +0.85]) needed
    for a cushion rebound to bend from the natural mirror direction toward `outgoing_dir`.
    Returns None if the required deflection exceeds realistic worsted-cloth English range.
    """
    # Natural passive cushion rebound (e=0.78, tangential retention=0.96, zero spin)
    if rail == "top":
        if incoming_dir.y >= -0.15 or outgoing_dir.y <= 0.15:
            return None
        nat_vx = incoming_dir.x * 0.96
        nat_vy = abs(incoming_dir.y) * 0.78
        needed_vx = outgoing_dir.x * (nat_vy / outgoing_dir.y)
        delta_vx = needed_vx - nat_vx
        spin_h = delta_vx / (0.34 * abs(incoming_dir.y))
    elif rail == "bottom":
        if incoming_dir.y <= 0.15 or outgoing_dir.y >= -0.15:
            return None
        nat_vx = incoming_dir.x * 0.96
        nat_vy = -abs(incoming_dir.y) * 0.78
        needed_vx = outgoing_dir.x * (nat_vy / outgoing_dir.y)
        delta_vx = needed_vx - nat_vx
        spin_h = -delta_vx / (0.34 * abs(incoming_dir.y))
    elif rail == "left":
        if incoming_dir.x >= -0.15 or outgoing_dir.x <= 0.15:
            return None
        nat_vx = abs(incoming_dir.x) * 0.78
        nat_vy = incoming_dir.y * 0.96
        needed_vy = outgoing_dir.y * (nat_vx / outgoing_dir.x)
        delta_vy = needed_vy - nat_vy
        spin_h = -delta_vy / (0.34 * abs(incoming_dir.x))
    else:  # right
        if incoming_dir.x <= 0.15 or outgoing_dir.x >= -0.15:
            return None
        nat_vx = -abs(incoming_dir.x) * 0.78
        nat_vy = incoming_dir.y * 0.96
        needed_vy = outgoing_dir.y * (nat_vx / outgoing_dir.x)
        delta_vy = needed_vy - nat_vy
        spin_h = delta_vy / (0.34 * abs(incoming_dir.x))

    if abs(spin_h) < 0.28 or abs(spin_h) > 1.05:
        return None
    return round(max(-0.85, min(0.85, spin_h)), 2)


def solve_english_kick_plans(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball: PhysicsBall,
    target_ball: PhysicsBall,
    target_pocket: PhysicsPocket,
) -> list[RailShotPlan]:
    """
    Solve 1-rail English-assisted (Running / Reverse English) Kick Shot plans:
    samples shifted cushion contact points C1 along all 4 rails so the cue ball can
    bypass obstacles blocking the natural mirror line and bend onto the ghost ball
    using physically matching horizontal sidespin (phê thuận / phê nghịch).
    """
    combined_r = cue_ball.radius + target_ball.radius
    to_pocket = vec_sub(target_pocket.position, target_ball.position)
    if math.hypot(to_pocket.x, to_pocket.y) < 1e-6:
        return []
    object_dir = vec_normalize(to_pocket)
    ghost_pos = vec_sub(target_ball.position, vec_scale(object_dir, combined_r))
    if not is_point_inside_playable_surface(ghost_pos, table, cue_ball.radius, margin_tolerance_mm=1.0):
        return []

    other_balls = [b for b in balls if b.id not in (cue_ball.id, target_ball.id)]
    if _segment_is_obstructed(target_ball.position, target_pocket.position, target_ball.radius, other_balls):
        return []

    min_x, max_x, min_y, max_y = _rail_bounds(table, cue_ball.radius)
    plans: list[RailShotPlan] = []

    for rail in ALL_RAILS:
        # Sample candidate contact points C1 along the rail (11 evenly spaced points skipping pockets)
        sample_points: list[Vec2] = []
        steps = 11
        for k in range(1, steps):
            frac = k / float(steps)
            if rail == "top":
                pt = Vec2(min_x + (max_x - min_x) * frac, min_y)
            elif rail == "bottom":
                pt = Vec2(min_x + (max_x - min_x) * frac, max_y)
            elif rail == "left":
                pt = Vec2(min_x, min_y + (max_y - min_y) * frac)
            else:
                pt = Vec2(max_x, min_y + (max_y - min_y) * frac)
            if not _is_in_pocket_mouth(pt, table):
                sample_points.append(pt)

        for c1 in sample_points:
            leg1 = vec_sub(c1, cue_ball.position)
            leg2 = vec_sub(ghost_pos, c1)
            d1 = math.hypot(leg1.x, leg1.y)
            d2 = math.hypot(leg2.x, leg2.y)
            if d1 < cue_ball.radius * 2.0 or d2 < cue_ball.radius * 2.0:
                continue

            in_dir = vec_normalize(leg1)
            out_dir = vec_normalize(leg2)

            spin_h = _compute_required_english_for_rail(rail, in_dir, out_dir)
            if spin_h is None:
                continue

            cut_rad = angle_between(out_dir, object_dir)
            if cut_rad > MAX_INDIRECT_CUT_ANGLE_RAD or vec_dot(out_dir, object_dir) <= 0.0:
                continue

            # Verify zero obstacle obstruction along A -> C1 and C1 -> Ghost Ball
            if _segment_is_obstructed(cue_ball.position, c1, cue_ball.radius, other_balls):
                continue
            if _segment_is_obstructed(c1, ghost_pos, cue_ball.radius, other_balls):
                continue

            # Ensure cue ball does not hit target ball early before reaching ghost_pos
            pre_ghost = vec_sub(ghost_pos, vec_scale(out_dir, 2.0))
            hit1, _, _ = segment_circle_collision(
                cue_ball.position, c1, target_ball.position, combined_r - 0.5
            )
            hit2, _, _ = segment_circle_collision(
                c1, pre_ghost, target_ball.position, combined_r - 0.5
            )
            if hit1 or hit2:
                continue

            plans.append(
                RailShotPlan(
                    shot_type="kick_1",
                    rails=(rail,),
                    aim_angle_rad=vector_angle_rad(in_dir),
                    ghost_ball_position=ghost_pos,
                    rail_contact_points=(Vec2(round(c1.x, 2), round(c1.y, 2)),),
                    cut_angle_rad=cut_rad,
                    object_direction=object_dir,
                    total_path_length_mm=round(d1 + d2, 1),
                    preferred_horizontal_spin=spin_h,
                )
            )

    # Prefer moderate English & cleaner cut angles first
    plans.sort(key=lambda p: (abs(p.preferred_horizontal_spin), p.cut_angle_rad, p.total_path_length_mm))
    return plans


def solve_english_kick_contact_plans(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball: PhysicsBall,
    target_ball: PhysicsBall,
) -> list[RailShotPlan]:
    """
    Solve 1-rail English-assisted (Running / Reverse English) Kick-to-Hit plans:
        Cue Ball A -> C1 (shifted away from pocket mouths / obstacles) -> Target Ball B.
    Essential when the natural zero-spin mirror point C1 falls directly inside a side/corner
    pocket mouth (e.g. A near bottom-left, B near bottom-right -> mirror point hits top-middle pocket!).
    """
    other_balls = [b for b in balls if b.id not in (cue_ball.id, target_ball.id)]
    min_x, max_x, min_y, max_y = _rail_bounds(table, cue_ball.radius)
    plans: list[RailShotPlan] = []

    for rail in ALL_RAILS:
        steps = 15
        for k in range(1, steps):
            frac = k / float(steps)
            if rail == "top":
                c1 = Vec2(min_x + (max_x - min_x) * frac, min_y)
            elif rail == "bottom":
                c1 = Vec2(min_x + (max_x - min_x) * frac, max_y)
            elif rail == "left":
                c1 = Vec2(min_x, min_y + (max_y - min_y) * frac)
            else:
                c1 = Vec2(max_x, min_y + (max_y - min_y) * frac)

            if _is_in_pocket_mouth(c1, table):
                continue

            leg1 = vec_sub(c1, cue_ball.position)
            leg2 = vec_sub(target_ball.position, c1)
            d1 = math.hypot(leg1.x, leg1.y)
            d2 = math.hypot(leg2.x, leg2.y)
            if d1 < cue_ball.radius * 2.0 or d2 < cue_ball.radius * 2.0:
                continue

            in_dir = vec_normalize(leg1)
            out_dir = vec_normalize(leg2)

            spin_h = _compute_required_english_for_rail(rail, in_dir, out_dir)
            if spin_h is None:
                continue

            if _segment_is_obstructed(cue_ball.position, c1, cue_ball.radius, other_balls):
                continue
            if _segment_is_obstructed(c1, target_ball.position, cue_ball.radius, other_balls):
                continue

            contact_ghost = vec_sub(
                target_ball.position,
                vec_scale(out_dir, cue_ball.radius + target_ball.radius),
            )
            plans.append(
                RailShotPlan(
                    shot_type="kick_contact",
                    rails=(rail,),
                    aim_angle_rad=vector_angle_rad(in_dir),
                    ghost_ball_position=contact_ghost,
                    rail_contact_points=(Vec2(round(c1.x, 2), round(c1.y, 2)),),
                    cut_angle_rad=0.0,
                    object_direction=out_dir,
                    total_path_length_mm=round(d1 + d2, 1),
                    preferred_horizontal_spin=spin_h,
                )
            )

    # Prefer natural-feeling moderate English and shorter travel distance first
    plans.sort(key=lambda p: (abs(p.preferred_horizontal_spin), p.total_path_length_mm))
    return plans
