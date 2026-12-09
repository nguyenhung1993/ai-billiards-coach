from __future__ import annotations

from dataclasses import dataclass
import math

from app.physics.geometry.vector import (
    EPSILON,
    vec_add,
    vec_dot,
    vec_length,
    vec_scale,
    vec_sub,
)
from app.physics.models import Vec2


def compute_swept_ball_toi(
    pos_a0: Vec2,
    vel_a: Vec2,
    radius_a: float,
    pos_b0: Vec2,
    vel_b: Vec2,
    radius_b: float,
    dt: float,
) -> float | None:
    """
    Compute exact analytical Time-of-Impact t_hit in [0, dt] when two moving circles
    first become tangent, preventing discrete time-step normal angle drift on long shots.
    Returns None if the balls do not collide within [0, dt].
    """
    dp = vec_sub(pos_a0, pos_b0)
    dv = vec_sub(vel_a, vel_b)
    combined_r = radius_a + radius_b

    c = vec_dot(dp, dp) - combined_r * combined_r
    b = 2.0 * vec_dot(dp, dv)
    a = vec_dot(dv, dv)

    # Already touching/overlapping and approaching
    if c <= 0.0:
        return 0.0 if b < 0.0 else None

    if a <= EPSILON or b >= 0.0:
        return None

    discriminant = b * b - 4.0 * a * c
    if discriminant < 0.0:
        return None

    t_hit = (-b - math.sqrt(discriminant)) / (2.0 * a)
    if 0.0 <= t_hit <= dt:
        return t_hit
    return None


@dataclass(frozen=True)
class CollisionResolution:
    collided: bool
    pos_a: Vec2
    pos_b: Vec2
    vel_a: Vec2
    vel_b: Vec2
    collision_normal: Vec2
    normal_impact_speed: float


def resolve_ball_ball_collision(
    pos_a: Vec2,
    vel_a: Vec2,
    radius_a: float,
    pos_b: Vec2,
    vel_b: Vec2,
    radius_b: float,
    restitution: float = 0.93,
) -> CollisionResolution:
    """
    Resolve an equal-mass 2D translational collision between ball A and ball B.

    Normal sign convention (documented & verified):
        collision_normal = normalize(pos_a - pos_b)  # unit vector pointing FROM B TOWARD A

    Relative velocity:
        relative_velocity = vel_a - vel_b
        normal_speed = dot(relative_velocity, collision_normal)

    When A and B are approaching, `normal_speed < 0`.
    When `normal_speed >= 0`, balls are already separating -> velocities remain unchanged.

    Impulse (equal mass):
        impulse = -(1 + restitution) * normal_speed / 2
        new_vel_a = vel_a + impulse * collision_normal
        new_vel_b = vel_b - impulse * collision_normal

    Guarantees:
    - Exact linear momentum conservation: new_vel_a + new_vel_b == vel_a + vel_b.
    - Non-increasing kinetic energy for all restitution in [0, 1].
    - Positional separation prevents overlapping balls from tunneling or sticking.
    """
    if not (0.0 <= restitution <= 1.0):
        raise ValueError("Restitution must lie in [0.0, 1.0].")

    diff = vec_sub(pos_a, pos_b)
    dist = vec_length(diff)
    min_dist = radius_a + radius_b

    if dist >= min_dist - 1e-6:
        return CollisionResolution(
            collided=False,
            pos_a=pos_a,
            pos_b=pos_b,
            vel_a=vel_a,
            vel_b=vel_b,
            collision_normal=Vec2(1.0, 0.0),
            normal_impact_speed=0.0,
        )

    if dist < EPSILON:
        # Degenerate exact overlap fallback
        normal = Vec2(1.0, 0.0)
        penetration = min_dist
    else:
        normal = Vec2(diff.x / dist, diff.y / dist)
        penetration = min_dist - dist

    # Separate overlapping balls symmetrically so they sit cleanly tangent
    half_sep = 0.5 * penetration + 1e-4
    sep_vec = vec_scale(normal, half_sep)
    new_pos_a = vec_add(pos_a, sep_vec)
    new_pos_b = vec_sub(pos_b, sep_vec)

    relative_velocity = vec_sub(vel_a, vel_b)
    normal_speed = vec_dot(relative_velocity, normal)

    if normal_speed >= 0.0:
        return CollisionResolution(
            collided=False,
            pos_a=new_pos_a,
            pos_b=new_pos_b,
            vel_a=vel_a,
            vel_b=vel_b,
            collision_normal=normal,
            normal_impact_speed=0.0,
        )

    impulse = -(1.0 + restitution) * normal_speed / 2.0
    new_vel_a = vec_add(vel_a, vec_scale(normal, impulse))
    new_vel_b = vec_sub(vel_b, vec_scale(normal, impulse))

    return CollisionResolution(
        collided=True,
        pos_a=new_pos_a,
        pos_b=new_pos_b,
        vel_a=new_vel_a,
        vel_b=new_vel_b,
        collision_normal=normal,
        normal_impact_speed=abs(normal_speed),
    )
