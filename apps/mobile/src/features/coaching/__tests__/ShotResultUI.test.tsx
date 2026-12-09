import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { ShotCandidateCard } from "@/features/coaching/ShotCandidateCard";
import type { ShotCandidateApi } from "@/services/shotAnalysisApi";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

const SAMPLE_CANDIDATES: readonly ShotCandidateApi[] = [
  {
    id: "shot_overall_1",
    category: "overall",
    categoryTitle: "Tối ưu tổng thể",
    aimAngle: -0.35,
    aimAngleDegrees: -20.1,
    ghostBallPosition: { x: 1800, y: 360 },
    cueContactPoint: { horizontal: 0, vertical: -0.45 },
    speedLevel: "medium",
    speedLabel: "Trung bình (chắc tay)",
    spin: { horizontal: 0, vertical: -0.65 },
    spinLabel: "Kéo mạnh (trô sâu)",
    cueTrajectory: [
      { x: 1000, y: 600 },
      { x: 1800, y: 360 },
      { x: 1270, y: 635 },
    ],
    objectTrajectory: [
      { x: 1850, y: 330 },
      { x: 2540, y: 0 },
    ],
    landingPosition: { x: 1270, y: 635 },
    pocketSuccessScore: 0.88,
    positionScore: 0.94,
    safetyScore: 0.8,
    riskScore: 0.12,
    robustnessScore: 0.85,
    overallScore: 0.87,
    difficultyLabel: "Dễ",
    confidence: 0.86,
    cushionContacts: 0,
    shotType: "direct",
    shotTypeLabel: "Đánh thẳng (Direct)",
    railContactPoints: [],
    thicknessLabel: "3/4 bi (đánh dày)",
    tangentLine: [],
    explanation: "Ngắm vào điểm ghost ball, đánh kéo nhẹ để về giữa bàn.",
    warnings: [],
  },
  {
    id: "shot_position_2",
    category: "position",
    categoryTitle: "Điều bi đẹp nhất",
    aimAngle: -0.35,
    aimAngleDegrees: -20.1,
    ghostBallPosition: { x: 1800, y: 360 },
    cueContactPoint: { horizontal: 0.25, vertical: -0.5 },
    speedLevel: "high",
    speedLabel: "Mạnh (dứt khoát)",
    spin: { horizontal: 0.4, vertical: -0.75 },
    spinLabel: "Kéo mạnh (trô sâu) + ép phải (Right English)",
    cueTrajectory: [
      { x: 1000, y: 600 },
      { x: 1800, y: 360 },
      { x: 1275, y: 632 },
    ],
    objectTrajectory: [
      { x: 1850, y: 330 },
      { x: 2540, y: 0 },
    ],
    landingPosition: { x: 1275, y: 632 },
    pocketSuccessScore: 0.82,
    positionScore: 0.98,
    safetyScore: 0.65,
    riskScore: 0.24,
    robustnessScore: 0.68,
    overallScore: 0.81,
    difficultyLabel: "Trung bình",
    confidence: 0.74,
    cushionContacts: 1,
    shotType: "kick_1",
    shotTypeLabel: "A băng 1 băng (1-Rail Kick)",
    railContactPoints: [{ x: 1450, y: 28 }],
    thicknessLabel: "1/2 bi (nửa bi)",
    tangentLine: [],
    explanation: "Dùng kéo mạnh kết hợp ép phải chạm 1 băng để dừng sát tâm vùng điều bi.",
    warnings: ["Có dùng ép ngang (English) — mô hình xoáy giản lược chưa tính độ lệch đầu cơ."],
  },
];

describe("ShotCandidateCard & CueTipDiagram", () => {
  it("renders Vietnamese coaching info, honest difficulty label, cue tip diagram, and handles selection", async () => {
    const onSelect = jest.fn();
    const { getByTestId, getByText, queryByText } = await render(
      <ShotCandidateCard
        candidate={SAMPLE_CANDIDATES[1]!}
        index={1}
        cutAngleDegrees={18.5}
        isSelected={false}
        onSelect={onSelect}
      />
    );

    expect(getByText("Điều bi đẹp nhất")).toBeTruthy();
    expect(getByText("Độ khó: Trung bình")).toBeTruthy();
    expect(getByText("Chỉ số mô phỏng vật lý (thang 0.00 – 1.00)")).toBeTruthy();
    expect(getByTestId("cue-tip-diagram")).toBeTruthy();
    expect(getByTestId("cue-tip-dot")).toBeTruthy();
    expect(
      getByText("Có dùng ép ngang (English) — mô hình xoáy giản lược chưa tính độ lệch đầu cơ.")
    ).toBeTruthy();

    // Must NOT show fake probability percentages
    expect(queryByText(/98%/)).toBeNull();

    await fireEvent.press(getByTestId("shot-candidate-card-1"));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
