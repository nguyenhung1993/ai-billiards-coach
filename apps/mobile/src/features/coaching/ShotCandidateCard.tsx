import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { THEME } from "@/constants/theme";
import { CueTipDiagram } from "@/features/coaching/CueTipDiagram";
import { buildDiamondFormulaForCandidate } from "@/features/coaching/diamondFormula";
import type { ShotCandidateApi } from "@/services/shotAnalysisApi";

export type ShotCandidateCardProps = {
  readonly candidate: ShotCandidateApi;
  readonly index: number;
  readonly cutAngleDegrees: number;
  readonly tableWidth?: number;
  readonly tableHeight?: number;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
};

function formatRailDiamondVi(
  pt: { readonly x: number; readonly y: number },
  tableWidth: number,
  tableHeight: number
): string {
  const dLeft = Math.abs(pt.x);
  const dRight = Math.abs(tableWidth - pt.x);
  const dTop = Math.abs(pt.y);
  const dBottom = Math.abs(tableHeight - pt.y);
  const nearest = Math.min(dLeft, dRight, dTop, dBottom);
  if (nearest === dLeft) {
    const n = Math.max(0, Math.min(4, (pt.y / Math.max(tableHeight, 1)) * 4));
    return `Trái nút ${n.toFixed(1)}`;
  }
  if (nearest === dRight) {
    const n = Math.max(0, Math.min(4, (pt.y / Math.max(tableHeight, 1)) * 4));
    return `Phải nút ${n.toFixed(1)}`;
  }
  if (nearest === dTop) {
    const n = Math.max(0, Math.min(8, (pt.x / Math.max(tableWidth, 1)) * 8));
    return `Trên nút ${n.toFixed(1)}`;
  }
  const n = Math.max(0, Math.min(8, (pt.x / Math.max(tableWidth, 1)) * 8));
  return `Dưới nút ${n.toFixed(1)}`;
}

function difficultyTone(label: ShotCandidateApi["difficultyLabel"]): BadgeTone {
  if (label === "Dễ") return "neon";
  if (label === "Trung bình") return "warning";
  return "error";
}

function ScoreBar({
  label,
  value,
  color,
}: {
  readonly label: string;
  readonly value: number;
  readonly color: string;
}) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View style={styles.barItem}>
      <View style={styles.barHeader}>
        <Text style={styles.barLabel}>{label}</Text>
        <Text style={styles.barScore}>{clamped.toFixed(2)}</Text>
      </View>
      <View style={styles.barTrack}>
        <View
          style={[
            styles.barFill,
            { width: `${Math.round(clamped * 100)}%`, backgroundColor: color },
          ]}
        />
      </View>
    </View>
  );
}

export function ShotCandidateCard({
  candidate,
  index,
  cutAngleDegrees,
  tableWidth = 2540,
  tableHeight = 1270,
  isSelected,
  onSelect,
}: ShotCandidateCardProps) {
  const diamondFormula = buildDiamondFormulaForCandidate(candidate, tableWidth, tableHeight);

  return (
    <Pressable
      testID={`shot-candidate-card-${index}`}
      onPress={onSelect}
      style={[
        styles.card,
        isSelected ? styles.cardSelected : undefined,
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={styles.optionRank}>Phương án {index + 1}</Text>
          <Text style={[styles.categoryTitle, isSelected ? styles.titleSelected : undefined]}>
            {candidate.categoryTitle}
          </Text>
          <View style={styles.shotTypeRow}>
            <StatusBadge
              label={candidate.shotTypeLabel ?? "Đánh thẳng (Direct)"}
              tone={candidate.shotType === "direct" ? "info" : "warning"}
            />
          </View>
        </View>
        <StatusBadge
          label={`Độ khó: ${candidate.difficultyLabel}`}
          tone={difficultyTone(candidate.difficultyLabel)}
        />
      </View>

      <View style={styles.mainMetricsRow}>
        <CueTipDiagram
          horizontal={candidate.cueContactPoint.horizontal}
          vertical={candidate.cueContactPoint.vertical}
        />

        <View style={styles.specsGrid}>
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>Góc ngắm / Độ dày chạm bi:</Text>
            <Text style={styles.specValue}>
              {candidate.aimAngleDegrees.toFixed(1)}° • {candidate.thicknessLabel ?? `Cắt ${cutAngleDegrees.toFixed(1)}°`}
            </Text>
          </View>
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>Lực đánh:</Text>
            <Text style={styles.specValue}>{candidate.speedLabel}</Text>
          </View>
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>Kỹ thuật xoáy:</Text>
            <Text style={styles.specValue}>{candidate.spinLabel}</Text>
          </View>
          {candidate.railContactPoints && candidate.railContactPoints.length > 0 ? (
            <View style={styles.specRow}>
              <Text style={styles.specLabel}>Điểm chạm băng (Hệ nút số C1–C4):</Text>
              <Text style={styles.specValue}>
                {candidate.railContactPoints
                  .map(
                    (p, i) =>
                      `C${i + 1}: ${formatRailDiamondVi(p, tableWidth, tableHeight)}`
                  )
                  .join(" → ")}
              </Text>
            </View>
          ) : null}
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>Điểm dừng dự kiến:</Text>
            <Text style={styles.specValue}>
              ({candidate.landingPosition.x.toFixed(0)}, {candidate.landingPosition.y.toFixed(0)}) mm
              {candidate.cushionContacts > 0 ? ` • ${candidate.cushionContacts} băng` : ""}
            </Text>
          </View>
        </View>
      </View>

      {/* Simulation scores (0.00 - 1.00, explicitly simulation-based, NOT fake percentages) */}
      <View style={styles.scoresSection}>
        <Text style={styles.scoresHeading}>Chỉ số mô phỏng vật lý (thang 0.00 – 1.00)</Text>
        <View style={styles.barsRow}>
          <ScoreBar
            label="Vào lỗ"
            value={candidate.pocketSuccessScore}
            color={THEME.colors.trajectoryObject}
          />
          <ScoreBar
            label="Điều bi"
            value={candidate.positionScore}
            color={THEME.colors.neonGreen}
          />
          <ScoreBar
            label="Ổn định"
            value={candidate.robustnessScore}
            color={THEME.colors.infoBlue}
          />
        </View>
      </View>

      {diamondFormula ? (
        <View style={styles.formulaBox} testID="diamond-formula-box">
          <Text style={styles.formulaTitle}>{diamondFormula.systemNameVi}</Text>
          <Text style={styles.formulaMain}>{diamondFormula.formulaLineVi}</Text>
          <Text style={styles.formulaRule}>{diamondFormula.mentalRuleVi}</Text>
        </View>
      ) : null}

      <Text style={styles.explanation}>{candidate.explanation}</Text>

      {candidate.warnings.length > 0 ? (
        <View style={styles.warningList}>
          {candidate.warnings.map((w, wIdx) => (
            <FeedbackBanner
              key={`${candidate.id}-w-${wIdx}`}
              severity="warning"
              title="Lưu ý thực hiện"
              description={w}
            />
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: THEME.colors.bgSurface,
    borderRadius: THEME.radius.lg,
    padding: THEME.spacing.lg,
    borderWidth: 1.5,
    borderColor: THEME.colors.borderSubtle,
    gap: THEME.spacing.md,
  },
  cardSelected: {
    backgroundColor: THEME.colors.bgElevated,
    borderColor: THEME.colors.neonGreen,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: THEME.spacing.sm,
  },
  titleBlock: {
    flex: 1,
    gap: 4,
  },
  shotTypeRow: {
    flexDirection: "row",
    marginTop: 2,
  },
  optionRank: {
    fontSize: 11,
    fontWeight: "700",
    color: THEME.colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  categoryTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  titleSelected: {
    color: THEME.colors.neonGreen,
  },
  mainMetricsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: THEME.spacing.md,
  },
  specsGrid: {
    flex: 1,
    gap: 5,
  },
  specRow: {
    gap: 1,
  },
  specLabel: {
    fontSize: 11,
    color: THEME.colors.textMuted,
  },
  specValue: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    fontVariant: ["tabular-nums"],
  },
  scoresSection: {
    gap: THEME.spacing.xs + 2,
    paddingTop: THEME.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
  scoresHeading: {
    fontSize: 11,
    fontWeight: "600",
    color: THEME.colors.textMuted,
  },
  barsRow: {
    flexDirection: "row",
    gap: THEME.spacing.md,
  },
  barItem: {
    flex: 1,
    gap: 4,
  },
  barHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  barLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  barScore: {
    fontSize: 11,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    fontVariant: ["tabular-nums"],
  },
  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: THEME.colors.bgPrimary,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 3,
  },
  explanation: {
    fontSize: 13,
    color: THEME.colors.textPrimary,
    lineHeight: 20,
  },
  formulaBox: {
    backgroundColor: "rgba(250, 204, 21, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.35)",
    borderRadius: THEME.radius.md,
    padding: THEME.spacing.sm + 2,
    gap: 3,
  },
  formulaTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#FACC15",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  formulaMain: {
    fontSize: 12.5,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
    lineHeight: 18,
  },
  formulaRule: {
    fontSize: 11.5,
    color: THEME.colors.textSecondary,
    lineHeight: 16,
  },
  warningList: {
    gap: THEME.spacing.xs + 2,
  },
});
