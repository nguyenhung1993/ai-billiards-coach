import { Platform } from "react-native";
import { z } from "zod";
import { apiClient, normalizeApiError } from "@/services/apiClient";
import type { CapturedPhoto, ImageQualityReport } from "@/types/domain";

const imageQualityIssueSchema = z.object({
  code: z.enum([
    "LOW_RESOLUTION",
    "BLURRY",
    "TOO_DARK",
    "TOO_BRIGHT",
    "POOR_ASPECT_RATIO",
    "FILE_TOO_LARGE",
  ]),
  severity: z.enum(["warning", "error"]),
  message: z.string(),
  suggestion: z.string(),
});

const imageQualityReportSchema = z.object({
  isAcceptable: z.boolean(),
  metrics: z.object({
    width: z.number(),
    height: z.number(),
    fileSizeBytes: z.number(),
    aspectRatio: z.number(),
    brightnessMean: z.number(),
    sharpnessScore: z.number(),
  }),
  issues: z.array(imageQualityIssueSchema),
});

const imageUploadResponseSchema = z.object({
  imageId: z.string(),
  filename: z.string(),
  contentType: z.string(),
  imageUrl: z.string(),
  quality: imageQualityReportSchema,
});

export type ImageUploadResult = {
  readonly imageId: string;
  readonly filename: string;
  readonly contentType: string;
  readonly imageUrl: string;
  readonly quality: ImageQualityReport;
};

type ReactNativeMultipartFile = {
  readonly uri: string;
  readonly name: string;
  readonly type: string;
};

export async function uploadTableImage(photo: CapturedPhoto): Promise<ImageUploadResult> {
  try {
    const formData = new FormData();
    const ext = photo.mimeType.includes("png") ? "png" : "jpg";
    const filename = `billiards-table.${ext}`;

    if (Platform.OS === "web") {
      // Browser FormData requires a real Blob/File fetched from objectURL or dataURL
      const blobRes = await fetch(photo.uri);
      const blob = await blobRes.blob();
      formData.append("file", blob, filename);
    } else {
      const filePayload: ReactNativeMultipartFile = {
        uri: photo.uri,
        name: filename,
        type: photo.mimeType || "image/jpeg",
      };
      // React Native FormData expects a { uri, name, type } object cast cleanly via unknown
      formData.append("file", filePayload as unknown as Blob);
    }

    const response = await apiClient.post<unknown>("/images", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });

    const parsed = imageUploadResponseSchema.parse(response.data);
    return parsed;
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}

export async function checkBackendHealth(): Promise<{ readonly status: string; readonly service: string }> {
  try {
    const response = await apiClient.get<unknown>("/health");
    return z
      .object({
        status: z.string(),
        service: z.string(),
      })
      .parse(response.data);
  } catch (error: unknown) {
    throw normalizeApiError(error);
  }
}
