import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import type { ImageQualityReport } from "@/types/domain";

export type PhotoQualitySummaryProps = {
  readonly report: ImageQualityReport;
  readonly isServerVerified: boolean;
};

export function PhotoQualitySummary({
  report,
  isServerVerified,
}: PhotoQualitySummaryProps) {
  const { metrics, issues, isAcceptable } = report;

  return (
    <SurfaceCard tone="default" style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Đánh giá chất lượng ảnh</Text>
        <StatusBadge
          label={
            isAcceptable
              ? isServerVerified
                ? "Đạt chuẩn (OpenCV)"
                : "Đạt kiểm tra cơ bản"
              : "Cần chụp lại"
          }
          tone={isAcceptable ? "neon" : "error"}
        />
      </View>

      <View style={styles.metricsGrid}>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Độ phân giải</Text>
          <Text style={styles.metricValue}>
            {metrics.width} × {metrics.height}
          </Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Tỷ lệ khung</Text>
          <Text style={styles.metricValue}>{metrics.aspectRatio.toFixed(2)}</Text>
        </View>
        {metrics.brightnessMean !== undefined ? (
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Độ sáng TB</Text>
            <Text style={styles.metricValue}>{metrics.brightnessMean.toFixed(0)}/255</Text>
          </View>
        ) : null}
        {metrics.sharpnessScore !== undefined ? (
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Độ nét</Text>
            <Text style={styles.metricValue}>{metrics.sharpnessScore.toFixed(0)}</Text>
          </View>
        ) : null}
      </View>

      {issues.length === 0 ? (
        <FeedbackBanner
          severity="success"
          title="Ảnh đạt yêu cầu để hiệu chuẩn bàn"
          description="Hãy đảm bảo toàn bộ 4 góc mặt vải và 6 lỗ đều nhìn rõ trong ảnh trước khi tiếp tục."
        />
      ) : (
        <View style={styles.issueList}>
          {issues.map((issue, idx) => (
            <FeedbackBanner
              key={`${issue.code}-${idx}`}
              severity={issue.severity === "error" ? "error" : "warning"}
              title={issue.message}
              description={issue.suggestion}
            />
          ))}
        </View>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: THEME.spacing.md,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: THEME.spacing.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  metricBox: {
    flexGrow: 1,
    minWidth: 110,
    backgroundColor: THEME.colors.bgElevated,
    borderRadius: THEME.radius.sm,
    padding: THEME.spacing.sm,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
  },
  metricLabel: {
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginBottom: 2,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  issueList: {
    gap: THEME.spacing.sm,
  },
});
