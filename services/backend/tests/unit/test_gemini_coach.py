from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.coaching.gemini_coach import ask_billiards_coach
from app.core.config import settings
from app.schemas.common import Point2D
from app.schemas.shot import (
    CoachChatMessageSchema,
    CueContactPointSchema,
    GhostBallSummarySchema,
    ShotAnalysisResponseSchema,
    ShotCandidateSchema,
    SimulationMetadataSchema,
    SpinVectorSchema,
    VisionConfidenceSummarySchema,
)


def _sample_analysis() -> ShotAnalysisResponseSchema:
    return ShotAnalysisResponseSchema(
        analysisId="shot_test_123",
        sessionId=None,
        status="completed",
        createdAt="2026-12-09T00:00:00Z",
        targetPocketId="top-right",
        positionGoal=None,
        geometryDerived=GhostBallSummarySchema(
            ghostBallPosition=Point2D(x=1800.0, y=350.0),
            aimAngleRad=-0.25,
            aimAngleDegrees=-14.3,
            cutAngleDegrees=22.0,
            cueToGhostDistanceMm=1100.0,
            targetToPocketDistanceMm=750.0,
            isValid=True,
            isCuePathBlocked=False,
            isObjectPathBlocked=False,
            blockingBallIds=[],
            rejectionReason=None,
        ),
        candidates=[
            ShotCandidateSchema(
                id="shot_overall_1",
                category="overall",
                categoryTitle="Tối ưu tổng thể",
                aimAngle=-0.25,
                aimAngleDegrees=-14.3,
                ghostBallPosition=Point2D(x=1800.0, y=350.0),
                cueContactPoint=CueContactPointSchema(horizontal=0.42, vertical=0.0),
                speedLevel="high",
                speedLabel="Mạnh (dứt khoát)",
                spin=SpinVectorSchema(horizontal=0.65, vertical=0.0),
                spinLabel="Đánh tâm (chết bi / stun) + ép phải (Right English)",
                cueTrajectory=[Point2D(x=635.0, y=85.0), Point2D(x=1800.0, y=350.0)],
                objectTrajectory=[Point2D(x=1850.0, y=320.0), Point2D(x=2540.0, y=0.0)],
                landingPosition=Point2D(x=1270.0, y=635.0),
                pocketSuccessScore=0.62,
                positionScore=0.71,
                safetyScore=0.58,
                riskScore=0.22,
                robustnessScore=0.64,
                overallScore=0.65,
                difficultyLabel="Khó",
                confidence=0.63,
                cushionContacts=2,
                shotType="kick_2",
                shotTypeLabel="A băng 2 băng (2-Rail Kick)",
                railContactPoints=[Point2D(x=29.0, y=587.0), Point2D(x=674.0, y=1241.0)],
                thicknessLabel="3/4 bi (đánh dày)",
                tangentLine=[],
                explanation="Đánh A băng 2 băng qua Băng ngắn trái nút 1.8 → Băng dài dưới nút 2.1.",
                warnings=["Có dùng ép ngang (English)."],
            )
        ],
        warnings=[],
        metadata=SimulationMetadataSchema(
            dtSeconds=0.0025,
            evaluatedCandidateCount=42,
            probabilityCalibrationStatus="not_calibrated",
            probabilityCalibrationNote="Chưa hiệu chuẩn thực nghiệm.",
            visionConfidence=VisionConfidenceSummarySchema(
                hasVisionDetections=False,
                manuallyAdjustedCount=0,
            ),
            assumptionsNote="Mô phỏng vật lý 2D tất định.",
        ),
    )


def test_coach_chat_falls_back_cleanly_without_gemini_key(monkeypatch) -> None:
    monkeypatch.setattr(settings, "gemini_api_key", "")
    resp = ask_billiards_coach(
        analysis=_sample_analysis(),
        question="Nên đánh lực và phê thế nào để đỡ lỗi?",
        selected_candidate_index=0,
    )
    assert resp.source == "physics-fallback"
    assert resp.model is None
    assert "PA 1" in resp.answer
    assert "squirt" in resp.answer.lower() or "ép" in resp.answer.lower()


def test_coach_chat_uses_gemini_interactions_api_when_key_configured(monkeypatch) -> None:
    monkeypatch.setattr(settings, "gemini_api_key", "test-fake-key-123")
    monkeypatch.setattr(settings, "gemini_model", "gemini-4-hydrogen")

    fake_interaction = SimpleNamespace(
        output_text="Với PA 1, bạn nên đặt đầu cơ lệch phải 0.42 và trừ hao nhẹ độ lệch đầu cơ."
    )
    fake_client = MagicMock()
    fake_client.interactions.create.return_value = fake_interaction

    with patch("google.genai.Client", return_value=fake_client) as mock_cls:
        resp = ask_billiards_coach(
            analysis=_sample_analysis(),
            question="Tại sao nên chọn phương án này?",
            selected_candidate_index=0,
            history=[CoachChatMessageSchema(role="user", content="Xin chào HLV")],
        )

    mock_cls.assert_called_once_with(api_key="test-fake-key-123")
    call_kwargs = fake_client.interactions.create.call_args.kwargs
    assert call_kwargs["model"] == "gemini-4-hydrogen"
    assert call_kwargs["store"] is False
    assert "system_instruction" in call_kwargs
    assert resp.source == "gemini"
    assert resp.model == "gemini-4-hydrogen"
    assert "PA 1" in resp.answer
