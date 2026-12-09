import { POCKET_LABELS_VI } from "@/features/table/tableGeometry";
import type { Ball, Point2D, PositionGoal, Table } from "@/types/domain";

export type NextBallPositionResult = {
  readonly nextBallId: string;
  readonly targetPocketForNextId: string;
  readonly targetPocketForNextLabel: string;
  readonly goal: PositionGoal;
  readonly headlineVi: string;
  readonly detailVi: string;
};

function ptSegDist(p: Point2D, a: Point2D, b: Point2D): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

/**
 * Computes the optimal cue-ball landing zone (Position Goal) after potting Target Ball B
 * so the player gets a clean ~12–20° natural cut into the chosen Next Ball C.
 */
export function computeIdealPositionForNextBall(params: {
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly cueBallId: string | null;
  readonly targetBallId: string | null;
  readonly nextBallId: string;
}): NextBallPositionResult | null {
  const { table, balls, cueBallId, targetBallId, nextBallId } = params;
  const nextBall = balls.find((b) => b.id === nextBallId);
  if (!nextBall) return null;

  // Remaining obstacle balls AFTER targetBall B is potted
  const remainingOthers = balls.filter(
    (b) => b.id !== cueBallId && b.id !== targetBallId && b.id !== nextBallId
  );

  const combR = table.ballRadius * 2;
  const margin = Math.max(115, table.ballRadius * 3.8);

  let bestScore = -1;
  let bestCandidate: {
    pocketId: string;
    center: Point2D;
    cutDeg: number;
    distToNext: number;
  } | null = null;

  for (const pocket of table.pockets) {
    const dx = pocket.position.x - nextBall.position.x;
    const dy = pocket.position.y - nextBall.position.y;
    const objDist = Math.hypot(dx, dy);
    if (objDist < 1) continue;

    // Ensure nextBall -> pocket path is clear of remaining balls
    const objBlocked = remainingOthers.some(
      (obs) => ptSegDist(obs.position, nextBall.position, pocket.position) < nextBall.radius + obs.radius + 4
    );
    if (objBlocked) continue;

    const ux = dx / objDist;
    const uy = dy / objDist;
    const ghostC: Point2D = {
      x: nextBall.position.x - ux * combR,
      y: nextBall.position.y - uy * combR,
    };

    // Sample natural ideal approach angles (0°, ±15°, ±24°) and comfortable cue distances (420..620 mm)
    const angleOffsetsDeg = [14, -14, 0, 22, -22];
    const standOffDists = [480, 600, 360];

    for (const deg of angleOffsetsDeg) {
      const rad = (deg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);
      // Backward vector away from pocket through ghostC
      const backX = -(ux * cosA - uy * sinA);
      const backY = -(ux * sinA + uy * cosA);

      for (const dist of standOffDists) {
        const cand: Point2D = {
          x: ghostC.x + backX * dist,
          y: ghostC.y + backY * dist,
        };
        if (
          cand.x < margin ||
          cand.x > table.width - margin ||
          cand.y < margin ||
          cand.y > table.height - margin
        ) {
          continue;
        }
        // Must not overlap remaining balls or be blocked on approach to ghostC
        const approachBlocked = remainingOthers.some(
          (obs) =>
            Math.hypot(obs.position.x - cand.x, obs.position.y - cand.y) < combR + 45 ||
            ptSegDist(obs.position, cand, ghostC) < combR + 5
        );
        if (approachBlocked) continue;

        // Score prefers short next-ball pot distance, ~14° slight natural angle, and comfortable 480mm cue distance
        const distScore = Math.exp(-objDist / 2400) * 50;
        const cutScore = (deg === 14 || deg === -14 ? 26 : deg === 0 ? 22 : 17);
        const standScore = dist === 480 ? 24 : dist === 600 ? 19 : 14;
        const total = distScore + cutScore + standScore;

        if (total > bestScore) {
          bestScore = total;
          bestCandidate = {
            pocketId: pocket.id,
            center: { x: Math.round(cand.x), y: Math.round(cand.y) },
            cutDeg: Math.abs(deg),
            distToNext: Math.round(dist),
          };
        }
      }
    }
  }

  if (!bestCandidate) {
    // Graceful fallback: place zone 400mm toward table center from nextBall
    const toCenterX = table.width * 0.5 - nextBall.position.x;
    const toCenterY = table.height * 0.5 - nextBall.position.y;
    const len = Math.max(Math.hypot(toCenterX, toCenterY), 1);
    const fallbackCenter: Point2D = {
      x: Math.round(Math.max(margin, Math.min(table.width - margin, nextBall.position.x + (toCenterX / len) * 380))),
      y: Math.round(Math.max(margin, Math.min(table.height - margin, nextBall.position.y + (toCenterY / len) * 380))),
    };
    const fallbackPocket = table.pockets[0]?.id ?? "top-right";
    return {
      nextBallId,
      targetPocketForNextId: fallbackPocket,
      targetPocketForNextLabel: POCKET_LABELS_VI[fallbackPocket] ?? fallbackPocket,
      goal: { center: fallbackCenter, radius: 170 },
      headlineVi: `Vùng điều bi chờ Bi ${nextBall.label ?? nextBall.id}`,
      detailVi: "Các lỗ cho bi kế tiếp đang hơi kín — đã đặt vùng dừng hướng giữa bàn để mở góc đánh tiếp.",
    };
  }

  const pocketLabel =
    POCKET_LABELS_VI[bestCandidate.pocketId] ?? bestCandidate.pocketId;

  return {
    nextBallId,
    targetPocketForNextId: bestCandidate.pocketId,
    targetPocketForNextLabel: pocketLabel,
    goal: { center: bestCandidate.center, radius: 165 },
    headlineVi: `Chuỗi 2 bi → Đón Bi ${nextBall.label ?? nextBall.id} vào ${pocketLabel}`,
    detailVi: `Đã đặt vòng xanh cách Bi ${nextBall.label ?? nextBall.id} khoảng ${bestCandidate.distToNext} mm (tạo góc cắt tự nhiên ~${bestCandidate.cutDeg}°).`,
  };
}
