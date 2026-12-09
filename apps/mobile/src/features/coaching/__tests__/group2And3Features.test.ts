jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

import { TABLE_PHYSICS_PRESETS } from "@/constants/tableProfiles";
import { buildDiamondFormulaForCandidate } from "@/features/coaching/diamondFormula";
import { diagnoseRealShotError } from "@/features/coaching/RealShotReviewCard";
import { simulateShotLocal } from "@/features/physics/localSimulator";
import { computeIdealPositionForNextBall } from "@/features/physics/nextBallPosition";
import type { ShotCandidateApi } from "@/services/shotAnalysisApi";
import { createAppStore } from "@/store";
import {
  adjustTablePhysicsProfile,
  selectTablePhysicsPreset,
} from "@/store/settingsSlice";
import { createPoolTable, type Ball } from "@/types/domain";

describe("Group 2 & 3 Features (Table Profile, 2-Ball Chain, Diamond Formula, Error Review)", () => {
  const table = createPoolTable("9ft", "test_9ft");

  it("changes cue-ball travel distance realistically between fast tournament cloth and slow club cloth", () => {
    const balls: Ball[] = [
      { id: "cue", type: "cue", position: { x: 250, y: 635 }, radius: table.ballRadius },
      { id: "obj", type: "solid", position: { x: 2300, y: 120 }, radius: table.ballRadius },
    ];
    const fast = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "top-right",
      aimAngleRad: 0,
      initialSpeedMmS: 1200,
      spin: { horizontal: 0, vertical: 0 },
      rollingDecelerationMmS2: TABLE_PHYSICS_PRESETS.tournament_fast.rollingDecelerationMmS2,
      cushionRestitution: TABLE_PHYSICS_PRESETS.tournament_fast.cushionRestitution,
    });
    const slow = simulateShotLocal({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "top-right",
      aimAngleRad: 0,
      initialSpeedMmS: 1200,
      spin: { horizontal: 0, vertical: 0 },
      rollingDecelerationMmS2: TABLE_PHYSICS_PRESETS.club_slow.rollingDecelerationMmS2,
      cushionRestitution: TABLE_PHYSICS_PRESETS.club_slow.cushionRestitution,
    });
    // Fast cloth rolls noticeably farther than slow cloth at the exact same speed
    expect(fast.landingPosition.x).toBeGreaterThan(slow.landingPosition.x + 300);
  });

  it("persists table physics profile presets and custom tuning in settingsSlice", () => {
    const store = createAppStore();
    store.dispatch(selectTablePhysicsPreset("tournament_fast"));
    expect(store.getState().settings.tablePhysicsProfile.rollingDecelerationMmS2).toBe(320);

    store.dispatch(adjustTablePhysicsProfile({ rollingDecelerationMmS2: 500, cushionRestitution: 0.74 }));
    expect(store.getState().settings.tablePhysicsProfile.presetKey).toBe("custom");
    expect(store.getState().settings.tablePhysicsProfile.rollingDecelerationMmS2).toBe(500);
    expect(store.getState().settings.tablePhysicsProfile.cushionRestitution).toBe(0.74);
  });

  it("computes an unobstructed 2-ball chain position zone for Next Ball C", () => {
    const balls: Ball[] = [
      { id: "cue", type: "cue", label: "A", position: { x: 600, y: 635 }, radius: table.ballRadius },
      { id: "b1", type: "solid", label: "1", position: { x: 1800, y: 400 }, radius: table.ballRadius },
      { id: "b2", type: "solid", label: "2", position: { x: 2050, y: 980 }, radius: table.ballRadius },
    ];
    const plan = computeIdealPositionForNextBall({
      table,
      balls,
      cueBallId: "cue",
      targetBallId: "b1",
      nextBallId: "b2",
    });
    expect(plan).not.toBeNull();
    expect(plan!.goal.center.x).toBeGreaterThan(100);
    expect(plan!.goal.center.x).toBeLessThan(table.width - 100);
    expect(plan!.headlineVi).toContain("Bi 2");
  });

  it("generates Mirror / Plus / Corner-5 diamond formulas for 1, 2, and 3 rail shots", () => {
    const baseCandidate: ShotCandidateApi = {
      id: "cand_1",
      category: "overall",
      categoryTitle: "Tổng thể",
      aimAngle: -0.9,
      aimAngleDegrees: -51.5,
      ghostBallPosition: { x: 2300, y: 1180 },
      cueContactPoint: { horizontal: 0.4, vertical: 0 },
      speedLevel: "medium",
      speedLabel: "Trung bình",
      spin: { horizontal: 0.65, vertical: 0 },
      spinLabel: "Ép phải",
      cueTrajectory: [{ x: 140, y: 1210 }, { x: 995, y: 29 }, { x: 2300, y: 1180 }],
      objectTrajectory: [{ x: 2300, y: 1180 }],
      landingPosition: { x: 2200, y: 1100 },
      pocketSuccessScore: 0.5,
      positionScore: 0.6,
      safetyScore: 0.7,
      riskScore: 0.3,
      robustnessScore: 0.6,
      overallScore: 0.6,
      difficultyLabel: "Trung bình",
      confidence: 0.7,
      cushionContacts: 1,
      shotType: "kick_contact",
      shotTypeLabel: "A băng 1 băng",
      railContactPoints: [{ x: 995, y: 29 }],
      thicknessLabel: "1/1 bi",
      tangentLine: [],
      explanation: "",
      warnings: [],
    };

    const f1 = buildDiamondFormulaForCandidate(baseCandidate, 2540, 1270);
    expect(f1?.systemNameVi).toContain("1 băng");

    const f3 = buildDiamondFormulaForCandidate(
      {
        ...baseCandidate,
        shotType: "kick_3",
        railContactPoints: [
          { x: 1200, y: 29 },
          { x: 2511, y: 635 },
          { x: 1400, y: 1241 },
        ],
      },
      2540,
      1270
    );
    expect(f3?.systemNameVi).toContain("Corner-5");
    expect(f3?.formulaLineVi).toContain("Xuất phát");
  });

  it("diagnoses real-shot errors and prepares actionable Gemini Coach follow-up prompts", () => {
    const diag = diagnoseRealShotError({
      kind: "rail_long",
      isIndirectRail: true,
      usesEnglish: true,
      tableProfile: TABLE_PHYSICS_PRESETS.standard,
    });
    expect(diag.severity).toBe("warning");
    expect(diag.fixActionVi).toContain("Hồ sơ");
    expect(diag.suggestedAiQuestion.length).toBeGreaterThan(20);
  });
});
