import { apiClient } from "@/services/apiClient";
import {
  analyzeShotOnBackend,
  shotAnalysisResponseSchema,
  type ShotAnalysisResponseApi,
} from "@/services/shotAnalysisApi";
import { createPoolTable } from "@/types/domain";

const MOCK_RESPONSE: ShotAnalysisResponseApi = {
  analysisId: "shot_abc123",
  sessionId: "sess_001",
  status: "completed",
  createdAt: "2026-12-08T10:00:00Z",
  targetPocketId: "top-right",
  positionGoal: { center: { x: 1270, y: 635 }, radius: 150 },
  geometryDerived: {
    ghostBallPosition: { x: 2060, y: 240 },
    aimAngleRad: -0.45,
    aimAngleDegrees: -25.78,
    cutAngleDegrees: 14.2,
    cueToGhostDistanceMm: 610,
    targetToPocketDistanceMm: 480,
    isValid: true,
    isCuePathBlocked: false,
    isObjectPathBlocked: false,
    blockingBallIds: [],
    rejectionReason: null,
  },
  candidates: [
    {
      id: "shot_overall_1",
      category: "overall",
      categoryTitle: "Tối ưu tổng thể",
      aimAngle: -0.45,
      aimAngleDegrees: -25.78,
      ghostBallPosition: { x: 2060, y: 240 },
      cueContactPoint: { horizontal: 0, vertical: -0.45 },
      speedLevel: "medium",
      speedLabel: "Trung bình (chắc tay)",
      spin: { horizontal: 0, vertical: -0.65 },
      spinLabel: "Kéo mạnh (trô sâu)",
      cueTrajectory: [
        { x: 1560, y: 490 },
        { x: 2060, y: 240 },
        { x: 1320, y: 620 },
      ],
      objectTrajectory: [
        { x: 2120, y: 210 },
        { x: 2540, y: 0 },
      ],
      landingPosition: { x: 1320, y: 620 },
      pocketSuccessScore: 0.86,
      positionScore: 0.92,
      safetyScore: 0.81,
      riskScore: 0.14,
      robustnessScore: 0.84,
      overallScore: 0.85,
      difficultyLabel: "Dễ",
      confidence: 0.85,
      cushionContacts: 0,
      shotType: "direct",
      shotTypeLabel: "Đánh thẳng (Direct)",
      railContactPoints: [],
      thicknessLabel: "1/1 bi (đánh đầy)",
      tangentLine: [
        { x: 2060, y: 240 },
        { x: 1940, y: 480 },
      ],
      explanation: "Ngắm vào điểm ghost ball, kéo nhẹ để đưa bi cái về giữa bàn.",
      warnings: [],
    },
  ],
  warnings: [],
  metadata: {
    geometrySource: "exact_2d_ghost_ball",
    physicsModel: "deterministic_2d_fixed_step",
    dtSeconds: 0.0025,
    evaluatedCandidateCount: 40,
    probabilityCalibrationStatus: "not_calibrated",
    probabilityCalibrationNote: "Ước lượng từ mô phỏng vật lý tất định.",
    visionConfidence: {
      hasVisionDetections: false,
      minBallConfidence: null,
      meanBallConfidence: null,
      manuallyAdjustedCount: 2,
    },
    assumptionsNote: "Mô hình vật lý 2D giản lược.",
  },
};

describe("shotAnalysisApi", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("parses a valid backend shot analysis response through Zod", async () => {
    const postSpy = jest
      .spyOn(apiClient, "post")
      .mockResolvedValueOnce({ data: MOCK_RESPONSE });

    const table = createPoolTable("9ft");
    const result = await analyzeShotOnBackend({
      sessionId: "sess_001",
      table,
      balls: [
        { id: "cue", type: "cue", position: { x: 1560, y: 490 }, radius: table.ballRadius },
        { id: "obj", type: "solid", position: { x: 2120, y: 210 }, radius: table.ballRadius },
      ],
      cueBallId: "cue",
      targetBallId: "obj",
      targetPocketId: "top-right",
      positionGoal: { center: { x: 1270, y: 635 }, radius: 150 },
      constraints: { allowCushion: true, allowSpin: true, maxOptions: 3 },
    });

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(result.analysisId).toBe("shot_abc123");
    expect(result.candidates[0]?.difficultyLabel).toBe("Dễ");
    expect(result.metadata.probabilityCalibrationStatus).toBe("not_calibrated");
  });

  it("rejects malformed responses missing required fields", () => {
    const bad = { analysisId: "shot_broken", status: "completed" };
    expect(() => shotAnalysisResponseSchema.parse(bad)).toThrow();
  });
});
