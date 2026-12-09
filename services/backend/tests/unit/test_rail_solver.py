from __future__ import annotations

import math

import pytest

from app.physics.geometry.rail_solver import (
    classify_ball_thickness_vi,
    compute_tangent_line_segment,
    solve_bank_shot_plans,
    solve_kick_shot_plans,
    solve_mirror_rail_path,
)
from app.physics.models import (
    PhysicsBall,
    PhysicsPocket,
    PhysicsTable,
    PositionGoalSpec,
    ShotConstraintsSpec,
    Vec2,
)
from app.physics.optimization.position_play import analyze_shot_position_play


def _table_9ft() -> PhysicsTable:
    w, h = 2540.0, 1270.0
    return PhysicsTable(
        id="table_9ft",
        width=w,
        height=h,
        ball_radius=28.575,
        pockets=(
            PhysicsPocket("top-left", "corner", Vec2(0.0, 0.0), 57.0),
            PhysicsPocket("top-middle", "side", Vec2(w / 2.0, 0.0), 62.0),
            PhysicsPocket("top-right", "corner", Vec2(w, 0.0), 57.0),
            PhysicsPocket("bottom-left", "corner", Vec2(0.0, h), 57.0),
            PhysicsPocket("bottom-middle", "side", Vec2(w / 2.0, h), 62.0),
            PhysicsPocket("bottom-right", "corner", Vec2(w, h), 57.0),
        ),
    )


def test_mirror_one_two_and_three_rail_paths() -> None:
    table = _table_9ft()
    r = table.ball_radius

    # 1-rail bottom cushion mirror (hits cushion cleanly at x=850mm, away from bottom-middle pocket)
    c1 = solve_mirror_rail_path(
        start=Vec2(400.0, 500.0),
        end=Vec2(1300.0, 500.0),
        rails=("bottom",),
        table=table,
        ball_radius=r,
        obstacles=[],
    )
    assert c1 is not None and len(c1) == 1
    assert c1[0].x == pytest.approx(850.0, abs=1.0)
    assert c1[0].y == pytest.approx(table.height - r, abs=0.5)

    # 2-rail top -> right mirror
    c2 = solve_mirror_rail_path(
        start=Vec2(600.0, 700.0),
        end=Vec2(1800.0, 600.0),
        rails=("top", "right"),
        table=table,
        ball_radius=r,
        obstacles=[],
    )
    assert c2 is not None and len(c2) == 2
    assert c2[0].y == pytest.approx(r, abs=0.5)
    assert c2[1].x == pytest.approx(table.width - r, abs=0.5)

    # 3-rail top -> right -> bottom (Corner-5 long-short-long)
    c3 = solve_mirror_rail_path(
        start=Vec2(500.0, 900.0),
        end=Vec2(700.0, 450.0),
        rails=("top", "right", "bottom"),
        table=table,
        ball_radius=r,
        obstacles=[],
    )
    assert c3 is not None and len(c3) == 3
    assert c3[0].y == pytest.approx(r, abs=0.5)
    assert c3[1].x == pytest.approx(table.width - r, abs=0.5)
    assert c3[2].y == pytest.approx(table.height - r, abs=0.5)

    # 4-rail top -> right -> bottom -> left (full perimeter 4-cushion kick)
    c4 = solve_mirror_rail_path(
        start=Vec2(500.0, 800.0),
        end=Vec2(1400.0, 500.0),
        rails=("top", "right", "bottom", "left"),
        table=table,
        ball_radius=r,
        obstacles=[],
    )
    assert c4 is not None and len(c4) == 4
    assert c4[0].y == pytest.approx(r, abs=0.5)
    assert c4[1].x == pytest.approx(table.width - r, abs=0.5)
    assert c4[2].y == pytest.approx(table.height - r, abs=0.5)
    assert c4[3].x == pytest.approx(r, abs=0.5)


def test_fractional_ball_thickness_and_tangent_line() -> None:
    assert "1/1" in classify_ball_thickness_vi(math.radians(5.0))
    assert "3/4" in classify_ball_thickness_vi(math.radians(38.0))
    assert "1/2" in classify_ball_thickness_vi(math.radians(58.0))
    assert "1/4" in classify_ball_thickness_vi(math.radians(72.0))
    assert "mỏng" in classify_ball_thickness_vi(math.radians(82.0)).lower()

    g0, g1 = compute_tangent_line_segment(
        ghost_ball=Vec2(1000.0, 500.0),
        aim_direction=Vec2(0.866, -0.5),
        object_direction=Vec2(1.0, 0.0),
        length_mm=200.0,
    )
    # Tangent line must be perpendicular to object_direction (1, 0) -> vertical along -Y
    assert g1.x == pytest.approx(g0.x, abs=0.5)
    assert g1.y == pytest.approx(g0.y - 200.0, abs=0.5)


def test_one_rail_bank_shot_solves_and_pockets_in_physics_simulation() -> None:
    """Target ball sits off-center near bottom half; bank off bottom cushion into top-middle pocket."""
    table = _table_9ft()
    cue = PhysicsBall("cue", "cue", Vec2(1920.0, 460.0), table.ball_radius)
    target = PhysicsBall("obj", "solid", Vec2(1620.0, 780.0), table.ball_radius)
    pocket = next(p for p in table.pockets if p.id == "top-middle")

    plans = solve_bank_shot_plans(table, [cue, target], cue, target, pocket)
    assert any(p.rails == ("bottom",) for p in plans)

    analysis = analyze_shot_position_play(
        table=table,
        balls=[cue, target],
        cue_ball_id="cue",
        target_ball_id="obj",
        target_pocket_id="top-middle",
        position_goal=PositionGoalSpec(Vec2(1270.0, 635.0), 160.0),
        constraints=ShotConstraintsSpec(
            allow_cushion=True,
            allow_spin=True,
            allow_indirect_shots=True,
            max_indirect_rails=3,
            max_options=3,
        ),
    )
    assert len(analysis.candidates) >= 1


def test_steep_backcut_top_middle_scenario_solved_by_indirect_kick_or_bank() -> None:
    """
    Reproduces the user's live emulator scenario:
    Cue A on left, Target B to the right of top-middle pocket (direct cut angle > 95 deg impossible).
    With allow_indirect_shots=True, the engine automatically finds a valid Bank or Kick shot!
    """
    table = _table_9ft()
    balls = [
        PhysicsBall("cue", "cue", Vec2(720.0, 720.0), table.ball_radius),
        PhysicsBall("obj", "solid", Vec2(1430.0, 180.0), table.ball_radius),
        PhysicsBall("eight", "eight", Vec2(1200.0, 460.0), table.ball_radius),
        PhysicsBall("nine", "stripe", Vec2(1820.0, 880.0), table.ball_radius),
    ]

    # Direct-only rejects (> 90 deg cut)
    direct_only = analyze_shot_position_play(
        table=table,
        balls=balls,
        cue_ball_id="cue",
        target_ball_id="obj",
        target_pocket_id="top-middle",
        constraints=ShotConstraintsSpec(allow_indirect_shots=False),
    )
    assert direct_only.ghost_ball.is_valid is False
    assert direct_only.candidates == ()

    # With indirect Bank / 1-3 Rail Kick enabled -> finds physics-verified indirect solution!
    with_indirect = analyze_shot_position_play(
        table=table,
        balls=balls,
        cue_ball_id="cue",
        target_ball_id="obj",
        target_pocket_id="top-middle",
        position_goal=PositionGoalSpec(Vec2(1270.0, 635.0), 160.0),
        constraints=ShotConstraintsSpec(
            allow_cushion=True,
            allow_spin=True,
            allow_indirect_shots=True,
            max_indirect_rails=3,
            max_options=3,
        ),
    )
    assert len(with_indirect.candidates) >= 1
    top_cand = with_indirect.candidates[0]
    assert top_cand.shot_type in ("bank_1", "kick_1", "kick_2", "kick_3")
    assert len(top_cand.rail_contact_points) >= 1
    assert len(top_cand.tangent_line) == 2


def test_snookered_four_ball_box_finds_kick_pot_or_legal_kick_contact() -> None:
    """
    Reproduces the user's snookered screenshot where cue ball A is boxed in by 4 balls
    blocking every direct line to target ball B. The upgraded 3-stage rail solver +
    Kick-to-Hit snooker escape MUST return valid A-băng solution(s)!
    """
    table = _table_9ft()
    r = table.ball_radius
    balls = [
        PhysicsBall("cue", "cue", Vec2(655.0, 460.0), r),
        PhysicsBall("orange", "solid", Vec2(885.0, 240.0), r),
        PhysicsBall("green", "solid", Vec2(885.0, 460.0), r),
        PhysicsBall("blue", "solid", Vec2(820.0, 710.0), r),
        PhysicsBall("yellow", "solid", Vec2(560.0, 760.0), r),
        PhysicsBall("eight", "eight", Vec2(1180.0, 470.0), r),
        PhysicsBall("target", "solid", Vec2(1748.0, 517.0), r),
        PhysicsBall("nine", "stripe", Vec2(1820.0, 910.0), r),
    ]

    result = analyze_shot_position_play(
        table=table,
        balls=balls,
        cue_ball_id="cue",
        target_ball_id="target",
        target_pocket_id="top-right",
        position_goal=PositionGoalSpec(Vec2(1270.0, 635.0), 160.0),
        constraints=ShotConstraintsSpec(
            allow_cushion=True,
            allow_spin=True,
            allow_indirect_shots=True,
            max_indirect_rails=3,
            max_options=3,
        ),
    )
    assert result.ghost_ball.is_cue_path_blocked is True
    assert 1 <= len(result.candidates) <= 3
    assert result.candidates[0].shot_type in ("kick_1", "kick_2", "kick_3", "kick_4", "kick_contact")
    assert len(result.candidates[0].rail_contact_points) >= 1
    # Every returned indirect option must be a genuinely distinct rail route (never padded clones)
    first_routes = {
        (c.shot_type, tuple((round(p.x / 100.0), round(p.y / 100.0)) for p in c.rail_contact_points))
        for c in result.candidates
    }
    assert len(first_routes) == len(result.candidates)


def test_indirect_shots_strictly_avoid_colliding_with_remaining_balls() -> None:
    """
    Reproduces the user's 4-ball layout where balls 3 and 4 sit near cue ball A.
    Every returned candidate MUST hit target ball B first and NEVER collide with
    any remaining obstacle ball (neither before nor after hitting B).
    """
    table = _table_9ft()
    r = table.ball_radius
    balls = [
        PhysicsBall("cue", "cue", Vec2(644.7, 120.2), r),
        PhysicsBall("target", "eight", Vec2(2345.3, 80.0), r),
        PhysicsBall("b3", "solid", Vec2(876.6, 124.7), r),
        PhysicsBall("b4", "solid", Vec2(667.1, 319.3), r),
    ]
    obstacles = [balls[2], balls[3]]

    def _pt_seg_dist(p: Vec2, a: Vec2, b: Vec2) -> float:
        dx, dy = b.x - a.x, b.y - a.y
        l2 = dx * dx + dy * dy
        if l2 < 1e-9:
            return math.hypot(p.x - a.x, p.y - a.y)
        t = max(0.0, min(1.0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2))
        return math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))

    result = analyze_shot_position_play(
        table=table,
        balls=balls,
        cue_ball_id="cue",
        target_ball_id="target",
        target_pocket_id="top-right",
        position_goal=PositionGoalSpec(Vec2(1270.0, 635.0), 150.0),
        constraints=ShotConstraintsSpec(
            allow_cushion=True,
            allow_spin=True,
            allow_indirect_shots=True,
            max_indirect_rails=3,
            max_options=3,
        ),
    )
    assert 1 <= len(result.candidates) <= 3
    # Never mix non-potting kick_contact alongside genuine potting routes
    if any(c.shot_type != "kick_contact" for c in result.candidates):
        assert all(c.shot_type != "kick_contact" for c in result.candidates)
    for cand in result.candidates:
        assert not any("chạm thêm bi khác" in w for w in cand.warnings)
        for obs in obstacles:
            min_cue_dist = min(
                _pt_seg_dist(obs.position, cand.cue_trajectory[i], cand.cue_trajectory[i + 1])
                for i in range(len(cand.cue_trajectory) - 1)
            )
            assert min_cue_dist >= 2.0 * r - 0.1
            if len(cand.object_trajectory) >= 2:
                min_obj_dist = min(
                    _pt_seg_dist(
                        obs.position, cand.object_trajectory[i], cand.object_trajectory[i + 1]
                    )
                    for i in range(len(cand.object_trajectory) - 1)
                )
                assert min_obj_dist >= 2.0 * r - 0.1


def test_english_sidespin_unlocks_additional_kick_route_around_obstacles() -> None:
    """
    Reproduces the user's 5-ball snookered layout where A is boxed in by balls 3, 4, 5.
    With Running/Reverse English enabled, the engine discovers an English-assisted
    kick route in addition to center-ball kick, with zero obstacle collisions.
    """
    table = _table_9ft()
    r = table.ball_radius
    balls = [
        PhysicsBall("cue", "cue", Vec2(635.7, 84.5), r),
        PhysicsBall("target", "eight", Vec2(2161.0, 54.8), r),
        PhysicsBall("b3", "solid", Vec2(762.4, 86.7), r),
        PhysicsBall("b4", "solid", Vec2(636.3, 225.7), r),
        PhysicsBall("b5", "solid", Vec2(717.5, 157.3), r),
    ]
    result = analyze_shot_position_play(
        table=table,
        balls=balls,
        cue_ball_id="cue",
        target_ball_id="target",
        target_pocket_id="top-right",
        position_goal=PositionGoalSpec(Vec2(1270.0, 635.0), 150.0),
        constraints=ShotConstraintsSpec(
            allow_cushion=True,
            allow_spin=True,
            allow_indirect_shots=True,
            max_indirect_rails=4,
            max_options=3,
        ),
    )
    assert 1 <= len(result.candidates) <= 3
    assert any(abs(c.spin.horizontal) >= 0.25 for c in result.candidates)
    for cand in result.candidates:
        assert not any("chạm thêm bi khác" in w for w in cand.warnings)


def test_corner_bottom_rail_kick_contact_bypasses_middle_pocket_with_english_or_sweep() -> None:
    """
    Reproduces the user's simple 3-ball layout where A is near bottom-left, ball 3 blocks
    the direct line, and B is tucked near bottom-right (ghost ball outside right rail for
    bottom-middle pocket). The ideal 0-spin 1-rail mirror hits the top-middle pocket mouth,
    so the solver MUST find clean 1-rail English kicks (avoiding the side pocket) AND still
    find a valid physics-verified escape even when spin is disabled.
    """
    table = _table_9ft()
    r = table.ball_radius
    balls = [
        PhysicsBall("cue", "cue", Vec2(100.0, 1238.0), r),
        PhysicsBall("b3", "solid", Vec2(430.0, 1210.0), r),
        PhysicsBall("target", "solid", Vec2(2475.0, 1238.0), r),
    ]

    with_spin = analyze_shot_position_play(
        table=table,
        balls=balls,
        cue_ball_id="cue",
        target_ball_id="target",
        target_pocket_id="bottom-middle",
        constraints=ShotConstraintsSpec(
            allow_cushion=True,
            allow_spin=True,
            allow_indirect_shots=True,
            max_indirect_rails=4,
            max_options=3,
        ),
    )
    assert with_spin.ghost_ball.is_valid is False
    assert len(with_spin.candidates) >= 1
    assert all(len(c.rail_contact_points) >= 1 for c in with_spin.candidates)
    assert any(abs(c.spin.horizontal) >= 0.25 for c in with_spin.candidates)

    no_spin = analyze_shot_position_play(
        table=table,
        balls=balls,
        cue_ball_id="cue",
        target_ball_id="target",
        target_pocket_id="bottom-middle",
        constraints=ShotConstraintsSpec(
            allow_cushion=True,
            allow_spin=False,
            allow_indirect_shots=True,
            max_indirect_rails=4,
            max_options=3,
        ),
    )
    assert len(no_spin.candidates) >= 1
    assert all(c.spin.horizontal == 0.0 for c in no_spin.candidates)
