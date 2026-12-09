import { ENV_CONFIG } from "@/constants/env";
import type {
  ImageQualityIssue,
  ImageQualityMetrics,
  ImageQualityReport,
} from "@/types/domain";

export const MIN_MOBILE_IMAGE_WIDTH = 800;
export const MIN_MOBILE_IMAGE_HEIGHT = 450;
export const MIN_MOBILE_ASPECT_RATIO = 0.5;
export const MAX_MOBILE_ASPECT_RATIO = 2.6;

export type LocalImageInput = {
  readonly width: number;
  readonly height: number;
  readonly fileSizeBytes: number;
  readonly brightnessMean?: number;
  readonly sharpnessScore?: number;
};

/**
 * Performs immediate on-device validation of a captured table photo.
 * Backend OpenCV analysis later adds deeper brightness & Laplacian blur metrics.
 */
export function validateLocalTableImage(input: LocalImageInput): ImageQualityReport {
  const { width, height, fileSizeBytes, brightnessMean, sharpnessScore } = input;
  const safeHeight = height > 0 ? height : 1;
  const aspectRatio = Number((width / safeHeight).toFixed(3));
  const maxBytes = ENV_CONFIG.maxImageSizeMb * 1024 * 1024;

  const issues: ImageQualityIssue[] = [];

  if (fileSizeBytes > maxBytes) {
    issues.push({
      code: "FILE_TOO_LARGE",
      severity: "error",
      message: `Ảnh nặng ${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB, vượt quá mức tối đa ${ENV_CONFIG.maxImageSizeMb} MB.`,
      suggestion: "Ứng dụng sẽ tự nén lại hoặc bạn hãy chụp lại ở chế độ chuẩn.",
    });
  }

  if (width < MIN_MOBILE_IMAGE_WIDTH || height < MIN_MOBILE_IMAGE_HEIGHT) {
    issues.push({
      code: "LOW_RESOLUTION",
      severity: "error",
      message: `Độ phân giải ảnh quá thấp (${width}×${height} px).`,
      suggestion: "Chụp ảnh sắc nét tối thiểu 800×450 px để thấy rõ toàn bộ 6 lỗ và vị trí bi.",
    });
  }

  if (aspectRatio < MIN_MOBILE_ASPECT_RATIO || aspectRatio > MAX_MOBILE_ASPECT_RATIO) {
    issues.push({
      code: "POOR_ASPECT_RATIO",
      severity: "warning",
      message: `Tỷ lệ khung hình (${aspectRatio.toFixed(2)}) có thể khiến mặt bàn bị cắt mất lỗ.`,
      suggestion: "Nên xoay ngang điện thoại hoặc đứng lùi ra một bước để lấy đủ 4 góc và 6 lỗ bàn.",
    });
  }

  if (brightnessMean !== undefined) {
    if (brightnessMean < 45) {
      issues.push({
        code: "TOO_DARK",
        severity: "error",
        message: "Ảnh bị tối, khó nhận diện bi và mép băng.",
        suggestion: "Hãy bật đèn bàn bi-a hoặc bật đèn flash trên camera rồi chụp lại.",
      });
    } else if (brightnessMean > 225) {
      issues.push({
        code: "TOO_BRIGHT",
        severity: "warning",
        message: "Ảnh bị chói sáng mạnh trên mặt vải.",
        suggestion: "Đổi góc máy nhẹ để tránh ánh đèn chiếu trực tiếp vào mặt bàn.",
      });
    }
  }

  if (sharpnessScore !== undefined && sharpnessScore < 45) {
    issues.push({
      code: "BLURRY",
      severity: "error",
      message: "Ảnh bị mờ hoặc rung tay.",
      suggestion: "Giữ chắc tay 1–2 giây và chạm lấy nét vào giữa bàn trước khi chụp.",
    });
  }

  const metrics: ImageQualityMetrics = {
    width,
    height,
    fileSizeBytes,
    aspectRatio,
    ...(brightnessMean !== undefined ? { brightnessMean } : {}),
    ...(sharpnessScore !== undefined ? { sharpnessScore } : {}),
  };

  const hasError = issues.some((issue) => issue.severity === "error");

  return {
    isAcceptable: !hasError,
    metrics,
    issues,
  };
}
