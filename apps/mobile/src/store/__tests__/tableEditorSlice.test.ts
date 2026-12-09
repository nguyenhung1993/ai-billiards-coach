import { createAppStore } from "@/store";
import {
  addManualBall,
  applyPositionGoalPreset,
  beginBallDrag,
  initializeManualTableBySize,
  moveBallPosition,
  redoBalls,
  removeBallById,
  setCueBall,
  setTargetBall,
  setTargetPocket,
  undoBalls,
} from "@/store/tableEditorSlice";

describe("tableEditorSlice", () => {
  it("supports adding, dragging (clamped), selecting cue/target/pocket, deleting, and undo/redo", () => {
    const store = createAppStore();
    store.dispatch(initializeManualTableBySize("8ft"));
    expect(store.getState().tableEditor.table.width).toBe(2235);

    store.dispatch(addManualBall({ type: "cue", preferredPosition: { x: 500, y: 500 } }));
    store.dispatch(addManualBall({ type: "solid", preferredPosition: { x: 1400, y: 400 } }));

    let state = store.getState().tableEditor;
    expect(state.balls).toHaveLength(2);
    const cueId = state.cueBallId!;
    const targetId = state.targetBallId!;
    expect(cueId).toBeTruthy();
    expect(targetId).toBeTruthy();
    expect(cueId).not.toBe(targetId);

    // Drag ball out of bounds -> must clamp inside table
    store.dispatch(beginBallDrag());
    store.dispatch(moveBallPosition({ ballId: cueId, position: { x: -500, y: 9999 } }));
    const movedCue = store.getState().tableEditor.balls.find((b) => b.id === cueId)!;
    expect(movedCue.position.x).toBeCloseTo(state.table.ballRadius, 1);
    expect(movedCue.position.y).toBeCloseTo(state.table.height - state.table.ballRadius, 1);

    // Undo restores previous cue position
    store.dispatch(undoBalls());
    const undoneCue = store.getState().tableEditor.balls.find((b) => b.id === cueId)!;
    expect(undoneCue.position.x).toBeCloseTo(500, 1);
    expect(undoneCue.position.y).toBeCloseTo(500, 1);

    // Redo reapplies clamped drag
    store.dispatch(redoBalls());
    const redoneCue = store.getState().tableEditor.balls.find((b) => b.id === cueId)!;
    expect(redoneCue.position.x).toBeCloseTo(state.table.ballRadius, 1);

    // Assigning cue ball as target ball is blocked
    store.dispatch(setTargetBall(cueId));
    expect(store.getState().tableEditor.targetBallId).toBe(targetId);

    // Select pocket and position goal preset
    store.dispatch(setTargetPocket("bottom-left"));
    expect(store.getState().tableEditor.targetPocketId).toBe("bottom-left");

    store.dispatch(applyPositionGoalPreset("table-center"));
    expect(store.getState().tableEditor.positionGoal?.center.x).toBeCloseTo(2235 / 2, 1);

    // Reassign cue to second ball clears conflicting target
    store.dispatch(setCueBall(targetId));
    expect(store.getState().tableEditor.cueBallId).toBe(targetId);
    expect(store.getState().tableEditor.targetBallId).toBeNull();

    // Remove ball cleans up references
    store.dispatch(removeBallById(targetId));
    state = store.getState().tableEditor;
    expect(state.balls).toHaveLength(1);
    expect(state.cueBallId).toBeNull();
  });
});
