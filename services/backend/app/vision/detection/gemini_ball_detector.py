from __future__ import annotations

import base64
import json
import logging
import math
import re
from typing import Sequence

import cv2
import numpy as np

from app.core.config import settings
from app.vision.calibration.perspective import Point2DData, warp_table_image
from app.vision.detection.ball_detector import (
    BallDetectionResult,
    BallType,
    DetectedBallData,
    LOW_CONFIDENCE_THRESHOLD,
)

logger = logging.getLogger(__name__)

_GEMINI_VISION_FALLBACK_MODELS: tuple[str, ...] = (
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
)

_VISION_PROMPT = """You are a precision Pool billiards computer-vision detector.
This image is a top-down rectified Pool playing surface where:
- u = 0.0 is the LEFT cushion inner edge, u = 1.0 is the RIGHT cushion inner edge.
- v = 0.0 is the TOP cushion inner edge, v = 1.0 is the BOTTOM cushion inner edge.

Locate EVERY visible billiard ball on the playing surface (ignore pockets, rail diamonds, and chalk).
Return ONLY valid JSON with this exact schema (no prose outside JSON):
{
  "balls": [
    {
      "type": "cue" | "eight" | "solid" | "stripe",
      "label": "A" | "8" | "1".."15",
      "u": 0.000,
      "v": 0.000,
      "confidence": 0.90
    }
  ]
}
Rules:
- Pure white ball -> type "cue", label "A" (at most 1 cue ball).
- Solid black ball -> type "eight", label "8" (at most 1 eight ball).
- Solid colored balls 1-7 -> type "solid"; striped white+color balls 9-15 -> type "stripe".
- Be accurate to ball centers in normalized coordinates u, v in [0.01, 0.99]."""


def _extract_json_payload(raw_text: str) -> dict | None:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if not match:
            return None
        try:
            parsed = json.loads(match.group(0))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None


def detect_balls_with_gemini_vision(
    *,
    image_bgr: np.ndarray,
    corners: Sequence[Point2DData],
    table_width_mm: float,
    table_height_mm: float,
    ball_radius_mm: float,
) -> tuple[BallDetectionResult, dict[str, str], str] | None:
    """
    Use Gemini Multimodal Vision (Interactions API) on the top-down rectified table photo
    to detect cue, 8-ball, solid, and striped balls robustly across any felt color/lighting.
    Returns (BallDetectionResult, labels_by_id, method_tag) or None when unavailable.
    """
    if not settings.gemini_api_key:
        return None

    try:
        from google import genai
    except Exception:
        return None

    warped_bgr = warp_table_image(
        image_bgr=image_bgr,
        corners=corners,
        table_width_mm=table_width_mm,
        table_height_mm=table_height_mm,
        pixels_per_mm=0.4,
    )
    ok, encoded = cv2.imencode(".jpg", warped_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
    if not ok:
        return None
    image_b64 = base64.b64encode(encoded.tobytes()).decode("utf-8")

    client = genai.Client(api_key=settings.gemini_api_key)
    models_to_try: list[str] = []
    if settings.gemini_model:
        models_to_try.append(settings.gemini_model)
    for m in _GEMINI_VISION_FALLBACK_MODELS:
        if m not in models_to_try:
            models_to_try.append(m)

    raw_output: str | None = None
    used_model = ""
    for model_name in models_to_try:
        try:
            interaction = client.interactions.create(
                model=model_name,
                input=[
                    {"type": "text", "text": _VISION_PROMPT},
                    {"type": "image", "data": image_b64, "mime_type": "image/jpeg"},
                ],
                generation_config={"temperature": 0.1, "max_output_tokens": 900},
                store=False,
            )
            text = (getattr(interaction, "output_text", None) or "").strip()
            if text:
                raw_output = text
                used_model = model_name
                break
        except Exception as exc:
            logger.warning("Gemini Vision detection failed on model %s: %s", model_name, exc)
            continue

    if not raw_output:
        return None

    parsed = _extract_json_payload(raw_output)
    if not parsed or not isinstance(parsed.get("balls"), list):
        return None

    raw_items = parsed["balls"]
    accepted: list[DetectedBallData] = []
    labels_by_id: dict[str, str] = {}
    filtered_dups = 0
    seen_cue = False
    seen_eight = False

    h_px, w_px = warped_bgr.shape[:2]

    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            continue
        try:
            u = float(item.get("u", -1.0))
            v = float(item.get("v", -1.0))
            conf = float(item.get("confidence", 0.82))
        except (TypeError, ValueError):
            continue

        if not (0.0 <= u <= 1.0 and 0.0 <= v <= 1.0):
            continue

        x_mm = max(ball_radius_mm, min(table_width_mm - ball_radius_mm, u * table_width_mm))
        y_mm = max(ball_radius_mm, min(table_height_mm - ball_radius_mm, v * table_height_mm))

        # Deduplicate overlapping detections
        if any(
            math.hypot(x_mm - ex.position_mm.x, y_mm - ex.position_mm.y) < ball_radius_mm * 1.55
            for ex in accepted
        ):
            filtered_dups += 1
            continue

        raw_type = str(item.get("type", "solid")).lower().strip()
        ball_type: BallType = (
            raw_type if raw_type in ("cue", "eight", "solid", "stripe") else "solid"
        )  # type: ignore[assignment]
        if ball_type == "cue":
            if seen_cue:
                ball_type = "solid"
            else:
                seen_cue = True
        elif ball_type == "eight":
            if seen_eight:
                ball_type = "solid"
            else:
                seen_eight = True

        conf = max(0.25, min(0.99, conf))
        ball_id = f"gem_ball_{idx + 1}"

        # Sample local RGB at detected center on warped image
        cx = max(0, min(w_px - 1, int(round(u * (w_px - 1)))))
        cy = max(0, min(h_px - 1, int(round(v * (h_px - 1)))))
        bgr = warped_bgr[cy, cx]
        mean_rgb = (int(bgr[2]), int(bgr[1]), int(bgr[0]))

        raw_label = str(item.get("label", "")).strip()
        if ball_type == "cue":
            labels_by_id[ball_id] = "A"
        elif ball_type == "eight":
            labels_by_id[ball_id] = "8"
        elif raw_label and len(raw_label) <= 3:
            labels_by_id[ball_id] = raw_label

        accepted.append(
            DetectedBallData(
                ball_id=ball_id,
                ball_type=ball_type,
                position_mm=Point2DData(x=round(x_mm, 1), y=round(y_mm, 1)),
                radius_mm=ball_radius_mm,
                confidence=round(conf, 3),
                low_confidence=conf < LOW_CONFIDENCE_THRESHOLD,
                classification_uncertain=conf < 0.72,
                mean_rgb=mean_rgb,
            )
        )

    warnings: list[str] = []
    if not accepted:
        warnings.append(
            "Gemini Vision không nhận thấy viên bi rõ nét nào trong vùng bàn — hãy kéo kiểm tra lại 4 góc bàn hoặc đặt bi thủ công."
        )
    else:
        warnings.append(
            f"Đã nhận diện {len(accepted)} bi bằng Gemini Vision ({used_model}). Bạn có thể chạm kéo chỉnh lại tọa độ từng bi nếu cần."
        )

    result = BallDetectionResult(
        balls=accepted,
        raw_candidate_count=len(raw_items),
        filtered_duplicate_count=filtered_dups,
        warnings=warnings,
    )
    return result, labels_by_id, f"gemini-vision:{used_model}"
