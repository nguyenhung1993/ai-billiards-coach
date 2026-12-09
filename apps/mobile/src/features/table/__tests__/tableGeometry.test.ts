import {
  clampBallPositionToTable,
  computeTableViewport,
  createPositionGoalFromPreset,
  findNonOverlappingSpot,
  findOverlappingBallPairs,
  hitTestBall,
  hitTestPocket,
  screenPxToTableMm,
  tableMmToScreenPx,
} from "@/features/table/tableGeometry";
import { createPoolTable, type Ball } from "@/types/domain";

describe("tableGeometry", () => {
  const table = createPoolTable("9ft");

  it("maps mm -> screen px -> mm accurately including zoom and pan", () => {
    const vp = computeTableViewport({
      canvasWidth: 400,
      canvasHeight: 220,
      table,
      zoom: 1.5,
      panX: 12,
      panY: -8,
    });

    const original = { x: 1270, y: 635 };
    const screen = tableMmToScreenPx(original, vp);
    const recovered = screenPxToTableMm(screen, vp);

    expect(recovered.x).toBeCloseTo(original.x, 3);
    expect(recovered.y).toBeCloseTo(original.y, 3);
  });

  it("clamps dragged ball coordinates strictly within valid table boundaries", () => {
    const clampedTopLeft = clampBallPositionToTable({ x: -100, y: -50 }, table);
    expect(clampedTopLeft.x).toBeCloseTo(table.ballRadius, 1);
    expect(clampedTopLeft.y).toBeCloseTo(table.ballRadius, 1);

    const clampedBottomRight = clampBallPositionToTable({ x: 4000, y: 2000 }, table);
    expect(clampedBottomRight.x).toBeCloseTo(table.width - table.ballRadius, 1);
    expect(clampedBottomRight.y).toBeCloseTo(table.height - table.ballRadius, 1);
  });

  it("detects overlapping balls and finds non-overlapping placement spots", () => {
    const balls: Ball[] = [
      { id: "b1", type: "cue", position: { x: 500, y: 500 }, radius: table.ballRadius },
      { id: "b2", type: "solid", position: { x: 520, y: 505 }, radius: table.ballRadius },
    ];
    const overlaps = findOverlappingBallPairs(balls);
    expect(overlaps).toEqual([["b1", "b2"]]);

    const freeSpot = findNonOverlappingSpot({ x: 500, y: 500 }, balls, table);
    const distToB1 = Math.hypot(freeSpot.x - 500, freeSpot.y - 500);
    expect(distToB1).toBeGreaterThanOrEqual(table.ballRadius * 2);
  });

  it("hit-tests balls and pockets accurately in screen space", () => {
    const vp = computeTableViewport({ canvasWidth: 500, canvasHeight: 280, table });
    const ball: Ball = {
      id: "cue_1",
      type: "cue",
      position: { x: 800, y: 600 },
      radius: table.ballRadius,
    };

    const ballPx = tableMmToScreenPx(ball.position, vp);
    expect(hitTestBall(ballPx, [ball], vp)?.id).toBe("cue_1");

    const pocket = table.pockets.find((p) => p.id === "top-right")!;
    const pocketPx = tableMmToScreenPx(pocket.position, vp);
    expect(hitTestPocket(pocketPx, table, vp)?.id).toBe("top-right");
  });

  it("generates all 4 position goal presets within valid table coordinates", () => {
    const balls: Ball[] = [
      { id: "a", type: "cue", position: { x: 600, y: 635 }, radius: table.ballRadius },
      { id: "b", type: "solid", position: { x: 1600, y: 400 }, radius: table.ballRadius },
      { id: "next", type: "stripe", position: { x: 1800, y: 900 }, radius: table.ballRadius },
    ];

    const center = createPositionGoalFromPreset({
      preset: "table-center",
      table,
      balls,
      cueBallId: "a",
      targetBallId: "b",
    });
    expect(center.center.x).toBeCloseTo(table.width / 2, 1);
    expect(center.center.y).toBeCloseTo(table.height / 2, 1);

    const nearNext = createPositionGoalFromPreset({
      preset: "near-next-ball",
      table,
      balls,
      cueBallId: "a",
      targetBallId: "b",
    });
    // Must stay near the next ball (1800, 900), shifted ~240 mm toward center
    expect(Math.hypot(nearNext.center.x - 1800, nearNext.center.y - 900)).toBeCloseTo(240, 0);

    const nearRegion = createPositionGoalFromPreset({
      preset: "near-region",
      table,
      balls,
      cueBallId: "a",
      targetBallId: "b",
    });
    expect(nearRegion.center.x).toBeGreaterThan(table.width * 0.5);

    const custom = createPositionGoalFromPreset({
      preset: "custom",
      table,
      balls,
      cueBallId: "a",
      targetBallId: "b",
      currentGoal: { center: { x: 900, y: 500 }, radius: 120 },
    });
    expect(custom.center).toEqual({ x: 900, y: 500 });
    expect(custom.radius).toBe(120);
  });
});
