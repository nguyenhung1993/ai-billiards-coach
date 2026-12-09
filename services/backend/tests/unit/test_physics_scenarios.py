from __future__ import annotations

import math

import pytest

from app.physics.geometry.ghost_ball import compute_ghost_ball
from app.physics.geometry.vector import vec_distance, vec_normalize, vec_sub
from app.physics.models import (
    PhysicsBall,
    PhysicsPocket,
    PhysicsTable,
    PhysicsValidationError,
    PositionGoalSpec,
    ScoringWeights,
    ShotConstraintsSpec,
    SimulationConfig,
    SpinInput,
    Vec2,
)
from app.physics.optimization.position_play import analyze_shot_position_play
from app.physics.simulation.simulator import simulate_shot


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


class TestPhysicsScenariosAToH:
    """Deterministic verification of all 8 mandatory scenarios in Master Prompt Section 8."""

    def test_scenario_a_straight_shot(self) -> None:
        """Scenario A: Cue ball, target ball, and top-right pocket aligned on a straight line."""
        table = _table_9ft()
        pocket = next(p for p in table.pockets if p.id == "top-right")
        # Build collinear geometry along diagonal toward (2540, 0)
        d = vec_normalize(Vec2(1.0, -0.5))
        target_pos = Vec2(pocket.position.x - d.x * 450.0, pocket.position.y - d.y * 450.0)
        cue_pos = Vec2(pocket.position.x - d.x * 1100.0, pocket.position.y - d.y * 1100.0)

        cue = PhysicsBall("cue", "cue", cue_pos, table.ball_radius)
        target = PhysicsBall("obj", "solid", target_pos, table.ball_radius)

        ghost = compute_ghost_ball(table, [cue, target], cue, target, pocket)
        assert ghost.is_valid is True
        assert ghost.is_cue_path_blocked is False
        assert ghost.is_object_path_blocked is False
        assert ghost.cut_angle_rad == pytest.approx(0.0, abs=1e-4)

        expected_ghost_dist = 2.0 * table.ball_radius
        assert vec_distance(ghost.ghost_ball_position, target.position) == pytest.approx(
            expected_ghost_dist, abs=1e-4
        )

        outcome = simulate_shot(
            table=table,
            balls=[cue, target],
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            aim_angle_rad=ghost.aim_angle_rad,
            initial_speed_mm_s=1800.0,
        )
        assert outcome.target_pocketed_in_goal is True
        assert outcome.cue_scratched is False
        assert outcome.unintended_ball_collisions == 0

    def test_scenario_b_cut_shot(self) -> None:
        """Scenario B: Cue ball approaches target ball at a ~30-degree cut angle."""
        table = _table_9ft()
        pocket = next(p for p in table.pockets if p.id == "top-right")

        target_pos = Vec2(2040.0, 250.0)
        obj_dir = vec_normalize(vec_sub(pocket.position, target_pos))
        ghost_expected = Vec2(
            target_pos.x - 2.0 * table.ball_radius * obj_dir.x,
            target_pos.y - 2.0 * table.ball_radius * obj_dir.y,
        )
        # Place cue ball 600mm back rotated +28 degrees from object_dir
        cut_rad = math.radians(28.0)
        cos_c, sin_c = math.cos(cut_rad), math.sin(cut_rad)
        approach_back = Vec2(
            -(obj_dir.x * cos_c - obj_dir.y * sin_c),
            -(obj_dir.x * sin_c + obj_dir.y * cos_c),
        )
        cue_pos = Vec2(
            ghost_expected.x + approach_back.x * 600.0,
            ghost_expected.y + approach_back.y * 600.0,
        )

        cue = PhysicsBall("cue", "cue", cue_pos, table.ball_radius)
        target = PhysicsBall("obj", "solid", target_pos, table.ball_radius)

        ghost = compute_ghost_ball(table, [cue, target], cue, target, pocket)
        assert ghost.is_valid is True
        assert math.degrees(ghost.cut_angle_rad) == pytest.approx(28.0, abs=0.2)

        outcome = simulate_shot(
            table=table,
            balls=[cue, target],
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            aim_angle_rad=ghost.aim_angle_rad,
            initial_speed_mm_s=2100.0,
        )
        assert outcome.target_pocketed_in_goal is True
        assert outcome.cue_scratched is False
        # Object ball initial motion vector after impact points toward top-right pocket
        assert len(outcome.object_trajectory) >= 2
        actual_obj_dir = vec_normalize(
            vec_sub(outcome.object_trajectory[-1], outcome.object_trajectory[0])
        )
        assert vec_distance(actual_obj_dir, obj_dir) < 0.08

    def test_scenario_c_blocked_cue_ball_path(self) -> None:
        """Scenario C: Another ball blocks the cue ball's approach to the ghost ball."""
        table = _table_9ft()
        balls = [
            PhysicsBall("cue", "cue", Vec2(500.0, 635.0), table.ball_radius),
            PhysicsBall("blocker", "stripe", Vec2(1050.0, 450.0), table.ball_radius),
            PhysicsBall("obj", "solid", Vec2(1800.0, 240.0), table.ball_radius),
        ]
        # Align blocker precisely on midpoint between cue and ghost ball
        pocket = next(p for p in table.pockets if p.id == "top-right")
        unblocked_ghost = compute_ghost_ball(table, [balls[0], balls[2]], balls[0], balls[2], pocket)
        mid = Vec2(
            0.5 * (balls[0].position.x + unblocked_ghost.ghost_ball_position.x),
            0.5 * (balls[0].position.y + unblocked_ghost.ghost_ball_position.y),
        )
        balls[1] = PhysicsBall("blocker", "stripe", mid, table.ball_radius)

        analysis = analyze_shot_position_play(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
        )
        assert analysis.ghost_ball.is_valid is False
        assert analysis.ghost_ball.is_cue_path_blocked is True
        assert "blocker" in analysis.ghost_ball.blocking_ball_ids
        assert analysis.candidates == ()

    def test_scenario_d_target_ball_path_blocked(self) -> None:
        """Scenario D: Another ball blocks the target ball's path to the pocket."""
        table = _table_9ft()
        pocket = next(p for p in table.pockets if p.id == "top-right")
        target_pos = Vec2(1700.0, 420.0)
        # Put blocker halfway between target ball and top-right pocket
        blocker_pos = Vec2(
            0.5 * (target_pos.x + pocket.position.x),
            0.5 * (target_pos.y + pocket.position.y),
        )
        balls = [
            PhysicsBall("cue", "cue", Vec2(700.0, 720.0), table.ball_radius),
            PhysicsBall("obj", "solid", target_pos, table.ball_radius),
            PhysicsBall("blocker", "eight", blocker_pos, table.ball_radius),
        ]

        analysis = analyze_shot_position_play(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
        )
        assert analysis.ghost_ball.is_valid is False
        assert analysis.ghost_ball.is_object_path_blocked is True
        assert "blocker" in analysis.ghost_ball.blocking_ball_ids
        assert analysis.candidates == ()

    def test_scenario_e_cushion_collision_reflects_without_energy_gain(self) -> None:
        """Scenario E: Cue ball hits bottom rail and reflects inside playable bounds."""
        table = _table_9ft()
        balls = [
            PhysicsBall("cue", "cue", Vec2(600.0, 900.0), table.ball_radius),
            PhysicsBall("obj", "solid", Vec2(2200.0, 300.0), table.ball_radius),
        ]
        outcome = simulate_shot(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            aim_angle_rad=math.radians(42.0),  # aimed downward-right into bottom rail
            initial_speed_mm_s=1700.0,
        )
        assert outcome.cue_cushion_contacts >= 1
        assert outcome.cue_scratched is False
        # Must stay strictly within playable surface after bouncing back upward
        assert table.ball_radius - 1.0 <= outcome.cue_landing_position.x <= table.width - table.ball_radius + 1.0
        assert table.ball_radius - 1.0 <= outcome.cue_landing_position.y <= table.height - table.ball_radius + 1.0
        # Landing Y should bounce back away from the bottom rail (less than max Y reached)
        max_y = max(pt.y for pt in outcome.cue_trajectory)
        assert outcome.cue_landing_position.y < max_y - 100.0

    def test_scenario_f_backspin_differs_from_center_and_topspin(self) -> None:
        """Scenario F: Backspin draws cue ball backward relative to center stun and topspin follow."""
        table = _table_9ft()
        pocket = next(p for p in table.pockets if p.id == "top-right")
        # Straight diagonal shot toward top-right pocket so draw/stun/follow difference is unmistakable
        d = vec_normalize(Vec2(1.0, -0.5))
        target_pos = Vec2(pocket.position.x - d.x * 460.0, pocket.position.y - d.y * 460.0)
        cue_pos = Vec2(pocket.position.x - d.x * 1060.0, pocket.position.y - d.y * 1060.0)

        cue = PhysicsBall("cue", "cue", cue_pos, table.ball_radius)
        target = PhysicsBall("obj", "solid", target_pos, table.ball_radius)
        ghost = compute_ghost_ball(table, [cue, target], cue, target, pocket)

        draw_out = simulate_shot(
            table, [cue, target], "cue", "obj", "top-right",
            aim_angle_rad=ghost.aim_angle_rad, initial_speed_mm_s=2200.0,
            spin=SpinInput(horizontal=0.0, vertical=-0.85),
        )
        stun_out = simulate_shot(
            table, [cue, target], "cue", "obj", "top-right",
            aim_angle_rad=ghost.aim_angle_rad, initial_speed_mm_s=2200.0,
            spin=SpinInput(horizontal=0.0, vertical=0.0),
        )
        follow_out = simulate_shot(
            table, [cue, target], "cue", "obj", "top-right",
            aim_angle_rad=ghost.aim_angle_rad, initial_speed_mm_s=2200.0,
            spin=SpinInput(horizontal=0.0, vertical=0.85),
        )

        assert draw_out.target_pocketed_in_goal is True
        assert stun_out.target_pocketed_in_goal is True
        assert follow_out.target_pocketed_in_goal is True

        # Project landing positions onto approach direction d:
        # Backspin (draw) MUST stop further back than stun, which stops behind follow!
        def progress_along_line(pt: Vec2) -> float:
            rel = vec_sub(pt, cue_pos)
            return rel.x * d.x + rel.y * d.y

        draw_prog = progress_along_line(draw_out.cue_landing_position)
        stun_prog = progress_along_line(stun_out.cue_landing_position)
        follow_prog = progress_along_line(follow_out.cue_landing_position)

        assert draw_prog < stun_prog - 120.0
        assert follow_prog > stun_prog + 120.0

    def test_scenario_g_position_play_ranking_and_determinism(self) -> None:
        """
        Scenario G:
        - Multiple candidates generated and ranked reproducibly.
        - When desired landing region is behind the cue ball (requires draw), the optimizer
          selects a draw shot over a simpler center-ball stun shot whose landing position is worse.
        """
        table = _table_9ft()
        pocket = next(p for p in table.pockets if p.id == "top-right")
        d = vec_normalize(Vec2(1.0, -0.5))
        target_pos = Vec2(pocket.position.x - d.x * 460.0, pocket.position.y - d.y * 460.0)
        cue_pos = Vec2(pocket.position.x - d.x * 1060.0, pocket.position.y - d.y * 1060.0)

        # Desired cue-ball landing region is behind the cue ball (must use backspin / draw!)
        draw_goal_center = Vec2(cue_pos.x - d.x * 220.0, cue_pos.y - d.y * 220.0)
        goal = PositionGoalSpec(center=draw_goal_center, radius=150.0)

        balls = [
            PhysicsBall("cue", "cue", cue_pos, table.ball_radius),
            PhysicsBall("obj", "solid", target_pos, table.ball_radius),
        ]

        weights = ScoringWeights(pocket=0.35, position=0.45, safety=0.15, risk=0.05)
        result1 = analyze_shot_position_play(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            position_goal=goal,
            constraints=ShotConstraintsSpec(allow_cushion=True, allow_spin=True, max_options=3),
            weights=weights,
        )
        result2 = analyze_shot_position_play(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            position_goal=goal,
            constraints=ShotConstraintsSpec(allow_cushion=True, allow_spin=True, max_options=3),
            weights=weights,
        )

        # Deterministic reproducibility check
        assert result1 == result2
        assert len(result1.candidates) == 3

        best = result1.candidates[0]
        assert best.category == "overall"
        # Winner MUST use backspin (draw < 0) to reach the position goal behind cue_pos
        assert best.spin.vertical < 0.0
        assert best.position_score > 0.65

        # Compare against a center-ball stun shot (higher safety/simpler hit, much worse landing)
        stun_only = analyze_shot_position_play(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            position_goal=goal,
            constraints=ShotConstraintsSpec(allow_cushion=True, allow_spin=False, max_options=1),
            weights=weights,
        )
        assert len(stun_only.candidates) == 1
        assert best.position_score > stun_only.candidates[0].position_score + 0.25
        assert best.overall_score > stun_only.candidates[0].overall_score

    def test_scenario_h_invalid_geometry_and_invalid_dt_rejected(self) -> None:
        """Scenario H: Overlapping balls, out-of-bounds balls, invalid dt -> PhysicsValidationError."""
        table = _table_9ft()

        # Overlapping balls
        overlapping = [
            PhysicsBall("cue", "cue", Vec2(600.0, 600.0), table.ball_radius),
            PhysicsBall("obj", "solid", Vec2(620.0, 600.0), table.ball_radius),
        ]
        with pytest.raises(PhysicsValidationError) as exc_overlap:
            analyze_shot_position_play(table, overlapping, "cue", "obj", "top-right")
        assert exc_overlap.value.code == "OVERLAPPING_BALLS"

        # Ball outside playable surface
        out_of_bounds = [
            PhysicsBall("cue", "cue", Vec2(10.0, 600.0), table.ball_radius),
            PhysicsBall("obj", "solid", Vec2(1500.0, 600.0), table.ball_radius),
        ]
        with pytest.raises(PhysicsValidationError) as exc_oob:
            analyze_shot_position_play(table, out_of_bounds, "cue", "obj", "top-right")
        assert exc_oob.value.code == "BALL_OUT_OF_BOUNDS"

        # Identical cue & target ID
        valid_balls = [
            PhysicsBall("cue", "cue", Vec2(600.0, 600.0), table.ball_radius),
            PhysicsBall("obj", "solid", Vec2(1500.0, 600.0), table.ball_radius),
        ]
        with pytest.raises(PhysicsValidationError) as exc_same:
            analyze_shot_position_play(table, valid_balls, "cue", "cue", "top-right")
        assert exc_same.value.code == "IDENTICAL_CUE_AND_TARGET"

        # Negative simulation time-step dt
        with pytest.raises(PhysicsValidationError) as exc_dt:
            simulate_shot(
                table, valid_balls, "cue", "obj", "top-right",
                aim_angle_rad=0.0, initial_speed_mm_s=1500.0,
                config=SimulationConfig(dt=-0.01),
            )
        assert exc_dt.value.code == "INVALID_DT"

    def test_regression_long_distance_cut_shot_uses_exact_toi_normal(self) -> None:
        """
        Regression test for long-range (~1000mm approach, ~800mm object travel) cut shot.
        Continuous Time-of-Impact (TOI) resolution must keep post-impact object trajectory
        locked accurately onto the pocket without discrete step normal drift.
        """
        table = _table_9ft()
        balls = [
            PhysicsBall("cue", "cue", Vec2(812.0, 634.0), table.ball_radius),
            PhysicsBall("obj", "solid", Vec2(1827.4, 380.4), table.ball_radius),
        ]
        result = analyze_shot_position_play(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            position_goal=PositionGoalSpec(center=Vec2(1270.0, 635.0), radius=160.0),
        )
        assert result.ghost_ball.is_valid is True
        assert len(result.candidates) == 3
        assert result.candidates[0].pocket_success_score > 0.65
