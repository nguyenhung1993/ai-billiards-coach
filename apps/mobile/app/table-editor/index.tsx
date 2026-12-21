import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppButton } from "@/components/AppButton";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { StatusBadge } from "@/components/StatusBadge";
import { SurfaceCard } from "@/components/SurfaceCard";
import { THEME } from "@/constants/theme";
import { ShotConfigPanel } from "@/features/shot/ShotConfigPanel";
import { PoolTableCanvas } from "@/features/table/PoolTableCanvas";
import { findOverlappingBallPairs } from "@/features/table/tableGeometry";
import type { ApiErrorInfo } from "@/services/apiClient";
import { detectBallsOnBackend } from "@/services/detectionApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addManualBall,
  applyPositionGoalPreset,
  beginBallDrag,
  initializeTable,
  loadPracticePresetBalls,
  moveBallPosition,
  redoBalls,
  removeBallById,
  selectBall,
  setCueBall,
  setDetectionError,
  setDetectionLoading,
  setDetectionSuccess,
  setPositionGoalCenter,
  setPositionGoalRadius,
  setTargetBall,
  setTargetPocket,
  undoBalls,
  updateBallType,
} from "@/store/tableEditorSlice";
import { POOL_TABLE_PRESETS, type BallType } from "@/types/domain";

type EditorTab = "balls" | "shot";

const BALL_TYPE_OPTIONS: readonly { readonly type: BallType; readonly label: string }[] = [
  { type: "cue", label: "Bi cái" },
  { type: "solid", label: "Bi trơn" },
  { type: "stripe", label: "Bi sọc" },
  { type: "eight", label: "Bi số 8" },
];

export default function TableEditorScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const calibration = useAppSelector((state) => state.session.calibrationResult);
  const capturedPhoto = useAppSelector((state) => state.session.capturedPhoto);
  const editor = useAppSelector((state) => state.tableEditor);

  const [activeTab, setActiveTab] = useState<EditorTab>("balls");
  const [isPlacingGoalMode, setIsPlacingGoalMode] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(false);
  const autoDetectedForCalRef = useRef<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => setIsScreenFocused(false);
    }, [])
  );

  // Sync calibrated table into TableEditor when arriving from Calibration
  useEffect(() => {
    if (calibration && calibration.table.id !== editor.table.id) {
      dispatch(initializeTable({ table: calibration.table, preserveBalls: false }));
    }
  }, [calibration, editor.table.id, dispatch]);

  const runBallDetection = async (useGeminiVision = false) => {
    if (!calibration || !capturedPhoto?.backendImageId) return;
    dispatch(
      setDetectionLoading(
        useGeminiVision
          ? "Đang nhận diện bàn & số bi bằng Gemini Vision AI..."
          : "Đang nhận diện vị trí bi bằng OpenCV..."
      )
    );
    try {
      const result = await detectBallsOnBackend({
        imageId: capturedPhoto.backendImageId,
        sizeKey: calibration.sizeKey,
        tableWidthMm: calibration.table.width,
        tableHeightMm: calibration.table.height,
        ballRadiusMm: calibration.table.ballRadius,
        corners: calibration.corners,
        useGeminiVision,
      });
      dispatch(
        setDetectionSuccess({
          balls: result.balls,
          lowConfidenceIds: result.lowConfidenceIds,
          meta: {
            rawCandidateCount: result.rawCandidateCount,
            filteredDuplicateCount: result.filteredDuplicateCount,
            detectionMethod: result.detectionMethod,
            warnings: result.warnings,
          },
        })
      );
    } catch (err: unknown) {
      const apiErr = err as ApiErrorInfo;
      dispatch(
        setDetectionError({
          message:
            apiErr?.message ??
            "Không thể chạy nhận diện bi tự động. Bạn vẫn có thể thêm và kéo thả bi thủ công ngay trên bàn.",
          ...(apiErr?.code ? { code: apiErr.code } : {}),
        })
      );
    }
  };

  // Trigger automatic detection once per calibrated backend image
  useEffect(() => {
    if (
      calibration &&
      capturedPhoto?.backendImageId &&
      autoDetectedForCalRef.current !== calibration.calibrationId &&
      editor.balls.length === 0
    ) {
      autoDetectedForCalRef.current = calibration.calibrationId;
      void runBallDetection(false);
    }
  }, [calibration, capturedPhoto?.backendImageId, editor.balls.length]);

  const selectedBall = useMemo(
    () => editor.balls.find((b) => b.id === editor.selectedBallId) ?? null,
    [editor.balls, editor.selectedBallId]
  );

  const overlappingPairs = useMemo(
    () => findOverlappingBallPairs(editor.balls),
    [editor.balls]
  );

  const preset = POOL_TABLE_PRESETS[editor.table.sizeKey];
  const isDetecting = editor.detectionState.status === "loading";
  const isWeb = Platform.OS === "web";

  const topTableBlock = (
    <View style={styles.pinnedTop}>
      {/* Top Table Summary & Undo/Redo Bar */}
      <View style={styles.topRow}>
        <View style={styles.topInfo}>
          <Text style={styles.tableHeading}>{preset.displayName}</Text>
          <Text style={styles.tableSub}>
            {editor.table.width} × {editor.table.height} mm • {editor.balls.length} bi trên bàn
          </Text>
        </View>
        <View style={styles.undoRedoRow}>
          <Pressable
            testID="undo-btn"
            disabled={editor.undoStack.length === 0}
            onPress={() => dispatch(undoBalls())}
            style={[
              styles.iconActionBtn,
              editor.undoStack.length === 0 ? styles.disabledBtn : undefined,
            ]}
          >
            <Ionicons name="arrow-undo" size={18} color={THEME.colors.textPrimary} />
          </Pressable>
          <Pressable
            testID="redo-btn"
            disabled={editor.redoStack.length === 0}
            onPress={() => dispatch(redoBalls())}
            style={[
              styles.iconActionBtn,
              editor.redoStack.length === 0 ? styles.disabledBtn : undefined,
            ]}
          >
            <Ionicons name="arrow-redo" size={18} color={THEME.colors.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Reusable PoolTableCanvas (Skia on Native, crisp SVG on Web) */}
      <PoolTableCanvas
        table={editor.table}
        balls={editor.balls}
        lowConfidenceIds={editor.lowConfidenceIds}
        selectedBallId={editor.selectedBallId}
        cueBallId={editor.cueBallId}
        targetBallId={editor.targetBallId}
        targetPocketId={editor.targetPocketId}
        positionGoal={editor.positionGoal}
        interactionMode={isPlacingGoalMode ? "place-goal" : "edit-balls"}
        isActive={isScreenFocused}
        onSelectBall={(id) => dispatch(selectBall(id))}
        onBeginDragBall={() => dispatch(beginBallDrag())}
        onMoveBall={(ballId, position) =>
          dispatch(moveBallPosition({ ballId, position }))
        }
        onSelectPocket={(pocketId) => dispatch(setTargetPocket(pocketId))}
        onMovePositionGoal={(center) => {
          dispatch(setPositionGoalCenter(center));
        }}
      />

      {/* Mode Switcher Tabs: 1. Chỉnh vị trí bi | 2. Cấu hình cú đánh */}
      <View style={styles.tabBar}>
        <Pressable
          testID="tab-balls"
          onPress={() => {
            setActiveTab("balls");
            setIsPlacingGoalMode(false);
          }}
          style={[styles.tabBtn, activeTab === "balls" ? styles.tabBtnActive : undefined]}
        >
          <Text
            style={[styles.tabText, activeTab === "balls" ? styles.tabTextActive : undefined]}
          >
            1. Vị trí bi ({editor.balls.length})
          </Text>
        </Pressable>
        <Pressable
          testID="tab-shot"
          onPress={() => setActiveTab("shot")}
          style={[styles.tabBtn, activeTab === "shot" ? styles.tabBtnActive : undefined]}
        >
          <Text
            style={[styles.tabText, activeTab === "shot" ? styles.tabTextActive : undefined]}
          >
            2. Cấu hình cú đánh
          </Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      {/* On Native Android, keep Skia Canvas outside ScrollView; on Web SVG scrolls seamlessly inside one full-page ScrollView */}
      {!isWeb ? topTableBlock : null}

      <ScrollView
        style={styles.controlsScroll}
        contentContainerStyle={isWeb ? styles.webScrollContent : styles.content}
      >
        {isWeb ? topTableBlock : null}
        <View style={isWeb ? styles.webInnerPad : styles.nativeInnerWrap}>
        <Text style={styles.canvasHint}>
          {isPlacingGoalMode
            ? "Chế độ đặt vùng điều bi: chạm hoặc kéo trên mặt vải để di chuyển vòng xanh lá."
            : "Chạm bi để chọn, kéo để chỉnh vị trí (tự giới hạn trong băng). Chạm lỗ để chọn lỗ đích."}
        </Text>

        {/* Detection feedback banners */}
        {editor.detectionState.status === "error" ? (
          <FeedbackBanner
            severity="warning"
            title="Nhận diện tự động chưa khả dụng"
            description={editor.detectionState.errorMessage}
          />
        ) : null}

        {editor.detectionState.status === "success"
          ? editor.detectionState.data.warnings.map((w, idx) => (
              <FeedbackBanner
                key={`det-warn-${idx}`}
                severity="warning"
                title="Lưu ý nhận diện bi"
                description={w}
              />
            ))
          : null}

        {activeTab === "balls" ? (
          <View style={styles.sectionGap}>
            {/* Add Missing Ball & Detection Tools */}
            <SurfaceCard tone="default" style={styles.card}>
              <Text style={styles.cardTitle}>Thêm bi thủ công</Text>
              <View style={styles.addBallRow}>
                {BALL_TYPE_OPTIONS.map((opt) => (
                  <Pressable
                    key={opt.type}
                    testID={`add-ball-${opt.type}`}
                    onPress={() => dispatch(addManualBall({ type: opt.type }))}
                    style={styles.addChip}
                  >
                    <Ionicons name="add-circle-outline" size={15} color={THEME.colors.neonGreen} />
                    <Text style={styles.addChipText}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.quickActionRow}>
                <AppButton
                  testID="load-practice-balls-btn"
                  label="Tải thế bi mẫu"
                  onPress={() => dispatch(loadPracticePresetBalls())}
                  variant="outline"
                  style={styles.flexBtn}
                />
                {calibration && capturedPhoto?.backendImageId ? (
                  <>
                    <AppButton
                      testID="detect-opencv-btn"
                      label="OpenCV"
                      onPress={() => void runBallDetection(false)}
                      variant="secondary"
                      loading={isDetecting}
                      style={styles.flexBtn}
                    />
                    <AppButton
                      testID="detect-gemini-vision-btn"
                      label="Gemini AI"
                      onPress={() => void runBallDetection(true)}
                      variant="primary"
                      loading={isDetecting}
                      style={styles.flexBtn}
                    />
                  </>
                ) : null}
              </View>
            </SurfaceCard>

            {/* Selected Ball Inspector */}
            {selectedBall ? (
              <SurfaceCard tone="elevated" style={styles.card}>
                <View style={styles.inspectorHeader}>
                  <View style={styles.inspectorTitleWrap}>
                    <Text style={styles.cardTitle}>
                      Bi đang chọn ({selectedBall.label ?? selectedBall.id})
                    </Text>
                    <Text style={styles.coordDetail}>
                      Tọa độ: ({selectedBall.position.x.toFixed(1)}, {selectedBall.position.y.toFixed(1)}) mm
                      {selectedBall.confidence !== undefined
                        ? ` • Tin cậy CV: ${(selectedBall.confidence * 100).toFixed(0)}%`
                        : " • Đặt thủ công"}
                    </Text>
                  </View>
                  {editor.lowConfidenceIds.includes(selectedBall.id) ? (
                    <StatusBadge label="Độ tin cậy thấp" tone="warning" />
                  ) : selectedBall.manuallyAdjusted ? (
                    <StatusBadge label="Đã chỉnh tay" tone="neon" />
                  ) : null}
                </View>

                <View style={styles.assignRow}>
                  <AppButton
                    testID="assign-cue-btn"
                    label="Đặt làm Bi cái (A)"
                    onPress={() => dispatch(setCueBall(selectedBall.id))}
                    variant={editor.cueBallId === selectedBall.id ? "primary" : "outline"}
                    style={styles.flexBtn}
                  />
                  <AppButton
                    testID="assign-target-btn"
                    label="Đặt làm Bi mục tiêu (B)"
                    onPress={() => dispatch(setTargetBall(selectedBall.id))}
                    variant={editor.targetBallId === selectedBall.id ? "secondary" : "outline"}
                    disabled={editor.cueBallId === selectedBall.id}
                    style={styles.flexBtn}
                  />
                </View>

                <View style={styles.typeRow}>
                  {BALL_TYPE_OPTIONS.map((opt) => {
                    const active = selectedBall.type === opt.type;
                    return (
                      <Pressable
                        key={`type-${opt.type}`}
                        onPress={() =>
                          dispatch(updateBallType({ ballId: selectedBall.id, type: opt.type }))
                        }
                        style={[styles.typeChip, active ? styles.typeChipActive : undefined]}
                      >
                        <Text
                          style={[
                            styles.typeChipText,
                            active ? styles.typeChipTextActive : undefined,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <AppButton
                  testID="remove-selected-ball-btn"
                  label="Xóa bi này khỏi bàn"
                  onPress={() => dispatch(removeBallById(selectedBall.id))}
                  variant="danger"
                />
              </SurfaceCard>
            ) : (
              <FeedbackBanner
                severity="info"
                title="Chạm vào một viên bi trên bàn để chỉnh sửa"
                description="Bạn có thể kéo bi tới vị trí chuẩn, đổi loại bi, gán bi cái/bi mục tiêu hoặc xóa các điểm nhận diện nhầm."
              />
            )}

            <AppButton
              testID="confirm-positions-btn"
              label="Xác nhận vị trí bi → Cấu hình cú đánh"
              onPress={() => setActiveTab("shot")}
              variant="primary"
              disabled={editor.balls.length < 2}
            />
          </View>
        ) : (
          <ShotConfigPanel
            table={editor.table}
            balls={editor.balls}
            cueBallId={editor.cueBallId}
            targetBallId={editor.targetBallId}
            targetPocketId={editor.targetPocketId}
            positionGoal={editor.positionGoal}
            positionGoalPreset={editor.positionGoalPreset}
            isPlacingGoalMode={isPlacingGoalMode}
            overlappingPairCount={overlappingPairs.length}
            onSelectCueBall={(id) => dispatch(setCueBall(id))}
            onSelectTargetBall={(id) => dispatch(setTargetBall(id))}
            onSelectPocket={(pocketId) => dispatch(setTargetPocket(pocketId))}
            onApplyGoalPreset={(presetKey) => {
              dispatch(applyPositionGoalPreset(presetKey));
              if (presetKey === "custom") {
                setIsPlacingGoalMode(true);
              } else {
                setIsPlacingGoalMode(false);
              }
            }}
            onApplyCustomGoal={(goal) => {
              dispatch(setPositionGoalCenter(goal.center));
              dispatch(setPositionGoalRadius(goal.radius));
              setIsPlacingGoalMode(false);
            }}
            onChangeGoalRadius={(r) => dispatch(setPositionGoalRadius(r))}
            onTogglePlaceGoalMode={() => setIsPlacingGoalMode((prev) => !prev)}
            onAnalyzeShot={() => {
              setIsPlacingGoalMode(false);
              router.push("/analysis");
            }}
          />
        )}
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
  pinnedTop: {
    paddingHorizontal: THEME.spacing.md,
    paddingTop: THEME.spacing.sm,
    paddingBottom: THEME.spacing.sm,
    gap: THEME.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.borderSubtle,
    backgroundColor: THEME.colors.bgPrimary,
  },
  controlsScroll: {
    flex: 1,
    minHeight: 0,
  },
  content: {
    padding: THEME.spacing.md,
    gap: THEME.spacing.md,
    paddingBottom: THEME.spacing.xxxl,
  },
  webScrollContent: {
    paddingBottom: THEME.spacing.xxxl,
  },
  webInnerPad: {
    padding: THEME.spacing.md,
    gap: THEME.spacing.md,
  },
  nativeInnerWrap: {
    gap: THEME.spacing.md,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: THEME.spacing.sm,
  },
  topInfo: {
    flex: 1,
  },
  tableHeading: {
    fontSize: 18,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  tableSub: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  undoRedoRow: {
    flexDirection: "row",
    gap: THEME.spacing.xs,
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledBtn: {
    opacity: 0.35,
  },
  canvasHint: {
    fontSize: 12,
    color: THEME.colors.textMuted,
    textAlign: "center",
    lineHeight: 17,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: THEME.colors.bgSurface,
    borderRadius: THEME.radius.md,
    padding: 4,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: THEME.spacing.sm + 2,
    borderRadius: THEME.radius.sm,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: THEME.colors.bgFeltDeep,
    borderWidth: 1,
    borderColor: THEME.colors.neonGreen,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.textSecondary,
  },
  tabTextActive: {
    color: THEME.colors.neonGreen,
  },
  sectionGap: {
    gap: THEME.spacing.md,
  },
  card: {
    gap: THEME.spacing.sm + 2,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  addBallRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  addChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bgElevated,
    borderWidth: 1,
    borderColor: THEME.colors.borderStrong,
  },
  addChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  quickActionRow: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  inspectorHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: THEME.spacing.sm,
  },
  inspectorTitleWrap: {
    flex: 1,
    gap: 2,
  },
  coordDetail: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  assignRow: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
  },
  typeRow: {
    flexDirection: "row",
    gap: THEME.spacing.xs,
  },
  typeChip: {
    flex: 1,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radius.sm,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    alignItems: "center",
  },
  typeChipActive: {
    borderColor: THEME.colors.neonGreen,
    backgroundColor: THEME.colors.bgFeltDeep,
  },
  typeChipText: {
    fontSize: 11,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  typeChipTextActive: {
    color: THEME.colors.neonGreen,
  },
});
