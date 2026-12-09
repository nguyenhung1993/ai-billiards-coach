import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/AppButton";
import { EmptyState } from "@/components/EmptyState";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { CoachChatCard } from "@/features/coaching/CoachChatCard";
import { ShotCandidateCard } from "@/features/coaching/ShotCandidateCard";
import {
  PoolTableCanvas,
  type TrajectoryOverlayData,
} from "@/features/table/PoolTableCanvas";
import { POCKET_LABELS_VI } from "@/features/table/tableGeometry";
import type { ApiErrorInfo } from "@/services/apiClient";
import {
  fetchShotAnalysisById,
  type ShotCandidateApi,
} from "@/services/shotAnalysisApi";
import { openCachedAnalysis, selectCandidateIndex } from "@/store/analysisSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";

const SHORT_TAB_LABELS: Record<ShotCandidateApi["category"], string> = {
  overall: "Tổng thể",
  position: "Điều bi",
  safe: "An toàn",
};

function difficultyTone(label: ShotCandidateApi["difficultyLabel"]): BadgeTone {
  if (label === "Dễ") return "neon";
  if (label === "Trung bình") return "warning";
  return "error";
}

function sanitizeInternalBallIds(text: string): string {
  return text
    .replace(/\(ball_\d+_(\d+)\)/g, "(bi số $1)")
    .replace(/ball_\d+_(\d+)/g, "bi số $1");
}

export default function ResultDetailScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { id } = useLocalSearchParams<{ id: string }>();

  const editor = useAppSelector((state) => state.tableEditor);
  const analysisState = useAppSelector((state) => state.analysis);
  const sessions = useAppSelector((state) => state.history.sessions);

  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [isScreenFocused, setIsScreenFocused] = useState(false);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => setIsScreenFocused(false);
    }, [])
  );

  const resolvedResult = useMemo(() => {
    if (id && analysisState.cachedResults[id]) {
      return analysisState.cachedResults[id];
    }
    if (analysisState.currentResult && (!id || analysisState.currentResult.analysisId === id)) {
      return analysisState.currentResult;
    }
    if (id) {
      const savedSession = sessions.find((s) => s.latestAnalysisId === id && s.latestAnalysis);
      if (savedSession?.latestAnalysis) {
        return savedSession.latestAnalysis;
      }
    }
    return null;
  }, [analysisState.cachedResults, analysisState.currentResult, id, sessions]);

  useEffect(() => {
    if (resolvedResult || !id) return;
    let mounted = true;
    setLoadingRemote(true);
    setRemoteError(null);

    void fetchShotAnalysisById(id)
      .then((fetched) => {
        if (!mounted) return;
        dispatch(openCachedAnalysis(fetched));
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const apiErr = err as ApiErrorInfo;
        setRemoteError(apiErr?.message ?? "Không thể tải kết quả phân tích đã lưu.");
      })
      .finally(() => {
        if (mounted) setLoadingRemote(false);
      });

    return () => {
      mounted = false;
    };
  }, [dispatch, id, resolvedResult]);

  if (loadingRemote) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <ActivityIndicator size="large" color={THEME.colors.neonGreen} />
        <Text style={styles.loadingText}>Đang tải kết quả phân tích...</Text>
      </SafeAreaView>
    );
  }

  if (!resolvedResult) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
        <View style={styles.centerScreen}>
          <EmptyState
            iconName="alert-circle-outline"
            title="Không tìm thấy kết quả phân tích"
            description={
              remoteError ??
              "Kết quả có thể đã bị xóa hoặc chưa được đồng bộ. Hãy quay lại bàn để chạy phân tích mới."
            }
            actionLabel="Quay lại Trang chủ"
            onAction={() => router.replace("/(tabs)")}
          />
        </View>
      </SafeAreaView>
    );
  }

  const activeIndex = Math.min(
    analysisState.selectedCandidateIndex,
    Math.max(0, resolvedResult.candidates.length - 1)
  );
  const activeCandidate = resolvedResult.candidates[activeIndex] ?? null;

  // Show ONLY the single selected option's trajectory on the table (clean, zero visual clutter)
  const trajectoryOverlay: TrajectoryOverlayData | undefined = activeCandidate
    ? {
        cueTrajectory: activeCandidate.cueTrajectory,
        objectTrajectory: activeCandidate.objectTrajectory,
        ghostBallPosition: activeCandidate.ghostBallPosition,
        ...(activeCandidate.railContactPoints && activeCandidate.railContactPoints.length > 0
          ? { railContactPoints: activeCandidate.railContactPoints }
          : {}),
        ...(activeCandidate.tangentLine && activeCandidate.tangentLine.length >= 2
          ? { tangentLine: activeCandidate.tangentLine }
          : {}),
        ...(activeCandidate.warnings.some((w) => w.includes("chạm thêm") || w.includes("sát miệng lỗ"))
          ? { collisionWarningPoint: activeCandidate.landingPosition }
          : {}),
      }
    : {
        ghostBallPosition: resolvedResult.geometryDerived.ghostBallPosition,
      };

  const pocketLabel =
    POCKET_LABELS_VI[resolvedResult.targetPocketId] ?? resolvedResult.targetPocketId;

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      {/* Pinned Top Section (outside ScrollView so Android Skia TextureView NEVER clips/blanks) */}
      <View style={styles.pinnedTop}>
        {/* Compact Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Đường đánh đề xuất</Text>
            <Text style={styles.subtitle}>
              Lỗ đích: {pocketLabel}
              {activeCandidate ? ` • ${activeCandidate.shotTypeLabel}` : ""}
            </Text>
          </View>
          {activeCandidate ? (
            <StatusBadge
              label={`Độ khó: ${activeCandidate.difficultyLabel}`}
              tone={difficultyTone(activeCandidate.difficultyLabel)}
            />
          ) : (
            <StatusBadge label="Không hợp lệ" tone="error" />
          )}
        </View>

        {/* 1. Single-Path PoolTableCanvas (cleanly renders ONLY the selected option) */}
        <PoolTableCanvas
          table={editor.table}
          balls={editor.balls}
          cueBallId={editor.cueBallId}
          targetBallId={editor.targetBallId}
          targetPocketId={resolvedResult.targetPocketId}
          positionGoal={resolvedResult.positionGoal ?? editor.positionGoal}
          trajectories={trajectoryOverlay}
          interactionMode="readonly"
          isActive={isScreenFocused}
        />

        {/* Compact Single-Row Legend */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: THEME.colors.trajectoryCue }]} />
            <Text style={styles.legendLabel}>Bi cái</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: THEME.colors.trajectoryObject }]} />
            <Text style={styles.legendLabel}>Bi mục tiêu</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: THEME.colors.landingZone }]} />
            <Text style={styles.legendLabel}>Vùng điều bi</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: "#FACC15" }]} />
            <Text style={styles.legendLabel}>Điểm băng C / Tiếp tuyến</Text>
          </View>
        </View>

        {/* 2. Quick Option Selector Tabs RIGHT BELOW THE TABLE (only shows exact valid count: 1, 2, or 3) */}
        {resolvedResult.status === "completed" && resolvedResult.candidates.length > 1 ? (
          <View style={styles.selectorBar}>
            {resolvedResult.candidates.map((cand, idx) => {
              const selected = idx === activeIndex;
              return (
                <Pressable
                  key={cand.id}
                  testID={`option-tab-${idx}`}
                  onPress={() => dispatch(selectCandidateIndex(idx))}
                  style={[
                    styles.selectorTab,
                    selected ? styles.selectorTabActive : undefined,
                  ]}
                >
                  <Text
                    style={[
                      styles.selectorIndex,
                      selected ? styles.selectorIndexActive : undefined,
                    ]}
                  >
                    PA {idx + 1}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.selectorTitle,
                      selected ? styles.selectorTitleActive : undefined,
                    ]}
                  >
                    {SHORT_TAB_LABELS[cand.category] ?? cand.categoryTitle}
                  </Text>
                  <Text style={styles.selectorMeta}>
                    {cand.shotType === "direct"
                      ? "Thẳng"
                      : cand.shotType === "bank_1"
                        ? "Bank 1B"
                        : cand.shotType === "kick_contact"
                          ? `Chạm ${cand.railContactPoints?.length ?? 1}B`
                          : `${cand.railContactPoints?.length ?? 1} băng`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {/* Scrollable Coaching Details Area */}
      <ScrollView
        style={styles.detailsScroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {resolvedResult.status === "completed" && activeCandidate ? (
          /* 3. PRIMARY ACTIONABLE COACHING CARD AT TOP (Cue tip contact, aim, thickness, power, spin, C1-C3) */
          <ShotCandidateCard
            candidate={activeCandidate}
            index={activeIndex}
            cutAngleDegrees={resolvedResult.geometryDerived.cutAngleDegrees}
            tableWidth={editor.table.width}
            tableHeight={editor.table.height}
            isSelected={true}
            onSelect={() => {
              /* Currently active option */
            }}
          />
        ) : (
          <View style={styles.noShotWrap}>
            <FeedbackBanner
              testID="no-valid-shot-banner"
              severity="error"
              title="Không có cú đánh hợp lệ cho lựa chọn này"
              description={sanitizeInternalBallIds(
                resolvedResult.geometryDerived.rejectionReason ??
                  resolvedResult.warnings[0] ??
                  "Đường bi bị chắn hoặc góc quá mỏng. Hãy thử đổi lỗ đích khác hoặc chỉnh lại vị trí bi."
              )}
            />
            <AppButton
              label="Chọn lại lỗ đích hoặc chỉnh bi"
              onPress={() => router.replace("/table-editor")}
              variant="primary"
            />
          </View>
        )}

        {/* 4. Interactive Gemini AI Coach Q&A grounded in Physics Engine results */}
        <CoachChatCard
          analysis={resolvedResult}
          selectedCandidateIndex={activeIndex}
        />

        {/* 5. Collapsible Technical Details (Hidden by default so players focus on actionable coaching) */}
        <Pressable
          testID="toggle-technical-details-btn"
          onPress={() => setShowTechnicalDetails((prev) => !prev)}
          style={styles.techToggleBtn}
        >
          <Text style={styles.techToggleText}>
            {showTechnicalDetails
              ? "Thu gọn chi tiết kỹ thuật ▴"
              : `Xem chi tiết kỹ thuật (${resolvedResult.metadata.evaluatedCandidateCount} phương án đã quét) ▾`}
          </Text>
        </Pressable>

        {showTechnicalDetails ? (
          <View style={styles.techDetailsWrap}>
            {resolvedResult.status === "completed" && resolvedResult.warnings.length > 0 ? (
              <FeedbackBanner
                severity="info"
                title="Chế độ tự động giải đường băng"
                description={sanitizeInternalBallIds(resolvedResult.warnings[0] ?? "")}
              />
            ) : null}

            <SurfaceCard tone="default" style={styles.geoCard}>
              <Text style={styles.geoTitle}>Thông số hình học tham khảo (mm)</Text>
              <View style={styles.geoGrid}>
                <View style={styles.geoItem}>
                  <Text style={styles.geoLabel}>Tâm Ghost Ball</Text>
                  <Text style={styles.geoValue}>
                    ({(activeCandidate?.ghostBallPosition ?? resolvedResult.geometryDerived.ghostBallPosition).x.toFixed(0)},{" "}
                    {(activeCandidate?.ghostBallPosition ?? resolvedResult.geometryDerived.ghostBallPosition).y.toFixed(0)}) mm
                  </Text>
                </View>
                <View style={styles.geoItem}>
                  <Text style={styles.geoLabel}>Góc cắt thẳng gốc</Text>
                  <Text style={styles.geoValue}>
                    {resolvedResult.geometryDerived.cutAngleDegrees.toFixed(1)}°
                  </Text>
                </View>
                <View style={styles.geoItem}>
                  <Text style={styles.geoLabel}>Bi A → Ghost</Text>
                  <Text style={styles.geoValue}>
                    {resolvedResult.geometryDerived.cueToGhostDistanceMm.toFixed(0)} mm
                  </Text>
                </View>
                <View style={styles.geoItem}>
                  <Text style={styles.geoLabel}>Bi B → Lỗ</Text>
                  <Text style={styles.geoValue}>
                    {resolvedResult.geometryDerived.targetToPocketDistanceMm.toFixed(0)} mm
                  </Text>
                </View>
              </View>
            </SurfaceCard>

            <FeedbackBanner
              severity="info"
              title="Lưu ý minh bạch mô phỏng"
              description={`${resolvedResult.metadata.probabilityCalibrationNote} ${resolvedResult.metadata.assumptionsNote}`}
            />
          </View>
        ) : null}

        <Text style={styles.compactDisclaimer}>
          Ước lượng từ mô phỏng vật lý 2D — có thể chênh nhẹ tùy mặt nỉ và độ nảy băng thực tế.
        </Text>

        <View style={styles.footerActions}>
          <AppButton
            label="Chỉnh lại thế bi"
            onPress={() => router.replace("/table-editor")}
            variant="outline"
            style={styles.flexBtn}
          />
          <AppButton
            label="Về Trang chủ"
            onPress={() => router.replace("/(tabs)")}
            variant="primary"
            style={styles.flexBtn}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.bgPrimary,
  },
  centerScreen: {
    flex: 1,
    backgroundColor: THEME.colors.bgPrimary,
    justifyContent: "center",
    alignItems: "center",
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  loadingText: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
  },
  pinnedTop: {
    paddingHorizontal: THEME.spacing.md,
    paddingTop: THEME.spacing.sm,
    paddingBottom: THEME.spacing.sm,
    gap: THEME.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.borderSubtle,
    backgroundColor: THEME.colors.bgPrimary,
  },
  detailsScroll: {
    flex: 1,
  },
  content: {
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm + 2,
    paddingBottom: THEME.spacing.xxxl,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: THEME.spacing.sm,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: THEME.spacing.md,
    paddingVertical: 2,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  selectorBar: {
    flexDirection: "row",
    gap: THEME.spacing.xs + 2,
  },
  selectorTab: {
    flex: 1,
    backgroundColor: THEME.colors.bgSurface,
    borderRadius: THEME.radius.md,
    paddingVertical: THEME.spacing.sm,
    paddingHorizontal: THEME.spacing.xs + 2,
    borderWidth: 1.5,
    borderColor: THEME.colors.borderSubtle,
    alignItems: "center",
    gap: 2,
  },
  selectorTabActive: {
    backgroundColor: THEME.colors.bgFeltDeep,
    borderColor: THEME.colors.neonGreen,
  },
  selectorIndex: {
    fontSize: 10,
    fontWeight: "800",
    color: THEME.colors.textMuted,
    textTransform: "uppercase",
  },
  selectorIndexActive: {
    color: THEME.colors.neonGreen,
  },
  selectorTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  selectorTitleActive: {
    color: "#FFFFFF",
  },
  selectorMeta: {
    fontSize: 10,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  geoCard: {
    gap: THEME.spacing.sm,
  },
  techToggleBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    backgroundColor: THEME.colors.bgSurface,
  },
  techToggleText: {
    color: THEME.colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  techDetailsWrap: {
    gap: THEME.spacing.sm,
  },
  compactDisclaimer: {
    color: THEME.colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    paddingHorizontal: THEME.spacing.sm,
  },
  geoTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.textSecondary,
  },
  geoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  geoItem: {
    width: "47%",
    backgroundColor: THEME.colors.bgElevated,
    borderRadius: THEME.radius.sm,
    padding: THEME.spacing.sm,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
  },
  geoLabel: {
    fontSize: 11,
    color: THEME.colors.textMuted,
  },
  geoValue: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  noShotWrap: {
    gap: THEME.spacing.md,
  },
  footerActions: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
    marginTop: THEME.spacing.xs,
  },
  flexBtn: {
    flex: 1,
  },
});
