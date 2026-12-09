from __future__ import annotations

from datetime import datetime, timezone
import math
import uuid

from app.coaching.explainer import (
    CATEGORY_TITLES_VI,
    SHOT_TYPE_LABELS_VI,
    SPEED_LABELS_VI,
    build_vietnamese_coaching_explanation,
    describe_spin_vi,
)
from app.models.db_models import ShotAnalysisORM
from app.physics.models import (
    PhysicsBall,
    PhysicsPocket,
    PhysicsTable,
    PositionGoalSpec,
    ScoringWeights,
    ShotConstraintsSpec,
    SimulationConfig,
    Vec2,
)
from app.physics.optimization.position_play import analyze_shot_position_play
from app.repositories.session_repository import SessionRepository
from app.repositories.shot_repository import ShotRepository
from app.schemas.common import Point2D
from app.schemas.shot import (
    CueContactPointSchema,
    GhostBallSummarySchema,
    PositionGoalSchema,
    ShotAnalysisRequestSchema,
    ShotAnalysisResponseSchema,
    ShotCandidateSchema,
    SimulationMetadataSchema,
    SpinVectorSchema,
    VisionConfidenceSummarySchema,
)


class ShotNotFoundError(LookupError):
    """Raised when a requested shot analysis ID does not exist."""


class SessionReferenceNotFoundError(LookupError):
    """Raised when sessionId referenced in shot analysis does not exist."""


class ShotService:
    def __init__(
        self,
        shot_repo: ShotRepository,
        session_repo: SessionRepository,
    ) -> None:
        self._shot_repo = shot_repo
        self._session_repo = session_repo

    def analyze_and_persist(
        self,
        request: ShotAnalysisRequestSchema,
    ) -> ShotAnalysisResponseSchema:
        linked_session = None
        if request.session_id is not None:
            linked_session = self._session_repo.get_by_id(request.session_id)
            if linked_session is None:
                raise SessionReferenceNotFoundError(
                    f"Không tìm thấy phiên phân tích '{request.session_id}'."
                )

        physics_table = PhysicsTable(
            id=request.table.id,
            width=request.table.width,
            height=request.table.height,
            ball_radius=request.table.ball_radius,
            pockets=tuple(
                PhysicsPocket(
                    id=p.id,
                    kind=p.type,
                    position=Vec2(p.position.x, p.position.y),
                    radius=p.radius,
                )
                for p in request.table.pockets
            ),
        )

        physics_balls = [
            PhysicsBall(
                id=b.id,
                kind=b.type,
                position=Vec2(b.position.x, b.position.y),
                radius=b.radius,
            )
            for b in request.balls
        ]

        goal_spec = (
            PositionGoalSpec(
                center=Vec2(request.position_goal.center.x, request.position_goal.center.y),
                radius=request.position_goal.radius,
            )
            if request.position_goal is not None
            else None
        )

        constraints_spec = ShotConstraintsSpec(
            allow_cushion=request.constraints.allow_cushion,
            allow_spin=request.constraints.allow_spin,
            allow_indirect_shots=request.constraints.allow_indirect_shots,
            max_indirect_rails=request.constraints.max_indirect_rails,
            max_options=request.constraints.max_options,
        )

        weights_spec = (
            ScoringWeights(
                pocket=request.weights.pocket,
                position=request.weights.position,
                safety=request.weights.safety,
                risk=request.weights.risk,
            )
            if request.weights is not None
            else ScoringWeights()
        )

        sim_config = (
            SimulationConfig(
                rolling_deceleration_mm_s2=request.table_profile.rolling_deceleration_mm_s2,
                cushion_restitution=request.table_profile.cushion_restitution,
            )
            if request.table_profile is not None
            else SimulationConfig()
        )
        analysis = analyze_shot_position_play(
            table=physics_table,
            balls=physics_balls,
            cue_ball_id=request.cue_ball_id,
            target_ball_id=request.target_ball_id,
            target_pocket_id=request.target_pocket_id,
            position_goal=goal_spec,
            constraints=constraints_spec,
            weights=weights_spec,
            config=sim_config,
        )

        ghost = analysis.ghost_ball
        ghost_summary = GhostBallSummarySchema(
            ghostBallPosition=Point2D(
                x=round(ghost.ghost_ball_position.x, 2),
                y=round(ghost.ghost_ball_position.y, 2),
            ),
            aimAngleRad=round(ghost.aim_angle_rad, 6),
            aimAngleDegrees=round(math.degrees(ghost.aim_angle_rad), 2),
            cutAngleDegrees=round(math.degrees(ghost.cut_angle_rad), 2),
            cueToGhostDistanceMm=round(ghost.cue_to_ghost_distance_mm, 1),
            targetToPocketDistanceMm=round(ghost.target_to_pocket_distance_mm, 1),
            isValid=ghost.is_valid,
            isCuePathBlocked=ghost.is_cue_path_blocked,
            isObjectPathBlocked=ghost.is_object_path_blocked,
            blockingBallIds=list(ghost.blocking_ball_ids),
            rejectionReason=ghost.rejection_reason,
        )

        candidate_schemas: list[ShotCandidateSchema] = []
        for cand in analysis.candidates:
            explanation = build_vietnamese_coaching_explanation(
                cand,
                ghost,
                goal_spec,
                table_width=physics_table.width,
                table_height=physics_table.height,
            )
            candidate_schemas.append(
                ShotCandidateSchema(
                    id=cand.id,
                    category=cand.category,
                    categoryTitle=CATEGORY_TITLES_VI[cand.category],
                    aimAngle=cand.aim_angle_rad,
                    aimAngleDegrees=cand.aim_angle_deg,
                    ghostBallPosition=Point2D(
                        x=cand.ghost_ball_position.x,
                        y=cand.ghost_ball_position.y,
                    ),
                    cueContactPoint=CueContactPointSchema(
                        horizontal=cand.cue_contact_horizontal,
                        vertical=cand.cue_contact_vertical,
                    ),
                    speedLevel=cand.speed_level,
                    speedLabel=SPEED_LABELS_VI[cand.speed_level],
                    spin=SpinVectorSchema(
                        horizontal=cand.spin.horizontal,
                        vertical=cand.spin.vertical,
                    ),
                    spinLabel=describe_spin_vi(cand.spin),
                    cueTrajectory=[Point2D(x=p.x, y=p.y) for p in cand.cue_trajectory],
                    objectTrajectory=[Point2D(x=p.x, y=p.y) for p in cand.object_trajectory],
                    landingPosition=Point2D(
                        x=cand.landing_position.x,
                        y=cand.landing_position.y,
                    ),
                    pocketSuccessScore=cand.pocket_success_score,
                    positionScore=cand.position_score,
                    safetyScore=cand.safety_score,
                    riskScore=cand.risk_score,
                    robustnessScore=cand.robustness_score,
                    overallScore=cand.overall_score,
                    difficultyLabel=cand.difficulty_label,
                    confidence=cand.confidence,
                    cushionContacts=cand.cushion_contacts,
                    shotType=cand.shot_type,
                    shotTypeLabel=SHOT_TYPE_LABELS_VI[cand.shot_type],
                    railContactPoints=[Point2D(x=p.x, y=p.y) for p in cand.rail_contact_points],
                    thicknessLabel=cand.thickness_label,
                    tangentLine=[Point2D(x=p.x, y=p.y) for p in cand.tangent_line],
                    explanation=explanation,
                    warnings=list(cand.warnings),
                )
            )

        vision_confs = [b.confidence for b in request.balls if b.confidence is not None]
        manual_count = sum(1 for b in request.balls if b.manually_adjusted)
        vision_summary = VisionConfidenceSummarySchema(
            hasVisionDetections=len(vision_confs) > 0,
            minBallConfidence=round(min(vision_confs), 3) if vision_confs else None,
            meanBallConfidence=(
                round(sum(vision_confs) / len(vision_confs), 3) if vision_confs else None
            ),
            manuallyAdjustedCount=manual_count,
        )

        metadata = SimulationMetadataSchema(
            dtSeconds=sim_config.dt,
            evaluatedCandidateCount=analysis.evaluated_candidate_count,
            probabilityCalibrationStatus="not_calibrated",
            probabilityCalibrationNote=(
                "Chưa thực hiện hiệu chuẩn xác suất thực nghiệm. Nhãn 'Dễ / Trung bình / Khó' và các điểm "
                "đánh giá hoàn toàn là ước lượng từ mô phỏng vật lý tất định."
            ),
            visionConfidence=vision_summary,
            assumptionsNote=analysis.assumptions_note,
        )

        analysis_id = f"shot_{uuid.uuid4().hex[:12]}"
        status_val = "completed" if len(candidate_schemas) > 0 else "no_valid_shot"
        now = datetime.now(timezone.utc)

        response = ShotAnalysisResponseSchema(
            analysisId=analysis_id,
            sessionId=request.session_id,
            status=status_val,
            createdAt=now,
            targetPocketId=request.target_pocket_id,
            positionGoal=request.position_goal,
            geometryDerived=ghost_summary,
            candidates=candidate_schemas,
            warnings=list(analysis.warnings),
            metadata=metadata,
        )

        orm_obj = ShotAnalysisORM(
            id=analysis_id,
            session_id=request.session_id,
            status=status_val,
            request_json=request.model_dump(by_alias=True, mode="json"),
            ghost_ball_json=ghost_summary.model_dump(by_alias=True, mode="json"),
            candidates_json=[c.model_dump(by_alias=True, mode="json") for c in candidate_schemas],
            metadata_json=metadata.model_dump(by_alias=True, mode="json"),
            warnings_json=list(analysis.warnings),
            created_at=now,
        )
        self._shot_repo.create(orm_obj)

        if linked_session is not None:
            self._session_repo.update(
                linked_session,
                {
                    "status": "analyzed",
                    "table_json": request.table.model_dump(by_alias=True, mode="json"),
                    "balls_json": [b.model_dump(by_alias=True, mode="json") for b in request.balls],
                },
            )

        return response

    def get_by_id(self, shot_id: str) -> ShotAnalysisResponseSchema:
        record = self._shot_repo.get_by_id(shot_id)
        if record is None:
            raise ShotNotFoundError(f"Không tìm thấy kết quả phân tích cú đánh '{shot_id}'.")

        req_data = record.request_json or {}
        raw_goal = req_data.get("positionGoal")
        goal_schema = PositionGoalSchema.model_validate(raw_goal) if raw_goal else None

        return ShotAnalysisResponseSchema(
            analysisId=record.id,
            sessionId=record.session_id,
            status="completed" if record.status == "completed" else "no_valid_shot",
            createdAt=record.created_at,
            targetPocketId=str(req_data.get("targetPocketId", "")),
            positionGoal=goal_schema,
            geometryDerived=GhostBallSummarySchema.model_validate(record.ghost_ball_json),
            candidates=[
                ShotCandidateSchema.model_validate(item) for item in (record.candidates_json or [])
            ],
            warnings=list(record.warnings_json or []),
            metadata=SimulationMetadataSchema.model_validate(record.metadata_json),
        )
