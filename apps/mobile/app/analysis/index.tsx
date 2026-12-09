import React, { useCallback, useEffect, useRef } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/AppButton";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { POCKET_LABELS_VI } from "@/features/table/tableGeometry";
import type { ApiErrorInfo } from "@/services/apiClient";
import { createSessionOnBackend } from "@/services/sessionApi";
import { analyzeShotOnBackend } from "@/services/shotAnalysisApi";
import {
  setAnalysisCancelled,
  setAnalysisError,
  setAnalysisProgress,
  setAnalysisSuccess,
  toggleAllowCushion,
  toggleAllowIndirectShots,
  toggleAllowSpin,
} from "@/store/analysisSlice";
import { upsertSession } from "@/store/historySlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { POOL_TABLE_PRESETS } from "@/types/domain";

export default function AnalysisScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const session = useAppSelector((state) => state.session);
  const editor = useAppSelector((state) => state.tableEditor);
  const analysis = useAppSelector((state) => state.analysis);
  const tableProfile = useAppSelector((state) => state.settings.tablePhysicsProfile);

  const abortRef = useRef<AbortController | null>(null);
  const hasStartedRef = useRef(false);

  const canRun =
    Boolean(editor.cueBallId) &&
    Boolean(editor.targetBallId) &&
    Boolean(editor.targetPocketId) &&
    editor.balls.length >= 2;

  const runAnalysisPipeline = useCallback(async () => {
    if (!editor.cueBallId || !editor.targetBallId || !editor.targetPocketId) {
      dispatch(
        setAnalysisError({
          message: "Thiếu thông tin Bi cái (A), Bi mục tiêu (B) hoặc Lỗ đích. Vui lòng quay lại cấu hình.",
          code: "MISSING_SHOT_CONFIG",
        })
      );
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Stage 1: Sync/create session on backend (non-blocking fallback if session creation fails)
      dispatch(
        setAnalysisProgress({
          stageText: "Bước 1/3: Kiểm tra hình học bàn & đồng bộ phiên phân tích...",
          progressPercent: 25,
        })
      );

      let backendSessionId: string | undefined;
      try {
        const pocketName = POCKET_LABELS_VI[editor.targetPocketId] ?? editor.targetPocketId;
        const createdSession = await createSessionOnBackend({
          title: `${POOL_TABLE_PRESETS[editor.table.sizeKey].displayName} • ${pocketName}`,
          tableSizeKey: editor.table.sizeKey,
          ...(session.capturedPhoto?.backendImageId
            ? { imageId: session.capturedPhoto.backendImageId }
            : {}),
          ...(session.capturedPhoto?.backendImageUrl
            ? { imageUrl: session.capturedPhoto.backendImageUrl }
            : {}),
          ...(session.calibrationResult ? { calibration: session.calibrationResult } : {}),
          table: editor.table,
          balls: editor.balls,
        });
        backendSessionId = createdSession.sessionId;
      } catch {
        // Proceed with standalone shot analysis even if session record sync failed
      }

      if (controller.signal.aborted) return;

      // Stage 2: Physics Engine Ghost-ball + 2D deterministic simulation + Position Play ranking
      dispatch(
        setAnalysisProgress({
          stageText: "Bước 2/3: Tính Ghost Ball, mô phỏng va chạm & tối ưu Position Play...",
          progressPercent: 65,
        })
      );

      const result = await analyzeShotOnBackend(
        {
          sessionId: backendSessionId ?? null,
          table: editor.table,
          balls: editor.balls,
          cueBallId: editor.cueBallId,
          targetBallId: editor.targetBallId,
          targetPocketId: editor.targetPocketId,
          positionGoal: editor.positionGoal,
          constraints: analysis.constraints,
          tableProfile,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      // Stage 3: Save to Redux cache + AsyncStorage History
      dispatch(
        setAnalysisProgress({
          stageText: "Bước 3/3: Lưu kết quả & hoàn tất hướng dẫn tiếng Việt...",
          progressPercent: 95,
        })
      );

      dispatch(setAnalysisSuccess(result));

      const nowIso = new Date().toISOString();
      const pocketName = POCKET_LABELS_VI[editor.targetPocketId] ?? editor.targetPocketId;
      dispatch(
        upsertSession({
          id: session.sessionId ?? backendSessionId ?? `sess_${Date.now()}`,
          ...(backendSessionId ? { backendSessionId } : {}),
          title: `${POOL_TABLE_PRESETS[editor.table.sizeKey].displayName} • ${pocketName}`,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
          tableSizeKey: editor.table.sizeKey,
          status: "analyzed",
          ...(session.capturedPhoto?.uri ? { photoUri: session.capturedPhoto.uri } : {}),
          ...(session.calibrationResult ? { calibration: session.calibrationResult } : {}),
          table: editor.table,
          balls: editor.balls,
          cueBallId: editor.cueBallId,
          targetBallId: editor.targetBallId,
          targetPocketId: editor.targetPocketId,
          positionGoal: editor.positionGoal,
          candidates: result.candidates.map((c) => ({
            id: c.id,
            category: c.category,
            aimAngle: c.aimAngle,
            aimAngleDegrees: c.aimAngleDegrees,
            ghostBallPosition: c.ghostBallPosition,
            cueContactPoint: c.cueContactPoint,
            speedLevel: c.speedLevel,
            spin: c.spin,
            cueTrajectory: c.cueTrajectory,
            objectTrajectory: c.objectTrajectory,
            landingPosition: c.landingPosition,
            pocketSuccessScore: c.pocketSuccessScore,
            positionScore: c.positionScore,
            robustnessScore: c.robustnessScore,
            overallScore: c.overallScore,
            difficultyLabel: c.difficultyLabel,
            confidence: c.confidence,
            explanation: c.explanation,
            warnings: c.warnings,
          })),
          latestAnalysisId: result.analysisId,
          latestAnalysis: result,
        })
      );

      router.replace({
        pathname: "/result/[id]",
        params: { id: result.analysisId },
      });
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        dispatch(setAnalysisCancelled());
        return;
      }
      const apiErr = err as ApiErrorInfo;
      dispatch(
        setAnalysisError({
          message:
            apiErr?.message ??
            "Không thể kết nối đến máy chủ phân tích vật lý. Hãy kiểm tra Backend FastAPI đang chạy và thử lại.",
          ...(apiErr?.code ? { code: apiErr.code } : {}),
        })
      );
    }
  }, [analysis.constraints, dispatch, editor, router, session]);

  useEffect(() => {
    if (canRun && !hasStartedRef.current) {
      hasStartedRef.current = true;
      void runAnalysisPipeline();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [canRun, runAnalysisPipeline]);

  const handleCancel = () => {
    abortRef.current?.abort();
    dispatch(setAnalysisCancelled());
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <SurfaceCard tone="felt" style={styles.statusCard}>
          {analysis.runState.status === "loading" ? (
            <>
              <ActivityIndicator size="large" color={THEME.colors.neonGreen} />
              <Text style={styles.stageTitle}>Đang phân tích thế bi...</Text>
              <Text style={styles.stageDesc}>{analysis.runState.stageText}</Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${analysis.runState.progressPercent}%` },
                  ]}
                />
              </View>
              <AppButton
                testID="cancel-analysis-btn"
                label="Hủy phân tích"
                onPress={handleCancel}
                variant="outline"
              />
            </>
          ) : analysis.runState.status === "error" ? (
            <>
              <FeedbackBanner
                testID="analysis-error-banner"
                severity="error"
                title="Phân tích chưa hoàn thành"
                description={analysis.runState.errorMessage}
              />
              <View style={styles.actionRow}>
                <AppButton
                  label="Quay lại bàn"
                  onPress={() => router.back()}
                  variant="outline"
                  style={styles.flexBtn}
                />
                <AppButton
                  testID="retry-analysis-btn"
                  label="Thử lại"
                  onPress={() => void runAnalysisPipeline()}
                  variant="primary"
                  style={styles.flexBtn}
                />
              </View>
            </>
          ) : analysis.runState.status === "cancelled" ? (
            <>
              <FeedbackBanner
                severity="warning"
                title="Đã hủy phân tích"
                description="Bạn có thể điều chỉnh lại tùy chọn băng/xoáy bên dưới rồi chạy lại."
              />
              <View style={styles.actionRow}>
                <AppButton
                  label="Quay lại bàn"
                  onPress={() => router.back()}
                  variant="outline"
                  style={styles.flexBtn}
                />
                <AppButton
                  label="Chạy phân tích lại"
                  onPress={() => void runAnalysisPipeline()}
                  variant="primary"
                  style={styles.flexBtn}
                />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.stageTitle}>Sẵn sàng phân tích cú đánh</Text>
              <Text style={styles.stageDesc}>
                Động cơ vật lý 2D sẽ tính ghost ball, kiểm tra bi chắn và tìm tối đa 3 phương án điều bi tốt nhất.
              </Text>
              <AppButton
                label="Bắt đầu phân tích"
                onPress={() => void runAnalysisPipeline()}
                variant="primary"
                disabled={!canRun}
              />
            </>
          )}
          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Tự động giải Bank 1 băng & A băng (1–4 băng)</Text>
              <Text style={styles.switchHint}>
                Khi không thể đánh thẳng (góc quá mỏng hoặc bị chắn bi), tự tìm đường phản xạ băng
              </Text>
            </View>
            <Switch
              value={analysis.constraints.allowIndirectShots ?? true}
              onValueChange={() => {
                dispatch(toggleAllowIndirectShots());
              }}
              trackColor={{ false: THEME.colors.borderStrong, true: THEME.colors.bgFeltLight }}
              thumbColor={
                (analysis.constraints.allowIndirectShots ?? true)
                  ? THEME.colors.neonGreen
                  : THEME.colors.textSecondary
              }
            />
          </View>
        </SurfaceCard>

        <SurfaceCard tone="default" style={styles.optionsCard}>
          <Text style={styles.optionsTitle}>Tùy chọn mô phỏng vật lý</Text>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Cho phép bi cái chạm băng để điều bi</Text>
              <Text style={styles.switchHint}>
                Mở rộng các phương án bật 1–2 băng về vùng mục tiêu
              </Text>
            </View>
            <Switch
              value={analysis.constraints.allowCushion}
              onValueChange={() => {
                dispatch(toggleAllowCushion());
              }}
              trackColor={{ false: THEME.colors.borderStrong, true: THEME.colors.bgFeltLight }}
              thumbColor={
                analysis.constraints.allowCushion
                  ? THEME.colors.neonGreen
                  : THEME.colors.textSecondary
              }
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Cho phép sử dụng xoáy (Kéo / Cu-lê / Ép)</Text>
              <Text style={styles.switchHint}>
                Tắt nếu bạn là người mới muốn ưu tiên đánh tâm bi đơn giản
              </Text>
            </View>
            <Switch
              value={analysis.constraints.allowSpin}
              onValueChange={() => {
                dispatch(toggleAllowSpin());
              }}
              trackColor={{ false: THEME.colors.borderStrong, true: THEME.colors.bgFeltLight }}
              thumbColor={
                analysis.constraints.allowSpin
                  ? THEME.colors.neonGreen
                  : THEME.colors.textSecondary
              }
            />
          </View>
          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Tự động giải Bank 1 băng & A băng (1–4 băng)</Text>
              <Text style={styles.switchHint}>
                Khi không thể đánh thẳng (góc quá mỏng hoặc bị chắn bi), tự tìm đường phản xạ băng
              </Text>
            </View>
            <Switch
              value={analysis.constraints.allowIndirectShots ?? true}
              onValueChange={() => {
                dispatch(toggleAllowIndirectShots());
              }}
              trackColor={{ false: THEME.colors.borderStrong, true: THEME.colors.bgFeltLight }}
              thumbColor={
                (analysis.constraints.allowIndirectShots ?? true)
                  ? THEME.colors.neonGreen
                  : THEME.colors.textSecondary
              }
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
    backgroundColor: THEME.colors.bgPrimary,
  },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.lg,
    flexGrow: 1,
    justifyContent: "center",
  },
  statusCard: {
    gap: THEME.spacing.md,
    alignItems: "stretch",
  },
  stageTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    textAlign: "center",
  },
  stageDesc: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: THEME.colors.bgPrimary,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: THEME.colors.neonGreen,
    borderRadius: 4,
  },
  actionRow: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  optionsCard: {
    gap: THEME.spacing.md,
  },
  optionsTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.md,
  },
  switchText: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: THEME.colors.textPrimary,
  },
  switchHint: {
    fontSize: 12,
    color: THEME.colors.textMuted,
  },
  divider: {
    height: 1,
    backgroundColor: THEME.colors.borderSubtle,
  },
});
