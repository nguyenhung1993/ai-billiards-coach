import type { CapturedPhoto } from "@/types/domain";

const MAX_UPLOAD_DIMENSION_PX = 2048;

export type RawCapturedAsset = {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly fileSize?: number;
  readonly mimeType?: string;
};

function loadHtmlImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = uri;
  });
}

/**
 * Web implementation using browser HTML5 Canvas to resize large camera/gallery photos
 * before upload while preserving aspect ratio and compact JPEG size.
 */
export async function preparePhotoForUpload(
  asset: RawCapturedAsset
): Promise<CapturedPhoto> {
  let finalUri = asset.uri;
  let finalWidth = asset.width;
  let finalHeight = asset.height;
  let finalSize = asset.fileSize ?? Math.round(finalWidth * finalHeight * 0.25);

  try {
    const img = await loadHtmlImage(asset.uri);
    const natW = img.naturalWidth || asset.width;
    const natH = img.naturalHeight || asset.height;
    finalWidth = natW;
    finalHeight = natH;

    const longestSide = Math.max(natW, natH);
    if (longestSide > MAX_UPLOAD_DIMENSION_PX) {
      const scale = MAX_UPLOAD_DIMENSION_PX / longestSide;
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
        finalUri = dataUrl;
        finalWidth = targetW;
        finalHeight = targetH;
        // Approximate decoded byte length from base64 data URL
        const commaIdx = dataUrl.indexOf(",");
        if (commaIdx > 0) {
          finalSize = Math.round(((dataUrl.length - commaIdx - 1) * 3) / 4);
        }
      }
    }
  } catch {
    // Keep original URI/dimensions if canvas processing fails
  }

  return {
    uri: finalUri,
    width: finalWidth,
    height: finalHeight,
    fileSizeBytes: finalSize,
    mimeType: asset.mimeType || "image/jpeg",
    capturedAtIso: new Date().toISOString(),
  };
}
