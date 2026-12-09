from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import numpy as np

from app.schemas.shot import TablePhysicsProfileSchema
from app.vision.calibration.perspective import Point2DData
from app.vision.detection.gemini_ball_detector import (
    _extract_json_payload,
    detect_balls_with_gemini_vision,
)


def test_table_physics_profile_schema_validation_bounds() -> None:
    prof = TablePhysicsProfileSchema(
        presetKey="club_slow",
        rollingDecelerationMmS2=560.0,
        cushionRestitution=0.71,
    )
    assert prof.rolling_deceleration_mm_s2 == 560.0
    assert prof.cushion_restitution == 0.71


def test_extract_json_payload_handles_markdown_fences() -> None:
    raw = '```json\n{"balls": [{"type": "cue", "label": "A", "u": 0.2, "v": 0.5, "confidence": 0.92}]}\n```'
    parsed = _extract_json_payload(raw)
    assert parsed is not None
    assert len(parsed["balls"]) == 1
    assert parsed["balls"][0]["label"] == "A"


def test_detect_balls_with_gemini_vision_returns_none_without_api_key() -> None:
    img = np.zeros((400, 800, 3), dtype=np.uint8)
    corners = [
        Point2DData(10, 10),
        Point2DData(790, 10),
        Point2DData(790, 390),
        Point2DData(10, 390),
    ]
    with patch(
        "app.vision.detection.gemini_ball_detector.settings",
        SimpleNamespace(gemini_api_key="", gemini_model="gemini-4-hydrogen"),
    ):
        res = detect_balls_with_gemini_vision(
            image_bgr=img,
            corners=corners,
            table_width_mm=2540.0,
            table_height_mm=1270.0,
            ball_radius_mm=28.575,
        )
    assert res is None


def test_detect_balls_with_gemini_vision_parses_multimodal_json_and_deduplicates() -> None:
    img = np.full((400, 800, 3), (30, 110, 40), dtype=np.uint8)
    corners = [
        Point2DData(10, 10),
        Point2DData(790, 10),
        Point2DData(790, 390),
        Point2DData(10, 390),
    ]
    fake_output = """{
      "balls": [
        {"type": "cue", "label": "A", "u": 0.25, "v": 0.50, "confidence": 0.95},
        {"type": "cue", "label": "A", "u": 0.251, "v": 0.501, "confidence": 0.70},
        {"type": "eight", "label": "8", "u": 0.75, "v": 0.30, "confidence": 0.91},
        {"type": "stripe", "label": "11", "u": 0.60, "v": 0.80, "confidence": 0.84}
      ]
    }"""
    fake_interaction = SimpleNamespace(output_text=fake_output)
    fake_client = MagicMock()
    fake_client.interactions.create.return_value = fake_interaction

    with (
        patch(
            "app.vision.detection.gemini_ball_detector.settings",
            SimpleNamespace(gemini_api_key="test-key", gemini_model="gemini-4-hydrogen"),
        ),
        patch("google.genai.Client", return_value=fake_client),
    ):
        out = detect_balls_with_gemini_vision(
            image_bgr=img,
            corners=corners,
            table_width_mm=2540.0,
            table_height_mm=1270.0,
            ball_radius_mm=28.575,
        )

    assert out is not None
    result, labels, method = out
    assert method == "gemini-vision:gemini-4-hydrogen"
    assert len(result.balls) == 3
    assert result.filtered_duplicate_count == 1
    assert any(b.ball_type == "cue" and labels[b.ball_id] == "A" for b in result.balls)
    assert any(b.ball_type == "eight" and labels[b.ball_id] == "8" for b in result.balls)
    assert any(b.ball_type == "stripe" and labels[b.ball_id] == "11" for b in result.balls)
