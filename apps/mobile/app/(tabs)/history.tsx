import React from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { POCKET_LABELS_VI } from "@/features/table/tableGeometry";
import { deleteSessionOnBackend } from "@/services/sessionApi";
import { openCachedAnalysis } from "@/store/analysisSlice";
import { deleteSessionById } from "@/store/historySlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { hydrateSessionFromHistory, startNewSession } from "@/store/sessionSlice";
import { hydrateEditorFromSavedSession } from "@/store/tableEditorSlice";
import { POOL_TABLE_PRESETS, type AnalysisSessionSummary } from "@/types/domain";

export default function HistoryScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const sessions = useAppSelector((state) => state.history.sessions);
  const defaultTableSize = useAppSelector((state) => state.settings.defaultTableSize);

  const hydrateSessionIntoStore = (session: AnalysisSessionSummary) => {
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
  };

  const handleOpenResultOrEditor = (session: AnalysisSessionSummary) => {
    hydrateSessionIntoStore(session);
    if (session.latestAnalysisId) {
      router.push({
        pathname: "/result/[id]",
        params: { id: session.latestAnalysisId },
      });
      return;
    }
    if (session.calibration || session.table) {
      router.push("/table-editor");
      return;
    }
    router.push("/calibration");
  };

  const handleReopenEditor = (session: AnalysisSessionSummary) => {
    hydrateSessionIntoStore(session);
    router.push("/table-editor");
  };

  const handleConfirmDelete = (session: AnalysisSessionSummary) => {
    Alert.alert(
      "Xóa phiên phân tích?",
      "Dữ liệu hiệu chuẩn, vị trí bi và kết quả phân tích của phiên này sẽ bị xóa vĩnh viễn.",
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Xóa",
          style: "destructive",
          onPress: () => {
            dispatch(deleteSessionById(session.id));
            if (session.backendSessionId) {
              void deleteSessionOnBackend(session.backendSessionId).catch(() => {
                // Local deletion already succeeded; ignore network failure if offline
              });
            }
          },
        },
      ]
    );
  };

  const handleStartNew = () => {
    dispatch(startNewSession({ tableSize: defaultTableSize }));
    router.push("/capture");
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Lịch sử phân tích</Text>
        <Text style={styles.subtitle}>
          Các phiên phân tích thế bi đã lưu (đồng bộ Backend & lưu bền vững trên máy)
        </Text>
      </View>

      <FlatList
        style={styles.list}
        data={[...sessions]}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            iconName="folder-open-outline"
            title="Lịch sử còn trống"
            description="Sau khi chụp, hiệu chuẩn hoặc phân tích một thế bi Pool, phiên của bạn sẽ được lưu tại đây để mở lại bất cứ lúc nào."
            actionLabel="Phân tích bàn mới"
            onAction={handleStartNew}
          />
        }
        renderItem={({ item }) => {
          const pocketName = item.targetPocketId
            ? POCKET_LABELS_VI[item.targetPocketId] ?? item.targetPocketId
            : null;
          const bestCand = item.candidates[0];

          return (
            <SurfaceCard tone="default" style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.cardTitle}>
                    {item.title ?? POOL_TABLE_PRESETS[item.tableSizeKey].displayName}
                  </Text>
                  <Text style={styles.cardDate}>
                    {new Date(item.updatedAtIso).toLocaleString("vi-VN")}
                  </Text>
                </View>
                <StatusBadge
                  label={
                    item.status === "analyzed"
                      ? `${item.candidates.length} phương án`
                      : item.calibration
                        ? "Đã hiệu chuẩn"
                        : "Bản nháp"
                  }
                  tone={item.status === "analyzed" ? "neon" : item.calibration ? "info" : "warning"}
                />
              </View>

              <Text style={styles.cardInfo}>
                {POOL_TABLE_PRESETS[item.tableSizeKey].displayName}
                {item.balls.length > 0 ? ` • ${item.balls.length} bi` : ""}
                {pocketName ? ` • ${pocketName}` : ""}
              </Text>

              {bestCand ? (
                <Text style={styles.summaryLine}>
                  Gợi ý hàng đầu: Độ khó {bestCand.difficultyLabel ?? "Trung bình"} • Điểm điều bi{" "}
                  {bestCand.positionScore.toFixed(2)}
                </Text>
              ) : null}

              <View style={styles.actionsRow}>
                {item.table ? (
                  <Pressable
                    style={styles.actionSecondary}
                    onPress={() => handleReopenEditor(item)}
                  >
                    <Ionicons name="create-outline" size={16} color={THEME.colors.textSecondary} />
                    <Text style={styles.actionSecondaryText}>Chỉnh bi</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  style={styles.actionOpen}
                  onPress={() => handleOpenResultOrEditor(item)}
                >
                  <Ionicons name="open-outline" size={16} color={THEME.colors.neonGreen} />
                  <Text style={styles.actionOpenText}>
                    {item.latestAnalysisId ? "Xem kết quả" : "Mở phiên"}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.actionDelete}
                  onPress={() => handleConfirmDelete(item)}
                >
                  <Ionicons name="trash-outline" size={16} color={THEME.colors.errorRed} />
                  <Text style={styles.actionDeleteText}>Xóa</Text>
                </Pressable>
              </View>
            </SurfaceCard>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    minHeight: 0,
    backgroundColor: THEME.colors.bgPrimary,
  },
  list: {
    flex: 1,
    minHeight: 0,
  },
  header: {
    paddingHorizontal: THEME.spacing.lg,
    paddingTop: THEME.spacing.lg,
    paddingBottom: THEME.spacing.sm,
    gap: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  listContent: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
    flexGrow: 1,
  },
  card: {
    gap: THEME.spacing.sm,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: THEME.spacing.sm,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  cardDate: {
    fontSize: 12,
    color: THEME.colors.textMuted,
  },
  cardInfo: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  summaryLine: {
    fontSize: 12,
    fontWeight: "600",
    color: THEME.colors.neonGreen,
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: THEME.spacing.md,
    marginTop: THEME.spacing.xs,
    paddingTop: THEME.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
  actionSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  actionSecondaryText: {
    fontSize: 13,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  actionOpen: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  actionOpenText: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.neonGreen,
  },
  actionDelete: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  actionDeleteText: {
    fontSize: 13,
    fontWeight: "600",
    color: THEME.colors.errorRed,
  },
});
