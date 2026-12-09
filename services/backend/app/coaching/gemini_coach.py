from __future__ import annotations

import json
import logging
from typing import Literal, Sequence

from app.core.config import settings
from app.schemas.shot import (
    CoachChatMessageSchema,
    CoachChatResponseSchema,
    ShotAnalysisResponseSchema,
    ShotCandidateSchema,
)

logger = logging.getLogger("ai_billiards_coach")

COACH_SYSTEM_INSTRUCTION_VI = """Bạn là Huấn luyện viên Bi-a Pool (8-ball / 9-ball) chuyên nghiệp trong ứng dụng AI Billiards Coach.
Nguyên tắc bắt buộc:
1. LUÔN trả lời hoàn toàn bằng tiếng Việt, ngắn gọn (tối đa 4–6 câu hoặc 3–4 gạch đầu dòng), thực tế, dễ áp dụng ngay trên bàn.
2. CHỈ sử dụng các con số hình học và vật lý (góc ngắm, độ dày bi, lực đánh, độ phê, hệ nút số băng, điểm đánh giá, cảnh báo) có sẵn trong dữ liệu JSON từ Physics Engine cung cấp. TUYỆT ĐỐI KHÔNG tự bịa tọa độ mm, góc độ hay tỷ lệ phần trăm xác suất vào lỗ.
3. Khi phân tích cú đánh băng (Bank / A băng 1–4 băng) có ép phê ngang (Running/Reverse English), hãy nhắc rõ nguyên lý mở góc / gấp góc, điểm chạm đầu cơ và lưu ý trừ hao độ lệch đầu cơ (squirt).
4. Nếu thế bi có độ khó cao hoặc nhiều rủi ro, có thể tư vấn cân nhắc chạy đạn (phòng thủ / safety) một cách khách quan.
"""


def _build_physics_context_json(
    analysis: ShotAnalysisResponseSchema,
    selected_index: int,
) -> str:
    safe_idx = max(0, min(selected_index, max(0, len(analysis.candidates) - 1)))
    candidates_summary = []
    for idx, c in enumerate(analysis.candidates):
        candidates_summary.append(
            {
                "option": f"PA {idx + 1}",
                "isCurrentlySelected": idx == safe_idx,
                "category": c.category_title,
                "shotType": c.shot_type_label,
                "difficulty": c.difficulty_label,
                "aimAngleDegrees": c.aim_angle_degrees,
                "thickness": c.thickness_label,
                "speed": c.speed_label,
                "spin": c.spin_label,
                "cueContactPoint": {
                    "horizontal": c.cue_contact_point.horizontal,
                    "vertical": c.cue_contact_point.vertical,
                },
                "cushionContacts": c.cushion_contacts,
                "scores": {
                    "pocket": c.pocket_success_score,
                    "position": c.position_score,
                    "safety": c.safety_score,
                    "robustness": c.robustness_score,
                    "overall": c.overall_score,
                },
                "explanation": c.explanation,
                "warnings": c.warnings,
            }
        )

    payload = {
        "status": analysis.status,
        "targetPocketId": analysis.target_pocket_id,
        "directGeometry": {
            "isDirectValid": analysis.geometry_derived.is_valid,
            "cutAngleDegrees": analysis.geometry_derived.cut_angle_degrees,
            "cueToGhostMm": analysis.geometry_derived.cue_to_ghost_distance_mm,
            "targetToPocketMm": analysis.geometry_derived.target_to_pocket_distance_mm,
            "isCueBlocked": analysis.geometry_derived.is_cue_path_blocked,
            "isObjectBlocked": analysis.geometry_derived.is_object_path_blocked,
            "rejectionReason": analysis.geometry_derived.rejection_reason,
        },
        "topWarnings": analysis.warnings,
        "candidates": candidates_summary,
    }
    return json.dumps(payload, ensure_ascii=False)


def _deterministic_coach_fallback(
    analysis: ShotAnalysisResponseSchema,
    question: str,
    selected_index: int,
    fallback_note: str | None = None,
) -> CoachChatResponseSchema:
    q = question.lower()
    if not analysis.candidates:
        reason = analysis.geometry_derived.rejection_reason or "đường bi đang bị chắn hoặc góc cắt quá mỏng"
        answer = (
            f"Hiện mô phỏng vật lý chưa tìm được đường đánh hợp lệ ({reason}). "
            "Khuyến nghị thực tế: bạn nên ưu tiên đổi sang lỗ đích khác thuận góc hơn, "
            "hoặc chọn đánh chạy đạn (safety) giấu bi cái sau bi cản để buộc đối thủ vào thế khó."
        )
        return CoachChatResponseSchema(
            answer=answer,
            source="physics-fallback",
            model=None,
            note=fallback_note,
        )

    safe_idx = max(0, min(selected_index, len(analysis.candidates) - 1))
    active: ShotCandidateSchema = analysis.candidates[safe_idx]
    others = [c for i, c in enumerate(analysis.candidates) if i != safe_idx]

    if any(k in q for k in ("phòng thủ", "chạy đạn", "safety", "an toàn")):
        if active.difficulty_label == "Khó" or active.robustness_score < 0.5:
            answer = (
                f"Phương án hiện tại (PA {safe_idx + 1} – {active.shot_type_label}) đang ở mức độ khó **{active.difficulty_label}** "
                f"(điểm ổn định {active.robustness_score:.2f}, điểm vào lỗ {active.pocket_success_score:.2f}). "
                "Nếu đang đánh trận căng thẳng, bạn nên cân nhắc phương án **chạy đạn (safety)** hoặc đánh chắc tay ưu tiên chạm hợp lệ bi B và giấu bi cái, "
                "tránh đánh liều để lộ bi ngon cho đối thủ."
            )
        else:
            answer = (
                f"PA {safe_idx + 1} ({active.shot_type_label}) có độ ổn định mô phỏng khá tốt ({active.robustness_score:.2f}, "
                f"độ khó: {active.difficulty_label}) nên hoàn toàn đáng tự tin tấn công dứt khoát thay vì chạy đạn. "
                "Chỉ cần giữ thẳng cơ và kiểm soát lực ở mức "
                f"{active.speed_label.lower()} để tránh rớt bi cái."
            )
    elif any(k in q for k in ("lực", "phê", "xoáy", "đỡ lỗi", "trượt", "squirt")):
        tip_h = active.cue_contact_point.horizontal
        tip_v = active.cue_contact_point.vertical
        english_tip = (
            "Vì có dùng ép ngang (English), nhớ trừ hao nhẹ độ lệch đầu cơ (squirt) và đánh dứt khoát để phê ăn tối đa vào băng."
            if abs(tip_h) >= 0.15
            else "Cú này đánh thẳng trục tâm ngang (không ép phê ngang), giúp giảm tối đa sai số lệch đầu cơ."
        )
        answer = (
            f"Với PA {safe_idx + 1} ({active.shot_type_label}): đặt đầu cơ tại vị trí "
            f"(ngang {tip_h:+.2f}, dọc {tip_v:+.2f}) với kỹ thuật **{active.spin_label}** và lực **{active.speed_label}**. "
            f"{english_tip}"
        )
    else:
        compare_text = ""
        if others:
            alt = others[0]
            compare_text = (
                f" So với phương án thay thế ({alt.shot_type_label}, tổng thể {alt.overall_score:.2f}), "
                f"PA {safe_idx + 1} đạt điểm tổng thể {active.overall_score:.2f} và điểm điều bi {active.position_score:.2f}."
            )
        warn_text = f" Lưu ý: {active.warnings[0]}" if active.warnings else ""
        answer = (
            f"PA {safe_idx + 1} ({active.category_title} – {active.shot_type_label}) được đề xuất vì tối ưu cân bằng giữa "
            f"khả năng đưa bi B vào lỗ ({active.pocket_success_score:.2f}), điều bi ({active.position_score:.2f}) "
            f"và độ an toàn ({active.safety_score:.2f}).{compare_text}{warn_text}"
        )

    return CoachChatResponseSchema(
        answer=answer,
        source="physics-fallback",
        model=None,
        note=fallback_note,
    )


def ask_billiards_coach(
    analysis: ShotAnalysisResponseSchema,
    question: str,
    selected_candidate_index: int = 0,
    history: Sequence[CoachChatMessageSchema] = (),
) -> CoachChatResponseSchema:
    """
    Answer a player's tactical/technical follow-up question grounded strictly in
    deterministic Physics Engine output using the official Google GenAI Interactions API
    (`google-genai >= 3.5.0`), with automatic deterministic fallback when offline or no key is set.
    """
    api_key = settings.gemini_api_key.strip()
    if not api_key:
        return _deterministic_coach_fallback(
            analysis=analysis,
            question=question,
            selected_index=selected_candidate_index,
            fallback_note=(
                "Đang dùng chế độ tư vấn vật lý cục bộ. Thêm biến GEMINI_API_KEY miễn phí "
                "từ Google AI Studio lên server Render để bật HLV Gemini AI đầy đủ."
            ),
        )

    try:
        from google import genai  # Lazy import keeps startup & unit tests lightweight

        context_json = _build_physics_context_json(analysis, selected_candidate_index)
        history_lines = [
            f"{'Người chơi' if m.role == 'user' else 'HLV'}: {m.content.strip()}"
            for m in history[-4:]
            if m.content.strip()
        ]
        history_block = (
            "\nLịch sử trao đổi gần nhất:\n" + "\n".join(history_lines) + "\n"
            if history_lines
            else ""
        )
        prompt = (
            "Dữ liệu phân tích từ Physics Engine (nguồn sự thật duy nhất):\n"
            f"```json\n{context_json}\n```\n"
            f"{history_block}"
            f"\nCâu hỏi của người chơi (đang xem PA {selected_candidate_index + 1}): {question.strip()}"
        )

        client = genai.Client(api_key=api_key)
        configured_model = settings.gemini_model.strip() or "gemini-4-hydrogen"
        candidate_models: list[str] = []
        for m in (configured_model, "gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"):
            if m and m not in candidate_models:
                candidate_models.append(m)

        last_err: Exception | None = None
        for model_name in candidate_models:
            try:
                interaction = client.interactions.create(
                    model=model_name,
                    input=prompt,
                    system_instruction=COACH_SYSTEM_INSTRUCTION_VI,
                    generation_config={
                        "temperature": 0.35,
                        "max_output_tokens": 550,
                    },
                    store=False,
                    timeout=18.0,
                )
                text = (interaction.output_text or "").strip()
                if text:
                    return CoachChatResponseSchema(
                        answer=text,
                        source="gemini",
                        model=model_name,
                        note=None,
                    )
            except Exception as model_exc:  # noqa: BLE001
                last_err = model_exc
                logger.warning("Gemini model '%s' failed: %s", model_name, model_exc)
                continue

        if last_err is not None:
            raise last_err
        raise ValueError("Gemini returned empty output_text")
    except Exception as exc:  # noqa: BLE001
        err_tag = type(exc).__name__
        logger.warning("Gemini coach call fell back to deterministic coaching (%s): %s", err_tag, exc)
        return _deterministic_coach_fallback(
            analysis=analysis,
            question=question,
            selected_index=selected_candidate_index,
            fallback_note=(
                f"Gemini AI tạm thời chưa phản hồi ({err_tag}) — đang hiển thị tư vấn trực tiếp từ Physics Engine."
            ),
        )
