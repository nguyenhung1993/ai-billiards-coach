import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppButton } from "@/components/AppButton";
import { EmptyState } from "@/components/EmptyState";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { CalibrationOverlayCanvas } from "@/features/calibration/CalibrationOverlayCanvas";
import { TableSizeSelector } from "@/features/calibration/TableSizeSelector";
import {
  LocalCalibrationError,
  computeLocalTableCalibration,
  cornersToArray,
  createDefaultCornersForImage,
  orderCornersClockwise,
  validateCalibrationCorners,
} from "@/features/calibration/homography";
import { calibrateTableOnBackend } from "@/services/calibrationApi";
import type { ApiErrorInfo } from "@/services/apiClient";
import { upsertSession } from "@/store/historySlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  setCalibrationCorners,
  setCalibrationError,
  setCalibrationLoading,
  setCalibrationSuccess,
  setSelectedTableSize,
} from "@/store/sessionSlice";
import type {
  CalibrationCornerKey,
  CalibrationCorners,
  CalibrationResultData,
  Point2D,
} from "@/types/domain";

export default function CalibrationScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const sessionId = useAppSelector((state) => state.session.sessionId);
  const capturedPhoto = useAppSelector((state) => state.session.capturedPhoto);
  const selectedTableSize = useAppSelector((state) => state.session.selectedTableSize);
  const savedCorners = useAppSelector((state) => state.session.calibrationCorners);
  const calibrationState = useAppSelector((state) => state.session.calibrationState);
  const preferOfflineFallback = useAppSelector(
    (state) => state.settings.preferOfflineCalibrationFallback
  );

  const [corners, setCorners] = useState<CalibrationCorners>(() => {
    if (savedCorners) return savedCorners;
    if (capturedPhoto) {
      return createDefaultCornersForImage(capturedPhoto.width, capturedPhoto.height);
    }
    return createDefaultCornersForImage(1280, 720);
  });
  const [geometryError, setGeometryError] = useState<string | null>(null);

  useEffect(() => {
    if (capturedPhoto && !savedCorners) {
      const defaults = createDefaultCornersForImage(
        capturedPhoto.width,
        capturedPhoto.height
      );
      setCorners(defaults);
      dispatch(setCalibrationCorners(defaults));
    }
  }, [capturedPhoto, savedCorners, dispatch]);

  if (!capturedPhoto) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
        <View style={styles.emptyWrap}>
          <EmptyState
            iconName="camera-outline"
            title="Chưa có ảnh bàn bi-a để hiệu chuẩn"
            description="Hãy chụp ảnh mặt bàn trước, hoặc dùng bàn tiêu chuẩn trực tiếp trong trình chỉnh sửa."
            actionLabel="Đi tới màn hình chụp ảnh"
            onAction={() => router.replace("/capture")}
          />
        </View>
      </SafeAreaView>
    );
  }

  const handleMoveCorner = (key: CalibrationCornerKey, nextPoint: Point2D) => {
    setGeometryError(null);
    setCorners((prev) => {
      const updated: CalibrationCorners = { ...prev, [key]: nextPoint };
      return updated;
    });
  };

  const handleResetCorners = () => {
    const defaults = createDefaultCornersForImage(
      capturedPhoto.width,
      capturedPhoto.height
    );
    setCorners(defaults);
    setGeometryError(null);
    dispatch(setCalibrationCorners(defaults));
  };

  const handleAutoOrderCorners = () => {
    const ordered = orderCornersClockwise(cornersToArray(corners));
    setCorners(ordered);
    setGeometryError(null);
    dispatch(setCalibrationCorners(ordered));
  };

  const persistAndContinue = (result: CalibrationResultData) => {
    dispatch(setCalibrationSuccess(result));
    const nowIso = new Date().toISOString();
    dispatch(
      upsertSession({
        id: sessionId ?? `sess_${Date.now()}`,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        tableSizeKey: result.sizeKey,
        status: "calibrated",
        photoUri: capturedPhoto.uri,
        calibration: result,
        balls: [],
        candidates: [],
      })
    );
    router.push("/table-editor");
  };

  const runLocalFallbackCalibration = () => {
    setGeometryError(null);
    try {
      const localResult = computeLocalTableCalibration({
        corners,
        sizeKey: selectedTableSize,
        imageWidth: capturedPhoto.width,
        imageHeight: capturedPhoto.height,
      });
      persistAndContinue(localResult);
    } catch (error: unknown) {
      if (error instanceof LocalCalibrationError) {
        setGeometryError(error.message);
      } else {
        setGeometryError("Không thể hiệu chuẩn từ 4 điểm hiện tại. Vui lòng chỉnh lại 4 góc.");
      }
    }
  };

  const handleConfirmCalibration = async () => {
    setGeometryError(null);
    dispatch(setCalibrationCorners(corners));

    // Validate geometry immediately before sending request
    try {
      validateCalibrationCorners(corners, capturedPhoto.width, capturedPhoto.height);
    } catch (error: unknown) {
      const message =
        error instanceof LocalCalibrationError
          ? error.message
          : "Bốn điểm góc hiệu chuẩn không hợp lệ.";
      setGeometryError(message);
      return;
    }

    dispatch(setCalibrationLoading("Đang tính ma trận biến đổi phối cảnh mặt bàn..."));
    try {
      const backendResult = await calibrateTableOnBackend({
        ...(capturedPhoto.backendImageId
          ? { imageId: capturedPhoto.backendImageId }
          : {}),
        imageWidth: capturedPhoto.width,
        imageHeight: capturedPhoto.height,
        sizeKey: selectedTableSize,
        corners,
        generateWarpedPreview: true,
      });
      persistAndContinue(backendResult);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorInfo;
      if (apiErr?.isNetworkError && preferOfflineFallback) {
        runLocalFallbackCalibration();
        return;
      }
      dispatch(
        setCalibrationError({
          message:
            apiErr?.message ??
            "Không thể hiệu chuẩn trên máy chủ. Bạn có thể dùng hiệu chuẩn cục bộ bên dưới.",
          ...(apiErr?.code ? { code: apiErr.code } : {}),
        })
      );
    }
  };

  const isSubmitting = calibrationState.status === "loading";

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <SurfaceCard tone="default" style={styles.instructionCard}>
          <View style={styles.instructionHeader}>
            <Text style={styles.instructionTitle}>Kéo 4 điểm góc trùng mặt vải chơi</Text>
            <StatusBadge label="Gốc (0,0) = Góc 1" tone="neon" />
          </View>
          <Text style={styles.instructionDesc}>
            Đặt theo đúng chiều kim đồng hồ: (1) Trên-Trái → (2) Trên-Phải → (3) Dưới-Phải → (4) Dưới-Trái. Hai chấm vàng sẽ tự khớp vị trí 2 lỗ giữa.
          </Text>
        </SurfaceCard>

        <CalibrationOverlayCanvas
          imageUri={capturedPhoto.uri}
          imageWidth={capturedPhoto.width}
          imageHeight={capturedPhoto.height}
          corners={corners}
          onChangeCorner={handleMoveCorner}
        />

        <View style={styles.quickToolsRow}>
          <AppButton
            label="Sắp xếp lại thứ tự"
            onPress={handleAutoOrderCorners}
            variant="outline"
            style={styles.toolBtn}
          />
          <AppButton
            label="Đặt lại 4 góc"
            onPress={handleResetCorners}
            variant="outline"
            style={styles.toolBtn}
          />
        </View>

        <SurfaceCard tone="default" style={styles.coordsCard}>
          <Text style={styles.coordsTitle}>Tọa độ pixel hiện tại</Text>
          <View style={styles.coordsGrid}>
            <Text style={styles.coordItem}>
              1 (TL): ({corners.topLeft.x}, {corners.topLeft.y})
            </Text>
            <Text style={styles.coordItem}>
              2 (TR): ({corners.topRight.x}, {corners.topRight.y})
            </Text>
            <Text style={styles.coordItem}>
              3 (BR): ({corners.bottomRight.x}, {corners.bottomRight.y})
            </Text>
            <Text style={styles.coordItem}>
              4 (BL): ({corners.bottomLeft.x}, {corners.bottomLeft.y})
            </Text>
          </View>
        </SurfaceCard>

        <SurfaceCard tone="default">
          <TableSizeSelector
            selectedSize={selectedTableSize}
            onSelect={(size) => dispatch(setSelectedTableSize(size))}
          />
        </SurfaceCard>

        {geometryError ? (
          <FeedbackBanner
            testID="calibration-geometry-error"
            severity="error"
            title="Vị trí 4 góc chưa hợp lệ"
            description={geometryError}
          />
        ) : null}

        {calibrationState.status === "error" ? (
          <FeedbackBanner
            testID="calibration-api-error"
            severity="warning"
            title="Lỗi hiệu chuẩn từ máy chủ"
            description={calibrationState.errorMessage}
          />
        ) : null}

        <View style={styles.footerActions}>
          <AppButton
            testID="confirm-calibration-btn"
            label="Xác nhận hiệu chuẩn bàn"
            onPress={() => void handleConfirmCalibration()}
            variant="primary"
            loading={isSubmitting}
            icon={<Ionicons name="checkmark-done" size={18} color={THEME.colors.textOnNeon} />}
          />
          <AppButton
            testID="manual-fallback-calibration-btn"
            label="Hiệu chuẩn thủ công ngay trên máy (Dự phòng)"
            onPress={runLocalFallbackCalibration}
            variant="secondary"
            disabled={isSubmitting}
          />
        </View>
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
  emptyWrap: {
    flex: 1,
    justifyContent: "center",
    padding: THEME.spacing.lg,
  },
  scrollContent: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
    paddingBottom: THEME.spacing.xxxl,
  },
  instructionCard: {
    gap: THEME.spacing.xs + 2,
  },
  instructionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: THEME.spacing.sm,
  },
  instructionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    flex: 1,
  },
  instructionDesc: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    lineHeight: 18,
  },
  quickToolsRow: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
  },
  toolBtn: {
    flex: 1,
    minHeight: 42,
    paddingVertical: THEME.spacing.sm,
  },
  coordsCard: {
    gap: THEME.spacing.xs,
  },
  coordsTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  coordsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  coordItem: {
    width: "47%",
    fontSize: 12,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  footerActions: {
    gap: THEME.spacing.sm,
    marginTop: THEME.spacing.xs,
  },
});
