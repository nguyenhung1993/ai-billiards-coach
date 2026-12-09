from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

from app.physics.collision.elastic import (
    compute_swept_ball_toi,
    resolve_ball_ball_collision,
)
from app.physics.cushion.rail import check_pocket_capture, resolve_cushion_collision
from app.physics.geometry.vector import (
    EPSILON,
    vec_add,
    vec_distance,
    vec_length,
    vec_normalize,
    vec_scale,
)
from app.physics.models import (
    PhysicsBall,
    PhysicsTable,
    PhysicsValidationError,
    SimulationConfig,
    SimulationOutcome,
    SpinInput,
    Vec2,
)
from app.physics.spin.simplified_spin import (
    PostImpactSpinState,
    activate_post_impact_spin,
    apply_post_impact_spin_step,
    normalize_spin_input,
)


@dataclass
class _MutableBall:
    id: str
    position: Vec2
    velocity: Vec2
    radius: float
    pocketed: bool = False
    horizontal_spin: float = 0.0


def _apply_rolling_friction(velocity: Vec2, deceleration_mm_s2: float, dt: float) -> Vec2:
    speed = vec_length(velocity)
    if speed <= EPSILON:
        return Vec2(0.0, 0.0)
    new_speed = max(0.0, speed - deceleration_mm_s2 * dt)
    if new_speed <= EPSILON:
        return Vec2(0.0, 0.0)
    scale = new_speed / speed
    return Vec2(velocity.x * scale, velocity.y * scale)


def simulate_shot(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball_id: str,
    target_ball_id: str,
    target_pocket_id: str,
    aim_angle_rad: float,
    initial_speed_mm_s: float,
    spin: SpinInput | None = None,
    config: SimulationConfig | None = None,
) -> SimulationOutcome:
    """
    Deterministic fixed-step 2D billiards physics simulation with adaptive anti-tunneling sub-steps.

    Guarantees:
    - Reproducible outputs for identical inputs (no RNG).
    - Rejects negative/zero dt, non-finite speed, or invalid duration.
    - Prevents ball tunneling via sub-stepping when step displacement > 0.35 * ball_radius.
    - Prevents balls leaving the table without a valid pocket event.
    - Prevents infinite loops via explicit max_duration_s bound.
    """
    cfg = config or SimulationConfig()
    if cfg.dt <= 0.0 or not math.isfinite(cfg.dt):
        raise PhysicsValidationError("Bước thời gian mô phỏng dt phải lớn hơn 0.", code="INVALID_DT")
    if cfg.max_duration_s <= 0.0 or not math.isfinite(cfg.max_duration_s):
        raise PhysicsValidationError("Thời lượng mô phỏng tối đa phải lớn hơn 0.", code="INVALID_DURATION")
    if initial_speed_mm_s < 0.0 or not math.isfinite(initial_speed_mm_s):
        raise PhysicsValidationError("Tốc độ đánh ban đầu không hợp lệ.", code="INVALID_SPEED")
    if not math.isfinite(aim_angle_rad):
        raise PhysicsValidationError("Góc ngắm không hợp lệ.", code="INVALID_AIM_ANGLE")

    clamped_spin = normalize_spin_input(spin or SpinInput())

    sim_balls: list[_MutableBall] = []
    cue_idx = -1
    target_idx = -1
    for idx, b in enumerate(balls):
        vel = Vec2(0.0, 0.0)
        h_spin = 0.0
        if b.id == cue_ball_id:
            cue_idx = idx
            vel = Vec2(
                math.cos(aim_angle_rad) * initial_speed_mm_s,
                math.sin(aim_angle_rad) * initial_speed_mm_s,
            )
            h_spin = clamped_spin.horizontal
        elif b.id == target_ball_id:
            target_idx = idx
        sim_balls.append(
            _MutableBall(
                id=b.id,
                position=b.position,
                velocity=vel,
                radius=b.radius,
                horizontal_spin=h_spin,
            )
        )

    if cue_idx < 0 or target_idx < 0:
        raise PhysicsValidationError("Thiếu bi cái hoặc bi mục tiêu khi mô phỏng.", code="MISSING_BALLS")

    cue_traj: list[Vec2] = [sim_balls[cue_idx].position]
    obj_traj: list[Vec2] = [sim_balls[target_idx].position]

    pocketed_ids: list[str] = []
    pocketed_events: list[tuple[str, str]] = []
    target_pocketed_in_goal = False
    cue_scratched = False
    cue_cushions = 0
    obj_cushions = 0
    cue_cushion_points: list[Vec2] = []
    unintended_collisions = 0
    min_cue_pocket_clearance = float("inf")

    cue_has_hit_ball = False
    first_ball_hit_by_cue: str | None = None
    target_ball_hit = False
    cue_travel_before_impact = 0.0
    post_impact_spin = PostImpactSpinState(active=False)

    max_steps = max(1, int(math.ceil(cfg.max_duration_s / cfg.dt)))
    elapsed_s = 0.0
    timed_out = False
    n_balls = len(sim_balls)

    for step in range(1, max_steps + 1):
        # Adaptive anti-tunneling sub-step count based on fastest moving ball
        max_speed = max(
            (vec_length(b.velocity) for b in sim_balls if not b.pocketed),
            default=0.0,
        )
        max_disp = max_speed * cfg.dt
        max_safe_disp = max(table.ball_radius * 0.35, 4.0)
        sub_steps = max(1, min(12, int(math.ceil(max_disp / max_safe_disp))))
        sub_dt = cfg.dt / float(sub_steps)

        key_event_occurred = False

        for _ in range(sub_steps):
            # 1. Compute exact earliest continuous Time-of-Impact (TOI) among ball pairs
            #    so long-distance cut shots hit the exact analytical contact normal (zero step drift).
            prev_positions = [b.position for b in sim_balls]
            earliest_toi: float | None = None
            earliest_pair: tuple[int, int] | None = None

            for i in range(n_balls):
                ba = sim_balls[i]
                if ba.pocketed:
                    continue
                for j in range(i + 1, n_balls):
                    bb = sim_balls[j]
                    if bb.pocketed:
                        continue
                    t_hit = compute_swept_ball_toi(
                        ba.position,
                        ba.velocity,
                        ba.radius,
                        bb.position,
                        bb.velocity,
                        bb.radius,
                        sub_dt,
                    )
                    if t_hit is not None and (earliest_toi is None or t_hit < earliest_toi):
                        earliest_toi = t_hit
                        earliest_pair = (i, j)

            def _advance_all(step_slice: float) -> None:
                nonlocal cue_travel_before_impact
                if step_slice <= 1e-12:
                    return
                for idx, b in enumerate(sim_balls):
                    if b.pocketed:
                        continue
                    if idx == cue_idx and post_impact_spin.active:
                        b.velocity = apply_post_impact_spin_step(
                            b.velocity, post_impact_spin, step_slice
                        )
                    old_pos = b.position
                    b.position = vec_add(b.position, vec_scale(b.velocity, step_slice))
                    if idx == cue_idx and not cue_has_hit_ball:
                        cue_travel_before_impact += vec_distance(old_pos, b.position)
                    b.velocity = _apply_rolling_friction(
                        b.velocity, cfg.rolling_deceleration_mm_s2, step_slice
                    )

            if earliest_toi is not None and earliest_pair is not None:
                # Advance exactly to the continuous impact instant
                _advance_all(earliest_toi)
                pi, pj = earliest_pair
                ba = sim_balls[pi]
                bb = sim_balls[pj]
                cue_vel_before = (
                    ba.velocity if pi == cue_idx else (bb.velocity if pj == cue_idx else None)
                )
                # Ensure exact tangent contact resolves with zero penetration bias
                col = resolve_ball_ball_collision(
                    pos_a=ba.position,
                    vel_a=ba.velocity,
                    radius_a=ba.radius + 1e-3,
                    pos_b=bb.position,
                    vel_b=bb.velocity,
                    radius_b=bb.radius + 1e-3,
                    restitution=cfg.ball_restitution,
                )
                ba.position = col.pos_a
                bb.position = col.pos_b
                if col.collided:
                    ba.velocity = col.vel_a
                    bb.velocity = col.vel_b
                    key_event_occurred = True
                    is_cue_target_pair = (
                        (pi == cue_idx and pj == target_idx)
                        or (pj == cue_idx and pi == target_idx)
                    )
                    if not is_cue_target_pair:
                        unintended_collisions += 1
                    if (pi == cue_idx or pj == cue_idx) and not cue_has_hit_ball:
                        cue_has_hit_ball = True
                        other_idx = pj if pi == cue_idx else pi
                        first_ball_hit_by_cue = sim_balls[other_idx].id
                        if other_idx == target_idx:
                            target_ball_hit = True
                        if cue_vel_before is not None and vec_length(cue_vel_before) > 1e-3:
                            approach_dir = vec_normalize(cue_vel_before)
                            post_impact_spin = activate_post_impact_spin(
                                vertical_spin_input=clamped_spin.vertical,
                                approach_dir=approach_dir,
                                cue_speed_before_impact=vec_length(cue_vel_before),
                                travel_distance_mm=cue_travel_before_impact,
                                config=cfg,
                            )
                    elif (pi == cue_idx and pj == target_idx) or (pj == cue_idx and pi == target_idx):
                        target_ball_hit = True
                # Advance remaining fraction of sub_dt after impact
                _advance_all(sub_dt - earliest_toi)
            else:
                _advance_all(sub_dt)

            del prev_positions

            # 2. Check pocket captures before cushion bounce
            for idx, b in enumerate(sim_balls):
                if b.pocketed:
                    continue
                pocket = check_pocket_capture(b.position, table)
                if pocket is not None:
                    b.pocketed = True
                    b.position = pocket.position
                    b.velocity = Vec2(0.0, 0.0)
                    pocketed_ids.append(b.id)
                    pocketed_events.append((b.id, pocket.id))
                    key_event_occurred = True
                    if idx == cue_idx:
                        cue_scratched = True
                        post_impact_spin.active = False
                    elif idx == target_idx and pocket.id == target_pocket_id:
                        target_pocketed_in_goal = True

            # 3. Resolve ball-cushion reflections
            for idx, b in enumerate(sim_balls):
                if b.pocketed:
                    continue
                cushion_res = resolve_cushion_collision(
                    position=b.position,
                    velocity=b.velocity,
                    ball_radius=b.radius,
                    table=table,
                    restitution=cfg.cushion_restitution,
                    horizontal_spin=b.horizontal_spin,
                    english_deflection=cfg.english_cushion_deflection,
                )
                b.position = cushion_res.position
                b.velocity = cushion_res.velocity
                b.horizontal_spin = cushion_res.remaining_horizontal_spin
                if cushion_res.hit_cushion:
                    key_event_occurred = True
                    if idx == cue_idx:
                        cue_cushions += 1
                        if not cue_has_hit_ball:
                            cue_cushion_points.append(
                                Vec2(round(b.position.x, 2), round(b.position.y, 2))
                            )
                        # Cushion impact largely dissipates remaining longitudinal draw/follow
                        post_impact_spin.active = False
                    elif idx == target_idx:
                        obj_cushions += 1

            # 4. Resolve pairwise ball-ball collisions
            for i in range(n_balls):
                ba = sim_balls[i]
                if ba.pocketed:
                    continue
                for j in range(i + 1, n_balls):
                    bb = sim_balls[j]
                    if bb.pocketed:
                        continue

                    cue_vel_before = ba.velocity if i == cue_idx else (bb.velocity if j == cue_idx else None)
                    col = resolve_ball_ball_collision(
                        pos_a=ba.position,
                        vel_a=ba.velocity,
                        radius_a=ba.radius,
                        pos_b=bb.position,
                        vel_b=bb.velocity,
                        radius_b=bb.radius,
                        restitution=cfg.ball_restitution,
                    )
                    ba.position = col.pos_a
                    bb.position = col.pos_b
                    if col.collided:
                        ba.velocity = col.vel_a
                        bb.velocity = col.vel_b
                        key_event_occurred = True

                        is_cue_target_pair = (
                            (i == cue_idx and j == target_idx)
                            or (j == cue_idx and i == target_idx)
                        )
                        if not is_cue_target_pair:
                            unintended_collisions += 1

                        if (i == cue_idx or j == cue_idx) and not cue_has_hit_ball:
                            cue_has_hit_ball = True
                            other_idx = j if i == cue_idx else i
                            first_ball_hit_by_cue = sim_balls[other_idx].id
                            if other_idx == target_idx:
                                target_ball_hit = True
                            if cue_vel_before is not None and vec_length(cue_vel_before) > 1e-3:
                                approach_dir = vec_normalize(cue_vel_before)
                                post_impact_spin = activate_post_impact_spin(
                                    vertical_spin_input=clamped_spin.vertical,
                                    approach_dir=approach_dir,
                                    cue_speed_before_impact=vec_length(cue_vel_before),
                                    travel_distance_mm=cue_travel_before_impact,
                                    config=cfg,
                                )
                        elif (i == cue_idx and j == target_idx) or (j == cue_idx and i == target_idx):
                            target_ball_hit = True

        elapsed_s = step * cfg.dt

        # Track cue ball proximity to pockets for safety scoring
        if not sim_balls[cue_idx].pocketed:
            for pocket in table.pockets:
                clearance = vec_distance(sim_balls[cue_idx].position, pocket.position) - pocket.radius
                if clearance < min_cue_pocket_clearance:
                    min_cue_pocket_clearance = clearance
        else:
            min_cue_pocket_clearance = 0.0

        # Record trajectories cleanly at stride intervals or key collision/cushion events
        if key_event_occurred or step % cfg.trajectory_sample_stride == 0:
            cue_pos = sim_balls[cue_idx].position
            if vec_distance(cue_traj[-1], cue_pos) > 1.5:
                cue_traj.append(Vec2(round(cue_pos.x, 2), round(cue_pos.y, 2)))
            obj_pos = sim_balls[target_idx].position
            if vec_distance(obj_traj[-1], obj_pos) > 1.5:
                obj_traj.append(Vec2(round(obj_pos.x, 2), round(obj_pos.y, 2)))

        # Stop when all remaining balls have settled and no spin grab remains
        all_settled = (not post_impact_spin.active) and all(
            b.pocketed or vec_length(b.velocity) <= cfg.stop_speed_mm_s
            for b in sim_balls
        )
        if all_settled:
            for b in sim_balls:
                b.velocity = Vec2(0.0, 0.0)
            break
    else:
        timed_out = True

    # Ensure final positions are appended to trajectories
    final_cue = sim_balls[cue_idx].position
    if vec_distance(cue_traj[-1], final_cue) > 0.1:
        cue_traj.append(Vec2(round(final_cue.x, 2), round(final_cue.y, 2)))
    final_obj = sim_balls[target_idx].position
    if vec_distance(obj_traj[-1], final_obj) > 0.1:
        obj_traj.append(Vec2(round(final_obj.x, 2), round(final_obj.y, 2)))

    if not math.isfinite(min_cue_pocket_clearance):
        min_cue_pocket_clearance = 0.0

    return SimulationOutcome(
        cue_trajectory=tuple(cue_traj),
        object_trajectory=tuple(obj_traj),
        final_ball_positions={
            b.id: Vec2(round(b.position.x, 2), round(b.position.y, 2)) for b in sim_balls
        },
        pocketed_ball_ids=tuple(pocketed_ids),
        pocketed_events=tuple(pocketed_events),
        target_pocketed_in_goal=target_pocketed_in_goal,
        cue_scratched=cue_scratched,
        first_ball_hit_by_cue=first_ball_hit_by_cue,
        target_ball_hit=target_ball_hit,
        cue_cushion_contacts=cue_cushions,
        object_cushion_contacts=obj_cushions,
        unintended_ball_collisions=unintended_collisions,
        min_cue_pocket_clearance_mm=round(max(0.0, min_cue_pocket_clearance), 2),
        cue_landing_position=Vec2(round(final_cue.x, 2), round(final_cue.y, 2)),
        duration_s=round(elapsed_s, 4),
        timed_out=timed_out,
        cue_cushion_points=tuple(cue_cushion_points),
    )
