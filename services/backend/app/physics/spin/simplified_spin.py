from __future__ import annotations

from dataclasses import dataclass
import math

from app.physics.geometry.vector import vec_add, vec_scale
from app.physics.models import SimulationConfig, SpinInput, Vec2


@dataclass
class PostImpactSpinState:
    """
    Simplified longitudinal post-impact spin state for the cue ball.

    Approximation model (documented limitations):
    - Models follow (topspin > 0) and draw (backspin < 0) as a decaying longitudinal
      cloth-friction acceleration along the cue ball's pre-impact approach vector after
      the first ball-ball collision.
    - Models horizontal English as a bounded tangential deflection during cushion rebounds.
    - Does NOT model full 3D angular momentum tensors, masse/curve shots, cue-tip squirt
      deflection, or collision-induced ball-to-ball spin throw (CIT).
    """

    active: bool = False
    approach_dir: Vec2 = Vec2(1.0, 0.0)
    remaining_delta_v: float = 0.0  # signed mm/s (+ forward follow, - backward draw)
    remaining_time_s: float = 0.0
    total_duration_s: float = 0.35


def normalize_spin_input(spin: SpinInput) -> SpinInput:
    """Clamp spin coordinates strictly to the documented [-1.0, +1.0] range."""
    h = max(-1.0, min(1.0, float(spin.horizontal)))
    v = max(-1.0, min(1.0, float(spin.vertical)))
    return SpinInput(horizontal=h, vertical=v)


def compute_effective_vertical_spin_at_impact(
    initial_vertical_spin: float,
    travel_distance_mm: float,
    decay_per_mm: float,
) -> float:
    """
    Backspin decays slightly toward natural forward roll over distance due to cloth sliding friction.
    Topspin retains most of its forward roll energy.
    """
    decay = math.exp(-max(travel_distance_mm, 0.0) * max(decay_per_mm, 0.0))
    if initial_vertical_spin < 0.0:
        # Draw loses energy faster over long shots than follow
        return initial_vertical_spin * (decay**1.35)
    return initial_vertical_spin * (0.35 + 0.65 * decay)


def activate_post_impact_spin(
    vertical_spin_input: float,
    approach_dir: Vec2,
    cue_speed_before_impact: float,
    travel_distance_mm: float,
    config: SimulationConfig,
) -> PostImpactSpinState:
    """
    Create post-collision longitudinal spin state when the cue ball strikes the first object ball.
    """
    if abs(vertical_spin_input) < 1e-4 or cue_speed_before_impact < 50.0:
        return PostImpactSpinState(active=False)

    effective_spin = compute_effective_vertical_spin_at_impact(
        initial_vertical_spin=vertical_spin_input,
        travel_distance_mm=travel_distance_mm,
        decay_per_mm=config.spin_decay_per_mm,
    )

    # Total bounded longitudinal delta-v produced by cloth friction converting spin -> translation
    # Strictly less than incoming cue speed so energy stays physically plausible.
    total_delta_v = effective_spin * cue_speed_before_impact * config.spin_follow_strength
    max_delta_v = cue_speed_before_impact * 0.72
    total_delta_v = max(-max_delta_v, min(max_delta_v, total_delta_v))

    duration = max(config.spin_post_impact_duration_s, 0.05)
    return PostImpactSpinState(
        active=True,
        approach_dir=approach_dir,
        remaining_delta_v=total_delta_v,
        remaining_time_s=duration,
        total_duration_s=duration,
    )


def apply_post_impact_spin_step(
    velocity: Vec2,
    spin_state: PostImpactSpinState,
    dt: float,
) -> Vec2:
    """Apply one deterministic sub-step of longitudinal follow/draw cloth acceleration."""
    if not spin_state.active or spin_state.remaining_time_s <= 1e-9:
        spin_state.active = False
        return velocity

    step_dt = min(dt, spin_state.remaining_time_s)
    # Exponentially front-loaded decay (strongest grab right after collision)
    fraction = min(1.0, (step_dt / max(spin_state.remaining_time_s, 1e-6)) * 1.45)
    dv = spin_state.remaining_delta_v * fraction

    spin_state.remaining_delta_v -= dv
    spin_state.remaining_time_s -= step_dt
    if spin_state.remaining_time_s <= 1e-6 or abs(spin_state.remaining_delta_v) < 1.0:
        spin_state.active = False

    return vec_add(velocity, vec_scale(spin_state.approach_dir, dv))


def spin_to_cue_contact_point(spin: SpinInput) -> tuple[float, float]:
    """
    Map normalized spin [-1, 1] to safe normalized cue-tip contact offset inside the
    miscue-safe circle (max radius 0.65 of ball radius).
    """
    clamped = normalize_spin_input(spin)
    max_tip_offset = 0.65
    hx = clamped.horizontal * max_tip_offset
    vy = clamped.vertical * max_tip_offset
    mag = math.hypot(hx, vy)
    if mag > max_tip_offset and mag > 1e-9:
        scale = max_tip_offset / mag
        hx *= scale
        vy *= scale
    return round(hx, 3), round(vy, 3)
