from __future__ import annotations

import math

import pytest

from app.physics.collision.elastic import resolve_ball_ball_collision
from app.physics.cushion.rail import resolve_cushion_collision
from app.physics.geometry.vector import (
    angle_between,
    find_ball_overlaps,
    line_circle_intersections,
    project_point_onto_segment,
    segment_circle_collision,
    segments_intersect,
    vec_add,
    vec_cross,
    vec_distance,
    vec_dot,
    vec_length,
    vec_normalize,
    vec_sub,
)
from app.physics.models import (
    PhysicsBall,
    PhysicsPocket,
    PhysicsTable,
    SimulationConfig,
    Vec2,
)
from app.physics.simulation.simulator import simulate_shot


def _standard_9ft_table() -> PhysicsTable:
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


class TestVectorGeometry:
    def test_vector_algebra_and_angles(self) -> None:
        a = Vec2(3.0, 4.0)
        b = Vec2(-4.0, 3.0)

        assert vec_add(a, b) == Vec2(-1.0, 7.0)
        assert vec_sub(a, b) == Vec2(7.0, 1.0)
        assert vec_length(a) == pytest.approx(5.0)
        assert vec_dot(a, b) == pytest.approx(0.0)
        assert vec_cross(a, b) == pytest.approx(25.0)
        assert angle_between(a, b) == pytest.approx(math.pi / 2.0, abs=1e-6)

        unit = vec_normalize(a)
        assert vec_length(unit) == pytest.approx(1.0, abs=1e-9)
        assert unit.x == pytest.approx(0.6)
        assert unit.y == pytest.approx(0.8)

    def test_line_and_segment_circle_intersections(self) -> None:
        hits = line_circle_intersections(
            line_point=Vec2(0.0, 0.0),
            line_dir=Vec2(1.0, 0.0),
            circle_center=Vec2(100.0, 0.0),
            radius=25.0,
        )
        assert len(hits) == 2
        assert hits[0].x == pytest.approx(75.0, abs=1e-6)
        assert hits[1].x == pytest.approx(125.0, abs=1e-6)

        collides, dist, closest = segment_circle_collision(
            seg_start=Vec2(0.0, 0.0),
            seg_end=Vec2(200.0, 0.0),
            circle_center=Vec2(100.0, 10.0),
            radius=25.0,
        )
        assert collides is True
        assert dist == pytest.approx(10.0, abs=1e-6)
        assert closest.x == pytest.approx(100.0, abs=1e-6)

        proj, t = project_point_onto_segment(Vec2(300.0, 50.0), Vec2(0.0, 0.0), Vec2(100.0, 0.0))
        assert t == pytest.approx(1.0)
        assert proj == Vec2(100.0, 0.0)

    def test_segments_intersect_and_ball_overlaps(self) -> None:
        assert segments_intersect(Vec2(0, 0), Vec2(10, 10), Vec2(0, 10), Vec2(10, 0)) is True
        assert segments_intersect(Vec2(0, 0), Vec2(10, 0), Vec2(0, 5), Vec2(10, 5)) is False

        balls = [
            PhysicsBall("b1", "cue", Vec2(500.0, 500.0), 28.575),
            PhysicsBall("b2", "solid", Vec2(540.0, 500.0), 28.575),
            PhysicsBall("b3", "solid", Vec2(900.0, 500.0), 28.575),
        ]
        assert find_ball_overlaps(balls) == [("b1", "b2")]


class TestElasticCollisionAndFriction:
    def test_head_on_perfectly_elastic_collision_transfers_all_velocity(self) -> None:
        r = 28.575
        col = resolve_ball_ball_collision(
            pos_a=Vec2(500.0, 500.0),
            vel_a=Vec2(1500.0, 0.0),
            radius_a=r,
            pos_b=Vec2(500.0 + 2 * r - 0.5, 500.0),
            vel_b=Vec2(0.0, 0.0),
            radius_b=r,
            restitution=1.0,
        )
        assert col.collided is True
        assert col.vel_a.x == pytest.approx(0.0, abs=1e-6)
        assert col.vel_a.y == pytest.approx(0.0, abs=1e-6)
        assert col.vel_b.x == pytest.approx(1500.0, abs=1e-6)
        assert col.vel_b.y == pytest.approx(0.0, abs=1e-6)

    def test_inelastic_oblique_collision_conserves_momentum_and_dissipates_energy(self) -> None:
        r = 28.575
        v_a = Vec2(1400.0, 200.0)
        v_b = Vec2(-100.0, 50.0)
        # Position B at 30 degrees ahead of A with slight overlap
        angle = math.radians(30.0)
        dist = 2 * r - 0.4
        pos_a = Vec2(600.0, 600.0)
        pos_b = Vec2(pos_a.x + dist * math.cos(angle), pos_a.y + dist * math.sin(angle))

        col = resolve_ball_ball_collision(pos_a, v_a, r, pos_b, v_b, r, restitution=0.92)
        assert col.collided is True

        # Exact linear momentum conservation (equal masses)
        p_before = vec_add(v_a, v_b)
        p_after = vec_add(col.vel_a, col.vel_b)
        assert p_after.x == pytest.approx(p_before.x, abs=1e-6)
        assert p_after.y == pytest.approx(p_before.y, abs=1e-6)

        # Kinetic energy strictly decreases for e < 1
        ke_before = vec_length(v_a) ** 2 + vec_length(v_b) ** 2
        ke_after = vec_length(col.vel_a) ** 2 + vec_length(col.vel_b) ** 2
        assert ke_after < ke_before

        # Balls are cleanly separated after resolution
        assert vec_distance(col.pos_a, col.pos_b) >= 2 * r - 1e-4

    def test_separating_balls_do_not_collide(self) -> None:
        r = 28.575
        col = resolve_ball_ball_collision(
            pos_a=Vec2(500.0, 500.0),
            vel_a=Vec2(-500.0, 0.0),
            radius_a=r,
            pos_b=Vec2(500.0 + 2 * r - 0.2, 500.0),
            vel_b=Vec2(500.0, 0.0),
            radius_b=r,
            restitution=0.93,
        )
        assert col.collided is False
        assert col.vel_a == Vec2(-500.0, 0.0)
        assert col.vel_b == Vec2(500.0, 0.0)

    def test_rolling_friction_matches_analytical_stopping_distance(self) -> None:
        table = _standard_9ft_table()
        balls = [
            PhysicsBall("cue", "cue", Vec2(300.0, 635.0), table.ball_radius),
            PhysicsBall("obj", "solid", Vec2(2100.0, 300.0), table.ball_radius),
        ]
        v0 = 900.0  # mm/s
        decel = 450.0  # mm/s^2 -> analytical stop distance = v0^2 / (2a) = 900 mm
        cfg = SimulationConfig(
            dt=0.002,
            rolling_deceleration_mm_s2=decel,
            stop_speed_mm_s=5.0,
        )
        outcome = simulate_shot(
            table=table,
            balls=balls,
            cue_ball_id="cue",
            target_ball_id="obj",
            target_pocket_id="top-right",
            aim_angle_rad=0.0,
            initial_speed_mm_s=v0,
            config=cfg,
        )
        travel = outcome.cue_landing_position.x - 300.0
        assert travel == pytest.approx(900.0, rel=0.02)
        assert outcome.cue_landing_position.y == pytest.approx(635.0, abs=0.5)
        assert outcome.timed_out is False

    def test_passive_cushion_never_increases_energy_even_with_english(self) -> None:
        table = _standard_9ft_table()
        v_in = Vec2(800.0, -1000.0)
        speed_in = vec_length(v_in)

        res = resolve_cushion_collision(
            position=Vec2(1000.0, 20.0),  # past top rail (y < 28.575)
            velocity=v_in,
            ball_radius=table.ball_radius,
            table=table,
            restitution=0.78,
            horizontal_spin=1.0,
            english_deflection=0.25,
        )
        assert res.hit_cushion is True
        assert res.rail_name == "top"
        assert res.velocity.y > 0.0  # reflected downward into table
        assert res.position.y == pytest.approx(table.ball_radius)
        assert vec_length(res.velocity) <= speed_in + 1e-6
