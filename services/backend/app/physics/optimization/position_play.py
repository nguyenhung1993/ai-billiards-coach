from __future__ import annotations

from dataclasses import dataclass
import math
import time
from typing import Sequence

from app.physics.geometry.ghost_ball import compute_ghost_ball
from app.physics.geometry.rail_solver import (
    RailShotPlan,
    classify_ball_thickness_vi,
    compute_tangent_line_segment,
    solve_bank_shot_plans,
    solve_english_kick_contact_plans,
    solve_english_kick_plans,
    solve_kick_contact_plans,
    solve_kick_shot_plans,
)
from app.physics.geometry.vector import (
    validate_table_and_balls,
    vec_distance,
    vec_normalize,
    vec_scale,
    vec_sub,
    vector_angle_rad,
)
from app.physics.models import (
    CandidateCategory,
    DifficultyLabel,
    GhostBallGeometry,
    PhysicsBall,
    PhysicsPocket,
    PhysicsTable,
    PositionGoalSpec,
    ScoringWeights,
    ShotAnalysisResult,
    ShotCandidateResult,
    ShotConstraintsSpec,
    ShotType,
    SimulationConfig,
    SimulationOutcome,
    SpeedLevel,
    SpinInput,
    Vec2,
)
from app.physics.simulation.simulator import simulate_shot
from app.physics.spin.simplified_spin import spin_to_cue_contact_point


ASSUMPTIONS_NOTE_VI = (
    "Kết quả được tính bằng mô phỏng vật lý 2D tất định (hình học ghost-ball, phản xạ băng 1–3 băng, "
    "va chạm đàn hồi có TOI liên tục, ma sát lăn đồng đều và mô hình xoáy giản lược). Không đại diện cho "
    "xác suất thống kê tuyệt đối và chưa mô phỏng độ cong bi 3D (massé) hay độ lệch đầu cơ (squirt)."
)

# Deterministic speed grid (mm/s) -> presentation speed level
SPEED_CANDIDATES: tuple[tuple[float, SpeedLevel], ...] = (
    (1150.0, "low"),
    (1650.0, "low"),
    (2200.0, "medium"),
    (2750.0, "medium"),
    (3400.0, "high"),
)

VERTICAL_SPIN_GRID: tuple[float, ...] = (-0.85, -0.45, 0.0, 0.45, 0.85)
HORIZONTAL_SPIN_GRID: tuple[float, ...] = (-0.5, 0.0, 0.5)


@dataclass(frozen=True)
class _RawCandidateEval:
    shot_type: ShotType
    aim_angle_rad: float
    ghost_ball_position: Vec2
    cut_angle_rad: float
    object_direction: Vec2
    rail_contact_points: tuple[Vec2, ...]
    speed_mm_s: float
    speed_level: SpeedLevel
    spin: SpinInput
    outcome: SimulationOutcome
    pocket_score: float
    position_score: float
    preliminary_safety: float
    risk_score: float
    preliminary_overall: float


def _clamp01(value: float) -> float:
    return max(0.0, min(1.0, value))


def _indirect_rail_count(shot_type: ShotType) -> int:
    if shot_type == "direct":
        return 0
    if shot_type in ("bank_1", "kick_1"):
        return 1
    if shot_type in ("kick_2", "kick_contact"):
        return 2
    if shot_type == "kick_3":
        return 3
    return 4


def _compute_pocket_score(
    cut_angle_rad: float,
    total_distance_mm: float,
    speed_mm_s: float,
    outcome: SimulationOutcome,
    shot_type: ShotType,
) -> float:
    """
    Estimate geometric + simulation pocketing quality in [0, 1].
    Penalizes steep cut angles, long travel distances, indirect bank/kick rails, and extreme speed.
    """
    if not outcome.target_pocketed_in_goal:
        return 0.0

    cut_factor = max(0.15, math.cos(cut_angle_rad))
    dist_factor = math.exp(-total_distance_mm / 4200.0)

    speed_penalty = 0.0
    if speed_mm_s > 3100.0:
        speed_penalty = 0.07
    elif speed_mm_s < 1200.0 and total_distance_mm > 1600.0:
        speed_penalty = 0.06

    indirect_rails = _indirect_rail_count(shot_type)
    indirect_penalty = 0.10 * indirect_rails
    extra_obj_bounces = max(0, outcome.object_cushion_contacts - (1 if shot_type == "bank_1" else 0))
    cushion_penalty = 0.12 * extra_obj_bounces

    raw = 0.62 * cut_factor + 0.38 * dist_factor - speed_penalty - indirect_penalty - cushion_penalty
    return round(_clamp01(raw), 4)


def _compute_position_score(
    landing: Vec2,
    goal: PositionGoalSpec,
) -> float:
    dist = vec_distance(landing, goal.center)
    safe_radius = max(goal.radius, 40.0)
    if dist <= safe_radius:
        return round(1.0 - 0.15 * (dist / safe_radius), 4)

    excess = dist - safe_radius
    decay_scale = max(safe_radius * 2.4, 380.0)
    score = 0.85 * math.exp(-excess / decay_scale)
    return round(_clamp01(score), 4)


def _compute_risk_score(
    cut_angle_rad: float,
    spin: SpinInput,
    speed_mm_s: float,
    outcome: SimulationOutcome,
    shot_type: ShotType,
) -> float:
    spin_mag = math.hypot(spin.horizontal, spin.vertical)
    spin_risk = min(0.35, 0.28 * spin_mag)

    cut_deg = math.degrees(cut_angle_rad)
    cut_risk = max(0.0, (cut_deg - 35.0) / 55.0) * 0.25

    cushion_risk = min(0.28, 0.08 * outcome.cue_cushion_contacts)
    indirect_risk = 0.08 * _indirect_rail_count(shot_type)
    collision_risk = min(0.30, 0.18 * outcome.unintended_ball_collisions)

    pocket_proximity_risk = 0.0
    if outcome.min_cue_pocket_clearance_mm < 55.0:
        pocket_proximity_risk = 0.22 * (1.0 - outcome.min_cue_pocket_clearance_mm / 55.0)

    power_risk = 0.08 if speed_mm_s >= 3200.0 else 0.0

    total_risk = (
        spin_risk
        + cut_risk
        + cushion_risk
        + indirect_risk
        + collision_risk
        + pocket_proximity_risk
        + power_risk
    )
    return round(_clamp01(total_risk), 4)


def _is_clean_legal_shot(
    out: SimulationOutcome,
    target_ball_id: str,
    *,
    require_pot: bool = True,
) -> bool:
    """
    Strict Pool legality + zero unintended ball collision guard:
    - Cue ball must NOT scratch.
    - Cue ball MUST contact target ball B FIRST (no foul touching another ball first).
    - Zero collisions with any non-target obstacle ball throughout the shot.
    - No non-target ball may be pocketed.
    - Target ball B must enter the chosen pocket when require_pot is True.
    """
    if out.cue_scratched:
        return False
    if out.first_ball_hit_by_cue != target_ball_id:
        return False
    if out.unintended_ball_collisions > 0:
        return False
    if any(pid != target_ball_id for pid in out.pocketed_ball_ids):
        return False
    if require_pot and not out.target_pocketed_in_goal:
        return False
    return True


def _evaluate_robustness(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball_id: str,
    target_ball_id: str,
    target_pocket_id: str,
    aim_angle_rad: float,
    speed_mm_s: float,
    spin: SpinInput,
    nominal_landing: Vec2,
    goal: PositionGoalSpec,
    config: SimulationConfig,
    shot_type: ShotType = "direct",
) -> float:
    perturbations: tuple[tuple[float, float], ...] = (
        (aim_angle_rad + 0.010, speed_mm_s),
        (aim_angle_rad - 0.010, speed_mm_s),
        (aim_angle_rad, speed_mm_s * 1.08),
        (aim_angle_rad, speed_mm_s * 0.92),
    )

    robust_cfg = SimulationConfig(
        dt=max(config.dt * 2.0, 0.005),
        max_duration_s=min(config.max_duration_s, 5.5),
        ball_restitution=config.ball_restitution,
        cushion_restitution=config.cushion_restitution,
        rolling_deceleration_mm_s2=config.rolling_deceleration_mm_s2,
        stop_speed_mm_s=max(config.stop_speed_mm_s, 35.0),
        trajectory_sample_stride=12,
    )

    pot_successes = 0
    drifts: list[float] = []

    for p_aim, p_speed in perturbations:
        res = simulate_shot(
            table=table,
            balls=balls,
            cue_ball_id=cue_ball_id,
            target_ball_id=target_ball_id,
            target_pocket_id=target_pocket_id,
            aim_angle_rad=p_aim,
            initial_speed_mm_s=p_speed,
            spin=spin,
            config=robust_cfg,
        )
        if shot_type == "kick_contact":
            if _is_clean_legal_shot(res, target_ball_id, require_pot=False):
                pot_successes += 1
        elif _is_clean_legal_shot(res, target_ball_id, require_pot=True):
            pot_successes += 1
        drifts.append(vec_distance(res.cue_landing_position, nominal_landing))

    pot_stability = pot_successes / float(len(perturbations))
    mean_drift = sum(drifts) / float(len(drifts))
    drift_scale = max(goal.radius * 1.6, 220.0)
    landing_stability = math.exp(-mean_drift / drift_scale)

    return round(_clamp01(0.65 * pot_stability + 0.35 * landing_stability), 4)


def _derive_difficulty_label(
    cut_angle_rad: float,
    robustness_score: float,
    spin: SpinInput,
    shot_type: ShotType,
) -> DifficultyLabel:
    cut_deg = math.degrees(cut_angle_rad)
    spin_mag = math.hypot(spin.horizontal, spin.vertical)
    if shot_type == "kick_contact":
        return "Trung bình" if robustness_score >= 0.55 else "Khó"
    if shot_type in ("kick_2", "kick_3", "kick_4"):
        return "Khó"
    if shot_type in ("bank_1", "kick_1"):
        return "Trung bình" if robustness_score >= 0.60 else "Khó"
    if robustness_score >= 0.78 and cut_deg <= 32.0 and spin_mag <= 0.55:
        return "Dễ"
    if robustness_score >= 0.52 and cut_deg <= 55.0:
        return "Trung bình"
    return "Khó"


def _build_candidate_warnings(
    cut_angle_rad: float,
    spin: SpinInput,
    outcome: SimulationOutcome,
    robustness_score: float,
    shot_type: ShotType,
) -> tuple[str, ...]:
    warnings: list[str] = []
    if shot_type == "kick_contact":
        warnings.append(
            "Phương án giải hình (chạm hợp lệ vào bi B để tránh phạm lỗi) — không đảm bảo đưa bi B vào lỗ đích."
        )
    elif shot_type == "bank_1":
        warnings.append("Cú đánh Bank 1 băng — góc bật băng thực tế chịu ảnh hưởng bởi độ đàn hồi băng và lực đánh.")
    elif shot_type.startswith("kick_"):
        n_rails = _indirect_rail_count(shot_type)
        warnings.append(
            f"Cú đánh A băng ({n_rails} băng) — cần hiệu chỉnh nhẹ điểm chạm băng theo tốc độ và độ nảy băng thực tế."
        )
    cut_deg = math.degrees(cut_angle_rad)
    if cut_deg > 50.0:
        warnings.append(f"Góc cắt khá mỏng ({cut_deg:.1f}°), cần ngắm chuẩn điểm ghost ball.")
    if abs(spin.vertical) >= 0.75:
        label = "kéo bi (backspin)" if spin.vertical < 0 else "cu-lê (topspin)"
        warnings.append(f"Cú đánh dùng độ {label} cao — dễ trượt cơ nếu đánh quá sát mép bi.")
    if abs(spin.horizontal) >= 0.45:
        warnings.append("Có dùng ép ngang (English) — mô hình xoáy giản lược chưa tính độ lệch đầu cơ (squirt).")
    if outcome.cue_cushion_contacts >= 2 and shot_type == "direct":
        warnings.append(f"Bi cái chạm {outcome.cue_cushion_contacts} băng — tốc độ dừng nhạy với độ nảy thực tế của băng.")
    if outcome.unintended_ball_collisions > 0:
        warnings.append("Bi cái có khả năng chạm thêm bi khác trên đường điều bi.")
    if outcome.min_cue_pocket_clearance_mm < 55.0:
        warnings.append("Bi cái đi khá sát miệng lỗ, cần kiểm soát lực để tránh rớt bi cái.")
    if robustness_score < 0.55:
        warnings.append("Cú đánh nhạy với sai số góc ngắm hoặc lực tay.")
    return tuple(warnings)


def _find_physics_compensated_rail_candidates(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball_id: str,
    target_ball_id: str,
    target_pocket: PhysicsPocket,
    plan: RailShotPlan,
    goal: PositionGoalSpec,
    score_weights: ScoringWeights,
    allow_spin: bool,
    config: SimulationConfig,
) -> tuple[list[_RawCandidateEval], int]:
    """
    3-stage multi-resolution aim refinement compensating ideal mirror angles for real
    passive cushion restitution (0.78) & rolling friction down to < 0.05° precision.
    """
    results: list[_RawCandidateEval] = []
    evals = 0
    rail_count = len(plan.rails)
    if rail_count == 1:
        speed_choices: tuple[tuple[float, SpeedLevel], ...] = (
            (2350.0, "medium"),
            (3050.0, "medium"),
            (3650.0, "high"),
        )
    elif rail_count == 2:
        speed_choices = (
            (3200.0, "medium"),
            (3850.0, "high"),
            (4450.0, "high"),
        )
    else:
        # 3-rail and 4-rail kicks need higher cue speed to traverse 3–4 cushions cleanly
        speed_choices = (
            (3850.0, "high"),
            (4500.0, "high"),
            (5150.0, "high"),
        )

    base_speed, _ = speed_choices[1]
    base_spin_h = plan.preferred_horizontal_spin if allow_spin else 0.0
    # Fast coarse search config (6x faster on 0.1-CPU cloud free tiers while keeping exact TOI;
    # full dt=0.0025s config is always used for final candidate verification & scoring)
    search_cfg = SimulationConfig(
        dt=max(config.dt * 3.0, 0.0075),
        max_duration_s=4.2 if rail_count <= 2 else 5.8,
        ball_restitution=config.ball_restitution,
        cushion_restitution=config.cushion_restitution,
        rolling_deceleration_mm_s2=config.rolling_deceleration_mm_s2,
        stop_speed_mm_s=65.0,
        trajectory_sample_stride=10,
    )

    def _search_with_english(h_spin: float) -> float | None:
        nonlocal evals
        search_spin = SpinInput(horizontal=h_spin, vertical=0.0)

        def _loss_for_angle(angle_rad: float) -> tuple[bool, float]:
            nonlocal evals
            evals += 1
            out = simulate_shot(
                table=table,
                balls=balls,
                cue_ball_id=cue_ball_id,
                target_ball_id=target_ball_id,
                target_pocket_id=target_pocket.id,
                aim_angle_rad=angle_rad,
                initial_speed_mm_s=base_speed,
                spin=search_spin,
                config=search_cfg,
            )
            if _is_clean_legal_shot(out, target_ball_id, require_pot=True):
                return True, 0.0
            if (
                out.first_ball_hit_by_cue == target_ball_id
                and not out.cue_scratched
                and out.unintended_ball_collisions == 0
            ):
                obj_min_d = min(
                    (vec_distance(pt, target_pocket.position) for pt in out.object_trajectory),
                    default=1500.0,
                )
                return False, obj_min_d
            if out.unintended_ball_collisions > 0 or (
                out.first_ball_hit_by_cue is not None and out.first_ball_hit_by_cue != target_ball_id
            ):
                return False, 5000.0
            cue_min_d = min(
                (vec_distance(pt, plan.ghost_ball_position) for pt in out.cue_trajectory),
                default=2000.0,
            )
            return False, 2000.0 + cue_min_d

        hit_angle: float | None = None
        best_loss = float("inf")
        best_angle = plan.aim_angle_rad

        # Stage 1: Coarse sweep [-0.24, +0.24] rad (~±13.7°) in 0.020 rad steps
        for i in range(-12, 13):
            cand_angle = plan.aim_angle_rad + i * 0.020
            hit, loss = _loss_for_angle(cand_angle)
            if hit:
                hit_angle = cand_angle
                break
            if loss < best_loss:
                best_loss = loss
                best_angle = cand_angle

        # Stage 2: Medium refinement ±0.024 rad in 0.004 rad steps (~0.23°)
        if hit_angle is None and best_loss < 2250.0:
            center = best_angle
            for i in range(-6, 7):
                cand_angle = center + i * 0.004
                hit, loss = _loss_for_angle(cand_angle)
                if hit:
                    hit_angle = cand_angle
                    break
                if loss < best_loss:
                    best_loss = loss
                    best_angle = cand_angle

        # Stage 3: Fine refinement ±0.004 rad in 0.001 rad steps (~0.057°)
        if hit_angle is None and best_loss < 500.0:
            center = best_angle
            for i in range(-4, 5):
                cand_angle = center + i * 0.001
                hit, _ = _loss_for_angle(cand_angle)
                if hit:
                    hit_angle = cand_angle
                    break

        return hit_angle

    active_spin_h = base_spin_h
    best_hit_angle = _search_with_english(active_spin_h)

    # If no-English center shot failed and spin is enabled, also test Running/Reverse English (±0.65)
    if best_hit_angle is None and allow_spin and abs(base_spin_h) < 0.05:
        for alt_h in (0.65, -0.65):
            best_hit_angle = _search_with_english(alt_h)
            if best_hit_angle is not None:
                active_spin_h = alt_h
                break

    if best_hit_angle is None:
        return [], evals

    if abs(active_spin_h) >= 0.2:
        spin_choices: tuple[SpinInput, ...] = (
            SpinInput(active_spin_h, 0.0),
            SpinInput(active_spin_h, 0.35),
            SpinInput(active_spin_h, -0.35),
        )
    elif allow_spin:
        spin_choices = (
            SpinInput(0.0, 0.0),
            SpinInput(0.0, 0.45),
            SpinInput(0.0, -0.45),
        )
    else:
        spin_choices = (SpinInput(0.0, 0.0),)

    for speed_mm_s, speed_level in speed_choices:
        for spin in spin_choices:
            evals += 1
            out = simulate_shot(
                table=table,
                balls=balls,
                cue_ball_id=cue_ball_id,
                target_ball_id=target_ball_id,
                target_pocket_id=target_pocket.id,
                aim_angle_rad=best_hit_angle,
                initial_speed_mm_s=speed_mm_s,
                spin=spin,
                config=config,
            )
            if not _is_clean_legal_shot(out, target_ball_id, require_pot=True):
                continue

            pocket_score = _compute_pocket_score(
                plan.cut_angle_rad, plan.total_path_length_mm, speed_mm_s, out, plan.shot_type
            )
            position_score = _compute_position_score(out.cue_landing_position, goal)
            risk_score = _compute_risk_score(
                plan.cut_angle_rad, spin, speed_mm_s, out, plan.shot_type
            )
            clearance_factor = min(1.0, out.min_cue_pocket_clearance_mm / 140.0)
            prelim_safety = _clamp01(0.6 * (1.0 - risk_score) + 0.4 * clearance_factor)
            prelim_overall = _clamp01(
                score_weights.pocket * pocket_score
                + score_weights.position * position_score
                + score_weights.safety * prelim_safety
                - score_weights.risk * risk_score
            )
            actual_rails = (
                out.cue_cushion_points
                if (plan.shot_type != "bank_1" and out.cue_cushion_points)
                else plan.rail_contact_points
            )
            effective_shot_type: ShotType = plan.shot_type
            if plan.shot_type.startswith("kick_") and plan.shot_type != "kick_contact" and actual_rails:
                n_r = len(actual_rails)
                effective_shot_type = (
                    "kick_1" if n_r == 1 else ("kick_2" if n_r == 2 else ("kick_3" if n_r == 3 else "kick_4"))
                )
            results.append(
                _RawCandidateEval(
                    shot_type=effective_shot_type,
                    aim_angle_rad=best_hit_angle,
                    ghost_ball_position=plan.ghost_ball_position,
                    cut_angle_rad=plan.cut_angle_rad,
                    object_direction=plan.object_direction,
                    rail_contact_points=actual_rails,
                    speed_mm_s=speed_mm_s,
                    speed_level=speed_level,
                    spin=spin,
                    outcome=out,
                    pocket_score=pocket_score,
                    position_score=position_score,
                    preliminary_safety=prelim_safety,
                    risk_score=risk_score,
                    preliminary_overall=prelim_overall,
                )
            )

    return results, evals


def _find_kick_contact_escape_candidates(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball_id: str,
    target_ball_id: str,
    target_pocket: PhysicsPocket,
    plan: RailShotPlan,
    goal: PositionGoalSpec,
    score_weights: ScoringWeights,
    config: SimulationConfig,
) -> tuple[list[_RawCandidateEval], int]:
    """
    Snooker-escape Kick-to-Hit solver: verifies cue ball hits target ball FIRST after
    bouncing off 1–3 rails without scratching (legal Pool hit avoiding foul).
    """
    evals = 0
    rail_count = len(plan.rails)
    if rail_count == 1:
        speed_mm_s, speed_level = 2500.0, "medium"
    elif rail_count == 2:
        speed_mm_s, speed_level = 3400.0, "high"
    elif rail_count == 3:
        speed_mm_s, speed_level = 4150.0, "high"
    else:
        speed_mm_s, speed_level = 4850.0, "high"

    base_spin = SpinInput(horizontal=plan.preferred_horizontal_spin, vertical=0.0)

    search_cfg = SimulationConfig(
        dt=max(config.dt * 2.0, 0.005),
        max_duration_s=4.2 if rail_count <= 2 else 6.2,
        ball_restitution=config.ball_restitution,
        cushion_restitution=config.cushion_restitution,
        rolling_deceleration_mm_s2=config.rolling_deceleration_mm_s2,
        stop_speed_mm_s=55.0,
        trajectory_sample_stride=8,
    )

    hit_angle: float | None = None
    best_dist = float("inf")
    best_angle = plan.aim_angle_rad

    for i in range(-12, 13):
        cand_angle = plan.aim_angle_rad + i * 0.015
        evals += 1
        out = simulate_shot(
            table=table,
            balls=balls,
            cue_ball_id=cue_ball_id,
            target_ball_id=target_ball_id,
            target_pocket_id=target_pocket.id,
            aim_angle_rad=cand_angle,
            initial_speed_mm_s=speed_mm_s,
            spin=base_spin,
            config=search_cfg,
        )
        if _is_clean_legal_shot(out, target_ball_id, require_pot=False):
            hit_angle = cand_angle
            break
        if out.unintended_ball_collisions > 0 or (
            out.first_ball_hit_by_cue is not None and out.first_ball_hit_by_cue != target_ball_id
        ):
            continue
        d_cue = min(
            (vec_distance(pt, plan.ghost_ball_position) for pt in out.cue_trajectory),
            default=2000.0,
        )
        if d_cue < best_dist:
            best_dist = d_cue
            best_angle = cand_angle

    if hit_angle is None and best_dist < 240.0:
        for i in range(-6, 7):
            cand_angle = best_angle + i * 0.003
            evals += 1
            out = simulate_shot(
                table=table,
                balls=balls,
                cue_ball_id=cue_ball_id,
                target_ball_id=target_ball_id,
                target_pocket_id=target_pocket.id,
                aim_angle_rad=cand_angle,
                initial_speed_mm_s=speed_mm_s,
                spin=base_spin,
                config=search_cfg,
            )
            if _is_clean_legal_shot(out, target_ball_id, require_pot=False):
                hit_angle = cand_angle
                break

    if hit_angle is None:
        return [], evals

    evals += 1
    out = simulate_shot(
        table=table,
        balls=balls,
        cue_ball_id=cue_ball_id,
        target_ball_id=target_ball_id,
        target_pocket_id=target_pocket.id,
        aim_angle_rad=hit_angle,
        initial_speed_mm_s=speed_mm_s,
        spin=base_spin,
        config=config,
    )
    if not _is_clean_legal_shot(out, target_ball_id, require_pot=False):
        return [], evals

    actual_rails = out.cue_cushion_points or plan.rail_contact_points
    effective_rail_count = max(1, len(actual_rails))
    # Legal snooker escape: credit contact score + position score
    pocket_score = (
        0.72 if out.target_pocketed_in_goal else round(max(0.25, 0.58 - 0.09 * effective_rail_count), 4)
    )
    position_score = _compute_position_score(out.cue_landing_position, goal)
    risk_score = _compute_risk_score(0.0, base_spin, speed_mm_s, out, "kick_contact")
    clearance_factor = min(1.0, out.min_cue_pocket_clearance_mm / 140.0)
    prelim_safety = _clamp01(0.6 * (1.0 - risk_score) + 0.4 * clearance_factor)
    prelim_overall = _clamp01(
        score_weights.pocket * pocket_score
        + score_weights.position * position_score
        + score_weights.safety * prelim_safety
        - score_weights.risk * risk_score
    )

    return [
        _RawCandidateEval(
            shot_type="kick_contact",
            aim_angle_rad=hit_angle,
            ghost_ball_position=plan.ghost_ball_position,
            cut_angle_rad=0.0,
            object_direction=plan.object_direction,
            rail_contact_points=actual_rails,
            speed_mm_s=speed_mm_s,
            speed_level=speed_level,
            spin=base_spin,
            outcome=out,
            pocket_score=pocket_score,
            position_score=position_score,
            preliminary_safety=prelim_safety,
            risk_score=risk_score,
            preliminary_overall=prelim_overall,
        )
    ], evals


def _sweep_physics_kick_contact_escape(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball: PhysicsBall,
    target_ball: PhysicsBall,
    target_pocket: PhysicsPocket,
    goal: PositionGoalSpec,
    score_weights: ScoringWeights,
    allow_spin: bool,
    max_options: int,
    config: SimulationConfig,
) -> tuple[list[_RawCandidateEval], int]:
    """
    Direct physics-grounded safety net when ideal e=1.0 mirror geometry misses valid
    1–3 rail escapes near pockets or cushions (real e=0.78 cushion compression shifts C1/C2).
    """
    evals = 0
    results: list[_RawCandidateEval] = []
    used_routes: set[tuple[tuple[int, int], ...]] = set()
    r = cue_ball.radius
    min_x, max_x = r, table.width - r
    min_y, max_y = r, table.height - r

    # Sample aim targets around all 4 cushions (skipping pocket mouths)
    aim_targets: list[Vec2] = []
    for k in range(1, 12):
        frac = k / 12.0
        aim_targets.append(Vec2(min_x + (max_x - min_x) * frac, min_y))
        aim_targets.append(Vec2(min_x + (max_x - min_x) * frac, max_y))
    for k in range(1, 6):
        frac = k / 6.0
        aim_targets.append(Vec2(min_x, min_y + (max_y - min_y) * frac))
        aim_targets.append(Vec2(max_x, min_y + (max_y - min_y) * frac))

    cand_angles: list[float] = []
    for pt in aim_targets:
        if any(vec_distance(pt, pk.position) <= pk.radius * 1.1 for pk in table.pockets):
            continue
        if vec_distance(cue_ball.position, pt) < r * 2.5:
            continue
        cand_angles.append(vector_angle_rad(vec_sub(pt, cue_ball.position)))

    spin_choices: tuple[float, ...] = (0.0, 0.55, -0.55) if allow_spin else (0.0,)
    speed_mm_s, speed_level = 3250.0, "high"
    search_cfg = SimulationConfig(
        dt=max(config.dt * 2.0, 0.005),
        max_duration_s=5.0,
        ball_restitution=config.ball_restitution,
        cushion_restitution=config.cushion_restitution,
        rolling_deceleration_mm_s2=config.rolling_deceleration_mm_s2,
        stop_speed_mm_s=55.0,
        trajectory_sample_stride=10,
    )

    for h_spin in spin_choices:
        spin = SpinInput(horizontal=h_spin, vertical=0.0)
        best_near: list[tuple[float, float]] = []
        for ang in cand_angles:
            evals += 1
            out = simulate_shot(
                table=table,
                balls=balls,
                cue_ball_id=cue_ball.id,
                target_ball_id=target_ball.id,
                target_pocket_id=target_pocket.id,
                aim_angle_rad=ang,
                initial_speed_mm_s=speed_mm_s,
                spin=spin,
                config=search_cfg,
            )
            if _is_clean_legal_shot(out, target_ball.id, require_pot=False) and len(out.cue_cushion_points) >= 1:
                best_near.append((0.0, ang))
                continue
            if out.cue_scratched or out.unintended_ball_collisions > 0 or len(out.cue_cushion_points) == 0:
                continue
            d_min = min((vec_distance(p, target_ball.position) for p in out.cue_trajectory), default=2000.0)
            if d_min < 260.0:
                best_near.append((d_min, ang))

        best_near.sort(key=lambda item: item[0])
        for d_near, base_ang in best_near[:4]:
            offsets = (0.0,) if d_near == 0.0 else tuple(i * 0.008 for i in range(-6, 7))
            for off in offsets:
                test_ang = base_ang + off
                evals += 1
                out_fast = simulate_shot(
                    table=table,
                    balls=balls,
                    cue_ball_id=cue_ball.id,
                    target_ball_id=target_ball.id,
                    target_pocket_id=target_pocket.id,
                    aim_angle_rad=test_ang,
                    initial_speed_mm_s=speed_mm_s,
                    spin=spin,
                    config=search_cfg,
                )
                if not (_is_clean_legal_shot(out_fast, target_ball.id, require_pot=False) and out_fast.cue_cushion_points):
                    continue
                route_fp = tuple((round(p.x / 220.0), round(p.y / 220.0)) for p in out_fast.cue_cushion_points)
                if route_fp in used_routes:
                    break
                evals += 1
                out_full = simulate_shot(
                    table=table,
                    balls=balls,
                    cue_ball_id=cue_ball.id,
                    target_ball_id=target_ball.id,
                    target_pocket_id=target_pocket.id,
                    aim_angle_rad=test_ang,
                    initial_speed_mm_s=speed_mm_s,
                    spin=spin,
                    config=config,
                )
                if not (_is_clean_legal_shot(out_full, target_ball.id, require_pot=False) and out_full.cue_cushion_points):
                    continue
                actual_rails = out_full.cue_cushion_points
                last_c = actual_rails[-1]
                app_vec = vec_sub(target_ball.position, last_c)
                app_dir = vec_normalize(app_vec) if math.hypot(app_vec.x, app_vec.y) > 1e-6 else Vec2(1.0, 0.0)
                contact_ghost = vec_sub(target_ball.position, vec_scale(app_dir, cue_ball.radius + target_ball.radius))
                n_rails = len(actual_rails)
                pocket_score = (
                    0.72 if out_full.target_pocketed_in_goal else round(max(0.25, 0.58 - 0.09 * n_rails), 4)
                )
                position_score = _compute_position_score(out_full.cue_landing_position, goal)
                risk_score = _compute_risk_score(0.0, spin, speed_mm_s, out_full, "kick_contact")
                clearance_factor = min(1.0, out_full.min_cue_pocket_clearance_mm / 140.0)
                prelim_safety = _clamp01(0.6 * (1.0 - risk_score) + 0.4 * clearance_factor)
                prelim_overall = _clamp01(
                    score_weights.pocket * pocket_score
                    + score_weights.position * position_score
                    + score_weights.safety * prelim_safety
                    - score_weights.risk * risk_score
                )
                results.append(
                    _RawCandidateEval(
                        shot_type="kick_contact",
                        aim_angle_rad=test_ang,
                        ghost_ball_position=contact_ghost,
                        cut_angle_rad=0.0,
                        object_direction=app_dir,
                        rail_contact_points=actual_rails,
                        speed_mm_s=speed_mm_s,
                        speed_level=speed_level,
                        spin=spin,
                        outcome=out_full,
                        pocket_score=pocket_score,
                        position_score=position_score,
                        preliminary_safety=prelim_safety,
                        risk_score=risk_score,
                        preliminary_overall=prelim_overall,
                    )
                )
                used_routes.add(route_fp)
                break
            if len(results) >= max_options:
                return results, evals
        if len(results) >= max_options:
            return results, evals

    return results, evals


def _route_key(cand: ShotCandidateResult) -> tuple[str, ...]:
    """Identify the geometric rail path (e.g. direct vs specific cushion bounce sequence)."""
    if cand.shot_type == "direct":
        return ("direct",)
    return (
        cand.shot_type,
        *(f"{round(p.x / 180.0)},{round(p.y / 180.0)}" for p in cand.rail_contact_points),
    )


def _is_visually_duplicate(a: ShotCandidateResult, b: ShotCandidateResult) -> bool:
    """
    Prevent returning near-identical clones across PA 1 / PA 2 / PA 3.
    Two candidates on the same route are duplicates unless their cue-ball landing
    position differs meaningfully (>= 120 mm) or their spin/speed strategy clearly diverges.
    """
    if _route_key(a) != _route_key(b):
        return False
    landing_diff = vec_distance(a.landing_position, b.landing_position)
    if a.shot_type != "direct":
        # Indirect multi-rail shots along the exact same rails must land at least 140mm apart
        return landing_diff < 140.0
    same_spin = (
        abs(a.spin.vertical - b.spin.vertical) < 0.25
        and abs(a.spin.horizontal - b.spin.horizontal) < 0.25
    )
    if same_spin and a.speed_level == b.speed_level:
        return True
    return landing_diff < 90.0 and same_spin


def analyze_shot_position_play(
    table: PhysicsTable,
    balls: Sequence[PhysicsBall],
    cue_ball_id: str,
    target_ball_id: str,
    target_pocket_id: str,
    position_goal: PositionGoalSpec | None = None,
    constraints: ShotConstraintsSpec | None = None,
    weights: ScoringWeights | None = None,
    config: SimulationConfig | None = None,
) -> ShotAnalysisResult:
    """
    Full deterministic Position-Play analyzer supporting:
    - Direct Ghost-Ball shots (default)
    - 1-Rail Bank Shots & 1/2/3-Rail Kick Shots when `constraints.allow_indirect_shots` is True
      (automatically solves steep-cut / blocked shots like > 82° cuts or obstructed paths!).
    """
    cfg = config or SimulationConfig()
    shot_constraints = constraints or ShotConstraintsSpec()
    score_weights = weights or ScoringWeights()

    cue_ball, target_ball = validate_table_and_balls(
        table=table,
        balls=balls,
        cue_ball_id=cue_ball_id,
        target_ball_id=target_ball_id,
        target_pocket_id=target_pocket_id,
    )
    target_pocket = next(p for p in table.pockets if p.id == target_pocket_id)

    goal = position_goal or PositionGoalSpec(
        center=Vec2(table.width / 2.0, table.height / 2.0),
        radius=160.0,
    )

    ghost = compute_ghost_ball(
        table=table,
        balls=balls,
        cue_ball=cue_ball,
        target_ball=target_ball,
        target_pocket=target_pocket,
    )

    raw_valid: list[_RawCandidateEval] = []
    evaluated_count = 0

    # 1. Evaluate Direct Shots if direct ghost-ball geometry is valid
    if ghost.is_valid:
        v_spins: tuple[float, ...] = VERTICAL_SPIN_GRID if shot_constraints.allow_spin else (0.0,)
        h_spins: tuple[float, ...] = (
            HORIZONTAL_SPIN_GRID
            if (shot_constraints.allow_spin and shot_constraints.allow_cushion)
            else (0.0,)
        )
        total_direct_dist = ghost.cue_to_ghost_distance_mm + ghost.target_to_pocket_distance_mm

        for speed_mm_s, speed_level in SPEED_CANDIDATES:
            for v_spin in v_spins:
                h_choices = h_spins if speed_mm_s >= 2000.0 else (0.0,)
                for h_spin in h_choices:
                    spin = SpinInput(horizontal=h_spin, vertical=v_spin)
                    evaluated_count += 1
                    outcome = simulate_shot(
                        table=table,
                        balls=balls,
                        cue_ball_id=cue_ball_id,
                        target_ball_id=target_ball_id,
                        target_pocket_id=target_pocket_id,
                        aim_angle_rad=ghost.aim_angle_rad,
                        initial_speed_mm_s=speed_mm_s,
                        spin=spin,
                        config=cfg,
                    )
                    if not _is_clean_legal_shot(outcome, target_ball_id, require_pot=True):
                        continue
                    if not shot_constraints.allow_cushion and (
                        outcome.cue_cushion_contacts > 0 or outcome.object_cushion_contacts > 0
                    ):
                        continue

                    pocket_score = _compute_pocket_score(
                        ghost.cut_angle_rad, total_direct_dist, speed_mm_s, outcome, "direct"
                    )
                    position_score = _compute_position_score(outcome.cue_landing_position, goal)
                    risk_score = _compute_risk_score(
                        ghost.cut_angle_rad, spin, speed_mm_s, outcome, "direct"
                    )
                    clearance_factor = min(1.0, outcome.min_cue_pocket_clearance_mm / 140.0)
                    prelim_safety = _clamp01(0.6 * (1.0 - risk_score) + 0.4 * clearance_factor)
                    prelim_overall = _clamp01(
                        score_weights.pocket * pocket_score
                        + score_weights.position * position_score
                        + score_weights.safety * prelim_safety
                        - score_weights.risk * risk_score
                    )
                    raw_valid.append(
                        _RawCandidateEval(
                            shot_type="direct",
                            aim_angle_rad=ghost.aim_angle_rad,
                            ghost_ball_position=ghost.ghost_ball_position,
                            cut_angle_rad=ghost.cut_angle_rad,
                            object_direction=ghost.object_direction,
                            rail_contact_points=(),
                            speed_mm_s=speed_mm_s,
                            speed_level=speed_level,
                            spin=spin,
                            outcome=outcome,
                            pocket_score=pocket_score,
                            position_score=position_score,
                            preliminary_safety=prelim_safety,
                            risk_score=risk_score,
                            preliminary_overall=prelim_overall,
                        )
                    )

    # 2. Evaluate 1-Rail Bank & 1–4 Rail Kick Shots when enabled and direct shot is blocked/insufficient.
    #    Skipping expensive multi-rail searches when clean direct shots already exist keeps latency ~1-2s on 0.1-CPU free hosts!
    max_opts_req = max(1, min(shot_constraints.max_options, 3))
    if shot_constraints.allow_indirect_shots and shot_constraints.allow_cushion and len(raw_valid) < 2:
        indirect_start_t = time.perf_counter()
        max_rails = max(1, min(shot_constraints.max_indirect_rails, 4))
        bank_plans = solve_bank_shot_plans(table, balls, cue_ball, target_ball, target_pocket)
        kick_plans = solve_kick_shot_plans(
            table,
            balls,
            cue_ball,
            target_ball,
            target_pocket,
            max_rails=max_rails,
        )
        english_kick_plans = (
            solve_english_kick_plans(table, balls, cue_ball, target_ball, target_pocket)
            if shot_constraints.allow_spin
            else []
        )
        # Prioritize bank plans, regular 1–4 rail kicks, AND English-assisted (phê thuận/nghịch) kicks
        # that bend around obstacles blocking the natural mirror line.
        indirect_plans = [*bank_plans[:2], *kick_plans[:10], *english_kick_plans[:4]]
        solved_plan_count = 0
        for plan in indirect_plans:
            elapsed_indirect = time.perf_counter() - indirect_start_t
            if solved_plan_count >= 1 and elapsed_indirect > 14.0:
                break
            if elapsed_indirect > 24.0:
                break
            indirect_hits, used_evals = _find_physics_compensated_rail_candidates(
                table=table,
                balls=balls,
                cue_ball_id=cue_ball_id,
                target_ball_id=target_ball_id,
                target_pocket=target_pocket,
                plan=plan,
                goal=goal,
                score_weights=score_weights,
                allow_spin=shot_constraints.allow_spin,
                config=cfg,
            )
            evaluated_count += used_evals
            if indirect_hits:
                raw_valid.extend(indirect_hits)
                solved_plan_count += 1
                if solved_plan_count >= max_opts_req:
                    break

        # 3. Snooker-escape Kick-to-Hit fallback (1–4 rails + 1-rail English + direct physics sweep):
        #    ONLY triggered when NO valid direct, bank, or 1–4 rail kick potting shot exists.
        #    Never artificially pad potting solutions up to 3 options!
        if not raw_valid:
            mirror_contact_plans = solve_kick_contact_plans(
                table,
                balls,
                cue_ball,
                target_ball,
                max_rails=max_rails,
            )
            english_contact_plans = (
                solve_english_kick_contact_plans(table, balls, cue_ball, target_ball)
                if shot_constraints.allow_spin
                else []
            )
            # Prioritize simpler 1-rail (natural or English) routes before longer 2–4 rail paths
            combined_contact_plans = sorted(
                [*mirror_contact_plans[:10], *english_contact_plans[:6]],
                key=lambda p: (len(p.rails), abs(p.preferred_horizontal_spin), p.total_path_length_mm),
            )
            used_first_rails: set[tuple[tuple[int, int], ...]] = set()
            added_escape_routes = 0
            for plan in combined_contact_plans[:14]:
                plan_fp = tuple((round(p.x / 220.0), round(p.y / 220.0)) for p in plan.rail_contact_points)
                if plan_fp in used_first_rails:
                    continue
                escape_hits, used_evals = _find_kick_contact_escape_candidates(
                    table=table,
                    balls=balls,
                    cue_ball_id=cue_ball_id,
                    target_ball_id=target_ball_id,
                    target_pocket=target_pocket,
                    plan=plan,
                    goal=goal,
                    score_weights=score_weights,
                    config=cfg,
                )
                evaluated_count += used_evals
                if escape_hits:
                    raw_valid.extend(escape_hits)
                    used_first_rails.add(plan_fp)
                    added_escape_routes += 1
                    if added_escape_routes >= max_opts_req:
                        break

            # Final physics-grounded sweep if geometric mirror/English missed valid e=0.78 rail rebounds
            if not raw_valid:
                sweep_hits, sweep_evals = _sweep_physics_kick_contact_escape(
                    table=table,
                    balls=balls,
                    cue_ball=cue_ball,
                    target_ball=target_ball,
                    target_pocket=target_pocket,
                    goal=goal,
                    score_weights=score_weights,
                    allow_spin=shot_constraints.allow_spin,
                    max_options=max_opts_req,
                    config=cfg,
                )
                evaluated_count += sweep_evals
                raw_valid.extend(sweep_hits)

    if not raw_valid:
        reason = (
            ghost.rejection_reason
            if not ghost.is_valid
            else "Mô phỏng không tìm thấy phương án nào đưa bi B vào đúng lỗ mà không phạm lỗi (rớt bi cái hoặc va chạm bi khác)."
        )
        if not ghost.is_valid and shot_constraints.allow_indirect_shots:
            reason = (
                f"{ghost.rejection_reason or 'Không thể đánh thẳng.'} "
                "Đã thử tìm thêm phương án Bank 1 băng và A băng 1–4 băng nhưng chưa có đường nào hợp lệ mà không chạm bi cản."
            )
        return ShotAnalysisResult(
            ghost_ball=ghost,
            candidates=(),
            evaluated_candidate_count=evaluated_count,
            warnings=(reason or "Không tìm thấy cú đánh hợp lệ.",),
            assumptions_note=ASSUMPTIONS_NOTE_VI,
        )

    # Shortlist top candidates across overall, position, safety AND every distinct rail route
    by_overall = sorted(raw_valid, key=lambda c: c.preliminary_overall, reverse=True)[:4]
    by_position = sorted(raw_valid, key=lambda c: c.position_score, reverse=True)[:3]
    by_safety = sorted(raw_valid, key=lambda c: c.preliminary_safety, reverse=True)[:3]

    # Guarantee best representative from each distinct rail route enters the shortlist
    best_per_route: dict[tuple[str, ...], _RawCandidateEval] = {}
    for cand in sorted(raw_valid, key=lambda c: c.preliminary_overall, reverse=True):
        rk = (
            ("direct",)
            if cand.shot_type == "direct"
            else (
                cand.shot_type,
                *(f"{round(p.x / 180.0)},{round(p.y / 180.0)}" for p in cand.rail_contact_points),
            )
        )
        if rk not in best_per_route:
            best_per_route[rk] = cand

    shortlist_map: dict[tuple[ShotType, float, float, float, float], _RawCandidateEval] = {}
    for cand in (*best_per_route.values(), *by_overall, *by_position, *by_safety):
        key = (
            cand.shot_type,
            round(cand.aim_angle_rad, 3),
            cand.speed_mm_s,
            cand.spin.vertical,
            cand.spin.horizontal,
        )
        if key not in shortlist_map and len(shortlist_map) < 9:
            shortlist_map[key] = cand

    scored: list[ShotCandidateResult] = []
    for idx, cand in enumerate(shortlist_map.values()):
        robustness = _evaluate_robustness(
            table=table,
            balls=balls,
            cue_ball_id=cue_ball_id,
            target_ball_id=target_ball_id,
            target_pocket_id=target_pocket_id,
            aim_angle_rad=cand.aim_angle_rad,
            speed_mm_s=cand.speed_mm_s,
            spin=cand.spin,
            nominal_landing=cand.outcome.cue_landing_position,
            goal=goal,
            config=cfg,
            shot_type=cand.shot_type,
        )
        clearance_factor = min(1.0, cand.outcome.min_cue_pocket_clearance_mm / 140.0)
        safety_score = round(
            _clamp01(0.55 * robustness + 0.25 * (1.0 - cand.risk_score) + 0.20 * clearance_factor),
            4,
        )
        overall_score = round(
            _clamp01(
                score_weights.pocket * cand.pocket_score
                + score_weights.position * cand.position_score
                + score_weights.safety * safety_score
                - score_weights.risk * cand.risk_score
            ),
            4,
        )
        contact_h, contact_v = spin_to_cue_contact_point(cand.spin)
        difficulty = _derive_difficulty_label(
            cand.cut_angle_rad, robustness, cand.spin, cand.shot_type
        )
        warnings = _build_candidate_warnings(
            cand.cut_angle_rad, cand.spin, cand.outcome, robustness, cand.shot_type
        )
        confidence = round(_clamp01(0.55 * robustness + 0.45 * cand.pocket_score), 3)

        aim_dir = Vec2(math.cos(cand.aim_angle_rad), math.sin(cand.aim_angle_rad))
        tangent_seg = compute_tangent_line_segment(
            ghost_ball=cand.ghost_ball_position,
            aim_direction=aim_dir,
            object_direction=cand.object_direction,
        )
        thickness_label = classify_ball_thickness_vi(cand.cut_angle_rad)

        scored.append(
            ShotCandidateResult(
                id=f"shot_opt_{idx + 1}",
                category="overall",
                aim_angle_rad=round(cand.aim_angle_rad, 6),
                aim_angle_deg=round(math.degrees(cand.aim_angle_rad), 2),
                ghost_ball_position=Vec2(
                    round(cand.ghost_ball_position.x, 2),
                    round(cand.ghost_ball_position.y, 2),
                ),
                cue_contact_horizontal=contact_h,
                cue_contact_vertical=contact_v,
                initial_speed_mm_s=cand.speed_mm_s,
                speed_level=cand.speed_level,
                spin=cand.spin,
                cue_trajectory=cand.outcome.cue_trajectory,
                object_trajectory=cand.outcome.object_trajectory,
                landing_position=cand.outcome.cue_landing_position,
                pocket_success_score=cand.pocket_score,
                position_score=cand.position_score,
                safety_score=safety_score,
                risk_score=cand.risk_score,
                robustness_score=robustness,
                overall_score=overall_score,
                difficulty_label=difficulty,
                confidence=confidence,
                cushion_contacts=cand.outcome.cue_cushion_contacts,
                shot_type=cand.shot_type,
                rail_contact_points=cand.rail_contact_points,
                thickness_label=thickness_label,
                tangent_line=tangent_seg,
                warnings=warnings,
            )
        )

    scored_overall = sorted(
        scored,
        key=lambda c: (
            c.shot_type != "kick_contact",
            c.overall_score,
            c.position_score,
            c.robustness_score,
            -c.initial_speed_mm_s,
        ),
        reverse=True,
    )
    scored_position = sorted(
        scored,
        key=lambda c: (c.position_score, c.overall_score, c.robustness_score),
        reverse=True,
    )
    scored_safe = sorted(
        scored,
        key=lambda c: (c.safety_score, c.robustness_score, c.pocket_success_score),
        reverse=True,
    )

    max_opts = max(1, min(shot_constraints.max_options, 3))
    selected: list[ShotCandidateResult] = []
    used_routes: set[tuple[str, ...]] = set()

    def _clone_with_category(item: ShotCandidateResult, category: CandidateCategory) -> ShotCandidateResult:
        return ShotCandidateResult(
            id=f"shot_{category}_{len(selected) + 1}",
            category=category,
            aim_angle_rad=item.aim_angle_rad,
            aim_angle_deg=item.aim_angle_deg,
            ghost_ball_position=item.ghost_ball_position,
            cue_contact_horizontal=item.cue_contact_horizontal,
            cue_contact_vertical=item.cue_contact_vertical,
            initial_speed_mm_s=item.initial_speed_mm_s,
            speed_level=item.speed_level,
            spin=item.spin,
            cue_trajectory=item.cue_trajectory,
            object_trajectory=item.object_trajectory,
            landing_position=item.landing_position,
            pocket_success_score=item.pocket_success_score,
            position_score=item.position_score,
            safety_score=item.safety_score,
            risk_score=item.risk_score,
            robustness_score=item.robustness_score,
            overall_score=item.overall_score,
            difficulty_label=item.difficulty_label,
            confidence=item.confidence,
            cushion_contacts=item.cushion_contacts,
            shot_type=item.shot_type,
            rail_contact_points=item.rail_contact_points,
            thickness_label=item.thickness_label,
            tangent_line=item.tangent_line,
            warnings=item.warnings,
        )

    def pick_unique(pool: list[ShotCandidateResult], category: CandidateCategory) -> None:
        if len(selected) >= max_opts:
            return
        # Pass 1: Pick a candidate on a genuinely DIFFERENT rail route
        for item in pool:
            r_key = _route_key(item)
            if r_key in used_routes:
                continue
            if any(_is_visually_duplicate(item, existing) for existing in selected):
                continue
            used_routes.add(r_key)
            selected.append(_clone_with_category(item, category))
            return
        # Pass 2: ONLY for direct shots (position-play spin/speed choices).
        # For indirect rail shots, NEVER pad with duplicates — if only 1 or 2 routes exist, return 1 or 2!
        for item in pool:
            if item.shot_type != "direct":
                continue
            if any(_is_visually_duplicate(item, existing) for existing in selected):
                continue
            used_routes.add(_route_key(item))
            selected.append(_clone_with_category(item, category))
            return

    pick_unique(scored_overall, "overall")
    pick_unique(scored_position, "position")
    pick_unique(scored_safe, "safe")

    top_warnings: tuple[str, ...] = ()
    if not ghost.is_valid and selected:
        if all(c.shot_type == "kick_contact" for c in selected):
            top_warnings = (
                f"Bi cái bị chắn không thể đánh thẳng ({ghost.rejection_reason or 'bị snooker'}). "
                "Hệ thống đã tìm ra đường A băng 1–4 băng giải hình (chạm hợp lệ bi B đầu tiên mà không va chạm bi khác)!"
            ,)
        else:
            top_warnings = (
                f"Không thể đánh thẳng ({ghost.rejection_reason or 'góc quá mỏng/bị chắn'}). "
                "Hệ thống đã tự động giải đường đánh băng (Bank / Kick 1–4 băng) đưa bi B vào lỗ!"
            ,)

    return ShotAnalysisResult(
        ghost_ball=ghost,
        candidates=tuple(selected),
        evaluated_candidate_count=evaluated_count,
        warnings=top_warnings,
        assumptions_note=ASSUMPTIONS_NOTE_VI,
    )
