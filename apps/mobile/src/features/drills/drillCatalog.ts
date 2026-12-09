import type { LocalSimulationOutcome, LocalSpinInput } from "@/features/physics/localSimulator";
import type { Ball, PositionGoal } from "@/types/domain";

export type DrillObjectiveKind = "pot_clean" | "kick_contact" | "pot_and_position";

export type DrillLesson = {
  readonly id: string;
  readonly levelLabel: string;
  readonly title: string;
  readonly systemTag: string;
  readonly difficulty: "Cơ bản" | "Trung cấp" | "Nâng cao";
  readonly objectiveKind: DrillObjectiveKind;
  readonly minCushionsBeforeHit: number;
  readonly summaryVi: string;
  readonly coachingTipVi: string;
  readonly targetPocketId: string;
  readonly positionGoal: PositionGoal | null;
  readonly balls: readonly Ball[];
  readonly cueBallId: string;
  readonly targetBallId: string;
  readonly startAimRad: number;
  readonly startSpin: LocalSpinInput;
  readonly startSpeedMmS: number;
  readonly hintAimRad: number;
  readonly hintSpin: LocalSpinInput;
  readonly hintSpeedMmS: number;
};

export type DrillGradeResult = {
  readonly score: number; // 0..10
  readonly passed: boolean;
  readonly headlineVi: string;
  readonly feedbackVi: string;
};

const R = 28.575;

export const POOL_DRILL_CATALOG: readonly DrillLesson[] = [
  {
    id: "drill_ghost_cut",
    levelLabel: "Cấp 1",
    title: "Ghost Ball — Cắt góc 25° ăn lỗ góc",
    systemTag: "Ghost Ball",
    difficulty: "Cơ bản",
    objectiveKind: "pot_clean",
    minCushionsBeforeHit: 0,
    summaryVi: "Đưa bi mục tiêu (B) vào lỗ góc trên-phải bằng góc cắt thuận tay, không chết bi cái.",
    coachingTipVi: "Ngắm vào điểm tiếp xúc phía trái-dưới của bi B (Ghost Ball), lực vừa tay ~2400 mm/s, đánh tâm bi.",
    targetPocketId: "top-right",
    positionGoal: null,
    balls: [
      { id: "drill_cue", type: "cue", label: "A", position: { x: 820, y: 760 }, radius: R },
      { id: "drill_target", type: "solid", label: "1", position: { x: 1780, y: 490 }, radius: R },
    ],
    cueBallId: "drill_cue",
    targetBallId: "drill_target",
    startAimRad: -0.22,
    startSpin: { horizontal: 0, vertical: 0 },
    startSpeedMmS: 2400,
    hintAimRad: -0.257,
    hintSpin: { horizontal: 0, vertical: 0 },
    hintSpeedMmS: 2450,
  },
  {
    id: "drill_one_rail_mirror",
    levelLabel: "Cấp 2",
    title: "A băng 1 băng — Phản xạ gương (Mirror)",
    systemTag: "1 băng • Mirror",
    difficulty: "Cơ bản",
    objectiveKind: "kick_contact",
    minCushionsBeforeHit: 1,
    summaryVi: "Bi số 3 chắn trực tiếp đường thẳng A → B. Đánh 1 băng lên băng trên để chạm hợp lệ bi B đầu tiên.",
    coachingTipVi: "Áp dụng ảnh gương qua băng trên (nút 3.8). Đánh tâm bi, lực trung bình để đường phản xạ tự nhiên ổn định nhất.",
    targetPocketId: "top-right",
    positionGoal: null,
    balls: [
      { id: "drill_cue", type: "cue", label: "A", position: { x: 580, y: 920 }, radius: R },
      { id: "drill_obs_3", type: "solid", label: "3", position: { x: 1120, y: 880 }, radius: R },
      { id: "drill_target", type: "solid", label: "2", position: { x: 1840, y: 860 }, radius: R },
    ],
    cueBallId: "drill_cue",
    targetBallId: "drill_target",
    startAimRad: -0.55,
    startSpin: { horizontal: 0, vertical: 0 },
    startSpeedMmS: 2650,
    hintAimRad: -1.015,
    hintSpin: { horizontal: 0, vertical: 0 },
    hintSpeedMmS: 2650,
  },
  {
    id: "drill_english_avoid_side",
    levelLabel: "Cấp 3",
    title: "1 băng Ép phê né lỗ giữa trên",
    systemTag: "1 băng • Ép phê",
    difficulty: "Trung cấp",
    objectiveKind: "kick_contact",
    minCushionsBeforeHit: 1,
    summaryVi: "Đường gương 0 phê đi thẳng vào lỗ giữa trên! Hãy dùng ép phải (nút 3.1) hoặc ép trái (nút 4.3) để né lỗ và chạm sạch bi B.",
    coachingTipVi: "Kéo chấm đỏ sang phải (+0.65 Running English) và ngắm băng trên khoảng nút 3.1 (trái lỗ giữa), lực trung bình.",
    targetPocketId: "bottom-middle",
    positionGoal: null,
    balls: [
      { id: "drill_cue", type: "cue", label: "A", position: { x: 140, y: 1210 }, radius: R },
      { id: "drill_obs_3", type: "solid", label: "3", position: { x: 430, y: 1190 }, radius: R },
      { id: "drill_target", type: "solid", label: "7", position: { x: 2455, y: 1215 }, radius: R },
    ],
    cueBallId: "drill_cue",
    targetBallId: "drill_target",
    startAimRad: -0.78,
    startSpin: { horizontal: 0, vertical: 0 },
    startSpeedMmS: 2700,
    hintAimRad: -0.946,
    hintSpin: { horizontal: 0.65, vertical: 0 },
    hintSpeedMmS: 2750,
  },
  {
    id: "drill_two_rail_kick",
    levelLabel: "Cấp 4",
    title: "A băng 2 băng (Băng trên → Băng phải)",
    systemTag: "2 băng • Plus",
    difficulty: "Trung cấp",
    objectiveKind: "kick_contact",
    minCushionsBeforeHit: 2,
    summaryVi: "Bi cản khóa chặt hướng trực tiếp và băng dưới. Đánh qua 2 băng (Trên → Phải) để chạm hợp lệ bi B góc dưới-phải.",
    coachingTipVi: "Ngắm lên băng trên quanh nút 5.0–5.5, lực khá mạnh (~3400 mm/s) để bi đủ lực bật qua băng phải về góc B.",
    targetPocketId: "bottom-right",
    positionGoal: null,
    balls: [
      { id: "drill_cue", type: "cue", label: "A", position: { x: 480, y: 880 }, radius: R },
      { id: "drill_obs_3", type: "solid", label: "3", position: { x: 1020, y: 920 }, radius: R },
      { id: "drill_obs_4", type: "solid", label: "4", position: { x: 1360, y: 1030 }, radius: R },
      { id: "drill_target", type: "solid", label: "5", position: { x: 2040, y: 1060 }, radius: R },
    ],
    cueBallId: "drill_cue",
    targetBallId: "drill_target",
    startAimRad: -0.45,
    startSpin: { horizontal: 0, vertical: 0 },
    startSpeedMmS: 3400,
    hintAimRad: -1.099,
    hintSpin: { horizontal: 0.25, vertical: 0 },
    hintSpeedMmS: 3450,
  },
  {
    id: "drill_three_rail_corner5",
    levelLabel: "Cấp 5",
    title: "A băng 3 băng — Đường vòng Corner-5",
    systemTag: "3 băng • Corner-5",
    difficulty: "Nâng cao",
    objectiveKind: "kick_contact",
    minCushionsBeforeHit: 3,
    summaryVi: "Bi A bị vây kín ở nửa trái bàn. Dùng đường dài–ngắn–dài 3 băng (Trên → Phải → Dưới) chạm sạch bi B.",
    coachingTipVi: "Đánh lực mạnh (~4100 mm/s), thử thêm chút ép phải (Running English) để mở góc bật sau băng thứ 2 và 3.",
    targetPocketId: "bottom-left",
    positionGoal: null,
    balls: [
      { id: "drill_cue", type: "cue", label: "A", position: { x: 360, y: 580 }, radius: R },
      { id: "drill_obs_3", type: "solid", label: "3", position: { x: 560, y: 740 }, radius: R },
      { id: "drill_obs_4", type: "solid", label: "4", position: { x: 380, y: 820 }, radius: R },
      { id: "drill_target", type: "eight", label: "8", position: { x: 960, y: 1040 }, radius: R },
    ],
    cueBallId: "drill_cue",
    targetBallId: "drill_target",
    startAimRad: -0.35,
    startSpin: { horizontal: 0.35, vertical: 0 },
    startSpeedMmS: 4150,
    hintAimRad: -1.588,
    hintSpin: { horizontal: 0.45, vertical: 0 },
    hintSpeedMmS: 4250,
  },
  {
    id: "drill_position_draw",
    levelLabel: "Cấp 6",
    title: "Điều bi Trô (Draw) về vùng giữa bàn",
    systemTag: "Position • Trô bi",
    difficulty: "Nâng cao",
    objectiveKind: "pot_and_position",
    minCushionsBeforeHit: 0,
    summaryVi: "Đưa bi B thẳng vào lỗ góc trên-phải đồng thời kéo trô (backspin) để bi cái dừng lại trong vòng tròn xanh giữa bàn.",
    coachingTipVi: "Ngắm thẳng vào bi B rồi kéo chấm đỏ xuống dưới tâm (-0.75 Trô), đánh lực trung bình-khá (~2800 mm/s) để bi cái lùi về đúng vòng xanh.",
    targetPocketId: "top-right",
    positionGoal: { center: { x: 1180, y: 690 }, radius: 190 },
    balls: [
      { id: "drill_cue", type: "cue", label: "A", position: { x: 1520, y: 510 }, radius: R },
      { id: "drill_target", type: "solid", label: "9", position: { x: 2040, y: 250 }, radius: R },
    ],
    cueBallId: "drill_cue",
    targetBallId: "drill_target",
    startAimRad: -0.463,
    startSpin: { horizontal: 0, vertical: 0 },
    startSpeedMmS: 2600,
    hintAimRad: -0.4696,
    hintSpin: { horizontal: 0, vertical: -0.78 },
    hintSpeedMmS: 2950,
  },
];

/**
 * Deterministic 0–10 scoring engine for Pool drills based on actual 2D physics outcome.
 */
export function evaluateDrillAttempt(
  drill: DrillLesson,
  sim: LocalSimulationOutcome
): DrillGradeResult {
  if (sim.cueScratched) {
    return {
      score: 0,
      passed: false,
      headlineVi: "0/10 — Phạm lỗi chết bi cái",
      feedbackVi: "Bi cái đã rơi xuống lỗ. Hãy đổi nhẹ góc ngắm, lực đánh hoặc dùng ép phê để né miệng lỗ.",
    };
  }

  if (sim.firstBallHitByCue !== drill.targetBallId) {
    if (sim.firstBallHitByCue !== null) {
      return {
        score: 0,
        passed: false,
        headlineVi: "0/10 — Phạm lỗi chạm bi cản trước",
        feedbackVi: "Bi cái chạm nhầm bi cản trước khi chạm bi B. Thử dời điểm chạm băng hoặc xoay góc ngắm thoát bi cản.",
      };
    }
    return {
      score: 1,
      passed: false,
      headlineVi: "1/10 — Chưa chạm được bi mục tiêu B",
      feedbackVi: "Đường bi cái chưa tới được bi B. Dùng các nút tinh chỉnh ±1° hoặc kéo chấm đỏ ép phê để căn lại đường băng.",
    };
  }

  if (sim.unintendedBallCollisions > 0) {
    return {
      score: 4,
      passed: false,
      headlineVi: "4/10 — Chạm đúng B nhưng va thêm bi khác",
      feedbackVi: "Bi cái chạm đúng bi B đầu tiên nhưng sau đó bị va chạm thêm bi cản. Chỉnh nhẹ lực hoặc góc để đường đi sạch hơn.",
    };
  }

  const preHitRails = sim.railContactPoints.length;

  if (drill.objectiveKind === "kick_contact") {
    if (preHitRails >= drill.minCushionsBeforeHit) {
      const bonus = sim.targetPocketedInGoal || sim.targetPocketedPocketId ? " (Còn ăn luôn bi B vào lỗ!)" : "";
      return {
        score: 10,
        passed: true,
        headlineVi: `10/10 — Xuất sắc! Hoàn thành A băng ${preHitRails} băng sạch`,
        feedbackVi: `Bi cái đi đúng ${preHitRails} băng và chạm hợp lệ bi B đầu tiên với 0 va chạm bi cản${bonus}.`,
      };
    }
    return {
      score: 6,
      passed: false,
      headlineVi: `6/10 — Chạm sạch nhưng mới đi ${preHitRails}/${drill.minCushionsBeforeHit} băng`,
      feedbackVi: `Bài này yêu cầu tối thiểu ${drill.minCushionsBeforeHit} băng trước khi chạm bi B. Hãy xoay hướng sang băng mục tiêu để luyện đúng kỹ thuật.`,
    };
  }

  if (drill.objectiveKind === "pot_clean") {
    if (sim.targetPocketedInGoal) {
      return {
        score: 10,
        passed: true,
        headlineVi: "10/10 — Chuẩn xác! Đưa bi B vào đúng lỗ đích",
        feedbackVi: "Góc ngắm Ghost Ball rất chuẩn, đường đi sạch sẽ và không chết bi cái.",
      };
    }
    return {
      score: 5,
      passed: false,
      headlineVi: "5/10 — Chạm bi B nhưng chưa vào đúng lỗ đích",
      feedbackVi: "Bi B bị lệch miệng lỗ đích. Thử tinh chỉnh góc ngắm ±0.2° hoặc ±1° để căn lại độ dày chạm bi.",
    };
  }

  // pot_and_position
  if (!sim.targetPocketedInGoal) {
    return {
      score: 4,
      passed: false,
      headlineVi: "4/10 — Chưa đưa được bi B vào lỗ đích",
      feedbackVi: "Cần đưa bi B vào đúng lỗ góc trên-phải trước, sau đó mới điều chỉnh độ trô/cu-lê để kéo bi cái về vòng xanh.",
    };
  }
  if (drill.positionGoal) {
    const dist = Math.hypot(
      sim.landingPosition.x - drill.positionGoal.center.x,
      sim.landingPosition.y - drill.positionGoal.center.y
    );
    if (dist <= drill.positionGoal.radius) {
      return {
        score: 10,
        passed: true,
        headlineVi: "10/10 — Hoàn hảo! Ăn bi B & điều bi về đúng vùng xanh",
        feedbackVi: `Bi cái dừng cách tâm mục tiêu chỉ ${Math.round(dist)} mm (nằm gọn trong bán kính ${drill.positionGoal.radius} mm).`,
      };
    }
    if (dist <= drill.positionGoal.radius * 1.8) {
      return {
        score: 8,
        passed: true,
        headlineVi: "8/10 — Rất tốt! Ăn bi B, bi cái sát vùng điều bi",
        feedbackVi: `Bi cái còn cách tâm mục tiêu ${Math.round(dist)} mm. Tăng/giảm nhẹ lực hoặc kéo sâu điểm trô thêm chút để vào hẳn vòng xanh.`,
      };
    }
    return {
      score: 6,
      passed: false,
      headlineVi: "6/10 — Ăn bi B nhưng bi cái dừng hơi xa vùng xanh",
      feedbackVi: `Bi cái dừng cách tâm vùng mục tiêu ${Math.round(dist)} mm. Kéo chấm đỏ xuống dưới tâm bi (Trô) và chỉnh lại lực đánh.`,
    };
  }

  return {
    score: 10,
    passed: true,
    headlineVi: "10/10 — Hoàn thành bài tập!",
    feedbackVi: "Cú đánh sạch sẽ và chính xác.",
  };
}
