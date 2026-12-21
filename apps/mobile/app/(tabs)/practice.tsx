import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/AppButton";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { SandboxControlCard } from "@/features/coaching/SandboxControlCard";
import {
  evaluateDrillAttempt,
  POOL_DRILL_CATALOG,
  type DrillGradeResult,
  type DrillLesson,
} from "@/features/drills/drillCatalog";
import {
  simulateShotLocal,
  type LocalSpinInput,
} from "@/features/physics/localSimulator";
import { useShotPlayback } from "@/features/physics/useShotPlayback";
import {
  PoolTableCanvas,
  type TrajectoryOverlayData,
} from "@/features/table/PoolTableCanvas";
import { useAppDispatch } from "@/store/hooks";
import { hydrateEditorFromSavedSession } from "@/store/tableEditorSlice";
import { createPoolTable } from "@/types/domain";

const DRILL_SCORES_STORAGE_KEY = "@ai_billiards_coach/drill_scores_v1";

function difficultyTone(diff: DrillLesson["difficulty"]): BadgeTone {
  if (diff === "Cơ bản") return "neon";
  if (diff === "Trung cấp") return "warning";
  return "error";
}

export default function PracticeTabScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const drillTable = useMemo(() => createPoolTable("9ft", "table_drill_9ft"), []);
  const [isScreenFocused, setIsScreenFocused] = useState(false);
  const [bestScores, setBestScores] = useState<Record<string, number>>({});
  const [activeDrill, setActiveDrill] = useState<DrillLesson | null>(null);
  const [aimRad, setAimRad] = useState(0);
  const [spin, setSpin] = useState<LocalSpinInput>({ horizontal: 0, vertical: 0 });
  const [speedMmS, setSpeedMmS] = useState(2600);
  const [grade, setGrade] = useState<DrillGradeResult | null>(null);
  const [isDraggingTip, setIsDraggingTip] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => setIsScreenFocused(false);
    }, [])
  );

  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(DRILL_SCORES_STORAGE_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          setBestScores(parsed as Record<string, number>);
        }
      })
      .catch(() => {
        /* ignore storage error */
      });
    return () => {
      mounted = false;
    };
  }, []);

  const persistBestScore = useCallback((drillId: string, score: number) => {
    setBestScores((prev) => {
      const prevBest = prev[drillId] ?? -1;
      if (score <= prevBest) return prev;
      const next = { ...prev, [drillId]: score };
      void AsyncStorage.setItem(DRILL_SCORES_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const startDrill = useCallback((drill: DrillLesson) => {
    setActiveDrill(drill);
    setAimRad(drill.startAimRad);
    setSpin(drill.startSpin);
    setSpeedMmS(drill.startSpeedMmS);
    setGrade(null);
  }, []);

  const simOutcome = useMemo(() => {
    if (!activeDrill) return null;
    return simulateShotLocal({
      table: drillTable,
      balls: activeDrill.balls,
      cueBallId: activeDrill.cueBallId,
      targetBallId: activeDrill.targetBallId,
      targetPocketId: activeDrill.targetPocketId,
      aimAngleRad: aimRad,
      initialSpeedMmS: speedMmS,
      spin,
    });
  }, [activeDrill, drillTable, aimRad, speedMmS, spin]);

  const playback = useShotPlayback({
    table: drillTable,
    balls: activeDrill?.balls ?? [],
    cueBallId: activeDrill?.cueBallId ?? null,
    targetBallId: activeDrill?.targetBallId ?? null,
    targetPocketId: activeDrill?.targetPocketId ?? null,
    aimAngleRad: activeDrill ? aimRad : null,
    speedMmS,
    spin,
  });

  const trajectoryOverlay: TrajectoryOverlayData | undefined = useMemo(() => {
    if (!simOutcome) return undefined;
    return {
      cueTrajectory: simOutcome.cueTrajectory,
      objectTrajectory: simOutcome.objectTrajectory,
      ...(simOutcome.railContactPoints.length > 0
        ? { railContactPoints: simOutcome.railContactPoints }
        : {}),
      ...(simOutcome.collisionWarningPoint
        ? { collisionWarningPoint: simOutcome.collisionWarningPoint }
        : {}),
    };
  }, [simOutcome]);

  const handleCheckDrill = () => {
    if (!activeDrill || !simOutcome) return;
    const result = evaluateDrillAttempt(activeDrill, simOutcome);
    setGrade(result);
    persistBestScore(activeDrill.id, result.score);
    if (!playback.isPlaying) {
      playback.togglePlay();
    }
  };

  const handleApplyHint = () => {
    if (!activeDrill) return;
    setAimRad(activeDrill.hintAimRad);
    setSpin(activeDrill.hintSpin);
    setSpeedMmS(activeDrill.hintSpeedMmS);
    setGrade(null);
  };

  const handleOpenInAiAnalyzer = () => {
    if (!activeDrill) return;
    dispatch(
      hydrateEditorFromSavedSession({
        table: drillTable,
        balls: [...activeDrill.balls],
        cueBallId: activeDrill.cueBallId,
        targetBallId: activeDrill.targetBallId,
        targetPocketId: activeDrill.targetPocketId,
        positionGoal: activeDrill.positionGoal,
      })
    );
    router.push("/analysis");
  };

  // Interactive Drill Practice View
  if (activeDrill && simOutcome) {
    const isWeb = Platform.OS === "web";
    const drillTopBlock = (
      <View style={styles.pinnedTop}>
          <View style={styles.drillTopRow}>
            <Pressable
              testID="drill-back-btn"
              onPress={() => {
                playback.stopAndReset();
                setActiveDrill(null);
              }}
              style={styles.backChip}
            >
              <Ionicons name="arrow-back" size={16} color={THEME.colors.textPrimary} />
              <Text style={styles.backChipText}>Giáo trình</Text>
            </Pressable>
            <View style={styles.drillTitleWrap}>
              <Text numberOfLines={1} style={styles.drillActiveTitle}>
                {activeDrill.levelLabel}: {activeDrill.title}
              </Text>
            </View>
            <StatusBadge
              label={
                bestScores[activeDrill.id] !== undefined
                  ? `Best ${bestScores[activeDrill.id]}/10`
                  : activeDrill.difficulty
              }
              tone={
                (bestScores[activeDrill.id] ?? 0) >= 8
                  ? "neon"
                  : difficultyTone(activeDrill.difficulty)
              }
            />
          </View>

          <PoolTableCanvas
            table={drillTable}
            balls={playback.displayBalls}
            cueBallId={activeDrill.cueBallId}
            targetBallId={activeDrill.targetBallId}
            targetPocketId={activeDrill.targetPocketId}
            positionGoal={activeDrill.positionGoal}
            trajectories={trajectoryOverlay}
            interactionMode={playback.isPlaying ? "readonly" : "aim-shot"}
            aimAngleRad={playback.isPlaying ? null : aimRad}
            onChangeAimAngle={(next) => {
              setAimRad(next);
              setGrade(null);
            }}
            isActive={isScreenFocused}
          />

          {/* Live Playback + Grade Action Bar */}
          <View style={styles.actionRow}>
            <Pressable
              testID="drill-play-btn"
              onPress={playback.togglePlay}
              style={[
                styles.playChip,
                playback.isPlaying ? styles.playChipActive : undefined,
              ]}
            >
              <Ionicons
                name={playback.isPlaying ? "pause" : "play"}
                size={13}
                color={playback.isPlaying ? THEME.colors.bgPrimary : THEME.colors.neonGreen}
              />
              <Text
                style={[
                  styles.playChipText,
                  playback.isPlaying ? styles.playChipTextActive : undefined,
                ]}
              >
                {playback.isPlaying ? "Dừng" : "Chạy thử"}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => playback.setPlaybackRate(playback.playbackRate === 1 ? 0.5 : 1)}
              style={styles.rateBtn}
            >
              <Text style={styles.rateBtnText}>
                {playback.playbackRate === 0.5 ? "0.5×" : "1.0×"}
              </Text>
            </Pressable>

            <Pressable
              testID="drill-grade-btn"
              onPress={handleCheckDrill}
              style={styles.gradeBtn}
            >
              <Ionicons name="checkmark-circle" size={15} color={THEME.colors.bgPrimary} />
              <Text style={styles.gradeBtnText}>Chấm điểm (0–10)</Text>
            </Pressable>
          </View>
        </View>
    );

    return (
      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        {!isWeb ? drillTopBlock : null}

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={isWeb ? styles.webScrollContent : styles.scrollContent}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!isDraggingTip}
        >
          {isWeb ? drillTopBlock : null}
          <View style={isWeb ? styles.webInnerPad : styles.nativeInnerWrap}>
          {grade ? (
            <FeedbackBanner
              testID="drill-grade-banner"
              severity={grade.passed ? "success" : grade.score >= 4 ? "warning" : "error"}
              title={grade.headlineVi}
              description={grade.feedbackVi}
            />
          ) : null}

          <SurfaceCard tone="default" style={styles.missionCard}>
            <View style={styles.missionHeader}>
              <Text style={styles.missionTitle}>Nhiệm vụ bài tập</Text>
              <StatusBadge label={activeDrill.systemTag} tone="info" />
            </View>
            <Text style={styles.missionDesc}>{activeDrill.summaryVi}</Text>
            <Text style={styles.missionTip}>Mẹo kỹ thuật: {activeDrill.coachingTipVi}</Text>
            <View style={styles.missionActions}>
              <AppButton
                testID="drill-apply-hint-btn"
                label="Xem gợi ý đáp án"
                onPress={handleApplyHint}
                variant="outline"
                style={styles.flexBtn}
              />
              <AppButton
                testID="drill-ask-ai-btn"
                label="Phân tích AI sâu"
                onPress={handleOpenInAiAnalyzer}
                variant="secondary"
                style={styles.flexBtn}
              />
            </View>
          </SurfaceCard>

          <SandboxControlCard
            aimAngleRad={aimRad}
            spin={spin}
            speedMmS={speedMmS}
            simulation={simOutcome}
            tableWidth={drillTable.width}
            tableHeight={drillTable.height}
            onChangeAimAngle={(next) => {
              setAimRad(next);
              setGrade(null);
            }}
            onChangeSpin={(next) => {
              setSpin(next);
              setGrade(null);
            }}
            onChangeSpeed={(next) => {
              setSpeedMmS(next);
              setGrade(null);
            }}
            onResetToBaseline={() => startDrill(activeDrill)}
            onTipDragStateChange={setIsDraggingTip}
          />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Drill Catalog Overview
  const passedCount = POOL_DRILL_CATALOG.filter((d) => (bestScores[d.id] ?? 0) >= 8).length;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.catalogContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.catalogHeader}>
          <View style={styles.catalogTitleWrap}>
            <Text style={styles.pageTitle}>Giáo trình Luyện tập</Text>
            <Text style={styles.pageSubtitle}>
              Lộ trình 6 cấp độ Pool: Ghost Ball, 1–3 băng, Ép phê né lỗ & Điều bi Trô.
            </Text>
          </View>
          <StatusBadge
            label={`${passedCount}/${POOL_DRILL_CATALOG.length} đạt`}
            tone={passedCount === POOL_DRILL_CATALOG.length ? "neon" : "info"}
          />
        </View>

        {POOL_DRILL_CATALOG.map((drill) => {
          const best = bestScores[drill.id];
          return (
            <Pressable
              key={drill.id}
              testID={`drill-card-${drill.id}`}
              onPress={() => startDrill(drill)}
            >
              <SurfaceCard tone="default" style={styles.drillCard}>
                <View style={styles.drillCardTop}>
                  <View style={styles.levelBadgeRow}>
                    <Text style={styles.levelText}>{drill.levelLabel}</Text>
                    <Text style={styles.systemTagText}>• {drill.systemTag}</Text>
                  </View>
                  <StatusBadge
                    label={best !== undefined ? `${best}/10` : drill.difficulty}
                    tone={best !== undefined ? (best >= 8 ? "neon" : "warning") : difficultyTone(drill.difficulty)}
                  />
                </View>

                <Text style={styles.drillCardTitle}>{drill.title}</Text>
                <Text style={styles.drillCardDesc}>{drill.summaryVi}</Text>

                <View style={styles.drillCardFooter}>
                  <Text style={styles.startLabel}>Vào bàn thực hành & chấm điểm</Text>
                  <Ionicons name="chevron-forward" size={16} color={THEME.colors.neonGreen} />
                </View>
              </SurfaceCard>
            </Pressable>
          );
        })}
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
  pinnedTop: {
    paddingHorizontal: THEME.spacing.md,
    paddingTop: THEME.spacing.sm,
    paddingBottom: THEME.spacing.sm,
    gap: THEME.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.borderSubtle,
    backgroundColor: THEME.colors.bgPrimary,
  },
  drillTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: THEME.spacing.xs + 2,
  },
  backChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
  },
  backChipText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  drillTitleWrap: {
    flex: 1,
  },
  drillActiveTitle: {
    fontSize: 13.5,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: THEME.spacing.xs + 2,
  },
  playChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.neonGreen,
    backgroundColor: "rgba(34, 255, 136, 0.10)",
  },
  playChipActive: {
    backgroundColor: THEME.colors.neonGreen,
  },
  playChipText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
  playChipTextActive: {
    color: THEME.colors.bgPrimary,
  },
  rateBtn: {
    paddingHorizontal: 9,
    height: 32,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  rateBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: THEME.colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  gradeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    height: 32,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.neonGreen,
  },
  gradeBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: THEME.colors.bgPrimary,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  scrollContent: {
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
  catalogContent: {
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm + 2,
    paddingBottom: THEME.spacing.xxxl,
  },
  catalogHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: THEME.spacing.sm,
    marginBottom: 4,
  },
  catalogTitleWrap: {
    flex: 1,
    gap: 4,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  pageSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    color: THEME.colors.textSecondary,
  },
  drillCard: {
    gap: 6,
  },
  drillCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.xs,
  },
  levelBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  levelText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: THEME.colors.neonGreen,
    textTransform: "uppercase",
  },
  systemTagText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: THEME.colors.textMuted,
  },
  drillCardTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  drillCardDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    color: THEME.colors.textSecondary,
  },
  drillCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 6,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
  startLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
  missionCard: {
    gap: 6,
  },
  missionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.xs,
  },
  missionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  missionDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    color: THEME.colors.textPrimary,
  },
  missionTip: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.colors.textSecondary,
    fontStyle: "italic",
  },
  missionActions: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
    marginTop: 4,
  },
  flexBtn: {
    flex: 1,
  },
});
