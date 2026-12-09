from __future__ import annotations

from dataclasses import dataclass
import math

from app.physics.geometry.vector import vec_distance, vec_length
from app.physics.models import PhysicsPocket, PhysicsTable, Vec2


@dataclass(frozen=True)
class CushionResolution:
    hit_cushion: bool
    position: Vec2
    velocity: Vec2
    remaining_horizontal_spin: float
    rail_name: str | None = None


def check_pocket_capture(
    position: Vec2,
    table: PhysicsTable,
) -> PhysicsPocket | None:
    """
    Determine whether a ball center has entered a pocket capture zone.
    Uses 0.92 * pocket.radius so corner & side pockets capture cleanly without false grabs.
    """
    for pocket in table.pockets:
        if vec_distance(position, pocket.position) <= pocket.radius * 0.92:
            return pocket
    return None


def _is_inside_pocket_jaw_opening(position: Vec2, table: PhysicsTable) -> bool:
    """Allow balls heading into a pocket mouth to pass past the nominal cushion line."""
    for pocket in table.pockets:
        if vec_distance(position, pocket.position) <= pocket.radius * 1.12:
            return True
    return False


def _enforce_passive_energy_bound(
    incoming_speed: float,
    vx: float,
    vy: float,
    restitution: float,
) -> Vec2:
    """
    Ensure a passive cushion NEVER increases total kinetic energy of the ball,
    even when simplified horizontal English deflection is applied.
    """
    out_speed = math.hypot(vx, vy)
    max_allowed_speed = incoming_speed * min(1.0, max(restitution, 0.98))
    if out_speed > max_allowed_speed and out_speed > 1e-9:
        scale = max_allowed_speed / out_speed
        return Vec2(vx * scale, vy * scale)
    return Vec2(vx, vy)


def resolve_cushion_collision(
    position: Vec2,
    velocity: Vec2,
    ball_radius: float,
    table: PhysicsTable,
    restitution: float = 0.78,
    horizontal_spin: float = 0.0,
    english_deflection: float = 0.24,
) -> CushionResolution:
    """
    Resolve passive ball-cushion reflection against the 4 rails.

    Coordinate convention:
    - Top rail:    y = ball_radius      (inward normal = (0, +1))
    - Bottom rail: y = height - radius  (inward normal = (0, -1))
    - Left rail:   x = ball_radius      (inward normal = (+1, 0))
    - Right rail:  x = width - radius   (inward normal = (-1, 0))

    Horizontal spin (English in [-1, 1]):
    - Positive (+1, right English) adds clockwise throw relative to rail normal.
    - Outgoing speed is strictly bounded <= incoming speed (passive cushion model).
    """
    if not (0.0 <= restitution <= 1.0):
        raise ValueError("Cushion restitution must lie in [0.0, 1.0].")

    if _is_inside_pocket_jaw_opening(position, table):
        return CushionResolution(
            hit_cushion=False,
            position=position,
            velocity=velocity,
            remaining_horizontal_spin=horizontal_spin,
        )

    incoming_speed = vec_length(velocity)
    x, y = position.x, position.y
    vx, vy = velocity.x, velocity.y
    spin_h = horizontal_spin
    hit = False
    rail_name: str | None = None

    min_x = ball_radius
    max_x = table.width - ball_radius
    min_y = ball_radius
    max_y = table.height - ball_radius

    # Left rail (normal +X)
    if x < min_x:
        x = min_x
        if vx < 0.0:
            normal_impact = abs(vx)
            vx = normal_impact * restitution
            vy = vy * 0.96 - spin_h * english_deflection * normal_impact
            spin_h *= 0.45
            hit = True
            rail_name = "left"

    # Right rail (normal -X)
    elif x > max_x:
        x = max_x
        if vx > 0.0:
            normal_impact = abs(vx)
            vx = -normal_impact * restitution
            vy = vy * 0.96 + spin_h * english_deflection * normal_impact
            spin_h *= 0.45
            hit = True
            rail_name = "right"

    # Top rail (normal +Y)
    if y < min_y:
        y = min_y
        if vy < 0.0:
            normal_impact = abs(vy)
            vy = normal_impact * restitution
            vx = vx * 0.96 + spin_h * english_deflection * normal_impact
            spin_h *= 0.45
            hit = True
            rail_name = "top"

    # Bottom rail (normal -Y)
    elif y > max_y:
        y = max_y
        if vy > 0.0:
            normal_impact = abs(vy)
            vy = -normal_impact * restitution
            vx = vx * 0.96 - spin_h * english_deflection * normal_impact
            spin_h *= 0.45
            hit = True
            rail_name = "bottom"

    if not hit:
        return CushionResolution(
            hit_cushion=False,
            position=Vec2(x, y),
            velocity=velocity,
            remaining_horizontal_spin=horizontal_spin,
        )

    bounded_vel = _enforce_passive_energy_bound(incoming_speed, vx, vy, restitution)
    return CushionResolution(
        hit_cushion=True,
        position=Vec2(x, y),
        velocity=bounded_vel,
        remaining_horizontal_spin=spin_h,
        rail_name=rail_name,
    )
