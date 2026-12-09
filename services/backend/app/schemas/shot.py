from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import BallType, Point2D, TableSchema


SpeedLevel = Literal["low", "medium", "high"]
DifficultyLabel = Literal["Dễ", "Trung bình", "Khó"]
CandidateCategory = Literal["overall", "position", "safe"]
ShotType = Literal["direct", "bank_1", "kick_1", "kick_2", "kick_3", "kick_4", "kick_contact"]
AnalysisStatus = Literal["completed", "no_valid_shot"]


class BallInputSchema(BaseModel):
    id: str = Field(min_length=1)
    type: BallType
    label: str | None = None
    position: Point2D
    radius: float = Field(gt=0)
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    manually_adjusted: bool | None = Field(default=False, alias="manuallyAdjusted")

    model_config = {"populate_by_name": True}


class PositionGoalSchema(BaseModel):
    center: Point2D
    radius: float = Field(gt=0)


class ShotConstraintsSchema(BaseModel):
    allow_cushion: bool = Field(default=True, alias="allowCushion")
    allow_spin: bool = Field(default=True, alias="allowSpin")
    allow_indirect_shots: bool = Field(default=False, alias="allowIndirectShots")
    max_indirect_rails: int = Field(default=4, ge=1, le=4, alias="maxIndirectRails")
    max_options: int = Field(default=3, ge=1, le=3, alias="maxOptions")

    model_config = {"populate_by_name": True}


class ScoringWeightsSchema(BaseModel):
    pocket: float = Field(default=0.40, ge=0.0, le=1.0)
    position: float = Field(default=0.30, ge=0.0, le=1.0)
    safety: float = Field(default=0.20, ge=0.0, le=1.0)
    risk: float = Field(default=0.10, ge=0.0, le=1.0)


class TablePhysicsProfileSchema(BaseModel):
    preset_key: str = Field(default="standard", alias="presetKey")
    rolling_deceleration_mm_s2: float = Field(
        default=420.0, ge=220.0, le=780.0, alias="rollingDecelerationMmS2"
    )
    cushion_restitution: float = Field(
        default=0.78, ge=0.60, le=0.92, alias="cushionRestitution"
    )

    model_config = {"populate_by_name": True}


class ShotAnalysisRequestSchema(BaseModel):
    session_id: str | None = Field(default=None, alias="sessionId")
    table: TableSchema
    balls: list[BallInputSchema] = Field(min_length=2)
    cue_ball_id: str = Field(min_length=1, alias="cueBallId")
    target_ball_id: str = Field(min_length=1, alias="targetBallId")
    target_pocket_id: str = Field(min_length=1, alias="targetPocketId")
    position_goal: PositionGoalSchema | None = Field(default=None, alias="positionGoal")
    constraints: ShotConstraintsSchema = Field(default_factory=ShotConstraintsSchema)
    weights: ScoringWeightsSchema | None = None
    table_profile: TablePhysicsProfileSchema | None = Field(default=None, alias="tableProfile")

    model_config = {"populate_by_name": True}


class CueContactPointSchema(BaseModel):
    horizontal: float = Field(ge=-1.0, le=1.0)
    vertical: float = Field(ge=-1.0, le=1.0)


class SpinVectorSchema(BaseModel):
    horizontal: float = Field(ge=-1.0, le=1.0)
    vertical: float = Field(ge=-1.0, le=1.0)


class ShotCandidateSchema(BaseModel):
    id: str
    category: CandidateCategory
    category_title: str = Field(alias="categoryTitle")
    aim_angle: float = Field(alias="aimAngle")  # radians (internal convention)
    aim_angle_degrees: float = Field(alias="aimAngleDegrees")  # presentation only
    ghost_ball_position: Point2D = Field(alias="ghostBallPosition")
    cue_contact_point: CueContactPointSchema = Field(alias="cueContactPoint")
    speed_level: SpeedLevel = Field(alias="speedLevel")
    speed_label: str = Field(alias="speedLabel")
    spin: SpinVectorSchema
    spin_label: str = Field(alias="spinLabel")
    cue_trajectory: list[Point2D] = Field(alias="cueTrajectory")
    object_trajectory: list[Point2D] = Field(alias="objectTrajectory")
    landing_position: Point2D = Field(alias="landingPosition")
    pocket_success_score: float = Field(ge=0.0, le=1.0, alias="pocketSuccessScore")
    position_score: float = Field(ge=0.0, le=1.0, alias="positionScore")
    safety_score: float = Field(ge=0.0, le=1.0, alias="safetyScore")
    risk_score: float = Field(ge=0.0, le=1.0, alias="riskScore")
    robustness_score: float = Field(ge=0.0, le=1.0, alias="robustnessScore")
    overall_score: float = Field(ge=0.0, le=1.0, alias="overallScore")
    difficulty_label: DifficultyLabel = Field(alias="difficultyLabel")
    confidence: float = Field(ge=0.0, le=1.0)
    cushion_contacts: int = Field(ge=0, alias="cushionContacts")
    shot_type: ShotType = Field(default="direct", alias="shotType")
    shot_type_label: str = Field(default="Đánh thẳng (Direct)", alias="shotTypeLabel")
    rail_contact_points: list[Point2D] = Field(default_factory=list, alias="railContactPoints")
    thickness_label: str = Field(default="1/1 bi (đánh đầy)", alias="thicknessLabel")
    tangent_line: list[Point2D] = Field(default_factory=list, alias="tangentLine")
    explanation: str
    warnings: list[str]

    model_config = {"populate_by_name": True}


class GhostBallSummarySchema(BaseModel):
    ghost_ball_position: Point2D = Field(alias="ghostBallPosition")
    aim_angle_rad: float = Field(alias="aimAngleRad")
    aim_angle_degrees: float = Field(alias="aimAngleDegrees")
    cut_angle_degrees: float = Field(alias="cutAngleDegrees")
    cue_to_ghost_distance_mm: float = Field(alias="cueToGhostDistanceMm")
    target_to_pocket_distance_mm: float = Field(alias="targetToPocketDistanceMm")
    is_valid: bool = Field(alias="isValid")
    is_cue_path_blocked: bool = Field(alias="isCuePathBlocked")
    is_object_path_blocked: bool = Field(alias="isObjectPathBlocked")
    blocking_ball_ids: list[str] = Field(alias="blockingBallIds")
    rejection_reason: str | None = Field(default=None, alias="rejectionReason")

    model_config = {"populate_by_name": True}


class VisionConfidenceSummarySchema(BaseModel):
    has_vision_detections: bool = Field(alias="hasVisionDetections")
    min_ball_confidence: float | None = Field(default=None, alias="minBallConfidence")
    mean_ball_confidence: float | None = Field(default=None, alias="meanBallConfidence")
    manually_adjusted_count: int = Field(ge=0, alias="manuallyAdjustedCount")

    model_config = {"populate_by_name": True}


class SimulationMetadataSchema(BaseModel):
    geometry_source: str = Field(default="exact_2d_ghost_ball", alias="geometrySource")
    physics_model: str = Field(default="deterministic_2d_fixed_step", alias="physicsModel")
    dt_seconds: float = Field(alias="dtSeconds")
    evaluated_candidate_count: int = Field(ge=0, alias="evaluatedCandidateCount")
    probability_calibration_status: Literal["not_calibrated"] = Field(
        default="not_calibrated",
        alias="probabilityCalibrationStatus",
    )
    probability_calibration_note: str = Field(alias="probabilityCalibrationNote")
    vision_confidence: VisionConfidenceSummarySchema = Field(alias="visionConfidence")
    assumptions_note: str = Field(alias="assumptionsNote")

    model_config = {"populate_by_name": True}


class ShotAnalysisResponseSchema(BaseModel):
    analysis_id: str = Field(alias="analysisId")
    session_id: str | None = Field(default=None, alias="sessionId")
    status: AnalysisStatus
    created_at: datetime = Field(alias="createdAt")
    target_pocket_id: str = Field(alias="targetPocketId")
    position_goal: PositionGoalSchema | None = Field(default=None, alias="positionGoal")
    geometry_derived: GhostBallSummarySchema = Field(alias="geometryDerived")
    candidates: list[ShotCandidateSchema]
    warnings: list[str]
    metadata: SimulationMetadataSchema

    model_config = {"populate_by_name": True}


class CoachChatMessageSchema(BaseModel):
    role: Literal["user", "coach"]
    content: str = Field(min_length=1, max_length=1000)


class CoachChatRequestSchema(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    selected_candidate_index: int = Field(default=0, ge=0, le=5, alias="selectedCandidateIndex")
    history: list[CoachChatMessageSchema] = Field(default_factory=list, max_length=8)
    analysis: ShotAnalysisResponseSchema | None = None

    model_config = {"populate_by_name": True}


class CoachChatResponseSchema(BaseModel):
    answer: str
    source: Literal["gemini", "physics-fallback"]
    model: str | None = None
    note: str | None = None

    model_config = {"populate_by_name": True}
