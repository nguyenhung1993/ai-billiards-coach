import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppButton } from "@/components/AppButton";
import { BrandMark } from "@/components/BrandMark";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { openCachedAnalysis } from "@/store/analysisSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { hydrateSessionFromHistory, startNewSession } from "@/store/sessionSlice";
import {
  hydrateEditorFromSavedSession,
  initializeManualTableBySize,
} from "@/store/tableEditorSlice";
import { POOL_TABLE_PRESETS, type AnalysisSessionSummary, type TutorialStep } from "@/types/domain";

const QUICK_TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    stepNumber: 1,
    title: "Chụp trọn mặt bàn 6 lỗ",
    description: "Đứng cao và hơi chếch để lấy đủ 4 góc bàn, ánh sáng đều, tránh rung mờ.",
  },
  {
    stepNumber: 2,
    title: "Hiệu chuẩn 4 góc mặt vải",
    description: "Kéo 4 chấm neon trùng 4 góc trong của băng và chọn cỡ bàn (7ft / 8ft / 9ft).",
  },
  {
    stepNumber: 3,
    title: "Kiểm tra & chọn bi A → B",
    description: "Chỉnh lại vị trí bi nếu cần, chọn bi cái, bi mục tiêu, lỗ đích và vùng điều bi.",
  },
  {
    stepNumber: 4,
    title: "Xem phương án điều bi tối ưu",
    description: "Nhận tối đa 3 cú đánh gợi ý kèm góc ngắm, điểm chạm, lực đánh và xoáy.",
  },
];

export default function HomeScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const defaultTableSize = useAppSelector((state) => state.settings.defaultTableSize);
  const sessions = useAppSelector((state) => state.history.sessions);
  const recentSessions = sessions.slice(0, 3);

  const handleStartNewAnalysis = () => {
    dispatch(startNewSession({ tableSize: defaultTableSize }));
    router.push("/capture");
  };

  const handleOpenManualTable = () => {
    dispatch(startNewSession({ tableSize: defaultTableSize }));
    dispatch(initializeManualTableBySize(defaultTableSize));
    router.push("/table-editor");
  };

  const handleOpenSession = (session: AnalysisSessionSummary) => {
    dispatch(
      hydrateSessionFromHistory({
        sessionId: session.id,
        tableSize: session.tableSizeKey,
        ...(session.photoUri ? { photoUri: session.photoUri } : {}),
        ...(session.calibration ? { calibration: session.calibration } : {}),
      })
    );
    if (session.table) {
      dispatch(
        hydrateEditorFromSavedSession({
          table: session.table,
          balls: session.balls,
          ...(session.cueBallId !== undefined ? { cueBallId: session.cueBallId } : {}),
          ...(session.targetBallId !== undefined ? { targetBallId: session.targetBallId } : {}),
          ...(session.targetPocketId !== undefined
            ? { targetPocketId: session.targetPocketId }
            : {}),
          ...(session.positionGoal !== undefined ? { positionGoal: session.positionGoal } : {}),
        })
      );
    }
    if (session.latestAnalysis) {
      dispatch(openCachedAnalysis(session.latestAnalysis));
    }
    if (session.latestAnalysisId) {
      router.push({
        pathname: "/result/[id]",
        params: { id: session.latestAnalysisId },
      });
    } else if (session.calibration || session.table) {
      router.push("/table-editor");
    } else {
      router.push("/calibration");
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <BrandMark />
          <StatusBadge label="Pool 6 lỗ" tone="neon" />
        </View>

        <SurfaceCard tone="felt" style={styles.heroCard}>
          <View style={styles.heroBadgeRow}>
            <StatusBadge
              label={`Mặc định: ${POOL_TABLE_PRESETS[defaultTableSize].displayName}`}
              tone="neon"
            />
          </View>
          <Text style={styles.heroTitle}>
            Đánh trúng bi mục tiêu và điều bi cái vào vị trí đẹp
          </Text>
          <Text style={styles.heroSubtitle}>
            Chụp nhanh mặt bàn bi-a của bạn để tính điểm tiếp xúc ghost-ball, quỹ đạo va chạm và tối ưu thế bi tiếp theo.
          </Text>
          <AppButton
            testID="start-new-analysis-btn"
            label="Phân tích bàn mới"
            onPress={handleStartNewAnalysis}
            variant="primary"
            icon={<Ionicons name="camera" size={18} color={THEME.colors.textOnNeon} />}
            style={styles.heroCta}
          />
          <AppButton
            testID="open-manual-table-btn"
            label="Thiết lập bàn 2D thủ công (Không cần ảnh)"
            onPress={handleOpenManualTable}
            variant="outline"
            icon={<Ionicons name="grid-outline" size={17} color={THEME.colors.textPrimary} />}
          />
        </SurfaceCard>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Phiên phân tích gần đây</Text>
          {sessions.length > 0 ? (
            <Pressable onPress={() => router.push("/(tabs)/history")}>
              <Text style={styles.sectionLink}>Xem tất cả ({sessions.length})</Text>
            </Pressable>
          ) : null}
        </View>

        {recentSessions.length === 0 ? (
          <EmptyState
            iconName="scan-outline"
            title="Chưa có phiên phân tích nào"
            description="Bắt đầu bằng cách chụp ảnh một thế bi trên bàn Pool 6 lỗ để hiệu chuẩn và lưu lại lịch sử tập luyện."
            actionLabel="Bắt đầu chụp bàn đầu tiên"
            onAction={handleStartNewAnalysis}
          />
        ) : (
          <View style={styles.listGap}>
            {recentSessions.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => handleOpenSession(item)}
                style={({ pressed }) => [pressed ? styles.pressedCard : undefined]}
              >
                <SurfaceCard tone="default">
                  <View style={styles.sessionTopRow}>
                    <Text style={styles.sessionTitle}>
                      {POOL_TABLE_PRESETS[item.tableSizeKey].displayName}
                    </Text>
                    <StatusBadge
                      label={
                        item.status === "analyzed"
                          ? "Đã phân tích"
                          : item.status === "calibrated"
                            ? "Đã hiệu chuẩn"
                            : "Bản nháp"
                      }
                      tone={item.status === "calibrated" || item.status === "analyzed" ? "neon" : "neutral"}
                    />
                  </View>
                  <Text style={styles.sessionMeta}>
                    Cập nhật: {new Date(item.updatedAtIso).toLocaleString("vi-VN")}
                  </Text>
                  {item.calibration ? (
                    <Text style={styles.sessionDetail}>
                      Kích thước mặt vải: {item.calibration.table.width} × {item.calibration.table.height} mm
                    </Text>
                  ) : null}
                </SurfaceCard>
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Hướng dẫn nhanh</Text>
        </View>

        <SurfaceCard tone="default" style={styles.tutorialCard}>
          {QUICK_TUTORIAL_STEPS.map((step) => (
            <View key={step.stepNumber} style={styles.tutorialRow}>
              <View style={styles.stepCircle}>
                <Text style={styles.stepNum}>{step.stepNumber}</Text>
              </View>
              <View style={styles.tutorialText}>
                <Text style={styles.tutorialTitle}>{step.title}</Text>
                <Text style={styles.tutorialDesc}>{step.description}</Text>
              </View>
            </View>
          ))}
        </SurfaceCard>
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
  scrollContent: {
    padding: THEME.spacing.lg,
    paddingBottom: THEME.spacing.xxxl,
    gap: THEME.spacing.lg,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroCard: {
    gap: THEME.spacing.md,
  },
  heroBadgeRow: {
    flexDirection: "row",
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    lineHeight: 29,
  },
  heroSubtitle: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
    lineHeight: 20,
  },
  heroCta: {
    marginTop: THEME.spacing.xs,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: THEME.spacing.xs,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  sectionLink: {
    fontSize: 13,
    fontWeight: "600",
    color: THEME.colors.neonGreen,
  },
  listGap: {
    gap: THEME.spacing.md,
  },
  pressedCard: {
    opacity: 0.85,
  },
  sessionTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: THEME.spacing.xs,
  },
  sessionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  sessionMeta: {
    fontSize: 12,
    color: THEME.colors.textMuted,
  },
  sessionDetail: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: THEME.spacing.xs,
  },
  tutorialCard: {
    gap: THEME.spacing.md,
  },
  tutorialRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: THEME.spacing.md,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: THEME.colors.bgFeltDeep,
    borderWidth: 1,
    borderColor: THEME.colors.neonGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNum: {
    fontSize: 13,
    fontWeight: "800",
    color: THEME.colors.neonGreen,
  },
  tutorialText: {
    flex: 1,
    gap: 2,
  },
  tutorialTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  tutorialDesc: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    lineHeight: 19,
  },
});
