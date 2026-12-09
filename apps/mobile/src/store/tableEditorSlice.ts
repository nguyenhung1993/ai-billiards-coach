import { createSlice, type Draft, type PayloadAction } from "@reduxjs/toolkit";
import {
  DEFAULT_POSITION_GOAL_RADIUS_MM,
  clampBallPositionToTable,
  clampPositionGoalToTable,
  createPositionGoalFromPreset,
  findNonOverlappingSpot,
  type PositionGoalPresetKey,
} from "@/features/table/tableGeometry";
import {
  createPoolTable,
  type AsyncRequestState,
  type Ball,
  type BallType,
  type Point2D,
  type PositionGoal,
  type Table,
  type TableSizeKey,
} from "@/types/domain";

const MAX_UNDO_HISTORY = 30;

export type DetectionMeta = {
  readonly rawCandidateCount: number;
  readonly filteredDuplicateCount: number;
  readonly detectionMethod: string;
  readonly warnings: string[];
};

export type TableEditorState = {
  readonly table: Table;
  readonly balls: Ball[];
  readonly lowConfidenceIds: string[];
  readonly selectedBallId: string | null;
  readonly cueBallId: string | null;
  readonly targetBallId: string | null;
  readonly targetPocketId: string | null;
  readonly positionGoal: PositionGoal | null;
  readonly positionGoalPreset: PositionGoalPresetKey;
  readonly detectionState: AsyncRequestState<DetectionMeta>;
  readonly undoStack: Ball[][];
  readonly redoStack: Ball[][];
};

const defaultTable = createPoolTable("9ft", "table_manual_9ft");

const initialState: TableEditorState = {
  table: defaultTable,
  balls: [],
  lowConfidenceIds: [],
  selectedBallId: null,
  cueBallId: null,
  targetBallId: null,
  targetPocketId: "top-right",
  positionGoal: {
    center: { x: defaultTable.width / 2, y: defaultTable.height / 2 },
    radius: DEFAULT_POSITION_GOAL_RADIUS_MM,
  },
  positionGoalPreset: "table-center",
  detectionState: { status: "idle" },
  undoStack: [],
  redoStack: [],
};

function cloneBalls(balls: readonly Ball[]): Ball[] {
  return balls.map((b) => ({
    ...b,
    position: { x: b.position.x, y: b.position.y },
  }));
}

function pushUndoSnapshot(state: Draft<TableEditorState>): void {
  state.undoStack.push(cloneBalls(state.balls));
  if (state.undoStack.length > MAX_UNDO_HISTORY) {
    state.undoStack.shift();
  }
  state.redoStack = [];
}

function syncSelectionIntegrity(state: Draft<TableEditorState>): void {
  const ids = new Set(state.balls.map((b) => b.id));
  if (state.selectedBallId && !ids.has(state.selectedBallId)) {
    state.selectedBallId = null;
  }
  if (state.cueBallId && !ids.has(state.cueBallId)) {
    state.cueBallId = null;
  }
  if (state.targetBallId && !ids.has(state.targetBallId)) {
    state.targetBallId = null;
  }
}

const tableEditorSlice = createSlice({
  name: "tableEditor",
  initialState,
  reducers: {
    initializeTable(
      state,
      action: PayloadAction<{
        readonly table: Table;
        readonly preserveBalls?: boolean;
      }>
    ) {
      const { table, preserveBalls = false } = action.payload;
      state.table = table;
      if (!preserveBalls) {
        state.balls = [];
        state.lowConfidenceIds = [];
        state.selectedBallId = null;
        state.cueBallId = null;
        state.targetBallId = null;
        state.undoStack = [];
        state.redoStack = [];
        state.detectionState = { status: "idle" };
      } else {
        state.balls = state.balls.map((b) => ({
          ...b,
          position: clampBallPositionToTable(b.position, table, b.radius),
        }));
      }
      state.targetPocketId = state.targetPocketId ?? "top-right";
      state.positionGoal = createPositionGoalFromPreset({
        preset: state.positionGoalPreset,
        table,
        balls: state.balls,
        cueBallId: state.cueBallId,
        targetBallId: state.targetBallId,
        currentGoal: state.positionGoal,
      });
    },

    initializeManualTableBySize(state, action: PayloadAction<TableSizeKey>) {
      const table = createPoolTable(action.payload, `table_manual_${action.payload}`);
      state.table = table;
      state.balls = [];
      state.lowConfidenceIds = [];
      state.selectedBallId = null;
      state.cueBallId = null;
      state.targetBallId = null;
      state.targetPocketId = "top-right";
      state.positionGoalPreset = "table-center";
      state.positionGoal = {
        center: { x: table.width / 2, y: table.height / 2 },
        radius: DEFAULT_POSITION_GOAL_RADIUS_MM,
      };
      state.undoStack = [];
      state.redoStack = [];
      state.detectionState = { status: "idle" };
    },

    loadPracticePresetBalls(state) {
      pushUndoSnapshot(state);
      const w = state.table.width;
      const h = state.table.height;
      const r = state.table.ballRadius;

      const cue: Ball = {
        id: "ball_cue",
        type: "cue",
        label: "A",
        position: clampBallPositionToTable({ x: w * 0.28, y: h * 0.56 }, state.table, r),
        radius: r,
        manuallyAdjusted: true,
      };
      const target: Ball = {
        id: "ball_target_1",
        type: "solid",
        label: "1",
        position: clampBallPositionToTable({ x: w * 0.64, y: h * 0.36 }, state.table, r),
        radius: r,
        manuallyAdjusted: true,
      };
      const nextBall: Ball = {
        id: "ball_next_2",
        type: "stripe",
        label: "9",
        position: clampBallPositionToTable({ x: w * 0.72, y: h * 0.72 }, state.table, r),
        radius: r,
        manuallyAdjusted: true,
      };
      const eightBall: Ball = {
        id: "ball_eight",
        type: "eight",
        label: "8",
        position: clampBallPositionToTable({ x: w * 0.48, y: h * 0.25 }, state.table, r),
        radius: r,
        manuallyAdjusted: true,
      };

      state.balls = [cue, target, nextBall, eightBall];
      state.lowConfidenceIds = [];
      state.selectedBallId = target.id;
      state.cueBallId = cue.id;
      state.targetBallId = target.id;
      state.targetPocketId = "top-right";
      state.positionGoalPreset = "near-next-ball";
      state.positionGoal = createPositionGoalFromPreset({
        preset: "near-next-ball",
        table: state.table,
        balls: state.balls,
        cueBallId: cue.id,
        targetBallId: target.id,
      });
    },

    setDetectionLoading(state, action: PayloadAction<string | undefined>) {
      state.detectionState = {
        status: "loading",
        ...(action.payload ? { message: action.payload } : {}),
      };
    },

    setDetectionSuccess(
      state,
      action: PayloadAction<{
        readonly balls: Ball[];
        readonly lowConfidenceIds: string[];
        readonly meta: DetectionMeta;
      }>
    ) {
      pushUndoSnapshot(state);
      state.balls = action.payload.balls.map((b) => ({
        ...b,
        position: clampBallPositionToTable(b.position, state.table, b.radius),
      }));
      state.lowConfidenceIds = action.payload.lowConfidenceIds;
      state.detectionState = { status: "success", data: action.payload.meta };

      const detectedCue = state.balls.find((b) => b.type === "cue");
      const firstObj = state.balls.find((b) => b.type !== "cue");
      state.cueBallId = detectedCue?.id ?? null;
      state.targetBallId = firstObj?.id ?? null;
      state.selectedBallId = detectedCue?.id ?? firstObj?.id ?? null;
    },

    setDetectionError(
      state,
      action: PayloadAction<{ readonly message: string; readonly code?: string }>
    ) {
      state.detectionState = {
        status: "error",
        errorMessage: action.payload.message,
        ...(action.payload.code ? { code: action.payload.code } : {}),
      };
    },

    selectBall(state, action: PayloadAction<string | null>) {
      state.selectedBallId = action.payload;
    },

    addManualBall(
      state,
      action: PayloadAction<{
        readonly type: BallType;
        readonly preferredPosition?: Point2D;
      }>
    ) {
      pushUndoSnapshot(state);
      const { type, preferredPosition } = action.payload;

      // Keep at most one cue ball: demote existing cue ball if user adds a new cue ball
      if (type === "cue") {
        state.balls = state.balls.map((b) =>
          b.type === "cue" ? { ...b, type: "solid", label: "B" } : b
        );
      }

      const spot = findNonOverlappingSpot(
        preferredPosition ?? { x: state.table.width * 0.5, y: state.table.height * 0.5 },
        state.balls,
        state.table
      );

      const nextNum = state.balls.length + 1;
      const newBall: Ball = {
        id: `ball_${Date.now()}_${nextNum}`,
        type,
        label: type === "cue" ? "A" : type === "eight" ? "8" : String(nextNum),
        position: spot,
        radius: state.table.ballRadius,
        manuallyAdjusted: true,
      };

      state.balls.push(newBall);
      state.selectedBallId = newBall.id;
      if (type === "cue") {
        state.cueBallId = newBall.id;
      } else if (!state.targetBallId) {
        state.targetBallId = newBall.id;
      }
    },

    removeBallById(state, action: PayloadAction<string>) {
      const targetId = action.payload;
      if (!state.balls.some((b) => b.id === targetId)) return;
      pushUndoSnapshot(state);
      state.balls = state.balls.filter((b) => b.id !== targetId);
      state.lowConfidenceIds = state.lowConfidenceIds.filter((id) => id !== targetId);
      syncSelectionIntegrity(state);
    },

    beginBallDrag(state) {
      pushUndoSnapshot(state);
    },

    moveBallPosition(
      state,
      action: PayloadAction<{ readonly ballId: string; readonly position: Point2D }>
    ) {
      const ball = state.balls.find((b) => b.id === action.payload.ballId);
      if (!ball) return;
      ball.position = clampBallPositionToTable(
        action.payload.position,
        state.table,
        ball.radius
      );
      ball.manuallyAdjusted = true;
      state.lowConfidenceIds = state.lowConfidenceIds.filter((id) => id !== ball.id);
    },

    updateBallType(
      state,
      action: PayloadAction<{ readonly ballId: string; readonly type: BallType }>
    ) {
      const { ballId, type } = action.payload;
      const target = state.balls.find((b) => b.id === ballId);
      if (!target) return;
      pushUndoSnapshot(state);

      if (type === "cue") {
        for (const b of state.balls) {
          if (b.id !== ballId && b.type === "cue") {
            b.type = "solid";
            b.label = "B";
          }
        }
        state.cueBallId = ballId;
        if (state.targetBallId === ballId) {
          state.targetBallId = null;
        }
      }

      target.type = type;
      target.label = type === "cue" ? "A" : type === "eight" ? "8" : target.label ?? "B";
      target.manuallyAdjusted = true;
    },

    setCueBall(state, action: PayloadAction<string>) {
      const ball = state.balls.find((b) => b.id === action.payload);
      if (!ball) return;
      pushUndoSnapshot(state);
      for (const b of state.balls) {
        if (b.id !== ball.id && b.type === "cue") {
          b.type = "solid";
          b.label = "B";
        }
      }
      ball.type = "cue";
      ball.label = "A";
      ball.manuallyAdjusted = true;
      state.cueBallId = ball.id;
      if (state.targetBallId === ball.id) {
        state.targetBallId = null;
      }
    },

    setTargetBall(state, action: PayloadAction<string>) {
      const ball = state.balls.find((b) => b.id === action.payload);
      if (!ball) return;
      if (state.cueBallId === ball.id) {
        // Cannot select cue ball as target ball at the same time
        return;
      }
      state.targetBallId = ball.id;
    },

    setTargetPocket(state, action: PayloadAction<string>) {
      const exists = state.table.pockets.some((p) => p.id === action.payload);
      if (exists) {
        state.targetPocketId = action.payload;
      }
    },

    setPositionGoalCenter(state, action: PayloadAction<Point2D>) {
      const currentRadius = state.positionGoal?.radius ?? DEFAULT_POSITION_GOAL_RADIUS_MM;
      state.positionGoal = clampPositionGoalToTable(
        { center: action.payload, radius: currentRadius },
        state.table
      );
      state.positionGoalPreset = "custom";
    },

    setPositionGoalRadius(state, action: PayloadAction<number>) {
      const currentCenter = state.positionGoal?.center ?? {
        x: state.table.width / 2,
        y: state.table.height / 2,
      };
      state.positionGoal = clampPositionGoalToTable(
        { center: currentCenter, radius: action.payload },
        state.table
      );
    },

    applyPositionGoalPreset(state, action: PayloadAction<PositionGoalPresetKey>) {
      state.positionGoalPreset = action.payload;
      state.positionGoal = createPositionGoalFromPreset({
        preset: action.payload,
        table: state.table,
        balls: state.balls,
        cueBallId: state.cueBallId,
        targetBallId: state.targetBallId,
        currentGoal: state.positionGoal,
      });
    },

    undoBalls(state) {
      const prev = state.undoStack.pop();
      if (!prev) return;
      state.redoStack.push(cloneBalls(state.balls));
      state.balls = prev;
      syncSelectionIntegrity(state);
    },

    redoBalls(state) {
      const next = state.redoStack.pop();
      if (!next) return;
      state.undoStack.push(cloneBalls(state.balls));
      state.balls = next;
      syncSelectionIntegrity(state);
    },

    hydrateEditorFromSavedSession(
      state,
      action: PayloadAction<{
        readonly table: Table;
        readonly balls: Ball[];
        readonly cueBallId?: string | null;
        readonly targetBallId?: string | null;
        readonly targetPocketId?: string | null;
        readonly positionGoal?: PositionGoal | null;
      }>
    ) {
      state.table = action.payload.table;
      state.balls = cloneBalls(action.payload.balls);
      state.cueBallId = action.payload.cueBallId ?? state.balls.find((b) => b.type === "cue")?.id ?? null;
      state.targetBallId = action.payload.targetBallId ?? state.balls.find((b) => b.type !== "cue")?.id ?? null;
      state.targetPocketId = action.payload.targetPocketId ?? "top-right";
      state.positionGoal = action.payload.positionGoal ?? state.positionGoal;
      state.selectedBallId = state.targetBallId ?? state.cueBallId;
      state.undoStack = [];
      state.redoStack = [];
    },
  },
});

export const {
  initializeTable,
  initializeManualTableBySize,
  loadPracticePresetBalls,
  setDetectionLoading,
  setDetectionSuccess,
  setDetectionError,
  selectBall,
  addManualBall,
  removeBallById,
  beginBallDrag,
  moveBallPosition,
  updateBallType,
  setCueBall,
  setTargetBall,
  setTargetPocket,
  setPositionGoalCenter,
  setPositionGoalRadius,
  applyPositionGoalPreset,
  undoBalls,
  redoBalls,
  hydrateEditorFromSavedSession,
} = tableEditorSlice.actions;

export const tableEditorReducer = tableEditorSlice.reducer;
