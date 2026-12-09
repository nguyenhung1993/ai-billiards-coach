import type {
  Ball,
  Pocket,
  Point2D,
  PositionGoal,
  Table,
} from "@/types/domain";

export type PositionGoalPresetKey =
  | "near-next-ball"
  | "table-center"
  | "near-region"
  | "custom";

export type TableViewport = {
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly railThicknessPx: number;
  readonly playOriginX: number;
  readonly playOriginY: number;
  readonly playWidthPx: number;
  readonly playHeightPx: number;
  readonly scalePxPerMm: number;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
};

export const RAIL_RATIO = 0.068;
export const DEFAULT_POSITION_GOAL_RADIUS_MM = 150;
export const MIN_POSITION_GOAL_RADIUS_MM = 70;
export const MAX_POSITION_GOAL_RADIUS_MM = 320;

/**
 * Computes screen-space playing surface layout with zoom & pan support.
 * Coordinate origin (0, 0) mm maps to (playOriginX, playOriginY) px.
 */
export function computeTableViewport(params: {
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly table: Table;
  readonly zoom?: number;
  readonly panX?: number;
  readonly panY?: number;
}): TableViewport {
  const { canvasWidth, canvasHeight, table } = params;
  const zoom = Math.max(1, Math.min(params.zoom ?? 1, 3.0));
  const panX = params.panX ?? 0;
  const panY = params.panY ?? 0;

  if (canvasWidth <= 0 || canvasHeight <= 0) {
    return {
      canvasWidth: 1,
      canvasHeight: 1,
      railThicknessPx: 8,
      playOriginX: 8,
      playOriginY: 8,
      playWidthPx: 1,
      playHeightPx: 1,
      scalePxPerMm: 0.1,
      zoom,
      panX,
      panY,
    };
  }

  const padding = 10;
  const availW = Math.max(canvasWidth - padding * 2, 10);
  const availH = Math.max(canvasHeight - padding * 2, 10);

  // Outer table frame includes rails on all 4 sides
  const frameFactor = 1 + 2 * RAIL_RATIO;
  const tableAspect = table.width / table.height;
  const availAspect = availW / availH;

  let basePlayW: number;
  let basePlayH: number;
  if (tableAspect > availAspect) {
    basePlayW = availW / frameFactor;
    basePlayH = basePlayW / tableAspect;
  } else {
    basePlayH = availH / frameFactor;
    basePlayW = basePlayH * tableAspect;
  }

  const playWidthPx = basePlayW * zoom;
  const playHeightPx = basePlayH * zoom;
  const railThicknessPx = Math.max(10, Math.min(playWidthPx, playHeightPx) * RAIL_RATIO * 1.4);

  const playOriginX = (canvasWidth - playWidthPx) / 2 + panX;
  const playOriginY = (canvasHeight - playHeightPx) / 2 + panY;
  const scalePxPerMm = playWidthPx / table.width;

  return {
    canvasWidth,
    canvasHeight,
    railThicknessPx,
    playOriginX,
    playOriginY,
    playWidthPx,
    playHeightPx,
    scalePxPerMm,
    zoom,
    panX,
    panY,
  };
}

export function tableMmToScreenPx(ptMm: Point2D, viewport: TableViewport): Point2D {
  return {
    x: viewport.playOriginX + ptMm.x * viewport.scalePxPerMm,
    y: viewport.playOriginY + ptMm.y * viewport.scalePxPerMm,
  };
}

export function screenPxToTableMm(ptPx: Point2D, viewport: TableViewport): Point2D {
  const safeScale = Math.max(viewport.scalePxPerMm, 1e-6);
  return {
    x: (ptPx.x - viewport.playOriginX) / safeScale,
    y: (ptPx.y - viewport.playOriginY) / safeScale,
  };
}

export function clampBallPositionToTable(point: Point2D, table: Table, ballRadius?: number): Point2D {
  const r = ballRadius ?? table.ballRadius;
  const clampedX = Math.max(r, Math.min(table.width - r, point.x));
  const clampedY = Math.max(r, Math.min(table.height - r, point.y));
  return {
    x: Number(clampedX.toFixed(1)),
    y: Number(clampedY.toFixed(1)),
  };
}

export function clampPositionGoalToTable(goal: PositionGoal, table: Table): PositionGoal {
  const radius = Math.max(
    MIN_POSITION_GOAL_RADIUS_MM,
    Math.min(MAX_POSITION_GOAL_RADIUS_MM, goal.radius)
  );
  const margin = Math.min(radius * 0.45, Math.min(table.width, table.height) * 0.25);
  return {
    center: {
      x: Number(Math.max(margin, Math.min(table.width - margin, goal.center.x)).toFixed(1)),
      y: Number(Math.max(margin, Math.min(table.height - margin, goal.center.y)).toFixed(1)),
    },
    radius: Math.round(radius),
  };
}

export function distance2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function findOverlappingBallPairs(balls: readonly Ball[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < balls.length; i += 1) {
    const b1 = balls[i];
    if (!b1) continue;
    for (let j = i + 1; j < balls.length; j += 1) {
      const b2 = balls[j];
      if (!b2) continue;
      const minDist = (b1.radius + b2.radius) * 0.96;
      if (distance2D(b1.position, b2.position) < minDist) {
        pairs.push([b1.id, b2.id]);
      }
    }
  }
  return pairs;
}

/**
 * Finds the nearest valid non-overlapping spot on the table for adding a manual ball.
 */
export function findNonOverlappingSpot(
  preferred: Point2D,
  existingBalls: readonly Ball[],
  table: Table
): Point2D {
  const r = table.ballRadius;
  const minClearance = r * 2.15;

  const isFree = (pt: Point2D): boolean =>
    existingBalls.every((b) => distance2D(b.position, pt) >= minClearance);

  const clampedStart = clampBallPositionToTable(preferred, table, r);
  if (isFree(clampedStart)) return clampedStart;

  // Spiral search outward
  for (let step = 1; step <= 18; step += 1) {
    const dist = step * r * 1.6;
    for (let angleIdx = 0; angleIdx < 12; angleIdx += 1) {
      const theta = (angleIdx * Math.PI) / 6;
      const candidate = clampBallPositionToTable(
        {
          x: clampedStart.x + Math.cos(theta) * dist,
          y: clampedStart.y + Math.sin(theta) * dist,
        },
        table,
        r
      );
      if (isFree(candidate)) {
        return candidate;
      }
    }
  }
  return clampedStart;
}

export function hitTestBall(
  screenPt: Point2D,
  balls: readonly Ball[],
  viewport: TableViewport,
  minHitRadiusPx = 22
): Ball | null {
  let closest: Ball | null = null;
  let closestDist = Number.POSITIVE_INFINITY;

  for (const ball of balls) {
    const centerPx = tableMmToScreenPx(ball.position, viewport);
    const radiusPx = Math.max(ball.radius * viewport.scalePxPerMm * 1.45, minHitRadiusPx);
    const dist = distance2D(screenPt, centerPx);
    if (dist <= radiusPx && dist < closestDist) {
      closest = ball;
      closestDist = dist;
    }
  }
  return closest;
}

export function hitTestPocket(
  screenPt: Point2D,
  table: Table,
  viewport: TableViewport,
  minHitRadiusPx = 24
): Pocket | null {
  let closest: Pocket | null = null;
  let closestDist = Number.POSITIVE_INFINITY;

  for (const pocket of table.pockets) {
    const centerPx = tableMmToScreenPx(pocket.position, viewport);
    const radiusPx = Math.max(pocket.radius * viewport.scalePxPerMm * 1.35, minHitRadiusPx);
    const dist = distance2D(screenPt, centerPx);
    if (dist <= radiusPx && dist < closestDist) {
      closest = pocket;
      closestDist = dist;
    }
  }
  return closest;
}

export function hitTestPositionGoal(
  screenPt: Point2D,
  goal: PositionGoal | null,
  viewport: TableViewport
): boolean {
  if (!goal) return false;
  const centerPx = tableMmToScreenPx(goal.center, viewport);
  const hitRadiusPx = Math.max(goal.radius * viewport.scalePxPerMm, 26);
  return distance2D(screenPt, centerPx) <= hitRadiusPx;
}

/**
 * Generates one of the 4 Phase 5 desired cue-ball landing region presets.
 */
export function createPositionGoalFromPreset(params: {
  readonly preset: PositionGoalPresetKey;
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly cueBallId: string | null;
  readonly targetBallId: string | null;
  readonly currentGoal?: PositionGoal | null;
}): PositionGoal {
  const { preset, table, balls, cueBallId, targetBallId, currentGoal } = params;
  const radius = currentGoal?.radius ?? DEFAULT_POSITION_GOAL_RADIUS_MM;

  if (preset === "table-center") {
    return clampPositionGoalToTable(
      { center: { x: table.width / 2, y: table.height / 2 }, radius },
      table
    );
  }

  if (preset === "near-next-ball") {
    const nextBall = balls.find(
      (b) => b.id !== cueBallId && b.id !== targetBallId && b.type !== "cue"
    );
    if (nextBall) {
      // Aim for a comfortable shooting distance ~260 mm toward table center from next ball
      const centerX = table.width / 2;
      const centerY = table.height / 2;
      const dx = centerX - nextBall.position.x;
      const dy = centerY - nextBall.position.y;
      const len = Math.hypot(dx, dy) || 1;
      const offsetMm = 240;
      return clampPositionGoalToTable(
        {
          center: {
            x: nextBall.position.x + (dx / len) * offsetMm,
            y: nextBall.position.y + (dy / len) * offsetMm,
          },
          radius,
        },
        table
      );
    }
    // Fallback if only 2 balls exist: foot-spot staging zone
    return clampPositionGoalToTable(
      { center: { x: table.width * 0.65, y: table.height * 0.5 }, radius },
      table
    );
  }

  if (preset === "near-region") {
    // Upper-right staging zone (ideal angle for corner/side shots)
    return clampPositionGoalToTable(
      { center: { x: table.width * 0.72, y: table.height * 0.34 }, radius },
      table
    );
  }

  // Custom: keep existing or start near center-left
  return clampPositionGoalToTable(
    currentGoal ?? { center: { x: table.width * 0.42, y: table.height * 0.5 }, radius },
    table
  );
}

export const POCKET_LABELS_VI: Record<string, string> = {
  "top-left": "Lỗ góc trên-trái",
  "top-middle": "Lỗ giữa trên",
  "top-right": "Lỗ góc trên-phải",
  "bottom-left": "Lỗ góc dưới-trái",
  "bottom-middle": "Lỗ giữa dưới",
  "bottom-right": "Lỗ góc dưới-phải",
};
