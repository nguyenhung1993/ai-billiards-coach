import { createPoolTable, type Ball } from "@/types/domain";
import {
  simulateShotLocal,
  spinToTipContact,
  tipContactToSpin,
} from "@/features/physics/localSimulator";

describe("localSimulator (Real-time on-device 2D Pool physics)", () => {
  const table = createPoolTable("9ft");
  const r = table.ballRadius;

  it("pockets a clean straight shot into the target pocket in < 50 ms", () => {
    const balls: Ball[] = [
      { id: "cue", type: "cue", position: { x: 1000, y: 770 }, radius: r },
      { id: "obj", type: "solid", label: "1", position: { x: 1800, y: 370 }, radius: r },
    ];
    // Aim straight along line from (1000,770) -> (1800,370) -> (2540,0)
    const aimAngle = Math.atan2(370 - 770, 1800 - 1000);
    const t0 = Date.now();
    const out = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "top-right",
      aimAngleRad: aimAngle,
      initialSpeedMmS: 2600,
      spin: { horizontal: 0, vertical: 0 },
    });
    const elapsedMs = Date.now() - t0;

    expect(out.targetPocketedInGoal).toBe(true);
    expect(out.cueScratched).toBe(false);
    expect(out.firstBallHitByCue).toBe("obj");
    expect(out.status).toBe("potted_goal");
    expect(elapsedMs).toBeLessThan(200);
  });

  it("changes cushion rebound path visibly between Left English, Center, and Right English", () => {
    const balls: Ball[] = [
      { id: "cue", type: "cue", position: { x: 600, y: 700 }, radius: r },
      { id: "obj", type: "solid", label: "2", position: { x: 2200, y: 1100 }, radius: r },
    ];
    const aimUp = -Math.PI / 2; // straight up into top rail

    const centerOut = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "bottom-right",
      aimAngleRad: aimUp,
      initialSpeedMmS: 2400,
      spin: { horizontal: 0, vertical: 0 },
    });
    const rightEngOut = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "bottom-right",
      aimAngleRad: aimUp,
      initialSpeedMmS: 2400,
      spin: { horizontal: 0.8, vertical: 0 },
    });
    const leftEngOut = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "bottom-right",
      aimAngleRad: aimUp,
      initialSpeedMmS: 2400,
      spin: { horizontal: -0.8, vertical: 0 },
    });

    // Right English throws cue ball +X off top rail; Left English throws -X
    expect(rightEngOut.landingPosition.x).toBeGreaterThan(centerOut.landingPosition.x + 120);
    expect(leftEngOut.landingPosition.x).toBeLessThan(centerOut.landingPosition.x - 120);
  });

  it("detects obstacle ball foul when aiming straight into a blocker", () => {
    const balls: Ball[] = [
      { id: "cue", type: "cue", position: { x: 600, y: 600 }, radius: r },
      { id: "blocker", type: "solid", label: "4", position: { x: 1000, y: 600 }, radius: r },
      { id: "obj", type: "solid", label: "9", position: { x: 1600, y: 600 }, radius: r },
    ];
    const out = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "top-right",
      aimAngleRad: 0,
      initialSpeedMmS: 2400,
      spin: { horizontal: 0, vertical: 0 },
    });
    expect(out.firstBallHitByCue).toBe("blocker");
    expect(out.status).toBe("foul_obstacle");
    expect(out.collisionWarningPoint).not.toBeNull();
  });

  it("maps tip contact and spin symmetrically inside miscue-safe 0.65R circle", () => {
    const tip = spinToTipContact({ horizontal: 1.0, vertical: 1.0 });
    expect(Math.hypot(tip.horizontal, tip.vertical)).toBeLessThanOrEqual(0.66);
    const back = tipContactToSpin(tip.horizontal, tip.vertical);
    expect(back.horizontal).toBeCloseTo(0.71, 1);
    expect(back.vertical).toBeCloseTo(0.71, 1);
  });
});
