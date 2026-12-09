import type { ShotCandidateApi } from "@/services/shotAnalysisApi";

export type DiamondFormulaSummary = {
  readonly systemNameVi: string;
  readonly formulaLineVi: string;
  readonly mentalRuleVi: string;
};

type RailEdge = "top" | "bottom" | "left" | "right";

function classifyRailAndNumber(
  pt: { readonly x: number; readonly y: number },
  tableWidth: number,
  tableHeight: number
): { readonly rail: RailEdge; readonly railVi: string; readonly num: number } {
  const dLeft = Math.abs(pt.x);
  const dRight = Math.abs(tableWidth - pt.x);
  const dTop = Math.abs(pt.y);
  const dBottom = Math.abs(tableHeight - pt.y);
  const nearest = Math.min(dLeft, dRight, dTop, dBottom);
  if (nearest === dLeft) {
    return {
      rail: "left",
      railVi: "Băng trái",
      num: Number(Math.max(0, Math.min(4, (pt.y / Math.max(tableHeight, 1)) * 4)).toFixed(1)),
    };
  }
  if (nearest === dRight) {
    return {
      rail: "right",
      railVi: "Băng phải",
      num: Number(Math.max(0, Math.min(4, (pt.y / Math.max(tableHeight, 1)) * 4)).toFixed(1)),
    };
  }
  if (nearest === dTop) {
    return {
      rail: "top",
      railVi: "Băng trên",
      num: Number(Math.max(0, Math.min(8, (pt.x / Math.max(tableWidth, 1)) * 8)).toFixed(1)),
    };
  }
  return {
    rail: "bottom",
    railVi: "Băng dưới",
    num: Number(Math.max(0, Math.min(8, (pt.x / Math.max(tableWidth, 1)) * 8)).toFixed(1)),
  };
}

/**
 * Generates an actionable tabletop Diamond / Mirror / Corner-5 mental formula
 * so players can reproduce the shot on a real Pool table without holding their phone.
 */
export function buildDiamondFormulaForCandidate(
  candidate: ShotCandidateApi,
  tableWidth: number,
  tableHeight: number
): DiamondFormulaSummary | null {
  const contacts = candidate.railContactPoints ?? [];
  if (contacts.length === 0) return null;

  const first = classifyRailAndNumber(contacts[0]!, tableWidth, tableHeight);
  const spinH = candidate.spin.horizontal;
  const spinNote =
    Math.abs(spinH) >= 0.22
      ? ` + ${spinH > 0 ? "Ép phải" : "Ép trái"} (${Math.abs(spinH).toFixed(2)}) để bẻ góc bật băng`
      : " (tâm bi không phê)";

  if (candidate.shotType === "bank_1") {
    return {
      systemNameVi: "Hệ Bank 1 băng (Mirror System)",
      formulaLineVi: `Ngắm bi B đập vào ${first.railVi} nút ${first.num.toFixed(1)} → Bật vào lỗ`,
      mentalRuleVi:
        "Ảnh gương qua mặt băng: lấy điểm đối xứng của lỗ đích qua băng rồi nối thẳng từ bi B để xác định nút ngắm; đánh lực vừa để hạn chế nén băng.",
    };
  }

  if (contacts.length === 1) {
    const startPt = candidate.cueTrajectory[0];
    const startNum = startPt
      ? first.rail === "top" || first.rail === "bottom"
        ? Number(((startPt.x / Math.max(tableWidth, 1)) * 8).toFixed(1))
        : Number(((startPt.y / Math.max(tableHeight, 1)) * 4).toFixed(1))
      : null;
    const targetNum =
      first.rail === "top" || first.rail === "bottom"
        ? Number(((candidate.ghostBallPosition.x / Math.max(tableWidth, 1)) * 8).toFixed(1))
        : Number(((candidate.ghostBallPosition.y / Math.max(tableHeight, 1)) * 4).toFixed(1));

    const midpointStr =
      startNum !== null
        ? `Bi A (nút ${startNum}) + Đích (nút ${targetNum}) ÷ 2 ≈ ngắm ${first.railVi} nút ${first.num.toFixed(1)}`
        : `Ngắm ${first.railVi} nút ${first.num.toFixed(1)}`;

    return {
      systemNameVi:
        Math.abs(spinH) >= 0.22
          ? "Hệ 1 băng Ép phê (English-Shifted Mirror)"
          : "Hệ 1 băng Ảnh gương (Mirror / Midpoint)",
      formulaLineVi: `${midpointStr}${spinNote}`,
      mentalRuleVi:
        Math.abs(spinH) >= 0.22
          ? "Dời điểm ngắm khỏi đường gương tự nhiên (tránh bi cản/lỗ giữa), dùng ép phê bù góc bật theo chiều xoáy."
          : "Khi khoảng cách A và B tới băng tương đương, điểm ngắm C1 nằm ngay trung điểm nút giữa A và B.",
    };
  }

  if (contacts.length === 2) {
    const second = classifyRailAndNumber(contacts[1]!, tableWidth, tableHeight);
    return {
      systemNameVi: "Hệ 2 băng (Plus / Two-Rail System)",
      formulaLineVi: `Ngắm C1: ${first.railVi} nút ${first.num.toFixed(1)} → Bật C2: ${second.railVi} nút ${second.num.toFixed(1)}${spinNote}`,
      mentalRuleVi:
        "Trong đường 2 băng (dài → ngắn hoặc ngắn → dài), tốc độ trung bình-khá giúp góc bật ở băng thứ 2 ổn định theo hệ nút.",
    };
  }

  // 3 or 4 rails -> Corner-5 scale (0..80 on long rails)
  const third = classifyRailAndNumber(contacts[2]!, tableWidth, tableHeight);
  const startPt = candidate.cueTrajectory[0];
  const start50 = startPt
    ? Math.round((1 - startPt.x / Math.max(tableWidth, 1)) * 50)
    : 40;
  const aim50 = Math.round(first.num * 6.25);
  const arrival50 = Math.max(0, start50 - aim50);

  return {
    systemNameVi: `Hệ ${contacts.length} băng (Corner-5 / Bộ số 50)`,
    formulaLineVi: `Ngắm C1: ${first.railVi} nút ${first.num.toFixed(1)} → C3: ${third.railVi} nút ${third.num.toFixed(1)} (Nhẩm: Xuất phát ~${start50} − Đích ~${arrival50} ≈ Ngắm ${aim50})${spinNote}`,
    mentalRuleVi:
      "Công thức Corner-5: Điểm ngắm = Điểm xuất phát − Điểm đến (trên băng thứ 3). Giữ cơ phẳng, lực dứt khoát và kiểm tra độ nảy băng bàn thực tế.",
  };
}
