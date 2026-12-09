import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppButton } from "@/components/AppButton";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import {
  evaluateBestPocketForShot,
  type AutoBestPocketResult,
} from "@/features/physics/autoBestPocket";
import {
  computeIdealPositionForNextBall,
  type NextBallPositionResult,
} from "@/features/physics/nextBallPosition";
import {
  MAX_POSITION_GOAL_RADIUS_MM,
  MIN_POSITION_GOAL_RADIUS_MM,
  POCKET_LABELS_VI,
  type PositionGoalPresetKey,
} from "@/features/table/tableGeometry";
import type { Ball, PositionGoal, Table } from "@/types/domain";

const GOAL_PRESETS: readonly {
  readonly key: PositionGoalPresetKey;
  readonly label: string;
}[] = [
  { key: "near-next-ball", label: "Gần bi tiếp theo" },
  { key: "table-center", label: "Giữa bàn" },
  { key: "near-region", label: "Vùng góc thuận" },
  { key: "custom", label: "Tùy chỉnh" },
];

export type ShotConfigPanelProps = {
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly cueBallId: string | null;
  readonly targetBallId: string | null;
  readonly targetPocketId: string | null;
  readonly positionGoal: PositionGoal | null;
  readonly positionGoalPreset: PositionGoalPresetKey;
  readonly isPlacingGoalMode: boolean;
  readonly overlappingPairCount: number;
  readonly onSelectCueBall: (ballId: string) => void;
  readonly onSelectTargetBall: (ballId: string) => void;
  readonly onSelectPocket: (pocketId: string) => void;
  readonly onApplyGoalPreset: (preset: PositionGoalPresetKey) => void;
  readonly onApplyCustomGoal?: (goal: PositionGoal) => void;
  readonly onChangeGoalRadius: (nextRadiusMm: number) => void;
  readonly onTogglePlaceGoalMode: () => void;
  readonly onAnalyzeShot: () => void;
};

export function ShotConfigPanel({
  table,
  balls,
  cueBallId,
  targetBallId,
  targetPocketId,
  positionGoal,
  positionGoalPreset,
  isPlacingGoalMode,
  overlappingPairCount,
  onSelectCueBall,
  onSelectTargetBall,
  onSelectPocket,
  onApplyGoalPreset,
  onApplyCustomGoal,
  onChangeGoalRadius,
  onTogglePlaceGoalMode,
  onAnalyzeShot,
}: ShotConfigPanelProps) {
  const [autoPocketAdvice, setAutoPocketAdvice] = useState<AutoBestPocketResult | null>(null);
  const [selectedNextBallId, setSelectedNextBallId] = useState<string | null>(null);
  const [nextBallAdvice, setNextBallAdvice] = useState<NextBallPositionResult | null>(null);

  const nextBallCandidates = balls.filter(
    (b) => b.id !== cueBallId && b.id !== targetBallId
  );

  const handleSelectNextBall = (nextId: string) => {
    setSelectedNextBallId(nextId);
    const res = computeIdealPositionForNextBall({
      table,
      balls,
      cueBallId,
      targetBallId,
      nextBallId: nextId,
    });
    setNextBallAdvice(res);
    if (res && onApplyCustomGoal) {
      onApplyCustomGoal(res.goal);
    }
  };

  const canAnalyze =
    Boolean(cueBallId) &&
    Boolean(targetBallId) &&
    Boolean(targetPocketId) &&
    cueBallId !== targetBallId &&
    overlappingPairCount === 0;

  const handleAutoPickPocket = () => {
    const evaluated = evaluateBestPocketForShot({
      table,
      balls,
      cueBallId,
      targetBallId,
    });
    setAutoPocketAdvice(evaluated);
    if (evaluated.bestPocketId) {
      onSelectPocket(evaluated.bestPocketId);
    }
  };

  return (
    <View style={styles.container}>
      {/* Cue Ball A & Target Ball B Selection */}
      <SurfaceCard tone="default" style={styles.card}>
        <Text style={styles.sectionTitle}>1. Chọn bi cái (A) và bi mục tiêu (B)</Text>

        <Text style={styles.subLabel}>Bi cái (A)</Text>
        <View style={styles.chipWrap}>
          {balls.map((ball, idx) => {
            const active = ball.id === cueBallId;
            return (
              <Pressable
                key={`cue-${ball.id}`}
                testID={`select-cue-${ball.id}`}
                onPress={() => onSelectCueBall(ball.id)}
                style={[styles.chip, active ? styles.chipNeon : undefined]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextNeon : undefined]}>
                  {ball.type === "cue" ? "Bi trắng" : `Bi ${ball.label ?? idx + 1}`}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.subLabel}>Bi mục tiêu (B)</Text>
        <View style={styles.chipWrap}>
          {balls
            .filter((b) => b.id !== cueBallId)
            .map((ball, idx) => {
              const active = ball.id === targetBallId;
              return (
                <Pressable
                  key={`target-${ball.id}`}
                  testID={`select-target-${ball.id}`}
                  onPress={() => onSelectTargetBall(ball.id)}
                  style={[styles.chip, active ? styles.chipOrange : undefined]}
                >
                  <Text style={[styles.chipText, active ? styles.chipTextOrange : undefined]}>
                    Bi {ball.label ?? idx + 1} ({ball.type === "eight" ? "Bi 8" : ball.type === "stripe" ? "Sọc" : "Trơn"})
                  </Text>
                </Pressable>
              );
            })}
        </View>
      </SurfaceCard>

      {/* Target Pocket Selection */}
      <SurfaceCard tone="default" style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>2. Chọn lỗ đích (6 lỗ bàn Pool)</Text>
          <Pressable
            testID="auto-best-pocket-btn"
            onPress={handleAutoPickPocket}
            disabled={!cueBallId || !targetBallId || cueBallId === targetBallId}
            style={[
              styles.autoPocketBtn,
              (!cueBallId || !targetBallId || cueBallId === targetBallId)
                ? styles.autoPocketBtnDisabled
                : undefined,
            ]}
          >
            <Ionicons name="sparkles" size={12} color={THEME.colors.neonGreen} />
            <Text style={styles.autoPocketBtnText}>Tự chọn lỗ ngon</Text>
          </Pressable>
        </View>

        {autoPocketAdvice ? (
          <FeedbackBanner
            testID="auto-pocket-advice-banner"
            severity={autoPocketAdvice.recommendSafety ? "warning" : "success"}
            title={autoPocketAdvice.headlineVi}
            description={autoPocketAdvice.detailVi}
          />
        ) : null}

        <View style={styles.pocketGrid}>
          {table.pockets.map((pocket) => {
            const active = pocket.id === targetPocketId;
            return (
              <Pressable
                key={pocket.id}
                testID={`select-pocket-${pocket.id}`}
                onPress={() => onSelectPocket(pocket.id)}
                style={[styles.pocketChip, active ? styles.chipNeon : undefined]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextNeon : undefined]}>
                  {POCKET_LABELS_VI[pocket.id] ?? pocket.id}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SurfaceCard>

      {/* Desired Cue-Ball Landing Region (Position Goal) */}
      <SurfaceCard tone="default" style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>3. Vùng điều bi cái (Position Play)</Text>
          {positionGoal ? (
            <StatusBadge label={`R = ${positionGoal.radius} mm`} tone="neon" />
          ) : null}
        </View>

        <View style={styles.chipWrap}>
          {GOAL_PRESETS.map((preset) => {
            const active = positionGoalPreset === preset.key;
            return (
              <Pressable
                key={preset.key}
                testID={`goal-preset-${preset.key}`}
                onPress={() => onApplyGoalPreset(preset.key)}
                style={[styles.chip, active ? styles.chipNeon : undefined]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextNeon : undefined]}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {positionGoal ? (
          <View style={styles.goalControlsRow}>
            <Text style={styles.coordText}>
              Tâm vùng dừng: ({positionGoal.center.x.toFixed(0)}, {positionGoal.center.y.toFixed(0)}) mm
            </Text>
            <View style={styles.radiusStepper}>
              <Pressable
                testID="goal-radius-dec"
                style={styles.stepBtn}
                onPress={() =>
                  onChangeGoalRadius(
                    Math.max(MIN_POSITION_GOAL_RADIUS_MM, positionGoal.radius - 25)
                  )
                }
              >
                <Text style={styles.stepBtnText}>−25</Text>
              </Pressable>
              <Pressable
                testID="goal-radius-inc"
                style={styles.stepBtn}
                onPress={() =>
                  onChangeGoalRadius(
                    Math.min(MAX_POSITION_GOAL_RADIUS_MM, positionGoal.radius + 25)
                  )
                }
              >
                <Text style={styles.stepBtnText}>+25</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* 2-Ball Run-Out Chain (Bi B -> Bi C) */}
        {nextBallCandidates.length > 0 && onApplyCustomGoal ? (
          <View style={styles.nextBallWrap}>
            <Text style={styles.subLabel}>Chuỗi 2 bi (Ăn B → điều bi ăn tiếp bi nào?)</Text>
            <View style={styles.chipWrap}>
              {nextBallCandidates.map((ball, idx) => {
                const active = ball.id === selectedNextBallId;
                return (
                  <Pressable
                    key={`next-${ball.id}`}
                    testID={`select-next-ball-${ball.id}`}
                    onPress={() => handleSelectNextBall(ball.id)}
                    style={[styles.chip, active ? styles.chipNeon : undefined]}
                  >
                    <Text style={[styles.chipText, active ? styles.chipTextNeon : undefined]}>
                      Bi {ball.label ?? idx + 1}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {nextBallAdvice ? (
              <FeedbackBanner
                testID="next-ball-chain-banner"
                severity="info"
                title={nextBallAdvice.headlineVi}
                description={nextBallAdvice.detailVi}
              />
            ) : null}
          </View>
        ) : null}

        <AppButton
          testID="toggle-place-goal-btn"
          label={
            isPlacingGoalMode
              ? "Đang bật: Chạm lên mặt bàn để đặt vùng điều bi"
              : "Chạm lên mặt bàn để chọn vùng dừng tùy chỉnh"
          }
          onPress={onTogglePlaceGoalMode}
          variant={isPlacingGoalMode ? "secondary" : "outline"}
        />
      </SurfaceCard>

      {overlappingPairCount > 0 ? (
        <FeedbackBanner
          severity="error"
          title="Có bi đang bị chồng đè lên nhau"
          description="Vui lòng kéo tách các bi đang chạm/chồng nhau ra trước khi phân tích vật lý."
        />
      ) : null}

      {!canAnalyze && overlappingPairCount === 0 ? (
        <FeedbackBanner
          severity="warning"
          title="Thiếu thông tin cú đánh"
          description="Cần chọn đủ Bi cái (A), Bi mục tiêu (B) khác nhau và Lỗ đích để bắt đầu phân tích."
        />
      ) : null}

      <AppButton
        testID="analyze-shot-btn"
        label="Phân tích cú đánh & Điều bi"
        onPress={onAnalyzeShot}
        variant="primary"
        disabled={!canAnalyze}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.md,
  },
  card: {
    gap: THEME.spacing.sm,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: THEME.spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    flexShrink: 1,
  },
  autoPocketBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.neonGreen,
    backgroundColor: "rgba(34, 255, 136, 0.12)",
  },
  autoPocketBtnDisabled: {
    opacity: 0.4,
  },
  autoPocketBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
    marginTop: 4,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  chip: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
  },
  chipNeon: {
    backgroundColor: THEME.colors.bgFeltDeep,
    borderColor: THEME.colors.neonGreen,
  },
  chipOrange: {
    backgroundColor: "rgba(251, 146, 60, 0.14)",
    borderColor: THEME.colors.trajectoryObject,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
    color: THEME.colors.textPrimary,
  },
  chipTextNeon: {
    color: THEME.colors.neonGreen,
  },
  chipTextOrange: {
    color: THEME.colors.trajectoryObject,
  },
  pocketGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  pocketChip: {
    width: "47.5%",
    paddingVertical: THEME.spacing.sm + 2,
    paddingHorizontal: THEME.spacing.sm,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    alignItems: "center",
  },
  goalControlsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: THEME.spacing.sm,
  },
  coordText: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  radiusStepper: {
    flexDirection: "row",
    gap: THEME.spacing.xs,
  },
  stepBtn: {
    paddingHorizontal: THEME.spacing.sm + 2,
    paddingVertical: THEME.spacing.xs + 2,
    borderRadius: THEME.radius.sm,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
  },
  stepBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  nextBallWrap: {
    gap: THEME.spacing.xs + 2,
    paddingTop: THEME.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
});
