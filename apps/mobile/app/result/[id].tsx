import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/AppButton";
import { EmptyState } from "@/components/EmptyState";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { CoachChatCard } from "@/features/coaching/CoachChatCard";
import { RealShotReviewCard } from "@/features/coaching/RealShotReviewCard";
import { SandboxControlCard } from "@/features/coaching/SandboxControlCard";
import { ShotCandidateCard } from "@/features/coaching/ShotCandidateCard";
import {
  describeLocalSpeedVi,
  describeLocalSpinVi,
  simulateShotLocal,
  spinToTipContact,
  type LocalSpinInput,
} from "@/features/physics/localSimulator";
import { useShotPlayback } from "@/features/physics/useShotPlayback";
import {
  PoolTableCanvas,
  type TrajectoryOverlayData,
} from "@/features/table/PoolTableCanvas";
import { POCKET_LABELS_VI } from "@/features/table/tableGeometry";
import type { ApiErrorInfo } from "@/services/apiClient";
import {
  fetchShotAnalysisById,
  type ShotAnalysisResponseApi,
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
  const tableProfile = useAppSelector((state) => state.settings.tablePhysicsProfile);

  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [isScreenFocused, setIsScreenFocused] = useState(false);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [isSandboxMode, setIsSandboxMode] = useState(false);
  const [isDraggingTip, setIsDraggingTip] = useState(false);
  const [coachPrefillQuestion, setCoachPrefillQuestion] = useState<string | null>(null);
  const [sandboxAimRad, setSandboxAimRad] = useState<number>(0);
  const [sandboxSpin, setSandboxSpin] = useState<LocalSpinInput>({ horizontal: 0, vertical: 0 });
  const [sandboxSpeed, setSandboxSpeed] = useState<number>(2850);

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

  const activeIndex = Math.min(
    analysisState.selectedCandidateIndex,
    Math.max(0, (resolvedResult?.candidates.length ?? 1) - 1)
  );
  const activeCandidate = resolvedResult?.candidates[activeIndex] ?? null;

  const playbackSpeedForCandidate = useMemo(() => {
    if (!activeCandidate) return 2850;
    const rails = activeCandidate.railContactPoints?.length ?? 0;
    if (activeCandidate.speedLevel === "low") return 1750;
    if (activeCandidate.speedLevel === "medium") return rails >= 1 ? 2550 : 2450;
    if (rails >= 3) return 4200;
    if (rails === 2) return 3500;
    return 3350;
  }, [activeCandidate]);

  const playbackAimRad = isSandboxMode
    ? sandboxAimRad
    : (activeCandidate?.aimAngle ?? null);
  const playbackSpin = useMemo<LocalSpinInput>(
    () =>
      isSandboxMode
        ? sandboxSpin
        : {
            horizontal: activeCandidate?.spin.horizontal ?? 0,
            vertical: activeCandidate?.spin.vertical ?? 0,
          },
    [isSandboxMode, sandboxSpin, activeCandidate?.spin.horizontal, activeCandidate?.spin.vertical]
  );

  const playback = useShotPlayback({
    table: editor.table,
    balls: editor.balls,
    cueBallId: editor.cueBallId,
    targetBallId: editor.targetBallId,
    targetPocketId: resolvedResult?.targetPocketId ?? null,
    aimAngleRad: playbackAimRad,
    speedMmS: isSandboxMode ? sandboxSpeed : playbackSpeedForCandidate,
    spin: playbackSpin,
    rollingDecelerationMmS2: tableProfile.rollingDecelerationMmS2,
    cushionRestitution: tableProfile.cushionRestitution,
  });

  const seedSandboxFromCurrent = useCallback(() => {
    if (activeCandidate) {
      setSandboxAimRad(activeCandidate.aimAngle);
      setSandboxSpin({
        horizontal: activeCandidate.spin.horizontal,
        vertical: activeCandidate.spin.vertical,
      });
      const speedSeed =
        activeCandidate.speedLevel === "low"
          ? 1850
          : activeCandidate.speedLevel === "medium"
            ? 2850
            : 3850;
      setSandboxSpeed(speedSeed);
      return;
    }
    const cueBall = editor.balls.find((b) => b.id === editor.cueBallId);
    const targetBall = editor.balls.find((b) => b.id === editor.targetBallId);
    if (cueBall && targetBall) {
      setSandboxAimRad(
        Math.atan2(targetBall.position.y - cueBall.position.y, targetBall.position.x - cueBall.position.x)
      );
    }
    setSandboxSpin({ horizontal: 0, vertical: 0 });
    setSandboxSpeed(2850);
  }, [activeCandidate, editor.balls, editor.cueBallId, editor.targetBallId]);

  const sandboxSim = useMemo(() => {
    if (!isSandboxMode || !resolvedResult || !editor.cueBallId || !editor.targetBallId) {
      return null;
    }
    return simulateShotLocal({
      table: editor.table,
      balls: editor.balls,
      cueBallId: editor.cueBallId,
      targetBallId: editor.targetBallId,
      targetPocketId: resolvedResult.targetPocketId,
      aimAngleRad: sandboxAimRad,
      initialSpeedMmS: sandboxSpeed,
      spin: sandboxSpin,
      rollingDecelerationMmS2: tableProfile.rollingDecelerationMmS2,
      cushionRestitution: tableProfile.cushionRestitution,
    });
  }, [
    isSandboxMode,
    resolvedResult,
    editor.table,
    editor.balls,
    editor.cueBallId,
    editor.targetBallId,
    sandboxAimRad,
    sandboxSpeed,
    sandboxSpin,
    tableProfile.rollingDecelerationMmS2,
    tableProfile.cushionRestitution,
  ]);

  // Keep latest sandbox state in a ref so CoachChatCard NEVER re-renders on every drag frame.
  // The custom Sandbox ShotAnalysisResponseApi snapshot is built lazily only when user asks Gemini!
  const sandboxCoachRef = useRef({
    isSandboxMode,
    resolvedResult,
    sandboxSim,
    sandboxAimRad,
    sandboxSpeed,
    sandboxSpin,
  });
  sandboxCoachRef.current = {
    isSandboxMode,
    resolvedResult,
    sandboxSim,
    sandboxAimRad,
    sandboxSpeed,
    sandboxSpin,
  };

  const getCoachAnalysisSnapshot = useCallback((): ShotAnalysisResponseApi => {
    const snap = sandboxCoachRef.current;
    const base = snap.resolvedResult!;
    if (!snap.isSandboxMode || !snap.sandboxSim) {
      return base;
    }
    const sim = snap.sandboxSim;
    const tip = spinToTipContact(snap.sandboxSpin);
    const speedInfo = describeLocalSpeedVi(snap.sandboxSpeed);
    const spinText = describeLocalSpinVi(snap.sandboxSpin);
    const aimDeg = Number((((snap.sandboxAimRad * 180) / Math.PI + 360) % 360).toFixed(1));
    const railCount = sim.railContactPoints.length;
    const customCandidate: ShotCandidateApi = {
      id: "sandbox_custom_shot",
      category: "overall",
      categoryTitle: "Đường tự chọn (Sandbox)",
      aimAngle: snap.sandboxAimRad,
      aimAngleDegrees: aimDeg,
      ghostBallPosition: base.geometryDerived.ghostBallPosition,
      cueContactPoint: { horizontal: tip.horizontal, vertical: tip.vertical },
      speedLevel: speedInfo.level,
      speedLabel: speedInfo.label,
      spin: { horizontal: snap.sandboxSpin.horizontal, vertical: snap.sandboxSpin.vertical },
      spinLabel: spinText,
      cueTrajectory: [...sim.cueTrajectory],
      objectTrajectory: [...sim.objectTrajectory],
      landingPosition: sim.landingPosition,
      pocketSuccessScore: sim.targetPocketedInGoal ? 0.85 : sim.status === "clean_hit" ? 0.45 : 0.1,
      positionScore: 0.5,
      safetyScore: sim.cueScratched || sim.unintendedBallCollisions > 0 ? 0.15 : 0.6,
      riskScore: sim.cueScratched || sim.unintendedBallCollisions > 0 ? 0.85 : 0.4,
      robustnessScore: 0.5,
      overallScore: sim.targetPocketedInGoal ? 0.75 : 0.35,
      difficultyLabel: railCount >= 2 ? "Khó" : railCount === 1 ? "Trung bình" : "Dễ",
      confidence: 0.6,
      cushionContacts: sim.cueCushionContacts,
      shotType:
        railCount === 0
          ? "direct"
          : railCount === 1
            ? "kick_1"
            : railCount === 2
              ? "kick_2"
              : railCount === 3
                ? "kick_3"
                : "kick_4",
      shotTypeLabel: railCount === 0 ? "Đường tự thử (Thẳng)" : `Đường tự thử (${railCount} băng)`,
      railContactPoints: [...sim.railContactPoints],
      thicknessLabel: "Tự ngắm trực tiếp",
      tangentLine: [],
      explanation: `Người chơi đang tự ngắm hướng ${aimDeg}°, lực ${speedInfo.label}, ${spinText}. Kết quả mô phỏng tức thì: ${sim.statusLabelVi}`,
      warnings:
        sim.status === "foul_obstacle" || sim.status === "foul_scratch"
          ? [sim.statusLabelVi]
          : [],
    };
    return {
      ...base,
      status: "completed",
      candidates: [customCandidate, ...base.candidates],
    };
  }, []);

  // Show ONLY the single selected option's trajectory (or real-time Sandbox simulation!)
  const trajectoryOverlay: TrajectoryOverlayData | undefined = useMemo(() => {
    if (!resolvedResult) return undefined;
    if (isSandboxMode && sandboxSim) {
      return {
        cueTrajectory: sandboxSim.cueTrajectory,
        objectTrajectory: sandboxSim.objectTrajectory,
        ...(sandboxSim.railContactPoints.length > 0
          ? { railContactPoints: sandboxSim.railContactPoints }
          : {}),
        ...(sandboxSim.collisionWarningPoint
          ? { collisionWarningPoint: sandboxSim.collisionWarningPoint }
          : {}),
      };
    }
    if (activeCandidate) {
      return {
        cueTrajectory: activeCandidate.cueTrajectory,
        objectTrajectory: activeCandidate.objectTrajectory,
        ghostBallPosition: activeCandidate.ghostBallPosition,
        ...(activeCandidate.railContactPoints && activeCandidate.railContactPoints.length > 0
          ? { railContactPoints: activeCandidate.railContactPoints }
          : {}),
        ...(activeCandidate.tangentLine && activeCandidate.tangentLine.length >= 2
          ? { tangentLine: activeCandidate.tangentLine }
          : {}),
        ...(activeCandidate.warnings.some(
          (w) => w.includes("chạm thêm") || w.includes("sát miệng lỗ")
        )
          ? { collisionWarningPoint: activeCandidate.landingPosition }
          : {}),
      };
    }
    return {
      ghostBallPosition: resolvedResult.geometryDerived.ghostBallPosition,
    };
  }, [isSandboxMode, sandboxSim, activeCandidate, resolvedResult]);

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

  const pocketLabel =
    POCKET_LABELS_VI[resolvedResult.targetPocketId] ?? resolvedResult.targetPocketId;
  const isWeb = Platform.OS === "web";

  const topTableSection = (
    <View style={styles.pinnedTop}>
        {/* Compact Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>
              {isSandboxMode ? "Tự thử hướng & phê trực tiếp" : "Đường đánh đề xuất"}
            </Text>
            <Text style={styles.subtitle}>
              Lỗ đích: {pocketLabel}
              {isSandboxMode
                ? " • Mô phỏng thực tế 2D"
                : activeCandidate
                  ? ` • ${activeCandidate.shotTypeLabel}`
                  : ""}
            </Text>
          </View>
          {isSandboxMode && sandboxSim ? (
            <StatusBadge
              label={
                sandboxSim.status === "potted_goal"
                  ? "Vào lỗ!"
                  : sandboxSim.status === "clean_hit"
                    ? "Chạm B"
                    : sandboxSim.status === "foul_obstacle" || sandboxSim.status === "foul_scratch"
                      ? "Phạm lỗi"
                      : "Tự ngắm"
              }
              tone={
                sandboxSim.status === "potted_goal" || sandboxSim.status === "potted_other"
                  ? "neon"
                  : sandboxSim.status === "clean_hit"
                    ? "warning"
                    : sandboxSim.status === "foul_obstacle" || sandboxSim.status === "foul_scratch"
                      ? "error"
                      : "info"
              }
            />
          ) : activeCandidate ? (
            <StatusBadge
              label={`Độ khó: ${activeCandidate.difficultyLabel}`}
              tone={difficultyTone(activeCandidate.difficultyLabel)}
            />
          ) : (
            <StatusBadge label="Không hợp lệ" tone="error" />
          )}
        </View>

        {/* 1. Single-Path PoolTableCanvas (switches seamlessly to interactive aim-shot in Sandbox mode) */}
        <PoolTableCanvas
          table={editor.table}
          balls={playback.displayBalls}
          cueBallId={editor.cueBallId}
          targetBallId={editor.targetBallId}
          targetPocketId={resolvedResult.targetPocketId}
          positionGoal={resolvedResult.positionGoal ?? editor.positionGoal}
          trajectories={trajectoryOverlay}
          interactionMode={isSandboxMode && !playback.isPlaying ? "aim-shot" : "readonly"}
          aimAngleRad={isSandboxMode && !playback.isPlaying ? sandboxAimRad : null}
          onChangeAimAngle={setSandboxAimRad}
          isActive={isScreenFocused}
        />

        {/* Compact Live Playback Bar (0.5x Slow-Motion / 1.0x Normal) */}
        {playbackAimRad !== null ? (
          <View style={styles.playbackRow}>
            <Pressable
              testID="shot-playback-toggle-btn"
              onPress={playback.togglePlay}
              style={[
                styles.playBtn,
                playback.isPlaying ? styles.playBtnActive : undefined,
              ]}
            >
              <Ionicons
                name={playback.isPlaying ? "pause" : "play"}
                size={13}
                color={playback.isPlaying ? THEME.colors.bgPrimary : THEME.colors.neonGreen}
              />
              <Text
                style={[
                  styles.playBtnText,
                  playback.isPlaying ? styles.playBtnTextActive : undefined,
                ]}
              >
                {playback.isPlaying
                  ? "Tạm dừng"
                  : playback.hasFinished
                    ? "Chạy lại"
                    : "Chạy mô phỏng"}
              </Text>
            </Pressable>

            <View style={styles.playbackRight}>
              <Pressable
                testID="playback-rate-slow"
                onPress={() => playback.setPlaybackRate(0.5)}
                style={[
                  styles.rateChip,
                  playback.playbackRate === 0.5 ? styles.rateChipActive : undefined,
                ]}
              >
                <Text
                  style={[
                    styles.rateChipText,
                    playback.playbackRate === 0.5 ? styles.rateChipTextActive : undefined,
                  ]}
                >
                  0.5×
                </Text>
              </Pressable>
              <Pressable
                testID="playback-rate-normal"
                onPress={() => playback.setPlaybackRate(1)}
                style={[
                  styles.rateChip,
                  playback.playbackRate === 1 ? styles.rateChipActive : undefined,
                ]}
              >
                <Text
                  style={[
                    styles.rateChipText,
                    playback.playbackRate === 1 ? styles.rateChipTextActive : undefined,
                  ]}
                >
                  1.0×
                </Text>
              </Pressable>
              {playback.progress > 0 ? (
                <Pressable
                  testID="playback-reset-btn"
                  onPress={playback.stopAndReset}
                  style={styles.rateChip}
                >
                  <Ionicons name="refresh" size={13} color={THEME.colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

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

        {/* 2. Quick Option Selector Tabs RIGHT BELOW THE TABLE: PA 1..N + Live "Tự thử" Sandbox */}
        <View style={styles.selectorBar}>
          {resolvedResult.status === "completed"
            ? resolvedResult.candidates.map((cand, idx) => {
                const selected = !isSandboxMode && idx === activeIndex;
                return (
                  <Pressable
                    key={cand.id}
                    testID={`option-tab-${idx}`}
                    onPress={() => {
                      setIsSandboxMode(false);
                      dispatch(selectCandidateIndex(idx));
                    }}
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
              })
            : null}

          {/* Interactive Live Sandbox Tab */}
          <Pressable
            testID="sandbox-mode-tab"
            onPress={() => {
              if (!isSandboxMode) {
                seedSandboxFromCurrent();
                setIsSandboxMode(true);
              }
            }}
            style={[
              styles.selectorTab,
              isSandboxMode ? styles.selectorTabActive : undefined,
            ]}
          >
            <Text
              style={[
                styles.selectorIndex,
                isSandboxMode ? styles.selectorIndexActive : undefined,
              ]}
            >
              Tự thử
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.selectorTitle,
                isSandboxMode ? styles.selectorTitleActive : undefined,
              ]}
            >
              Ngắm & Phê
            </Text>
            <Text style={styles.selectorMeta}>Trực tiếp</Text>
          </Pressable>
        </View>
      </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      {/* On Native Android keep Skia outside ScrollView; on Web scroll full page smoothly */}
      {!isWeb ? topTableSection : null}

      {/* Scrollable Coaching Details Area */}
      <ScrollView
        style={styles.detailsScroll}
        contentContainerStyle={isWeb ? styles.webScrollContent : styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!isDraggingTip}
      >
        {isWeb ? topTableSection : null}
        <View style={isWeb ? styles.webInnerPad : styles.nativeInnerWrap}>
        {isSandboxMode && sandboxSim ? (
          <SandboxControlCard
            aimAngleRad={sandboxAimRad}
            spin={sandboxSpin}
            speedMmS={sandboxSpeed}
            simulation={sandboxSim}
            tableWidth={editor.table.width}
            tableHeight={editor.table.height}
            onChangeAimAngle={setSandboxAimRad}
            onChangeSpin={setSandboxSpin}
            onChangeSpeed={setSandboxSpeed}
            onResetToBaseline={seedSandboxFromCurrent}
            onTipDragStateChange={setIsDraggingTip}
          />
        ) : resolvedResult.status === "completed" && activeCandidate ? (
          /* 3. PRIMARY ACTIONABLE COACHING CARD AT TOP (Cue tip contact, aim, thickness, power, spin, C1-C4) */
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
                  "Đường bi bị chắn hoặc góc quá mỏng. Hãy thử đổi lỗ đích khác hoặc bấm tab Tự thử để tự kéo hướng đánh."
              )}
            />
            <AppButton
              label="Chọn lại lỗ đích hoặc chỉnh bi"
              onPress={() => router.replace("/table-editor")}
              variant="primary"
            />
          </View>
        )}

        {/* 4. Real-Shot Post-Stroke Error Review (compares real table shot vs AI simulation) */}
        <RealShotReviewCard
          isIndirectRail={
            isSandboxMode
              ? (sandboxSim?.railContactPoints.length ?? 0) > 0
              : (activeCandidate?.railContactPoints?.length ?? 0) > 0
          }
          usesEnglish={
            isSandboxMode
              ? Math.abs(sandboxSpin.horizontal) >= 0.22
              : Math.abs(activeCandidate?.spin.horizontal ?? 0) >= 0.22
          }
          tableProfile={tableProfile}
          onAskCoachWithError={(q) => setCoachPrefillQuestion(q)}
        />

        {/* 5. Interactive Gemini AI Coach Q&A grounded in Physics Engine (or active Sandbox shot!) */}
        <CoachChatCard
          analysis={resolvedResult}
          selectedCandidateIndex={isSandboxMode ? 0 : activeIndex}
          getAnalysisSnapshot={getCoachAnalysisSnapshot}
          prefillQuestion={coachPrefillQuestion}
          contextLabel={
            isSandboxMode
              ? "Hỏi HLV AI nhận xét riêng về đường ngắm & phê bạn đang tự thử"
              : undefined
          }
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
    minHeight: 0,
  },
  content: {
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm + 2,
    paddingBottom: THEME.spacing.xxxl,
  },
  webScrollContent: {
    paddingBottom: THEME.spacing.xxxl,
  },
  webInnerPad: {
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm + 2,
  },
  nativeInnerWrap: {
    gap: THEME.spacing.sm + 2,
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
  playbackRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.xs,
  },
  playBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.neonGreen,
    backgroundColor: "rgba(34, 255, 136, 0.10)",
  },
  playBtnActive: {
    backgroundColor: THEME.colors.neonGreen,
  },
  playBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
  playBtnTextActive: {
    color: THEME.colors.bgPrimary,
  },
  playbackRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  rateChip: {
    paddingHorizontal: 8,
    height: 26,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  rateChipActive: {
    borderColor: THEME.colors.neonGreen,
    backgroundColor: "rgba(34, 255, 136, 0.14)",
  },
  rateChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: THEME.colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  rateChipTextActive: {
    color: THEME.colors.neonGreen,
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
