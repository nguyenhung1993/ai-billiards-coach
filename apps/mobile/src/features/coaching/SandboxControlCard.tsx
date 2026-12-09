import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { CueTipDiagram } from "@/features/coaching/CueTipDiagram";
import {
  describeLocalSpeedVi,
  describeLocalSpinVi,
  MAX_SANDBOX_SPEED_MM_S,
  MIN_SANDBOX_SPEED_MM_S,
  spinToTipContact,
  tipContactToSpin,
  type LocalSimulationOutcome,
  type LocalSpinInput,
} from "@/features/physics/localSimulator";
import type { Point2D } from "@/types/domain";

export type SandboxControlCardProps = {
  readonly aimAngleRad: number;
  readonly spin: LocalSpinInput;
  readonly speedMmS: number;
  readonly simulation: LocalSimulationOutcome;
  readonly tableWidth: number;
  readonly tableHeight: number;
  readonly onChangeAimAngle: (nextRad: number) => void;
  readonly onChangeSpin: (nextSpin: LocalSpinInput) => void;
  readonly onChangeSpeed: (nextSpeedMmS: number) => void;
  readonly onResetToBaseline?: () => void;
  readonly onTipDragStateChange?: (dragging: boolean) => void;
};

const SPIN_PRESETS: readonly {
  readonly label: string;
  readonly spin: LocalSpinInput;
}[] = [
  { label: "Tâm bi", spin: { horizontal: 0, vertical: 0 } },
  { label: "Phê trái", spin: { horizontal: -0.75, vertical: 0 } },
  { label: "Phê phải", spin: { horizontal: 0.75, vertical: 0 } },
  { label: "Cu-lê", spin: { horizontal: 0, vertical: 0.75 } },
  { label: "Trô", spin: { horizontal: 0, vertical: -0.75 } },
];

const POWER_PRESETS: readonly {
  readonly label: string;
  readonly speed: number;
}[] = [
  { label: "Rất nhẹ", speed: 1250 },
  { label: "Nhẹ", speed: 1950 },
  { label: "Vừa", speed: 2750 },
  { label: "Mạnh", speed: 3650 },
  { label: "Rất mạnh", speed: 4650 },
];

const ANGLE_NUDGES_DEG: readonly number[] = [-5, -1, -0.2, 0.2, 1, 5];

function formatDiamondVi(pt: Point2D, tableWidth: number, tableHeight: number): string {
  const dLeft = Math.abs(pt.x);
  const dRight = Math.abs(tableWidth - pt.x);
  const dTop = Math.abs(pt.y);
  const dBottom = Math.abs(tableHeight - pt.y);
  const nearest = Math.min(dLeft, dRight, dTop, dBottom);
  if (nearest === dLeft) {
    return `Trái nút ${Math.max(0, Math.min(4, (pt.y / Math.max(tableHeight, 1)) * 4)).toFixed(1)}`;
  }
  if (nearest === dRight) {
    return `Phải nút ${Math.max(0, Math.min(4, (pt.y / Math.max(tableHeight, 1)) * 4)).toFixed(1)}`;
  }
  if (nearest === dTop) {
    return `Trên nút ${Math.max(0, Math.min(8, (pt.x / Math.max(tableWidth, 1)) * 8)).toFixed(1)}`;
  }
  return `Dưới nút ${Math.max(0, Math.min(8, (pt.x / Math.max(tableWidth, 1)) * 8)).toFixed(1)}`;
}

function outcomeTone(status: LocalSimulationOutcome["status"]): BadgeTone {
  if (status === "potted_goal" || status === "potted_other") return "neon";
  if (status === "clean_hit") return "warning";
  if (status === "foul_obstacle" || status === "foul_scratch") return "error";
  return "info";
}

function SandboxControlCardComponent({
  aimAngleRad,
  spin,
  speedMmS,
  simulation,
  tableWidth,
  tableHeight,
  onChangeAimAngle,
  onChangeSpin,
  onChangeSpeed,
  onResetToBaseline,
  onTipDragStateChange,
}: SandboxControlCardProps) {
  const tip = spinToTipContact(spin);
  const speedInfo = describeLocalSpeedVi(speedMmS);
  const spinLabel = describeLocalSpinVi(spin);
  const aimDeg = ((aimAngleRad * 180) / Math.PI + 360) % 360;

  const nudgeAngle = (deltaDeg: number) => {
    const nextRad = aimAngleRad + (deltaDeg * Math.PI) / 180;
    onChangeAimAngle(Math.atan2(Math.sin(nextRad), Math.cos(nextRad)));
  };

  return (
    <SurfaceCard tone="default" style={styles.card} testID="sandbox-control-card">
      {/* Header + Live Outcome Status */}
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="compass-outline" size={16} color={THEME.colors.neonGreen} />
          <Text style={styles.title}>Tự ngắm & Chỉnh phê trực tiếp</Text>
        </View>
        {onResetToBaseline ? (
          <Pressable onPress={onResetToBaseline} style={styles.resetBtn}>
            <Text style={styles.resetBtnText}>Đặt lại</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.statusRow}>
        <StatusBadge
          label={simulation.statusLabelVi}
          tone={outcomeTone(simulation.status)}
        />
      </View>

      <Text style={styles.guideHint}>
        Chạm & kéo trực tiếp trên bàn Pool để xoay hướng bi A, hoặc kéo chấm đỏ trên mặt bi cái bên dưới để đổi góc bật băng.
      </Text>

      {/* Main Interactive Row: Draggable Cue Tip + Live Readouts */}
      <View style={styles.mainRow}>
        <CueTipDiagram
          horizontal={tip.horizontal}
          vertical={tip.vertical}
          size={106}
          interactive={true}
          caption="Kéo chấm đỏ chỉnh phê"
          onChangeTip={(nextH, nextV) => onChangeSpin(tipContactToSpin(nextH, nextV))}
          onDragStateChange={onTipDragStateChange}
        />

        <View style={styles.readoutCol}>
          <View style={styles.metricItem}>
            <Text style={styles.metricLabel}>Hướng ngắm bi A:</Text>
            <Text style={styles.metricValue}>{aimDeg.toFixed(1)}°</Text>
          </View>
          <View style={styles.metricItem}>
            <Text style={styles.metricLabel}>Kỹ thuật xoáy:</Text>
            <Text style={styles.metricValue}>{spinLabel}</Text>
          </View>
          <View style={styles.metricItem}>
            <Text style={styles.metricLabel}>Lực đánh:</Text>
            <Text style={styles.metricValue}>{speedInfo.label}</Text>
          </View>
          {simulation.railContactPoints.length > 0 ? (
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>Chạm băng (Hệ nút số):</Text>
              <Text style={styles.metricValue}>
                {simulation.railContactPoints
                  .map((p, idx) => `C${idx + 1}: ${formatDiamondVi(p, tableWidth, tableHeight)}`)
                  .join(" → ")}
              </Text>
            </View>
          ) : null}
          <View style={styles.metricItem}>
            <Text style={styles.metricLabel}>Điểm dừng bi cái:</Text>
            <Text style={styles.metricValue}>
              ({simulation.landingPosition.x.toFixed(0)}, {simulation.landingPosition.y.toFixed(0)}) mm • {simulation.cueCushionContacts} băng
            </Text>
          </View>
        </View>
      </View>

      {/* Quick Spin Presets */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionLabel}>Chọn nhanh điểm vào bi cái</Text>
        <View style={styles.pillRow}>
          {SPIN_PRESETS.map((preset) => {
            const active =
              Math.abs(spin.horizontal - preset.spin.horizontal) < 0.12 &&
              Math.abs(spin.vertical - preset.spin.vertical) < 0.12;
            return (
              <Pressable
                key={preset.label}
                onPress={() => onChangeSpin(preset.spin)}
                style={[styles.pill, active ? styles.pillActive : undefined]}
              >
                <Text style={[styles.pillText, active ? styles.pillTextActive : undefined]}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Fine Aim Angle Nudge Controls */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionLabel}>Tinh chỉnh góc ngắm bi A</Text>
        <View style={styles.pillRow}>
          {ANGLE_NUDGES_DEG.map((delta) => (
            <Pressable
              key={delta}
              onPress={() => nudgeAngle(delta)}
              style={styles.nudgeBtn}
            >
              <Text style={styles.nudgeText}>
                {delta > 0 ? `+${delta}°` : `${delta}°`}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Power Control Presets + Fine Adjust */}
      <View style={styles.sectionBlock}>
        <View style={styles.powerHeaderRow}>
          <Text style={styles.sectionLabel}>Lực đánh ({speedInfo.percent}%)</Text>
          <View style={styles.powerFineRow}>
            <Pressable
              onPress={() =>
                onChangeSpeed(Math.max(MIN_SANDBOX_SPEED_MM_S, speedMmS - 250))
              }
              style={styles.fineBtn}
            >
              <Text style={styles.fineBtnText}>−</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                onChangeSpeed(Math.min(MAX_SANDBOX_SPEED_MM_S, speedMmS + 250))
              }
              style={styles.fineBtn}
            >
              <Text style={styles.fineBtnText}>+</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.pillRow}>
          {POWER_PRESETS.map((p) => {
            const active = Math.abs(speedMmS - p.speed) < 350;
            return (
              <Pressable
                key={p.label}
                onPress={() => onChangeSpeed(p.speed)}
                style={[styles.pill, active ? styles.pillActive : undefined]}
              >
                <Text style={[styles.pillText, active ? styles.pillTextActive : undefined]}>
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SurfaceCard>
  );
}

export const SandboxControlCard = React.memo(SandboxControlCardComponent);

const styles = StyleSheet.create({
  card: {
    gap: THEME.spacing.sm,
    borderColor: THEME.colors.neonGreen,
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.xs,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    color: THEME.colors.neonGreen,
    fontSize: 14,
    fontWeight: "800",
  },
  resetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgElevated,
  },
  resetBtnText: {
    color: THEME.colors.textSecondary,
    fontSize: 11,
    fontWeight: "700",
  },
  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  guideHint: {
    color: THEME.colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
  },
  mainRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: THEME.spacing.md,
    paddingVertical: 4,
  },
  readoutCol: {
    flex: 1,
    gap: 6,
  },
  metricItem: {
    gap: 1,
  },
  metricLabel: {
    color: THEME.colors.textMuted,
    fontSize: 10.5,
    fontWeight: "600",
  },
  metricValue: {
    color: THEME.colors.textPrimary,
    fontSize: 12.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  sectionBlock: {
    gap: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
  sectionLabel: {
    color: THEME.colors.textSecondary,
    fontSize: 11.5,
    fontWeight: "700",
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgElevated,
  },
  pillActive: {
    borderColor: THEME.colors.neonGreen,
    backgroundColor: "rgba(34, 255, 136, 0.14)",
  },
  pillText: {
    color: THEME.colors.textSecondary,
    fontSize: 11.5,
    fontWeight: "700",
  },
  pillTextActive: {
    color: THEME.colors.neonGreen,
  },
  nudgeBtn: {
    flexGrow: 1,
    minWidth: 46,
    alignItems: "center",
    paddingVertical: 6,
    borderRadius: THEME.radius.sm,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgElevated,
  },
  nudgeText: {
    color: THEME.colors.textPrimary,
    fontSize: 11.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  powerHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  powerFineRow: {
    flexDirection: "row",
    gap: 6,
  },
  fineBtn: {
    width: 28,
    height: 24,
    borderRadius: THEME.radius.sm,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    backgroundColor: THEME.colors.bgElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  fineBtnText: {
    color: THEME.colors.neonGreen,
    fontSize: 14,
    fontWeight: "800",
  },
});
