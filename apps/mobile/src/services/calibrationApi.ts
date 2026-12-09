import { z } from "zod";
import { apiClient, normalizeApiError } from "@/services/apiClient";
import type {
  CalibrationCorners,
  CalibrationResultData,
  TableSizeKey,
} from "@/types/domain";

const pointSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const pocketSchema = z.object({
  id: z.string(),
  type: z.enum(["corner", "side"]),
  position: pointSchema,
  radius: z.number(),
});

const tableSchema = z.object({
  id: z.string(),
  type: z.literal("pool"),
  sizeKey: z.enum(["7ft", "8ft", "9ft"]),
  width: z.number(),
  height: z.number(),
  unit: z.literal("mm"),
  ballRadius: z.number(),
  pockets: z.array(pocketSchema),
  calibrationMatrix: z.array(z.array(z.number())).nullable().optional(),
});

const calibrationResponseSchema = z.object({
  calibrationId: z.string(),
  table: tableSchema,
  homographyMatrix: z.array(z.array(z.number())),
  inverseHomographyMatrix: z.array(z.array(z.number())),
  warpedImageUrl: z.string().nullable().optional(),
  reprojectionErrorMm: z.number(),
  perspectiveDistortionScore: z.number(),
  warnings: z.array(z.string()),
});

export type CalibrateTablePayload = {
  readonly imageId?: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly sizeKey: TableSizeKey;
  readonly corners: CalibrationCorners;
  readonly generateWarpedPreview?: boolean;
};

export async function calibrateTableOnBackend(
  payload: CalibrateTablePayload
): Promise<CalibrationResultData> {
  try {
    const response = await apiClient.post<unknown>("/tables/calibrate", {
      imageId: payload.imageId ?? null,
      imageWidth: payload.imageWidth,
      imageHeight: payload.imageHeight,
      sizeKey: payload.sizeKey,
      corners: payload.corners,
      generateWarpedPreview: payload.generateWarpedPreview ?? true,
    });

    const parsed = calibrationResponseSchema.parse(response.data);

    return {
      calibrationId: parsed.calibrationId,
      source: "backend",
      sizeKey: parsed.table.sizeKey,
      corners: payload.corners,
      table: {
        id: parsed.table.id,
        type: parsed.table.type,
        sizeKey: parsed.table.sizeKey,
        width: parsed.table.width,
        height: parsed.table.height,
        unit: parsed.table.unit,
        ballRadius: parsed.table.ballRadius,
        pockets: parsed.table.pockets,
        ...(parsed.table.calibrationMatrix
          ? { calibrationMatrix: parsed.table.calibrationMatrix }
          : {}),
      },
      homographyMatrix: parsed.homographyMatrix,
      inverseHomographyMatrix: parsed.inverseHomographyMatrix,
      ...(parsed.warpedImageUrl ? { warpedImageUrl: parsed.warpedImageUrl } : {}),
      reprojectionErrorMm: parsed.reprojectionErrorMm,
      perspectiveDistortionScore: parsed.perspectiveDistortionScore,
      warnings: parsed.warnings,
      calibratedAtIso: new Date().toISOString(),
    };
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}
