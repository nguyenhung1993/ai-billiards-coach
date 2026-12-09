import * as ImageManipulator from "expo-image-manipulator";
import type { CapturedPhoto } from "@/types/domain";

const MAX_UPLOAD_DIMENSION_PX = 2048;

export type RawCapturedAsset = {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly fileSize?: number;
  readonly mimeType?: string;
};

/**
 * Resizes overly large camera photos before upload while preserving aspect ratio
 * so the mobile UI thread stays smooth and payload remains well under 15 MB.
 */
export async function preparePhotoForUpload(
  asset: RawCapturedAsset
): Promise<CapturedPhoto> {
  const longestSide = Math.max(asset.width, asset.height);
  let finalUri = asset.uri;
  let finalWidth = asset.width;
  let finalHeight = asset.height;

  if (longestSide > MAX_UPLOAD_DIMENSION_PX) {
    const resizeAction =
      asset.width >= asset.height
        ? { resize: { width: MAX_UPLOAD_DIMENSION_PX } }
        : { resize: { height: MAX_UPLOAD_DIMENSION_PX } };

    const manipulated = await ImageManipulator.manipulateAsync(
      asset.uri,
      [resizeAction],
      {
        compress: 0.88,
        format: ImageManipulator.SaveFormat.JPEG,
      }
    );
    finalUri = manipulated.uri;
    finalWidth = manipulated.width;
    finalHeight = manipulated.height;
  }

  return {
    uri: finalUri,
    width: finalWidth,
    height: finalHeight,
    fileSizeBytes: asset.fileSize ?? Math.round(finalWidth * finalHeight * 0.25),
    mimeType: asset.mimeType ?? "image/jpeg",
    capturedAtIso: new Date().toISOString(),
  };
}
