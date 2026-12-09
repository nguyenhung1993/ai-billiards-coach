from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


TableSizeKey = Literal["7ft", "8ft", "9ft"]
PocketType = Literal["corner", "side"]
BallType = Literal["cue", "solid", "stripe", "eight"]


class Point2D(BaseModel):
    x: float
    y: float


class PocketSchema(BaseModel):
    id: str
    type: PocketType
    position: Point2D
    radius: float = Field(gt=0)


class TableSchema(BaseModel):
    id: str
    type: Literal["pool"] = "pool"
    size_key: TableSizeKey = Field(default="9ft", alias="sizeKey")
    width: float = Field(gt=0)
    height: float = Field(gt=0)
    unit: Literal["mm"] = "mm"
    ball_radius: float = Field(default=28.575, gt=0, alias="ballRadius")
    pockets: list[PocketSchema]
    calibration_matrix: list[list[float]] | None = Field(default=None, alias="calibrationMatrix")

    model_config = {"populate_by_name": True}


TABLE_PRESETS_MM: dict[TableSizeKey, tuple[float, float]] = {
    "7ft": (1981.0, 991.0),
    "8ft": (2235.0, 1118.0),
    "9ft": (2540.0, 1270.0),
}

DEFAULT_BALL_RADIUS_MM: float = 28.575
CORNER_POCKET_RADIUS_MM: float = 57.0
SIDE_POCKET_RADIUS_MM: float = 62.0


def build_standard_pockets(width_mm: float, height_mm: float) -> list[PocketSchema]:
    """Generate the 6 canonical pocket coordinates in mm (origin top-left)."""
    return [
        PocketSchema(
            id="top-left",
            type="corner",
            position=Point2D(x=0.0, y=0.0),
            radius=CORNER_POCKET_RADIUS_MM,
        ),
        PocketSchema(
            id="top-middle",
            type="side",
            position=Point2D(x=width_mm / 2.0, y=0.0),
            radius=SIDE_POCKET_RADIUS_MM,
        ),
        PocketSchema(
            id="top-right",
            type="corner",
            position=Point2D(x=width_mm, y=0.0),
            radius=CORNER_POCKET_RADIUS_MM,
        ),
        PocketSchema(
            id="bottom-left",
            type="corner",
            position=Point2D(x=0.0, y=height_mm),
            radius=CORNER_POCKET_RADIUS_MM,
        ),
        PocketSchema(
            id="bottom-middle",
            type="side",
            position=Point2D(x=width_mm / 2.0, y=height_mm),
            radius=SIDE_POCKET_RADIUS_MM,
        ),
        PocketSchema(
            id="bottom-right",
            type="corner",
            position=Point2D(x=width_mm, y=height_mm),
            radius=CORNER_POCKET_RADIUS_MM,
        ),
    ]
