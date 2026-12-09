import { createAppStore } from "@/store";
import {
  openCachedAnalysis,
  selectCandidateIndex,
  setAnalysisSuccess,
  toggleAllowCushion,
  toggleAllowSpin,
} from "@/store/analysisSlice";
import { deleteSessionById, upsertSession } from "@/store/historySlice";
import type { ShotAnalysisResponseApi } from "@/services/shotAnalysisApi";
import { createPoolTable } from "@/types/domain";

const MOCK_ANALYSIS: ShotAnalysisResponseApi = {
  analysisId: "shot_persist_01",
  sessionId: "sess_persist_01",
  status: "completed",
  createdAt: "2026-12-08T10:30:00Z",
  targetPocketId: "top-right",
  positionGoal: { center: { x: 1270, y: 635 }, radius: 150 },
  geometryDerived: {
    ghostBallPosition: { x: 2060, y: 240 },
    aimAngleRad: -0.4,
    aimAngleDegrees: -22.9,
    cutAngleDegrees: 10.5,
    cueToGhostDistanceMm: 500,
    targetToPocketDistanceMm: 450,
    isValid: true,
    isCuePathBlocked: false,
    isObjectPathBlocked: false,
    blockingBallIds: [],
    rejectionReason: null,
  },
  candidates: [],
  warnings: [],
  metadata: {
    geometrySource: "exact_2d_ghost_ball",
    physicsModel: "deterministic_2d_fixed_step",
    dtSeconds: 0.0025,
    evaluatedCandidateCount: 25,
    probabilityCalibrationStatus: "not_calibrated",
    probabilityCalibrationNote: "Ước lượng mô phỏng.",
    visionConfidence: {
      hasVisionDetections: false,
      minBallConfidence: null,
      meanBallConfidence: null,
      manuallyAdjustedCount: 2,
    },
    assumptionsNote: "Mô phỏng 2D.",
  },
};

describe("analysisSlice & historySlice persistence", () => {
  it("caches analysis results, manages constraints, and deletes saved sessions cleanly", () => {
    const store = createAppStore();

    store.dispatch(toggleAllowCushion());
    store.dispatch(toggleAllowSpin());
    expect(store.getState().analysis.constraints.allowCushion).toBe(false);
    expect(store.getState().analysis.constraints.allowSpin).toBe(false);

    store.dispatch(setAnalysisSuccess(MOCK_ANALYSIS));
    expect(store.getState().analysis.cachedResults["shot_persist_01"]?.analysisId).toBe(
      "shot_persist_01"
    );

    store.dispatch(selectCandidateIndex(2));
    // Clamped to 0 because candidates array is empty
    expect(store.getState().analysis.selectedCandidateIndex).toBe(0);

    const table = createPoolTable("9ft");
    store.dispatch(
      upsertSession({
        id: "sess_persist_01",
        title: "Phiên kiểm thử lưu lịch sử",
        createdAtIso: "2026-12-08T10:30:00Z",
        updatedAtIso: "2026-12-08T10:30:00Z",
        tableSizeKey: "9ft",
        status: "analyzed",
        table,
        balls: [],
        candidates: [],
        latestAnalysisId: "shot_persist_01",
        latestAnalysis: MOCK_ANALYSIS,
      })
    );

    expect(store.getState().history.sessions).toHaveLength(1);
    store.dispatch(openCachedAnalysis(MOCK_ANALYSIS));
    expect(store.getState().analysis.currentResult?.analysisId).toBe("shot_persist_01");

    store.dispatch(deleteSessionById("sess_persist_01"));
    expect(store.getState().history.sessions).toHaveLength(0);
  });
});
