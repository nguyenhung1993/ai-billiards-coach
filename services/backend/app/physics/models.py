from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal


SpeedLevel = Literal["low", "medium", "high"]
DifficultyLabel = Literal["Dễ", "Trung bình", "Khó"]
CandidateCategory = Literal["overall", "position", "safe"]
ShotType = Literal["direct", "bank_1", "kick_1", "kick_2", "kick_3", "kick_4", "kick_contact"]
PocketKind = Literal["corner", "side"]
BallKind = Literal["cue", "solid", "stripe", "eight"]


class PhysicsValidationError(ValueError):
    """Raised when table, ball, or shot geometry violates physical validity."""

    def __init__(self, message: str, code: str = "INVALID_PHYSICS_GEOMETRY") -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class Vec2:
    """Immutable 2D vector in millimeters (mm) or mm/s. Origin top-left, X right, Y down."""

    x: float
    y: float


@dataclass(frozen=True)
class PhysicsPocket:
    id: str
    kind: PocketKind
    position: Vec2
    radius: float


@dataclass(frozen=True)
class PhysicsTable:
    id: str
    width: float  # mm
    height: float  # mm
    ball_radius: float  # mm
    pockets: tuple[PhysicsPocket, ...]


@dataclass(frozen=True)
class PhysicsBall:
    id: str
    kind: BallKind
    position: Vec2
    radius: float


@dataclass(frozen=True)
class PositionGoalSpec:
    center: Vec2
    radius: float


@dataclass(frozen=True)
class ShotConstraintsSpec:
    allow_cushion: bool = True
    allow_spin: bool = True
    allow_indirect_shots: bool = False
    max_indirect_rails: int = 4
    max_options: int = 3


@dataclass(frozen=True)
class SpinInput:
    """
    Normalized spin values in [-1.0, +1.0]:
    - vertical:   -1.0 = max backspin (draw), 0.0 = stun/center, +1.0 = max topspin (follow)
    - horizontal: -1.0 = max left English,    0.0 = center,      +1.0 = max right English
    """

    horizontal: float = 0.0
    vertical: float = 0.0


@dataclass(frozen=True)
class SimulationConfig:
    """
    Deterministic simulation parameters in mm and seconds.
    """

    dt: float = 0.0025  # 2.5 ms fixed step (400 Hz)
    max_duration_s: float = 9.0
    ball_restitution: float = 0.93
    cushion_restitution: float = 0.78
    rolling_deceleration_mm_s2: float = 420.0  # ~0.043g on standard worsted Pool cloth
    stop_speed_mm_s: float = 12.0
    trajectory_sample_stride: int = 4  # record point every 10 ms + key events
    spin_follow_strength: float = 0.52  # longitudinal post-impact spin transfer factor
    spin_decay_per_mm: float = 0.00028  # vertical spin decay while traveling before impact
    spin_post_impact_duration_s: float = 0.35
    english_cushion_deflection: float = 0.34  # calibrated worsted-cloth cushion spin throw (~16-20 deg max)


@dataclass(frozen=True)
class ScoringWeights:
    """Configurable Position-Play ranking weights matching Section 6.6."""

    pocket: float = 0.40
    position: float = 0.30
    safety: float = 0.20
    risk: float = 0.10


@dataclass(frozen=True)
class GhostBallGeometry:
    ghost_ball_position: Vec2
    aim_direction: Vec2
    aim_angle_rad: float
    object_direction: Vec2
    cut_angle_rad: float
    cue_to_ghost_distance_mm: float
    target_to_pocket_distance_mm: float
    is_valid: bool
    is_cue_path_blocked: bool
    is_object_path_blocked: bool
    blocking_ball_ids: tuple[str, ...] = ()
    rejection_reason: str | None = None


@dataclass(frozen=True)
class SimulationOutcome:
    cue_trajectory: tuple[Vec2, ...]
    object_trajectory: tuple[Vec2, ...]
    final_ball_positions: dict[str, Vec2]
    pocketed_ball_ids: tuple[str, ...]
    pocketed_events: tuple[tuple[str, str], ...]  # (ball_id, pocket_id)
    target_pocketed_in_goal: bool
    cue_scratched: bool
    first_ball_hit_by_cue: str | None
    target_ball_hit: bool
    cue_cushion_contacts: int
    object_cushion_contacts: int
    unintended_ball_collisions: int
    min_cue_pocket_clearance_mm: float
    cue_landing_position: Vec2
    duration_s: float
    timed_out: bool
    cue_cushion_points: tuple[Vec2, ...] = ()


@dataclass(frozen=True)
class ShotCandidateResult:
    id: str
    category: CandidateCategory
    aim_angle_rad: float
    aim_angle_deg: float
    ghost_ball_position: Vec2
    cue_contact_horizontal: float
    cue_contact_vertical: float
    initial_speed_mm_s: float
    speed_level: SpeedLevel
    spin: SpinInput
    cue_trajectory: tuple[Vec2, ...]
    object_trajectory: tuple[Vec2, ...]
    landing_position: Vec2
    pocket_success_score: float
    position_score: float
    safety_score: float
    risk_score: float
    robustness_score: float
    overall_score: float
    difficulty_label: DifficultyLabel
    confidence: float
    cushion_contacts: int
    shot_type: ShotType = "direct"
    rail_contact_points: tuple[Vec2, ...] = ()
    thickness_label: str = "1/1 bi (đánh đầy)"
    tangent_line: tuple[Vec2, ...] = ()
    warnings: tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class ShotAnalysisResult:
    ghost_ball: GhostBallGeometry
    candidates: tuple[ShotCandidateResult, ...]
    evaluated_candidate_count: int
    warnings: tuple[str, ...]
    assumptions_note: str
