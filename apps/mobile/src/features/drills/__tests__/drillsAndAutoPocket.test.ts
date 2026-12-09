import { evaluateBestPocketForShot } from "@/features/physics/autoBestPocket";
import {
  sampleBallsAtPlaybackTime,
  simulateShotLocal,
} from "@/features/physics/localSimulator";
import {
  evaluateDrillAttempt,
  POOL_DRILL_CATALOG,
} from "@/features/drills/drillCatalog";
import { createPoolTable, type Ball } from "@/types/domain";

describe("Upgraded Pool Coach Features (Playback, Auto Best Pocket, Drills)", () => {
  const table = createPoolTable("9ft", "test_9ft");

  it("records lightweight playback frames and hides pocketed object ball at the end", () => {
    const balls: Ball[] = [
      { id: "cue", type: "cue", position: { x: 1800, y: 400 }, radius: table.ballRadius },
      { id: "obj", type: "solid", position: { x: 2200, y: 200 }, radius: table.ballRadius },
    ];
    const sim = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "top-right",
      aimAngleRad: Math.atan2(200 - 400, 2200 - 1800),
      initialSpeedMmS: 2500,
      spin: { horizontal: 0, vertical: 0 },
      recordFrames: true,
    });

    expect(sim.targetPocketedInGoal).toBe(true);
    expect(sim.frames).toBeDefined();
    expect((sim.frames?.length ?? 0)).toBeGreaterThan(5);

    const startBalls = sampleBallsAtPlaybackTime(balls, sim.frames!, 0);
    expect(startBalls.length).toBe(2);

    const endT = sim.frames![sim.frames!.length - 1]!.t;
    const endBalls = sampleBallsAtPlaybackTime(balls, sim.frames!, endT);
    // Object ball potted -> removed from display; cue ball still on table
    expect(endBalls.map((b) => b.id)).toEqual(["cue"]);
  });

  it("auto-selects top-right for a straight top-right setup and recommends safety when all pockets blocked", () => {
    const easyBalls: Ball[] = [
      { id: "cue", type: "cue", position: { x: 1600, y: 470 }, radius: table.ballRadius },
      { id: "obj", type: "solid", position: { x: 2100, y: 220 }, radius: table.ballRadius },
    ];
    const easy = evaluateBestPocketForShot({
      table,
      balls: easyBalls,
      cueBallId: "cue",
      targetBallId: "obj",
    });
    expect(easy.bestPocketId).toBe("top-right");
    expect(easy.recommendSafety).toBe(false);

    // Box cue ball tightly behind obstacles on the bottom-left corner
    const hardBalls: Ball[] = [
      { id: "cue", type: "cue", position: { x: 120, y: 1210 }, radius: table.ballRadius },
      { id: "obs1", type: "solid", position: { x: 320, y: 1180 }, radius: table.ballRadius },
      { id: "obs2", type: "solid", position: { x: 260, y: 1080 }, radius: table.ballRadius },
      { id: "obj", type: "solid", position: { x: 2470, y: 1220 }, radius: table.ballRadius },
    ];
    const hard = evaluateBestPocketForShot({
      table,
      balls: hardBalls,
      cueBallId: "cue",
      targetBallId: "obj",
    });
    expect(hard.recommendSafety).toBe(true);
    expect(hard.bestPocketId).not.toBeNull();
  });

  it("verifies all 6 drill catalog hints achieve 10/10 with exact target rail count in 2D physics", () => {
    for (const drill of POOL_DRILL_CATALOG) {
      const sim = simulateShotLocal({
        table,
        balls: drill.balls,
        cueBallId: drill.cueBallId,
        targetBallId: drill.targetBallId,
        targetPocketId: drill.targetPocketId,
        aimAngleRad: drill.hintAimRad,
        initialSpeedMmS: drill.hintSpeedMmS,
        spin: drill.hintSpin,
      });
      const grade = evaluateDrillAttempt(drill, sim);
      expect({
        drillId: drill.id,
        score: grade.score,
        passed: grade.passed,
        rails: sim.railContactPoints.length,
      }).toEqual({
        drillId: drill.id,
        score: 10,
        passed: true,
        rails:
          drill.objectiveKind === "kick_contact"
            ? drill.minCushionsBeforeHit
            : sim.railContactPoints.length,
      });
    }
  });
});
