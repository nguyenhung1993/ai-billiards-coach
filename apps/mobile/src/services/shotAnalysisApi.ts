import { z } from "zod";
import { apiClient, normalizeApiError } from "@/services/apiClient";
import type { TablePhysicsProfile } from "@/constants/tableProfiles";
import type {
  Ball,
  Point2D,
  PositionGoal,
  ShotConstraints,
  Table,
} from "@/types/domain";

const pointSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const shotCandidateApiSchema = z.object({
  id: z.string(),
  category: z.enum(["overall", "position", "safe"]),
  categoryTitle: z.string(),
  aimAngle: z.number(),
  aimAngleDegrees: z.number(),
  ghostBallPosition: pointSchema,
  cueContactPoint: z.object({
    horizontal: z.number(),
    vertical: z.number(),
  }),
  speedLevel: z.enum(["low", "medium", "high"]),
  speedLabel: z.string(),
  spin: z.object({
    horizontal: z.number(),
    vertical: z.number(),
  }),
  spinLabel: z.string(),
  cueTrajectory: z.array(pointSchema),
  objectTrajectory: z.array(pointSchema),
  landingPosition: pointSchema,
  pocketSuccessScore: z.number(),
  positionScore: z.number(),
  safetyScore: z.number(),
  riskScore: z.number(),
  robustnessScore: z.number(),
  overallScore: z.number(),
  difficultyLabel: z.enum(["Dễ", "Trung bình", "Khó"]),
  confidence: z.number(),
  cushionContacts: z.number(),
  shotType: z
    .enum(["direct", "bank_1", "kick_1", "kick_2", "kick_3", "kick_4", "kick_contact"])
    .optional()
    .default("direct"),
  shotTypeLabel: z.string().optional().default("Đánh thẳng (Direct)"),
  railContactPoints: z.array(pointSchema).optional().default([]),
  thicknessLabel: z.string().optional().default("1/1 bi (đánh đầy)"),
  tangentLine: z.array(pointSchema).optional().default([]),
  explanation: z.string(),
  warnings: z.array(z.string()),
});

const ghostBallSummarySchema = z.object({
  ghostBallPosition: pointSchema,
  aimAngleRad: z.number(),
  aimAngleDegrees: z.number(),
  cutAngleDegrees: z.number(),
  cueToGhostDistanceMm: z.number(),
  targetToPocketDistanceMm: z.number(),
  isValid: z.boolean(),
  isCuePathBlocked: z.boolean(),
  isObjectPathBlocked: z.boolean(),
  blockingBallIds: z.array(z.string()),
  rejectionReason: z.string().nullable().optional(),
});

const simulationMetadataSchema = z.object({
  geometrySource: z.string(),
  physicsModel: z.string(),
  dtSeconds: z.number(),
  evaluatedCandidateCount: z.number(),
  probabilityCalibrationStatus: z.literal("not_calibrated"),
  probabilityCalibrationNote: z.string(),
  visionConfidence: z.object({
    hasVisionDetections: z.boolean(),
    minBallConfidence: z.number().nullable().optional(),
    meanBallConfidence: z.number().nullable().optional(),
    manuallyAdjustedCount: z.number(),
  }),
  assumptionsNote: z.string(),
});

export const shotAnalysisResponseSchema = z.object({
  analysisId: z.string(),
  sessionId: z.string().nullable().optional(),
  status: z.enum(["completed", "no_valid_shot"]),
  createdAt: z.string(),
  targetPocketId: z.string(),
  positionGoal: z
    .object({
      center: pointSchema,
      radius: z.number(),
    })
    .nullable()
    .optional(),
  geometryDerived: ghostBallSummarySchema,
  candidates: z.array(shotCandidateApiSchema),
  warnings: z.array(z.string()),
  metadata: simulationMetadataSchema,
});

export type ShotCandidateApi = z.infer<typeof shotCandidateApiSchema>;
export type ShotAnalysisResponseApi = z.infer<typeof shotAnalysisResponseSchema>;

export type AnalyzeShotPayload = {
  readonly sessionId?: string | null;
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly cueBallId: string;
  readonly targetBallId: string;
  readonly targetPocketId: string;
  readonly positionGoal?: PositionGoal | null;
  readonly constraints: ShotConstraints;
  readonly tableProfile?: TablePhysicsProfile;
};

export async function analyzeShotOnBackend(
  payload: AnalyzeShotPayload,
  signal?: AbortSignal
): Promise<ShotAnalysisResponseApi> {
  try {
    const response = await apiClient.post<unknown>(
      "/shots/analyze",
      {
        sessionId: payload.sessionId ?? null,
        table: payload.table,
        balls: payload.balls,
        cueBallId: payload.cueBallId,
        targetBallId: payload.targetBallId,
        targetPocketId: payload.targetPocketId,
        positionGoal: payload.positionGoal ?? null,
        constraints: payload.constraints,
      },
      signal ? { signal } : undefined
    );
    return shotAnalysisResponseSchema.parse(response.data);
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}

export async function fetchShotAnalysisById(
  shotId: string
): Promise<ShotAnalysisResponseApi> {
  try {
    const response = await apiClient.get<unknown>(`/shots/${encodeURIComponent(shotId)}`);
    return shotAnalysisResponseSchema.parse(response.data);
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}

const coachChatResponseSchema = z.object({
  answer: z.string(),
  source: z.enum(["gemini", "physics-fallback"]),
  model: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
});

export type CoachChatMessage = {
  readonly role: "user" | "coach";
  readonly content: string;
};

export type CoachChatResponseApi = z.infer<typeof coachChatResponseSchema>;

export async function askBilliardsCoachOnBackend(params: {
  readonly shotId: string;
  readonly question: string;
  readonly selectedCandidateIndex: number;
  readonly history?: readonly CoachChatMessage[];
  readonly analysis?: ShotAnalysisResponseApi;
}): Promise<CoachChatResponseApi> {
  try {
    const response = await apiClient.post<unknown>(
      `/shots/${encodeURIComponent(params.shotId)}/coach-chat`,
      {
        question: params.question,
        selectedCandidateIndex: params.selectedCandidateIndex,
        history: params.history ?? [],
        ...(params.analysis ? { analysis: params.analysis } : {}),
      }
    );
    return coachChatResponseSchema.parse(response.data);
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}

export function extractTrajectoryBoundsCheck(points: readonly Point2D[]): boolean {
  return points.length >= 2 && points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}
