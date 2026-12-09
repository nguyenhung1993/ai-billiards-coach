import type { Ball, Point2D, Table } from "@/types/domain";

export type LocalSpinInput = {
  readonly horizontal: number; // [-1, +1]: -1 left English, +1 right English
  readonly vertical: number;   // [-1, +1]: -1 draw/backspin, +1 follow/topspin
};

export type LocalSimulationStatus =
  | "potted_goal"
  | "potted_other"
  | "clean_hit"
  | "foul_obstacle"
  | "foul_scratch"
  | "miss";

export type PlaybackBallFrame = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly pocketed: boolean;
};

export type PlaybackFrame = {
  readonly t: number;
  readonly balls: readonly PlaybackBallFrame[];
};

export type LocalSimulationOutcome = {
  readonly cueTrajectory: readonly Point2D[];
  readonly objectTrajectory: readonly Point2D[];
  readonly railContactPoints: readonly Point2D[];
  readonly landingPosition: Point2D;
  readonly cueCushionContacts: number;
  readonly objectCushionContacts: number;
  readonly targetPocketedInGoal: boolean;
  readonly targetPocketedPocketId: string | null;
  readonly cueScratched: boolean;
  readonly firstBallHitByCue: string | null;
  readonly firstObstacleHitId: string | null;
  readonly unintendedBallCollisions: number;
  readonly collisionWarningPoint: Point2D | null;
  readonly status: LocalSimulationStatus;
  readonly statusLabelVi: string;
  readonly durationSeconds: number;
  readonly frames?: readonly PlaybackFrame[];
};

const EPSILON = 1e-9;
const BALL_RESTITUTION = 0.93;
const CUSHION_RESTITUTION = 0.78;
const CUSHION_MAX_SPEED_RATIO = 0.98;
const ROLLING_DECELERATION = 420.0; // mm/s^2
const STOP_SPEED = 18.0; // mm/s
const ENGLISH_CUSHION_DEFLECTION = 0.34;
const SPIN_FOLLOW_STRENGTH = 0.52;
const SPIN_DECAY_PER_MM = 0.00028;
const SPIN_POST_IMPACT_DURATION = 0.35;

export const MIN_SANDBOX_SPEED_MM_S = 900;
export const MAX_SANDBOX_SPEED_MM_S = 5200;

export function clampSpinToSafeZone(horizontal: number, vertical: number): LocalSpinInput {
  const mag = Math.hypot(horizontal, vertical);
  if (mag <= 1.0) {
    return {
      horizontal: Number(horizontal.toFixed(2)),
      vertical: Number(vertical.toFixed(2)),
    };
  }
  return {
    horizontal: Number((horizontal / mag).toFixed(2)),
    vertical: Number((vertical / mag).toFixed(2)),
  };
}

export function spinToTipContact(spin: LocalSpinInput): { readonly horizontal: number; readonly vertical: number } {
  const clamped = clampSpinToSafeZone(spin.horizontal, spin.vertical);
  return {
    horizontal: Number((clamped.horizontal * 0.65).toFixed(3)),
    vertical: Number((clamped.vertical * 0.65).toFixed(3)),
  };
}

export function tipContactToSpin(tipH: number, tipV: number): LocalSpinInput {
  return clampSpinToSafeZone(tipH / 0.65, tipV / 0.65);
}

export function describeLocalSpinVi(spin: LocalSpinInput): string {
  const parts: string[] = [];
  if (spin.vertical <= -0.65) {
    parts.push("Kéo mạnh (trô sâu)");
  } else if (spin.vertical <= -0.2) {
    parts.push("Kéo nhẹ (backspin)");
  } else if (spin.vertical >= 0.65) {
    parts.push("Cu-lê mạnh (topspin)");
  } else if (spin.vertical >= 0.2) {
    parts.push("Cu-lê nhẹ (follow)");
  } else {
    parts.push("Đánh tâm (chết bi / stun)");
  }

  if (spin.horizontal <= -0.22) {
    parts.push("ép trái (Left English)");
  } else if (spin.horizontal >= 0.22) {
    parts.push("ép phải (Right English)");
  }

  return parts.join(" + ");
}

export function describeLocalSpeedVi(speedMmS: number): {
  readonly level: "low" | "medium" | "high";
  readonly label: string;
  readonly percent: number;
} {
  const ratio = Math.max(
    0,
    Math.min(1, (speedMmS - MIN_SANDBOX_SPEED_MM_S) / (MAX_SANDBOX_SPEED_MM_S - MIN_SANDBOX_SPEED_MM_S))
  );
  const percent = Math.round(15 + ratio * 85);
  if (speedMmS < 1900) {
    return { level: "low", label: `Nhẹ (${percent}%)`, percent };
  }
  if (speedMmS < 3300) {
    return { level: "medium", label: `Trung bình (${percent}%)`, percent };
  }
  return { level: "high", label: `Mạnh (${percent}%)`, percent };
}

/**
 * Real-time deterministic 2D Pool physics simulator running locally on-device (~2-5 ms per shot).
 * Mirrors the exact physics equations of backend `app/physics/simulation/simulator.py`:
 * - Analytical continuous Time-of-Impact (TOI) ball-ball collisions
 * - Passive cushion reflection (e = 0.78) with calibrated Running/Reverse English (0.34)
 * - Post-impact longitudinal Follow/Draw spin transfer
 * - Rolling friction deceleration & 6-pocket capture geometry
 */
export function simulateShotLocal(params: {
  readonly table: Table;
  readonly balls: readonly Ball[];
  readonly cueBallId: string;
  readonly targetBallId: string;
  readonly targetPocketId: string;
  readonly aimAngleRad: number;
  readonly initialSpeedMmS: number;
  readonly spin: LocalSpinInput;
  readonly dt?: number;
  readonly maxDurationSeconds?: number;
  readonly recordFrames?: boolean;
  readonly rollingDecelerationMmS2?: number;
  readonly cushionRestitution?: number;
}): LocalSimulationOutcome {
  const {
    table,
    balls,
    cueBallId,
    targetBallId,
    targetPocketId,
    aimAngleRad,
    initialSpeedMmS,
    recordFrames = false,
    rollingDecelerationMmS2 = ROLLING_DECELERATION,
    cushionRestitution = CUSHION_RESTITUTION,
  } = params;
  const dt = params.dt ?? 0.005; // 200 Hz + analytical continuous TOI -> ~1.5-2.5 ms per shot on mobile
  const maxDurationSeconds = params.maxDurationSeconds ?? 6.5;
  const clampedSpin = clampSpinToSafeZone(params.spin.horizontal, params.spin.vertical);
  const speed0 = Math.max(0, Math.min(6000, initialSpeedMmS));

  const nBalls = balls.length;
  const ids: string[] = new Array(nBalls);
  const px = new Float64Array(nBalls);
  const py = new Float64Array(nBalls);
  const vx = new Float64Array(nBalls);
  const vy = new Float64Array(nBalls);
  const rad = new Float64Array(nBalls);
  const hspin = new Float64Array(nBalls);
  const pocketed: boolean[] = new Array(nBalls).fill(false);

  let cueIdx = -1;
  let targetIdx = -1;
  for (let i = 0; i < nBalls; i += 1) {
    const b = balls[i]!;
    ids[i] = b.id;
    px[i] = b.position.x;
    py[i] = b.position.y;
    rad[i] = b.radius;
    if (b.id === cueBallId) {
      cueIdx = i;
      vx[i] = Math.cos(aimAngleRad) * speed0;
      vy[i] = Math.sin(aimAngleRad) * speed0;
      hspin[i] = clampedSpin.horizontal;
    } else if (b.id === targetBallId) {
      targetIdx = i;
    }
  }

  if (cueIdx < 0 || targetIdx < 0) {
    return {
      cueTrajectory: [],
      objectTrajectory: [],
      railContactPoints: [],
      landingPosition: { x: 0, y: 0 },
      cueCushionContacts: 0,
      objectCushionContacts: 0,
      targetPocketedInGoal: false,
      targetPocketedPocketId: null,
      cueScratched: false,
      firstBallHitByCue: null,
      firstObstacleHitId: null,
      unintendedBallCollisions: 0,
      collisionWarningPoint: null,
      status: "miss",
      statusLabelVi: "Thiếu bi cái hoặc bi mục tiêu.",
      durationSeconds: 0,
    };
  }

  const pockets = table.pockets.map((p) => ({
    id: p.id,
    x: p.position.x,
    y: p.position.y,
    r: p.radius,
    capSq: (p.radius * 0.92) ** 2,
    jawSq: (p.radius * 1.12) ** 2,
  }));

  const tableW = table.width;
  const tableH = table.height;
  const stopSpeedSq = STOP_SPEED * STOP_SPEED;
  const maxSafeDisp = Math.max(table.ballRadius * 0.38, 4.5);

  const cueTraj: Point2D[] = [{ x: px[cueIdx]!, y: py[cueIdx]! }];
  const objTraj: Point2D[] = [{ x: px[targetIdx]!, y: py[targetIdx]! }];
  let lastCueX = px[cueIdx]!;
  let lastCueY = py[cueIdx]!;
  let lastObjX = px[targetIdx]!;
  let lastObjY = py[targetIdx]!;

  const railContactPoints: Point2D[] = [];
  let cueCushions = 0;
  let objCushions = 0;
  let targetPocketedInGoal = false;
  let targetPocketedPocketId: string | null = null;
  let cueScratched = false;
  let cueHasHitBall = false;
  let firstBallHitByCue: string | null = null;
  let firstObstacleHitId: string | null = null;
  let unintendedCollisions = 0;
  let collisionWarningPoint: Point2D | null = null;
  let cueTravelBeforeImpact = 0;

  let spinActive = false;
  let spinRemainingS = 0;
  let spinAccelX = 0;
  let spinAccelY = 0;

  const activatePostImpactSpin = (cueVxBefore: number, cueVyBefore: number) => {
    const cueSpd = Math.hypot(cueVxBefore, cueVyBefore);
    if (cueSpd <= 1e-3 || Math.abs(clampedSpin.vertical) < 0.08) {
      spinActive = false;
      return;
    }
    const decay = Math.exp(-SPIN_DECAY_PER_MM * cueTravelBeforeImpact);
    const effectiveSpin = clampedSpin.vertical * decay;
    if (Math.abs(effectiveSpin) < 0.05) {
      spinActive = false;
      return;
    }
    const deltaSpeed = effectiveSpin * SPIN_FOLLOW_STRENGTH * cueSpd;
    const accelMag = deltaSpeed / SPIN_POST_IMPACT_DURATION;
    spinAccelX = (cueVxBefore / cueSpd) * accelMag;
    spinAccelY = (cueVyBefore / cueSpd) * accelMag;
    spinRemainingS = SPIN_POST_IMPACT_DURATION;
    spinActive = true;
  };

  const advanceSlice = (stepSlice: number) => {
    if (stepSlice <= 1e-12) return;
    const decelStep = rollingDecelerationMmS2 * stepSlice;
    for (let idx = 0; idx < nBalls; idx += 1) {
      if (pocketed[idx]) continue;
      if (idx === cueIdx && spinActive) {
        const appliedDt = Math.min(stepSlice, spinRemainingS);
        vx[idx] = vx[idx]! + spinAccelX * appliedDt;
        vy[idx] = vy[idx]! + spinAccelY * appliedDt;
        spinRemainingS -= appliedDt;
        if (spinRemainingS <= 1e-6) {
          spinActive = false;
        }
      }
      const vxi = vx[idx]!;
      const vyi = vy[idx]!;
      if (vxi === 0 && vyi === 0) continue;
      const dxs = vxi * stepSlice;
      const dys = vyi * stepSlice;
      px[idx] = px[idx]! + dxs;
      py[idx] = py[idx]! + dys;
      if (idx === cueIdx && !cueHasHitBall) {
        cueTravelBeforeImpact += Math.hypot(dxs, dys);
      }
      const spd = Math.hypot(vxi, vyi);
      if (spd <= decelStep + EPSILON) {
        vx[idx] = 0;
        vy[idx] = 0;
      } else {
        const sc = (spd - decelStep) / spd;
        vx[idx] = vxi * sc;
        vy[idx] = vyi * sc;
      }
    }
  };

  const maxSteps = Math.max(1, Math.ceil(maxDurationSeconds / dt));
  let elapsedS = 0;

  const playbackFrames: PlaybackFrame[] | undefined = recordFrames ? [] : undefined;
  const pushPlaybackFrame = (tVal: number) => {
    if (!playbackFrames) return;
    const snap: PlaybackBallFrame[] = new Array(nBalls);
    for (let i = 0; i < nBalls; i += 1) {
      snap[i] = {
        id: ids[i]!,
        x: Number(px[i]!.toFixed(1)),
        y: Number(py[i]!.toFixed(1)),
        pocketed: pocketed[i]!,
      };
    }
    playbackFrames.push({ t: Number(tVal.toFixed(3)), balls: snap });
  };
  if (recordFrames) {
    pushPlaybackFrame(0);
  }
  const frameStride = Math.max(1, Math.round(0.032 / dt)); // ~30 FPS lightweight keyframes

  // Collinear-aware trajectory recorder: preserves 100% of collision/cushion vertices
  // while keeping total Skia polyline points compact (~12-45 pts instead of 400-600 pts).
  const appendCompactPoint = (
    traj: Point2D[],
    x: number,
    y: number,
    forceVertex: boolean
  ): boolean => {
    const prev = traj[traj.length - 1]!;
    const dx = x - prev.x;
    const dy = y - prev.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < (forceVertex ? 0.25 : 400.0)) {
      return false;
    }
    const rx = Number(x.toFixed(1));
    const ry = Number(y.toFixed(1));
    if (!forceVertex && traj.length >= 2) {
      const p0 = traj[traj.length - 2]!;
      const ux = prev.x - p0.x;
      const uy = prev.y - p0.y;
      const uLen = Math.hypot(ux, uy);
      const vLen = Math.sqrt(distSq);
      if (uLen > 1e-3 && vLen > 1e-3) {
        // Cross product sine of turn angle: replace intermediate collinear point in place
        const sinTheta = Math.abs((ux * dy - uy * dx) / (uLen * vLen));
        if (sinTheta < 0.025) {
          traj[traj.length - 1] = { x: rx, y: ry };
          return true;
        }
      }
    }
    traj.push({ x: rx, y: ry });
    return true;
  };

  for (let step = 1; step <= maxSteps; step += 1) {
    let maxSpeedSq = 0;
    for (let i = 0; i < nBalls; i += 1) {
      if (!pocketed[i]) {
        const spSq = vx[i]! * vx[i]! + vy[i]! * vy[i]!;
        if (spSq > maxSpeedSq) maxSpeedSq = spSq;
      }
    }

    const maxDisp = Math.sqrt(maxSpeedSq) * dt;
    let subSteps = maxDisp > maxSafeDisp ? Math.ceil(maxDisp / maxSafeDisp) : 1;
    if (subSteps > 10) subSteps = 10;
    const subDt = dt / subSteps;

    let keyEvent = false;

    for (let s = 0; s < subSteps; s += 1) {
      // 1. Earliest continuous Time-of-Impact among pairs with >= 1 moving ball
      let earliestToi = subDt + 1.0;
      let earliestI = -1;
      let earliestJ = -1;

      for (let i = 0; i < nBalls; i += 1) {
        if (pocketed[i]) continue;
        const vxi = vx[i]!;
        const vyi = vy[i]!;
        const iMoving = vxi !== 0 || vyi !== 0;
        const pxi = px[i]!;
        const pyi = py[i]!;
        const ri = rad[i]!;
        for (let j = i + 1; j < nBalls; j += 1) {
          if (pocketed[j]) continue;
          const vxj = vx[j]!;
          const vyj = vy[j]!;
          if (!iMoving && vxj === 0 && vyj === 0) continue;
          const dpx = pxi - px[j]!;
          const dpy = pyi - py[j]!;
          const dvx = vxi - vxj;
          const dvy = vyi - vyj;
          const combR = ri + rad[j]!;
          const cVal = dpx * dpx + dpy * dpy - combR * combR;
          const bVal = 2.0 * (dpx * dvx + dpy * dvy);
          if (cVal <= 0.0) {
            if (bVal < 0.0) {
              earliestToi = 0.0;
              earliestI = i;
              earliestJ = j;
              break;
            }
            continue;
          }
          if (bVal >= 0.0) continue;
          const aVal = dvx * dvx + dvy * dvy;
          if (aVal <= EPSILON) continue;
          const disc = bVal * bVal - 4.0 * aVal * cVal;
          if (disc < 0.0) continue;
          const tHit = (-bVal - Math.sqrt(disc)) / (2.0 * aVal);
          if (tHit >= 0.0 && tHit <= subDt && tHit < earliestToi) {
            earliestToi = tHit;
            earliestI = i;
            earliestJ = j;
          }
        }
        if (earliestToi === 0.0) break;
      }

      if (earliestI >= 0) {
        advanceSlice(earliestToi);
        const pi = earliestI;
        const pj = earliestJ;
        const hasCuePair = pi === cueIdx || pj === cueIdx;
        const cueVxBefore = pi === cueIdx ? vx[pi]! : pj === cueIdx ? vx[pj]! : 0;
        const cueVyBefore = pi === cueIdx ? vy[pi]! : pj === cueIdx ? vy[pj]! : 0;

        const diffX = px[pi]! - px[pj]!;
        const diffY = py[pi]! - py[pj]!;
        const dist = Math.hypot(diffX, diffY);
        const minDist = rad[pi]! + rad[pj]! + 2e-3;
        if (dist < minDist - 1e-6) {
          let nx = 1.0;
          let ny = 0.0;
          let pen = minDist;
          if (dist >= EPSILON) {
            nx = diffX / dist;
            ny = diffY / dist;
            pen = minDist - dist;
          }
          const halfSep = 0.5 * pen + 1e-4;
          px[pi] = px[pi]! + nx * halfSep;
          py[pi] = py[pi]! + ny * halfSep;
          px[pj] = px[pj]! - nx * halfSep;
          py[pj] = py[pj]! - ny * halfSep;

          const rvx = vx[pi]! - vx[pj]!;
          const rvy = vy[pi]! - vy[pj]!;
          const normalSpeed = rvx * nx + rvy * ny;
          if (normalSpeed < 0.0) {
            const imp = -(1.0 + BALL_RESTITUTION) * normalSpeed * 0.5;
            vx[pi] = vx[pi]! + nx * imp;
            vy[pi] = vy[pi]! + ny * imp;
            vx[pj] = vx[pj]! - nx * imp;
            vy[pj] = vy[pj]! - ny * imp;
            keyEvent = true;

            const isCueTarget =
              (pi === cueIdx && pj === targetIdx) || (pj === cueIdx && pi === targetIdx);
            if (!isCueTarget) {
              unintendedCollisions += 1;
              if (!collisionWarningPoint) {
                const hitX = (px[pi]! + px[pj]!) * 0.5;
                const hitY = (py[pi]! + py[pj]!) * 0.5;
                collisionWarningPoint = { x: Number(hitX.toFixed(1)), y: Number(hitY.toFixed(1)) };
              }
              if (!firstObstacleHitId) {
                const obsIdx = pi !== cueIdx && pi !== targetIdx ? pi : pj;
                firstObstacleHitId = ids[obsIdx] ?? null;
              }
            }
            if (hasCuePair && !cueHasHitBall) {
              cueHasHitBall = true;
              const otherIdx = pi === cueIdx ? pj : pi;
              firstBallHitByCue = ids[otherIdx] ?? null;
              activatePostImpactSpin(cueVxBefore, cueVyBefore);
            }
          }
        }
        advanceSlice(subDt - earliestToi);
      } else {
        advanceSlice(subDt);
      }

      // 2. Pocket capture & passive cushion reflections (moving balls only)
      for (let idx = 0; idx < nBalls; idx += 1) {
        if (pocketed[idx]) continue;
        let vxi = vx[idx]!;
        let vyi = vy[idx]!;
        if (vxi === 0 && vyi === 0) continue;
        let xi = px[idx]!;
        let yi = py[idx]!;

        let captured = false;
        let inJaw = false;
        for (let pIdx = 0; pIdx < pockets.length; pIdx += 1) {
          const pk = pockets[pIdx]!;
          const ddx = xi - pk.x;
          const ddy = yi - pk.y;
          const dSq = ddx * ddx + ddy * ddy;
          if (dSq <= pk.capSq) {
            pocketed[idx] = true;
            px[idx] = pk.x;
            py[idx] = pk.y;
            vx[idx] = 0;
            vy[idx] = 0;
            keyEvent = true;
            if (idx === cueIdx) {
              cueScratched = true;
              spinActive = false;
              if (!collisionWarningPoint) {
                collisionWarningPoint = { x: pk.x, y: pk.y };
              }
            } else if (idx === targetIdx) {
              targetPocketedPocketId = pk.id;
              if (pk.id === targetPocketId) {
                targetPocketedInGoal = true;
              }
            }
            captured = true;
            break;
          }
          if (dSq <= pk.jawSq) {
            inJaw = true;
          }
        }
        if (captured || inJaw) continue;

        const rB = rad[idx]!;
        const minX = rB;
        const maxX = tableW - rB;
        const minY = rB;
        const maxY = tableH - rB;

        if (xi < minX || xi > maxX || yi < minY || yi > maxY) {
          const inSpd = Math.hypot(vxi, vyi);
          let spH = hspin[idx]!;
          let hitCush = false;

          if (xi < minX) {
            xi = minX;
            if (vxi < 0) {
              const ni = -vxi;
              vxi = ni * cushionRestitution;
              vyi = vyi * 0.96 - spH * ENGLISH_CUSHION_DEFLECTION * ni;
              spH *= 0.45;
              hitCush = true;
            }
          } else if (xi > maxX) {
            xi = maxX;
            if (vxi > 0) {
              const ni = vxi;
              vxi = -ni * cushionRestitution;
              vyi = vyi * 0.96 + spH * ENGLISH_CUSHION_DEFLECTION * ni;
              spH *= 0.45;
              hitCush = true;
            }
          }

          if (yi < minY) {
            yi = minY;
            if (vyi < 0) {
              const ni = -vyi;
              vyi = ni * cushionRestitution;
              vxi = vxi * 0.96 + spH * ENGLISH_CUSHION_DEFLECTION * ni;
              spH *= 0.45;
              hitCush = true;
            }
          } else if (yi > maxY) {
            yi = maxY;
            if (vyi > 0) {
              const ni = vyi;
              vyi = -ni * cushionRestitution;
              vxi = vxi * 0.96 - spH * ENGLISH_CUSHION_DEFLECTION * ni;
              spH *= 0.45;
              hitCush = true;
            }
          }

          px[idx] = xi;
          py[idx] = yi;
          if (hitCush) {
            const outSpd = Math.hypot(vxi, vyi);
            const maxAllowed = inSpd * CUSHION_MAX_SPEED_RATIO;
            if (outSpd > maxAllowed && outSpd > EPSILON) {
              const scE = maxAllowed / outSpd;
              vxi *= scE;
              vyi *= scE;
            }
            vx[idx] = vxi;
            vy[idx] = vyi;
            hspin[idx] = spH;
            keyEvent = true;
            if (idx === cueIdx) {
              cueCushions += 1;
              if (!cueHasHitBall && railContactPoints.length < 5) {
                railContactPoints.push({ x: Number(xi.toFixed(1)), y: Number(yi.toFixed(1)) });
              }
              spinActive = false;
            } else if (idx === targetIdx) {
              objCushions += 1;
            }
          }
        }
      }
    }

    elapsedS = step * dt;

    if (keyEvent || spinActive || step % 8 === 0) {
      const cx = px[cueIdx]!;
      const cy = py[cueIdx]!;
      if (appendCompactPoint(cueTraj, cx, cy, keyEvent)) {
        lastCueX = cx;
        lastCueY = cy;
      }
      const ox = px[targetIdx]!;
      const oy = py[targetIdx]!;
      if (appendCompactPoint(objTraj, ox, oy, keyEvent)) {
        lastObjX = ox;
        lastObjY = oy;
      }
    }

    if (recordFrames && (keyEvent || step % frameStride === 0)) {
      pushPlaybackFrame(elapsedS);
    }

    if (!spinActive) {
      let settled = true;
      for (let i = 0; i < nBalls; i += 1) {
        if (!pocketed[i] && vx[i]! * vx[i]! + vy[i]! * vy[i]! > stopSpeedSq) {
          settled = false;
          break;
        }
      }
      if (settled) break;
    }
  }

  const fcx = px[cueIdx]!;
  const fcy = py[cueIdx]!;
  if (Math.hypot(fcx - lastCueX, fcy - lastCueY) > 0.2) {
    cueTraj.push({ x: Number(fcx.toFixed(1)), y: Number(fcy.toFixed(1)) });
  }
  const fox = px[targetIdx]!;
  const foy = py[targetIdx]!;
  if (Math.hypot(fox - lastObjX, foy - lastObjY) > 0.2) {
    objTraj.push({ x: Number(fox.toFixed(1)), y: Number(foy.toFixed(1)) });
  }
  if (recordFrames) {
    pushPlaybackFrame(elapsedS);
  }

  // Classify outcome cleanly in Vietnamese
  let status: LocalSimulationStatus = "miss";
  let statusLabelVi = "Chưa chạm bi B — thử xoay hướng hoặc chỉnh phê";

  if (cueScratched) {
    status = "foul_scratch";
    statusLabelVi = "Phạm lỗi: Bi cái rớt xuống lỗ!";
  } else if (firstBallHitByCue !== null && firstBallHitByCue !== targetBallId) {
    status = "foul_obstacle";
    const obsBall = balls.find((b) => b.id === firstBallHitByCue);
    const obsName = obsBall?.label ? `bi số ${obsBall.label}` : "bi cản";
    statusLabelVi = `Phạm lỗi: Chạm ${obsName} trước khi chạm bi B`;
  } else if (unintendedCollisions > 0) {
    status = "foul_obstacle";
    statusLabelVi = "Cảnh báo: Đường bi va chạm thêm bi khác trên bàn";
  } else if (targetPocketedInGoal) {
    status = "potted_goal";
    statusLabelVi = "Đưa bi B vào đúng lỗ đích (0 va chạm bi cản)!";
  } else if (targetPocketedPocketId) {
    status = "potted_other";
    statusLabelVi = "Đưa bi B vào lỗ khác (sạch, không phạm lỗi)";
  } else if (firstBallHitByCue === targetBallId) {
    status = "clean_hit";
    statusLabelVi = "Chạm hợp lệ bi B đầu tiên (Giải hình sạch)";
  }

  return {
    cueTrajectory: cueTraj,
    objectTrajectory: objTraj,
    railContactPoints,
    landingPosition: { x: Number(fcx.toFixed(1)), y: Number(fcy.toFixed(1)) },
    cueCushionContacts: cueCushions,
    objectCushionContacts: objCushions,
    targetPocketedInGoal,
    targetPocketedPocketId,
    cueScratched,
    firstBallHitByCue,
    firstObstacleHitId,
    unintendedBallCollisions: unintendedCollisions,
    collisionWarningPoint,
    status,
    statusLabelVi,
    durationSeconds: Number(elapsedS.toFixed(3)),
    ...(playbackFrames ? { frames: playbackFrames } : {}),
  };
}

/**
 * Sample interpolated ball positions at playback time `timeS` from recorded keyframes.
 * Returns only active (non-pocketed) balls so potted balls smoothly disappear into pockets.
 */
export function sampleBallsAtPlaybackTime(
  baseBalls: readonly Ball[],
  frames: readonly PlaybackFrame[],
  timeS: number
): Ball[] {
  if (frames.length === 0) return [...baseBalls];
  if (timeS <= frames[0]!.t) {
    return [...baseBalls];
  }
  const last = frames[frames.length - 1]!;
  if (timeS >= last.t) {
    const map = new Map(last.balls.map((b) => [b.id, b]));
    return baseBalls
      .map((ball) => {
        const snap = map.get(ball.id);
        if (!snap) return ball;
        if (snap.pocketed) return null;
        return { ...ball, position: { x: snap.x, y: snap.y } };
      })
      .filter((b): b is Ball => b !== null);
  }

  // Binary search for surrounding keyframes
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid]!.t <= timeS) lo = mid;
    else hi = mid;
  }
  const f0 = frames[lo]!;
  const f1 = frames[hi]!;
  const span = Math.max(f1.t - f0.t, 1e-6);
  const alpha = Math.max(0, Math.min(1, (timeS - f0.t) / span));

  const map0 = new Map(f0.balls.map((b) => [b.id, b]));
  const map1 = new Map(f1.balls.map((b) => [b.id, b]));

  return baseBalls
    .map((ball) => {
      const b0 = map0.get(ball.id);
      const b1 = map1.get(ball.id);
      if (!b0 || !b1) return ball;
      if (b0.pocketed || (b1.pocketed && alpha > 0.7)) return null;
      return {
        ...ball,
        position: {
          x: b0.x + (b1.x - b0.x) * alpha,
          y: b0.y + (b1.y - b0.y) * alpha,
        },
      };
    })
    .filter((b): b is Ball => b !== null);
}
