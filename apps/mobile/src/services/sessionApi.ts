import { z } from "zod";
import { apiClient, normalizeApiError } from "@/services/apiClient";
import type { Ball, CalibrationResultData, Table, TableSizeKey } from "@/types/domain";

const sessionShotRefSchema = z.object({
  analysisId: z.string(),
  status: z.string(),
  candidateCount: z.number(),
  createdAt: z.string(),
});

const backendSessionSchema = z.object({
  sessionId: z.string(),
  title: z.string(),
  status: z.enum(["draft", "calibrated", "analyzed"]),
  tableSizeKey: z.enum(["7ft", "8ft", "9ft"]),
  imageId: z.string().nullable().optional(),
  imageUrl: z.string().nullable().optional(),
  calibration: z.record(z.string(), z.unknown()).nullable().optional(),
  table: z.record(z.string(), z.unknown()).nullable().optional(),
  balls: z.array(z.record(z.string(), z.unknown())),
  note: z.string().nullable().optional(),
  shots: z.array(sessionShotRefSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const backendSessionListSchema = z.object({
  items: z.array(backendSessionSchema),
  total: z.number(),
});

export type BackendSessionApi = z.infer<typeof backendSessionSchema>;

export type CreateBackendSessionPayload = {
  readonly title: string;
  readonly tableSizeKey: TableSizeKey;
  readonly imageId?: string;
  readonly imageUrl?: string;
  readonly calibration?: CalibrationResultData;
  readonly table?: Table;
  readonly balls?: readonly Ball[];
  readonly note?: string;
};

export async function createSessionOnBackend(
  payload: CreateBackendSessionPayload
): Promise<BackendSessionApi> {
  try {
    const response = await apiClient.post<unknown>("/sessions", {
      title: payload.title,
      tableSizeKey: payload.tableSizeKey,
      imageId: payload.imageId ?? null,
      imageUrl: payload.imageUrl ?? null,
      calibration: payload.calibration ?? null,
      table: payload.table ?? null,
      balls: payload.balls ?? [],
      note: payload.note ?? null,
    });
    return backendSessionSchema.parse(response.data);
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}

export async function listSessionsFromBackend(): Promise<BackendSessionApi[]> {
  try {
    const response = await apiClient.get<unknown>("/sessions");
    const parsed = backendSessionListSchema.parse(response.data);
    return parsed.items;
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}

export async function deleteSessionOnBackend(sessionId: string): Promise<void> {
  try {
    await apiClient.delete(`/sessions/${encodeURIComponent(sessionId)}`);
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}
