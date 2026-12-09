import { simulateShotLocal } from "@/features/physics/localSimulator";
import { POCKET_LABELS_VI } from "@/features/table/tableGeometry";
import type { Ball, Point2D, Table } from "@/types/domain";

export type PocketEvaluation = {
  readonly pocketId: string;
  readonly pocketLabel: string;
  readonly score: number; // 0..100
  readonly cutAngleDeg: number;
  readonly cleanDirectPot: boolean;
  readonly isBlocked: boolean;
  readonly summaryVi: string;
};

export type AutoBestPocketResult = {
  readonly bestPocketId: string | null;
  readonly recommendSafety: boolean;
  readonly headlineVi: string;
  readonly detailVi: string;
  readonly rankedPockets: readonly PocketEvaluation[];
};

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

function isSegmentBlocked(
  a: Point2D,
  b: Point2D,
  movingRadius: number,
  obstacles: readonly Ball[]
): boolean {
  for (const obs of obstacles) {
    if (pointToSegmentDist(obs.position, a, b) < movingRadius + obs.radius + 3.0) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluate all 6 Pool pockets locally (~8-12 ms total) to recommend the highest-percentage
 * direct pocket, or advise a Safety / A-băng escape when every pocket is blocked or extreme.
 */
export function evaluateBestPocketForShot(params: {
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly cueBallId: string | null;
  readonly targetBallId: string | null;
}): AutoBestPocketResult {
  const { table, balls, cueBallId, targetBallId } = params;
  const cueBall = balls.find((b) => b.id === cueBallId);
  const targetBall = balls.find((b) => b.id === targetBallId);

  if (!cueBall || !targetBall || cueBall.id === targetBall.id) {
    return {
      bestPocketId: null,
      recommendSafety: false,
      headlineVi: "Hãy chọn đủ Bi cái (A) và Bi mục tiêu (B)",
      detailVi: "Cần chọn cả 2 bi khác nhau để AI quét 6 lỗ trên bàn.",
      rankedPockets: [],
    };
  }

  const others = balls.filter((b) => b.id !== cueBall.id && b.id !== targetBall.id);
  const combR = cueBall.radius + targetBall.radius;
  const evals: PocketEvaluation[] = [];

  for (const pocket of table.pockets) {
    const label = POCKET_LABELS_VI[pocket.id] ?? pocket.id;
    const toPocketX = pocket.position.x - targetBall.position.x;
    const toPocketY = pocket.position.y - targetBall.position.y;
    const objDist = Math.hypot(toPocketX, toPocketY);
    if (objDist < 1) {
      continue;
    }
    const objDirX = toPocketX / objDist;
    const objDirY = toPocketY / objDist;

    const ghost: Point2D = {
      x: targetBall.position.x - objDirX * combR,
      y: targetBall.position.y - objDirY * combR,
    };

    const ghostInBounds =
      ghost.x >= cueBall.radius - 1 &&
      ghost.x <= table.width - cueBall.radius + 1 &&
      ghost.y >= cueBall.radius - 1 &&
      ghost.y <= table.height - cueBall.radius + 1;

    const toGhostX = ghost.x - cueBall.position.x;
    const toGhostY = ghost.y - cueBall.position.y;
    const cueDist = Math.hypot(toGhostX, toGhostY);
    const cueDirX = cueDist > 1e-6 ? toGhostX / cueDist : 1;
    const cueDirY = cueDist > 1e-6 ? toGhostY / cueDist : 0;

    const dot = Math.max(-1, Math.min(1, cueDirX * objDirX + cueDirY * objDirY));
    const cutAngleDeg = Number(((Math.acos(dot) * 180) / Math.PI).toFixed(1));

    const blockedCue = isSegmentBlocked(cueBall.position, ghost, cueBall.radius, others);
    const blockedObj = isSegmentBlocked(targetBall.position, pocket.position, targetBall.radius, others);
    const isBlocked = blockedCue || blockedObj;

    let cleanDirectPot = false;
    let score = 0;
    let summaryVi = "";

    if (!ghostInBounds) {
      score = 4;
      summaryVi = "Điểm ngắm nằm ngoài băng";
    } else if (cutAngleDeg >= 80) {
      score = 6;
      summaryVi = `Góc cắt quá ngược (${cutAngleDeg}°)`;
    } else if (isBlocked) {
      score = Math.max(10, Math.round(28 - cutAngleDeg * 0.2));
      summaryVi = blockedObj ? "Bi cản chắn đường vào lỗ" : "Bi cản chắn đường bi cái (cần A băng)";
    } else {
      // Verify clean direct pot via local 2D physics
      const aimRad = Math.atan2(toGhostY, toGhostX);
      const speed = Math.min(3400, Math.max(1700, 1250 + (cueDist + objDist) * 0.72));
      const sim = simulateShotLocal({
        table,
        balls,
        cueBallId: cueBall.id,
        targetBallId: targetBall.id,
        targetPocketId: pocket.id,
        aimAngleRad: aimRad,
        initialSpeedMmS: speed,
        spin: { horizontal: 0, vertical: 0 },
        maxDurationSeconds: 4.5,
      });
      cleanDirectPot =
        sim.targetPocketedInGoal &&
        !sim.cueScratched &&
        sim.firstBallHitByCue === targetBall.id &&
        sim.unintendedBallCollisions === 0;

      const angleScore = Math.max(0, Math.cos((cutAngleDeg * Math.PI) / 180)) * 62;
      const distScore = Math.exp(-(cueDist + objDist) / 3600) * 38;
      const rawScore = Math.round(Math.max(12, Math.min(99, angleScore + distScore)));

      if (cleanDirectPot) {
        score = rawScore;
        summaryVi =
          cutAngleDeg <= 22
            ? `Thuận tay • Cắt ${cutAngleDeg}° • Thông thoáng`
            : cutAngleDeg <= 48
              ? `Khả thi • Cắt ${cutAngleDeg}°`
              : `Cắt mỏng (${cutAngleDeg}°) • Cần ngắm chuẩn`;
      } else if (sim.cueScratched) {
        score = Math.max(15, Math.round(rawScore * 0.45));
        summaryVi = `Cắt ${cutAngleDeg}° nhưng dễ chết bi cái — cần thêm phê/lực`;
      } else {
        score = Math.max(18, Math.round(rawScore * 0.6));
        summaryVi = `Cắt ${cutAngleDeg}° • Hơi sát mép lỗ/bi cản`;
      }
    }

    evals.push({
      pocketId: pocket.id,
      pocketLabel: label,
      score,
      cutAngleDeg,
      cleanDirectPot,
      isBlocked,
      summaryVi,
    });
  }

  evals.sort((a, b) => b.score - a.score);
  const top = evals[0] ?? null;

  if (!top) {
    return {
      bestPocketId: null,
      recommendSafety: true,
      headlineVi: "Không tìm thấy lỗ khả thi",
      detailVi: "Hãy kiểm tra lại vị trí các bi trên bàn.",
      rankedPockets: [],
    };
  }

  const recommendSafety = !top.cleanDirectPot && top.score < 45;
  if (recommendSafety) {
    return {
      bestPocketId: top.pocketId,
      recommendSafety: true,
      headlineVi: "Nên A băng giải hình hoặc Chạy đạn (Safety)",
      detailVi: `Cả 6 lỗ đều bị chắn hoặc góc quá mỏng (khả dĩ nhất là ${top.pocketLabel}: ${top.summaryVi}). Bấm Phân tích để AI tự tìm đường A băng 1–4 băng hợp lệ.`,
      rankedPockets: evals,
    };
  }

  return {
    bestPocketId: top.pocketId,
    recommendSafety: false,
    headlineVi: `Lỗ tối ưu: ${top.pocketLabel} (${top.score}/100)`,
    detailVi: `${top.summaryVi}. Đã tự động chọn sẵn lỗ này cho bạn.`,
    rankedPockets: evals,
  };
}
