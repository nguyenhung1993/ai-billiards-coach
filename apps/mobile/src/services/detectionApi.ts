import { z } from "zod";
import { apiClient, normalizeApiError } from "@/services/apiClient";
import type {
  Ball,
  CalibrationCorners,
  TableSizeKey,
} from "@/types/domain";

const detectedBallSchema = z.object({
  id: z.string(),
  type: z.enum(["cue", "solid", "stripe", "eight"]),
  label: z.string().nullable().optional(),
  position: z.object({
    x: z.number(),
    y: z.number(),
  }),
  radius: z.number(),
  confidence: z.number(),
  lowConfidence: z.boolean(),
  classificationUncertain: z.boolean(),
  manuallyAdjusted: z.boolean().optional(),
  meanRgb: z.array(z.number()).optional(),
});

const detectionResponseSchema = z.object({
  imageId: z.string(),
  tableWidthMm: z.number(),
  tableHeightMm: z.number(),
  balls: z.array(detectedBallSchema),
  rawCandidateCount: z.number(),
  filteredDuplicateCount: z.number(),
  detectionMethod: z.string(),
  warnings: z.array(z.string()),
});

export type DetectBallsPayload = {
  readonly imageId: string;
  readonly sizeKey: TableSizeKey;
  readonly tableWidthMm: number;
  readonly tableHeightMm: number;
  readonly ballRadiusMm: number;
  readonly corners: CalibrationCorners;
  readonly useGeminiVision?: boolean;
};

export type BallDetectionApiResult = {
  readonly imageId: string;
  readonly balls: Ball[];
  readonly lowConfidenceIds: string[];
  readonly rawCandidateCount: number;
  readonly filteredDuplicateCount: number;
  readonly detectionMethod: string;
  readonly warnings: string[];
};

export async function detectBallsOnBackend(
  payload: DetectBallsPayload
): Promise<BallDetectionApiResult> {
  try {
    const response = await apiClient.post<unknown>("/balls/detect", {
      imageId: payload.imageId,
      sizeKey: payload.sizeKey,
      tableWidthMm: payload.tableWidthMm,
      tableHeightMm: payload.tableHeightMm,
      ballRadiusMm: payload.ballRadiusMm,
      corners: payload.corners,
      ...(payload.useGeminiVision ? { useGeminiVision: true } : {}),
    });

    const parsed = detectionResponseSchema.parse(response.data);
    const lowConfidenceIds: string[] = [];

    const balls: Ball[] = parsed.balls.map((item, idx) => {
      if (item.lowConfidence) {
        lowConfidenceIds.push(item.id);
      }
      const label =
        item.label ??
        (item.type === "cue"
          ? "A"
          : item.type === "eight"
            ? "8"
            : String(idx + 1));
      return {
        id: item.id,
        type: item.type,
        label,
        position: { x: item.position.x, y: item.position.y },
        radius: item.radius,
        confidence: item.confidence,
        manuallyAdjusted: item.manuallyAdjusted ?? false,
      };
    });

    return {
      imageId: parsed.imageId,
      balls,
      lowConfidenceIds,
      rawCandidateCount: parsed.rawCandidateCount,
      filteredDuplicateCount: parsed.filteredDuplicateCount,
      detectionMethod: parsed.detectionMethod,
      warnings: parsed.warnings,
    };
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}
