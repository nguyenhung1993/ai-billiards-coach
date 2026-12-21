import React, { useRef, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppButton } from "@/components/AppButton";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { PhotoQualitySummary } from "@/features/camera/PhotoQualitySummary";
import { validateLocalTableImage } from "@/features/camera/imageValidation";
import { preparePhotoForUpload } from "@/features/camera/prepareImage";
import type { ApiErrorInfo } from "@/services/apiClient";
import { uploadTableImage } from "@/services/mediaApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearCapturedPhoto,
  setCapturedPhoto,
  setUploadError,
  setUploadLoading,
  setUploadSuccess,
} from "@/store/sessionSlice";

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

export default function CaptureWebScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const capturedPhoto = useAppSelector((state) => state.session.capturedPhoto);
  const qualityReport = useAppSelector((state) => state.session.qualityReport);
  const uploadState = useAppSelector((state) => state.session.uploadState);
  const preferOfflineFallback = useAppSelector(
    (state) => state.settings.preferOfflineCalibrationFallback
  );

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so picking the same photo again triggers onChange
    event.target.value = "";
    if (!file) return;

    setIsProcessing(true);
    setCaptureError(null);
    try {
      const objectUrl = URL.createObjectURL(file);
      const dims = await readImageDimensions(objectUrl);
      const prepared = await preparePhotoForUpload({
        uri: objectUrl,
        width: dims.width,
        height: dims.height,
        fileSize: file.size,
        mimeType: file.type || "image/jpeg",
      });
      const quality = validateLocalTableImage({
        width: prepared.width,
        height: prepared.height,
        fileSizeBytes: prepared.fileSizeBytes,
      });
      dispatch(setCapturedPhoto({ photo: prepared, quality }));
    } catch {
      setCaptureError("Không thể đọc tệp ảnh vừa chọn. Vui lòng chọn ảnh JPG hoặc PNG hợp lệ.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRetake = () => {
    setCaptureError(null);
    dispatch(clearCapturedPhoto());
  };

  const handleConfirmPhoto = async () => {
    if (!capturedPhoto || !qualityReport || !qualityReport.isAcceptable) return;

    dispatch(setUploadLoading("Đang tải ảnh lên máy chủ kiểm tra độ nét và ánh sáng..."));
    try {
      const uploaded = await uploadTableImage(capturedPhoto);
      dispatch(
        setUploadSuccess({
          imageId: uploaded.imageId,
          imageUrl: uploaded.imageUrl,
          quality: uploaded.quality,
        })
      );
      if (uploaded.quality.isAcceptable) {
        router.push("/calibration");
      }
    } catch (err: unknown) {
      const apiErr = err as ApiErrorInfo;
      dispatch(
        setUploadError({
          message:
            apiErr?.message ??
            "Không thể tải ảnh lên máy chủ. Bạn vẫn có thể tiếp tục hiệu chuẩn cục bộ bên dưới.",
          ...(apiErr?.code ? { code: apiErr.code } : {}),
        })
      );
    }
  };

  if (capturedPhoto && qualityReport) {
    const isUploading = uploadState.status === "loading";
    const isServerVerified = uploadState.status === "success";
    const hasBlockingError = !qualityReport.isAcceptable;

    return (
      <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.previewScroll}>
          <View style={styles.previewImageWrap}>
            <Image
              source={{ uri: capturedPhoto.uri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
          </View>

          <PhotoQualitySummary
            report={qualityReport}
            isServerVerified={isServerVerified}
          />

          {uploadState.status === "error" ? (
            <FeedbackBanner
              severity="warning"
              title="Chưa tải ảnh lên máy chủ được"
              description={uploadState.errorMessage}
              testID="upload-error-banner"
            />
          ) : null}

          {hasBlockingError ? (
            <FeedbackBanner
              severity="error"
              title="Ảnh hiện tại chưa đủ chuẩn để phân tích chính xác"
              description="Ảnh mờ, quá tối hoặc độ phân giải quá thấp. Vui lòng chụp lại rõ cả 6 lỗ bàn Pool."
              testID="blocking-quality-banner"
            />
          ) : null}

          <View style={styles.previewActions}>
            <AppButton
              testID="retake-photo-btn"
              label="Chọn / Chụp lại"
              onPress={handleRetake}
              variant="outline"
              style={styles.flexBtn}
            />
            <AppButton
              testID="confirm-photo-btn"
              label={isServerVerified ? "Tiếp tục hiệu chuẩn" : "Xác nhận & Tải lên"}
              onPress={() => {
                if (isServerVerified && !hasBlockingError) {
                  router.push("/calibration");
                } else {
                  void handleConfirmPhoto();
                }
              }}
              variant="primary"
              loading={isUploading}
              disabled={hasBlockingError}
              style={styles.flexBtn}
            />
          </View>

          {uploadState.status === "error" && preferOfflineFallback && !hasBlockingError ? (
            <AppButton
              testID="offline-calibration-btn"
              label="Tiếp tục hiệu chuẩn thủ công ngoại tuyến"
              onPress={() => router.push("/calibration")}
              variant="secondary"
            />
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.captureScroll}>
        {/* Hidden native file inputs for iPhone/Android rear camera & photo library */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void handleFileSelected(e)}
          style={{ display: "none" }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFileSelected(e)}
          style={{ display: "none" }}
        />

        <SurfaceCard tone="default" style={styles.heroCard}>
          <View style={styles.iconCircle}>
            <Ionicons name="camera" size={34} color={THEME.colors.neonGreen} />
          </View>
          <Text style={styles.heroTitle}>Chụp hoặc tải ảnh bàn Pool 6 lỗ</Text>
          <Text style={styles.heroDesc}>
            Đứng ở đầu bàn hoặc nhìn từ trên cao sao cho thấy rõ cả 4 góc băng và các viên bi. Sau khi tải lên, bạn có thể dùng cả OpenCV lẫn Gemini Vision AI để tự nhận vị trí bi.
          </Text>

          <View style={styles.tipsBox}>
            <Text style={styles.tipItem}>• Giữ điện thoại ít rung, tránh bóng đổ quá tối trên mặt vải.</Text>
            <Text style={styles.tipItem}>• Bao trọn 6 lỗ bàn vào khung hình để hiệu chuẩn chính xác.</Text>
            <Text style={styles.tipItem}>• Nếu không chụp ảnh, bạn vẫn có thể dựng bàn 2D thủ công ngay.</Text>
          </View>

          {captureError ? (
            <FeedbackBanner severity="error" title="Lỗi chọn ảnh" description={captureError} />
          ) : null}

          <View style={styles.actionsCol}>
            <AppButton
              testID="web-open-camera-btn"
              label="Mở Camera chụp bàn bi-a"
              onPress={() => cameraInputRef.current?.click()}
              variant="primary"
              loading={isProcessing}
              icon={<Ionicons name="camera-outline" size={18} color={THEME.colors.textOnNeon} />}
            />
            <AppButton
              testID="web-pick-gallery-btn"
              label="Chọn ảnh từ Thư viện / Máy tính"
              onPress={() => galleryInputRef.current?.click()}
              variant="secondary"
              disabled={isProcessing}
              icon={<Ionicons name="images-outline" size={18} color={THEME.colors.textPrimary} />}
            />
            <AppButton
              testID="web-manual-table-btn"
              label="Bỏ qua chụp ảnh — Dựng bàn 2D thủ công"
              onPress={() => router.replace("/table-editor")}
              variant="outline"
            />
          </View>
        </SurfaceCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    minHeight: 0,
    backgroundColor: THEME.colors.bgPrimary,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  captureScroll: {
    padding: THEME.spacing.lg,
    flexGrow: 1,
    justifyContent: "center",
    paddingBottom: THEME.spacing.xxxl,
  },
  heroCard: {
    gap: THEME.spacing.md,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(34, 255, 136, 0.12)",
    borderWidth: 1.5,
    borderColor: THEME.colors.neonGreen,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    textAlign: "center",
  },
  heroDesc: {
    fontSize: 13.5,
    lineHeight: 20,
    color: THEME.colors.textSecondary,
    textAlign: "center",
  },
  tipsBox: {
    backgroundColor: THEME.colors.bgElevated,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    padding: THEME.spacing.md,
    gap: 6,
  },
  tipItem: {
    fontSize: 12,
    lineHeight: 18,
    color: THEME.colors.textSecondary,
  },
  actionsCol: {
    gap: THEME.spacing.sm,
    marginTop: 4,
  },
  previewScroll: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.lg,
    paddingBottom: THEME.spacing.xxxl,
  },
  previewImageWrap: {
    width: "100%",
    aspectRatio: 16 / 10,
    borderRadius: THEME.radius.lg,
    overflow: "hidden",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  previewActions: {
    flexDirection: "row",
    gap: THEME.spacing.md,
  },
  flexBtn: {
    flex: 1,
  },
});
