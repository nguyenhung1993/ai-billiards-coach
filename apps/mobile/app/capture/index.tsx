import React, { useRef, useState } from "react";
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CameraView, useCameraPermissions, type FlashMode } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppButton } from "@/components/AppButton";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { CameraGuidanceOverlay } from "@/features/camera/CameraGuidanceOverlay";
import { PhotoQualitySummary } from "@/features/camera/PhotoQualitySummary";
import { validateLocalTableImage } from "@/features/camera/imageValidation";
import { preparePhotoForUpload } from "@/features/camera/prepareImage";
import { uploadTableImage } from "@/services/mediaApi";
import type { ApiErrorInfo } from "@/services/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearCapturedPhoto,
  setCapturedPhoto,
  setUploadError,
  setUploadLoading,
  setUploadSuccess,
} from "@/store/sessionSlice";

const FLASH_CYCLE: readonly FlashMode[] = ["off", "on", "auto"];

const FLASH_LABELS: Record<FlashMode, string> = {
  off: "Tắt đèn",
  on: "Bật đèn",
  auto: "Tự động",
  screen: "Màn hình",
};

export default function CaptureScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const cameraRef = useRef<CameraView | null>(null);

  const [permission, requestPermission] = useCameraPermissions();
  const [flashMode, setFlashMode] = useState<FlashMode>("off");
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const capturedPhoto = useAppSelector((state) => state.session.capturedPhoto);
  const qualityReport = useAppSelector((state) => state.session.qualityReport);
  const uploadState = useAppSelector((state) => state.session.uploadState);
  const showCameraGuidance = useAppSelector((state) => state.settings.showCameraGuidance);
  const preferOfflineFallback = useAppSelector(
    (state) => state.settings.preferOfflineCalibrationFallback
  );

  const handleCycleFlash = () => {
    const idx = FLASH_CYCLE.indexOf(flashMode);
    const next = FLASH_CYCLE[(idx + 1) % FLASH_CYCLE.length] ?? "off";
    setFlashMode(next);
  };

  const handleTakePhoto = async () => {
    if (!cameraRef.current || isCapturing) return;
    setIsCapturing(true);
    setCaptureError(null);
    try {
      const raw = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });
      if (!raw) {
        setCaptureError("Không nhận được dữ liệu ảnh từ máy ảnh. Vui lòng thử chụp lại.");
        return;
      }
      const prepared = await preparePhotoForUpload({
        uri: raw.uri,
        width: raw.width,
        height: raw.height,
        mimeType: "image/jpeg",
      });
      const quality = validateLocalTableImage({
        width: prepared.width,
        height: prepared.height,
        fileSizeBytes: prepared.fileSizeBytes,
      });
      dispatch(setCapturedPhoto({ photo: prepared, quality }));
    } catch {
      setCaptureError("Không thể chụp ảnh lúc này. Hãy thử lại hoặc chọn ảnh từ thư viện.");
    } finally {
      setIsCapturing(false);
    }
  };

  const handlePickFromLibrary = async () => {
    setCaptureError(null);
    try {
      const libPerm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!libPerm.granted) {
        setCaptureError(
          "Ứng dụng chưa được cấp quyền đọc thư viện ảnh. Hãy bật quyền trong Cài đặt thiết bị."
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.95,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      const prepared = await preparePhotoForUpload({
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        ...(asset.fileSize !== undefined ? { fileSize: asset.fileSize } : {}),
        ...(asset.mimeType !== undefined ? { mimeType: asset.mimeType } : {}),
      });
      const quality = validateLocalTableImage({
        width: prepared.width,
        height: prepared.height,
        fileSizeBytes: prepared.fileSizeBytes,
      });
      dispatch(setCapturedPhoto({ photo: prepared, quality }));
    } catch {
      setCaptureError("Không thể mở thư viện ảnh. Vui lòng thử lại.");
    }
  };

  const handleRetake = () => {
    setCaptureError(null);
    dispatch(clearCapturedPhoto());
  };

  const handleConfirmPhoto = async () => {
    if (!capturedPhoto || !qualityReport) return;
    if (!qualityReport.isAcceptable) {
      return;
    }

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
            "Không thể tải ảnh lên máy chủ. Vui lòng kiểm tra kết nối hoặc hiệu chuẩn cục bộ.",
          ...(apiErr?.code ? { code: apiErr.code } : {}),
        })
      );
    }
  };

  const handleContinueOfflineCalibration = () => {
    if (!capturedPhoto || !qualityReport?.isAcceptable) return;
    router.push("/calibration");
  };

  // Preview & Quality Validation state
  if (capturedPhoto && qualityReport) {
    const isUploading = uploadState.status === "loading";
    const isServerVerified = uploadState.status === "success";
    const hasBlockingError = !qualityReport.isAcceptable;

    return (
      <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.previewScroll}>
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
              description="Ứng dụng không thể giả định độ chính xác trên ảnh mờ, quá tối hoặc độ phân giải quá thấp. Vui lòng chụp lại theo hướng dẫn."
              testID="blocking-quality-banner"
            />
          ) : null}

          <View style={styles.previewActions}>
            <AppButton
              testID="retake-photo-btn"
              label="Chụp lại"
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
              onPress={handleContinueOfflineCalibration}
              variant="secondary"
            />
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Camera permission loading
  if (!permission) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <Text style={styles.permissionTitle}>Đang kiểm tra quyền truy cập máy ảnh...</Text>
      </SafeAreaView>
    );
  }

  // Camera permission denied
  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.permissionScroll}>
          <SurfaceCard tone="default" style={styles.permissionCard}>
            <View style={styles.permissionIconWrap}>
              <Ionicons name="camera-outline" size={34} color={THEME.colors.warningAmber} />
            </View>
            <Text style={styles.permissionTitle}>Cần quyền truy cập máy ảnh</Text>
            <Text style={styles.permissionDesc}>
              AI Billiards Coach cần sử dụng camera để chụp toàn bộ mặt bàn Pool 6 lỗ. Ảnh chụp chỉ dùng để hiệu chuẩn bàn và phân tích thế bi.
            </Text>

            {permission.canAskAgain ? (
              <AppButton
                testID="request-camera-permission-btn"
                label="Cấp quyền máy ảnh"
                onPress={() => void requestPermission()}
                variant="primary"
              />
            ) : (
              <FeedbackBanner
                severity="warning"
                title="Quyền máy ảnh đang bị tắt"
                description="Bạn đã từ chối quyền máy ảnh trước đó. Hãy mở Cài đặt thiết bị để bật lại quyền Camera, hoặc chọn ảnh bàn bi-a sẵn có từ thư viện."
              />
            )}

            {!permission.canAskAgain ? (
              <AppButton
                label="Mở Cài đặt thiết bị"
                onPress={() => void Linking.openSettings()}
                variant="secondary"
              />
            ) : null}

            <AppButton
              testID="pick-gallery-permission-btn"
              label="Chọn ảnh từ thư viện"
              onPress={() => void handlePickFromLibrary()}
              variant="outline"
              icon={<Ionicons name="images-outline" size={18} color={THEME.colors.textPrimary} />}
            />
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Active Camera View
  return (
    <SafeAreaView style={styles.cameraScreen} edges={["bottom"]}>
      <View style={styles.cameraViewport}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          flash={flashMode}
        />
        <CameraGuidanceOverlay visible={showCameraGuidance} />
      </View>

      {captureError ? (
        <View style={styles.errorWrap}>
          <FeedbackBanner severity="error" title="Lỗi chụp ảnh" description={captureError} />
        </View>
      ) : null}

      <View style={styles.controlsBar}>
        <Pressable
          testID="gallery-btn"
          style={styles.sideControlBtn}
          onPress={() => void handlePickFromLibrary()}
        >
          <Ionicons name="images-outline" size={24} color={THEME.colors.textPrimary} />
          <Text style={styles.sideControlLabel}>Thư viện</Text>
        </Pressable>

        <Pressable
          testID="shutter-btn"
          disabled={isCapturing}
          onPress={() => void handleTakePhoto()}
          style={({ pressed }) => [
            styles.shutterOuter,
            pressed ? styles.shutterPressed : undefined,
          ]}
        >
          <View style={styles.shutterInner} />
        </Pressable>

        <Pressable
          testID="flash-btn"
          style={styles.sideControlBtn}
          onPress={handleCycleFlash}
        >
          <Ionicons
            name={flashMode === "off" ? "flash-off-outline" : "flash"}
            size={24}
            color={flashMode === "off" ? THEME.colors.textPrimary : THEME.colors.neonGreen}
          />
          <Text style={styles.sideControlLabel}>{FLASH_LABELS[flashMode]}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.bgPrimary,
  },
  centerContainer: {
    flex: 1,
    backgroundColor: THEME.colors.bgPrimary,
    alignItems: "center",
    justifyContent: "center",
    padding: THEME.spacing.xl,
  },
  permissionScroll: {
    padding: THEME.spacing.lg,
    flexGrow: 1,
    justifyContent: "center",
  },
  permissionCard: {
    gap: THEME.spacing.md,
  },
  permissionIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: THEME.colors.warningBg,
    borderWidth: 1,
    borderColor: THEME.colors.warningAmber,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  permissionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    textAlign: "center",
  },
  permissionDesc: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
    textAlign: "center",
    lineHeight: 21,
  },
  cameraScreen: {
    flex: 1,
    backgroundColor: "#000000",
  },
  cameraViewport: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
  },
  errorWrap: {
    padding: THEME.spacing.md,
    backgroundColor: THEME.colors.bgPrimary,
  },
  controlsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: THEME.spacing.lg,
    paddingHorizontal: THEME.spacing.xl,
    backgroundColor: THEME.colors.bgSurface,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
  sideControlBtn: {
    alignItems: "center",
    justifyContent: "center",
    minWidth: 68,
    gap: 4,
  },
  sideControlLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: THEME.colors.neonGreen,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(34, 255, 136, 0.12)",
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: THEME.colors.textPrimary,
  },
  shutterPressed: {
    transform: [{ scale: 0.94 }],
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
