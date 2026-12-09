import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { ShotConfigPanel } from "@/features/shot/ShotConfigPanel";
import { createPoolTable, type Ball } from "@/types/domain";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

describe("ShotConfigPanel", () => {
  const table = createPoolTable("9ft");
  const balls: Ball[] = [
    { id: "cue_1", type: "cue", label: "A", position: { x: 600, y: 635 }, radius: table.ballRadius },
    { id: "obj_1", type: "solid", label: "1", position: { x: 1600, y: 400 }, radius: table.ballRadius },
  ];

  it("allows selecting cue ball, target ball, target pocket, goal preset, and triggers analyze", async () => {
    const onSelectCueBall = jest.fn();
    const onSelectTargetBall = jest.fn();
    const onSelectPocket = jest.fn();
    const onApplyGoalPreset = jest.fn();
    const onChangeGoalRadius = jest.fn();
    const onTogglePlaceGoalMode = jest.fn();
    const onAnalyzeShot = jest.fn();

    const { getByTestId } = await render(
      <ShotConfigPanel
        table={table}
        balls={balls}
        cueBallId="cue_1"
        targetBallId="obj_1"
        targetPocketId="top-right"
        positionGoal={{ center: { x: 1270, y: 635 }, radius: 150 }}
        positionGoalPreset="table-center"
        isPlacingGoalMode={false}
        overlappingPairCount={0}
        onSelectCueBall={onSelectCueBall}
        onSelectTargetBall={onSelectTargetBall}
        onSelectPocket={onSelectPocket}
        onApplyGoalPreset={onApplyGoalPreset}
        onChangeGoalRadius={onChangeGoalRadius}
        onTogglePlaceGoalMode={onTogglePlaceGoalMode}
        onAnalyzeShot={onAnalyzeShot}
      />
    );

    await fireEvent.press(getByTestId("select-pocket-bottom-right"));
    expect(onSelectPocket).toHaveBeenCalledWith("bottom-right");

    await fireEvent.press(getByTestId("goal-preset-near-next-ball"));
    expect(onApplyGoalPreset).toHaveBeenCalledWith("near-next-ball");

    await fireEvent.press(getByTestId("goal-radius-inc"));
    expect(onChangeGoalRadius).toHaveBeenCalledWith(175);

    await fireEvent.press(getByTestId("analyze-shot-btn"));
    expect(onAnalyzeShot).toHaveBeenCalledTimes(1);
  });

  it("blocks analysis when balls overlap", async () => {
    const onAnalyzeShot = jest.fn();

    const { getByTestId, getByText } = await render(
      <ShotConfigPanel
        table={table}
        balls={balls}
        cueBallId="cue_1"
        targetBallId="obj_1"
        targetPocketId="top-right"
        positionGoal={{ center: { x: 1270, y: 635 }, radius: 150 }}
        positionGoalPreset="table-center"
        isPlacingGoalMode={false}
        overlappingPairCount={1}
        onSelectCueBall={jest.fn()}
        onSelectTargetBall={jest.fn()}
        onSelectPocket={jest.fn()}
        onApplyGoalPreset={jest.fn()}
        onChangeGoalRadius={jest.fn()}
        onTogglePlaceGoalMode={jest.fn()}
        onAnalyzeShot={onAnalyzeShot}
      />
    );

    expect(getByText("Có bi đang bị chồng đè lên nhau")).toBeTruthy();
    await fireEvent.press(getByTestId("analyze-shot-btn"));
    expect(onAnalyzeShot).not.toHaveBeenCalled();
  });
});
