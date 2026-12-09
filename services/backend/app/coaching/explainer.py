from __future__ import annotations

import math

from app.physics.geometry.vector import vec_distance
from app.physics.models import (
    GhostBallGeometry,
    PositionGoalSpec,
    ShotCandidateResult,
    ShotType,
    SpeedLevel,
    SpinInput,
    Vec2,
)

CATEGORY_TITLES_VI: dict[str, str] = {
    "overall": "Tối ưu tổng thể",
    "position": "Điều bi đẹp nhất",
    "safe": "An toàn & ổn định nhất",
}

SHOT_TYPE_LABELS_VI: dict[ShotType, str] = {
    "direct": "Đánh thẳng (Direct)",
    "bank_1": "Đánh Bank 1 băng (Bi B bật băng)",
    "kick_1": "A băng 1 băng (1-Rail Kick)",
    "kick_2": "A băng 2 băng (2-Rail Kick)",
    "kick_3": "A băng 3 băng (3-Rail Kick)",
    "kick_4": "A băng 4 băng (4-Rail Kick)",
    "kick_contact": "A băng chạm bi B (Giải hình)",
}

SPEED_LABELS_VI: dict[SpeedLevel, str] = {
    "low": "Nhẹ (kiểm soát lực)",
    "medium": "Trung bình (chắc tay)",
    "high": "Mạnh (dứt khoát)",
}


def describe_spin_vi(spin: SpinInput) -> str:
    """Convert normalized spin [-1, 1] into concise Vietnamese tip-placement coaching."""
    parts: list[str] = []

    if spin.vertical <= -0.65:
        parts.append("Kéo mạnh (trô sâu)")
    elif spin.vertical <= -0.2:
        parts.append("Kéo nhẹ (backspin)")
    elif spin.vertical >= 0.65:
        parts.append("Cu-lê mạnh (topspin)")
    elif spin.vertical >= 0.2:
        parts.append("Cu-lê nhẹ (follow)")
    else:
        parts.append("Đánh tâm (chết bi / stun)")

    if spin.horizontal <= -0.25:
        parts.append("ép trái (Left English)")
    elif spin.horizontal >= 0.25:
        parts.append("ép phải (Right English)")

    return " + ".join(parts)


def _describe_cushion_english_effect_vi(candidate: ShotCandidateResult) -> str:
    """
    Explain how horizontal sidespin (Running vs Reverse English) bends the cue ball's
    rebound off the cushion to bypass obstacles and reach target ball B.
    """
    h = candidate.spin.horizontal
    if abs(h) < 0.25 or len(candidate.cue_trajectory) < 2 or not candidate.rail_contact_points:
        return ""
    start = candidate.cue_trajectory[0]
    c1 = candidate.rail_contact_points[0]
    dx = c1.x - start.x
    dy = c1.y - start.y
    # Determine which rail C1 sits on and whether spin_h widens (Running) or tightens (Reverse)
    # Using exact top-down physics: right English (+h) adds +X on top, -X on bottom, -Y on left, +Y on right
    if c1.y <= 40.0:  # top rail
        is_running = (dx * h) > 0.0
    elif c1.y >= 900.0 and abs(c1.y - start.y) > abs(c1.x - start.x) * 0.2:  # bottom rail
        is_running = (dx * (-h)) > 0.0
    elif c1.x <= 40.0:  # left rail
        is_running = (dy * (-h)) > 0.0
    else:  # right rail
        is_running = (dy * h) > 0.0

    side_name = "ép phải (Right English)" if h > 0 else "ép trái (Left English)"
    if is_running:
        return (
            f" Dùng phê thuận ({side_name}) giúp MỞ RỘNG góc bật băng hơn góc gương tự nhiên "
            f"để đưa bi cái đi vòng qua bi cản tới bi B."
        )
    return (
        f" Dùng phê nghịch / hãm phê ({side_name} — Reverse English) giúp GẤP HẸP góc bật băng "
        f"hơn góc tự nhiên để bẻ ngoặt né bi cản và chạm chính xác bi B."
    )


def format_cushion_diamond_vi(
    point: Vec2,
    table_width: float = 2540.0,
    table_height: float = 1270.0,
) -> str:
    """
    Convert a cushion impact coordinate (mm) into a practical WPA Pool diamond sight reading:
    - Long rails (top/bottom): 0..8 scale (nút 1, 2, 3 | lỗ giữa 4 | nút 5, 6, 7)
    - Short rails (left/right): 0..4 scale (nút 1, 2, 3)
    """
    d_left = abs(point.x)
    d_right = abs(table_width - point.x)
    d_top = abs(point.y)
    d_bottom = abs(table_height - point.y)
    nearest = min(d_left, d_right, d_top, d_bottom)

    if nearest == d_left:
        diamond = max(0.0, min(4.0, (point.y / max(table_height, 1.0)) * 4.0))
        return f"Băng ngắn trái – nút {diamond:.1f}"
    if nearest == d_right:
        diamond = max(0.0, min(4.0, (point.y / max(table_height, 1.0)) * 4.0))
        return f"Băng ngắn phải – nút {diamond:.1f}"
    if nearest == d_top:
        diamond = max(0.0, min(8.0, (point.x / max(table_width, 1.0)) * 8.0))
        return f"Băng dài trên – nút {diamond:.1f}"
    diamond = max(0.0, min(8.0, (point.x / max(table_width, 1.0)) * 8.0))
    return f"Băng dài dưới – nút {diamond:.1f}"


def build_vietnamese_coaching_explanation(
    candidate: ShotCandidateResult,
    ghost: GhostBallGeometry,
    position_goal: PositionGoalSpec | None,
    table_width: float = 2540.0,
    table_height: float = 1270.0,
) -> str:
    """
    Generate an honest, practical Vietnamese coaching explanation strictly derived
    from deterministic geometry (Ghost Ball, 1-4 rail mirror/bank & English kick) and 2D physics simulation.
    """
    cut_deg = math.degrees(ghost.cut_angle_rad)
    speed_text = SPEED_LABELS_VI[candidate.speed_level]
    spin_text = describe_spin_vi(candidate.spin)
    english_note = _describe_cushion_english_effect_vi(candidate)

    if candidate.shot_type == "kick_contact" and candidate.rail_contact_points:
        pts_desc = " → ".join(
            f"C{i + 1} ({format_cushion_diamond_vi(p, table_width, table_height)})"
            for i, p in enumerate(candidate.rail_contact_points)
        )
        intro = (
            f"Đánh A băng giải hình ({len(candidate.rail_contact_points)} băng): đưa bi cái qua {pts_desc} "
            f"để chạm hợp lệ vào bi B đầu tiên (tránh phạm lỗi foul)."
        )
    elif candidate.shot_type == "bank_1" and candidate.rail_contact_points:
        c1 = candidate.rail_contact_points[0]
        c1_desc = format_cushion_diamond_vi(c1, table_width, table_height)
        intro = (
            f"Đánh Bank 1 băng: chạm bi B độ dày {candidate.thickness_label.lower()} "
            f"để đưa bi B bật băng tại điểm C1 ({c1_desc}) rồi vào lỗ."
        )
    elif candidate.shot_type.startswith("kick_") and candidate.rail_contact_points:
        pts_desc = " → ".join(
            f"C{i + 1} ({format_cushion_diamond_vi(p, table_width, table_height)})"
            for i, p in enumerate(candidate.rail_contact_points)
        )
        intro = (
            f"Đánh {SHOT_TYPE_LABELS_VI[candidate.shot_type]}: đưa bi cái chạm băng qua {pts_desc} "
            f"rồi tiếp xúc điểm ghost ball ({candidate.thickness_label.lower()}) để đẩy bi B vào lỗ."
        )
    else:
        cut_phrase = (
            "cú đánh gần như thẳng"
            if cut_deg < 8.0
            else f"góc cắt khoảng {cut_deg:.1f}° ({candidate.thickness_label.lower()})"
        )
        intro = f"Ngắm vào điểm ghost ball ({cut_phrase}),"

    cushion_phrase = (
        "không cần chạm băng thêm"
        if candidate.cushion_contacts == 0
        else f"bi cái chạm {candidate.cushion_contacts} băng"
    )

    landing_phrase = ""
    if position_goal is not None:
        dist_mm = vec_distance(candidate.landing_position, position_goal.center)
        if dist_mm <= position_goal.radius:
            landing_phrase = (
                f" Dự kiến mô phỏng đưa bi cái dừng trong vùng mục tiêu "
                f"(cách tâm vùng khoảng {dist_mm:.0f} mm)."
            )
        else:
            landing_phrase = (
                f" Bi cái dự kiến dừng cách tâm vùng điều bi khoảng {dist_mm:.0f} mm."
            )

    return (
        f"{intro}{english_note} Đánh lực {speed_text.lower()} với kỹ thuật {spin_text.lower()}; "
        f"{cushion_phrase}.{landing_phrase} "
        f"Độ khó mô phỏng: {candidate.difficulty_label} (ước lượng từ mô phỏng vật lý 2D)."
    )
