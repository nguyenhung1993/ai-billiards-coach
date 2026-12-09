import {
  POOL_TABLE_PRESETS,
  createPoolTable,
  type CalibrationCorners,
  type CalibrationResultData,
  type Point2D,
  type TableSizeKey,
} from "@/types/domain";

const MIN_EDGE_LENGTH_PX = 20;
const MIN_AREA_RATIO = 0.015;
const HIGH_DISTORTION_THRESHOLD = 1.85;

export class LocalCalibrationError extends Error {
  public readonly code: string;

  constructor(message: string, code = "INVALID_CALIBRATION_CORNERS") {
    super(message);
    this.name = "LocalCalibrationError";
    this.code = code;
  }
}

export function cornersToArray(corners: CalibrationCorners): readonly [Point2D, Point2D, Point2D, Point2D] {
  return [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft];
}

export function arrayToCorners(
  points: readonly [Point2D, Point2D, Point2D, Point2D]
): CalibrationCorners {
  return {
    topLeft: points[0],
    topRight: points[1],
    bottomRight: points[2],
    bottomLeft: points[3],
  };
}

export function createDefaultCornersForImage(
  imageWidth: number,
  imageHeight: number
): CalibrationCorners {
  const padX = imageWidth * 0.12;
  const padY = imageHeight * 0.16;
  return {
    topLeft: { x: Math.round(padX), y: Math.round(padY) },
    topRight: { x: Math.round(imageWidth - padX), y: Math.round(padY) },
    bottomRight: { x: Math.round(imageWidth - padX * 0.7), y: Math.round(imageHeight - padY) },
    bottomLeft: { x: Math.round(padX * 0.7), y: Math.round(imageHeight - padY) },
  };
}

function distance(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function cross2D(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function polygonSignedArea(points: readonly Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    if (!curr || !next) continue;
    sum += curr.x * next.y - next.x * curr.y;
  }
  return 0.5 * sum;
}

export function orderCornersClockwise(
  points: readonly [Point2D, Point2D, Point2D, Point2D]
): CalibrationCorners {
  const cx = (points[0].x + points[1].x + points[2].x + points[3].x) / 4;
  const cy = (points[0].y + points[1].y + points[2].y + points[3].y) / 4;

  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  let startIdx = 0;
  let minSum = Number.POSITIVE_INFINITY;
  for (let i = 0; i < sorted.length; i += 1) {
    const pt = sorted[i];
    if (!pt) continue;
    const sum = pt.x + pt.y;
    if (sum < minSum) {
      minSum = sum;
      startIdx = i;
    }
  }

  const rotated: Point2D[] = [
    ...sorted.slice(startIdx),
    ...sorted.slice(0, startIdx),
  ];

  const [tl, tr, br, bl] = rotated;
  if (!tl || !tr || !br || !bl) {
    throw new LocalCalibrationError("Không đủ 4 điểm góc để sắp xếp.");
  }

  return { topLeft: tl, topRight: tr, bottomRight: br, bottomLeft: bl };
}

export function validateCalibrationCorners(
  corners: CalibrationCorners,
  imageWidth: number,
  imageHeight: number
): void {
  if (imageWidth <= 0 || imageHeight <= 0) {
    throw new LocalCalibrationError("Kích thước ảnh không hợp lệ.");
  }

  const pts = cornersToArray(corners);

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new LocalCalibrationError(`Tọa độ điểm góc thứ ${i + 1} không hợp lệ.`);
    }
    if (p.x < 0 || p.x > imageWidth || p.y < 0 || p.y > imageHeight) {
      throw new LocalCalibrationError(
        "Có điểm góc nằm ngoài khung ảnh. Vui lòng kéo cả 4 điểm vào bên trong ảnh."
      );
    }
  }

  for (let i = 0; i < 4; i += 1) {
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % 4]!;
    if (distance(p1, p2) < MIN_EDGE_LENGTH_PX) {
      throw new LocalCalibrationError(
        "Hai điểm góc quá gần hoặc trùng nhau. Vui lòng tách rõ 4 góc mặt bàn."
      );
    }
  }

  const crosses: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const o = pts[i]!;
    const a = pts[(i + 1) % 4]!;
    const b = pts[(i + 2) % 4]!;
    crosses.push(cross2D(o, a, b));
  }

  if (crosses.some((c) => Math.abs(c) < 1e-3)) {
    throw new LocalCalibrationError(
      "Có ít nhất 3 điểm góc thẳng hàng. Không thể tính biến đổi phối cảnh mặt bàn."
    );
  }

  const allPositive = crosses.every((c) => c > 0);
  const allNegative = crosses.every((c) => c < 0);

  if (!allPositive && !allNegative) {
    throw new LocalCalibrationError(
      "Bốn điểm góc bị cắt chéo hoặc tạo hình lõm. Hãy đặt theo thứ tự Trên-Trái → Trên-Phải → Dưới-Phải → Dưới-Trái."
    );
  }

  if (allNegative) {
    throw new LocalCalibrationError(
      "Thứ tự 4 điểm góc bị ngược chiều kim đồng hồ. Hãy đặt đúng thứ tự Trên-Trái → Trên-Phải → Dưới-Phải → Dưới-Trái."
    );
  }

  const quadArea = Math.abs(polygonSignedArea(pts));
  const imageArea = imageWidth * imageHeight;
  if (quadArea / imageArea < MIN_AREA_RATIO) {
    throw new LocalCalibrationError(
      "Vùng mặt bàn được chọn quá nhỏ so với khung ảnh. Hãy kéo rộng 4 góc bàn."
    );
  }
}

export function estimatePerspectiveDistortion(corners: CalibrationCorners): number {
  const top = distance(corners.topLeft, corners.topRight);
  const right = distance(corners.topRight, corners.bottomRight);
  const bottom = distance(corners.bottomRight, corners.bottomLeft);
  const left = distance(corners.bottomLeft, corners.topLeft);

  const horizRatio = Math.max(top, bottom) / Math.max(Math.min(top, bottom), 1e-6);
  const vertRatio = Math.max(left, right) / Math.max(Math.min(left, right), 1e-6);
  return Number(Math.max(horizRatio, vertRatio).toFixed(4));
}

/**
 * Solves an 8x8 linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem8x8(matrix: number[][], rhs: number[]): number[] {
  const n = 8;
  const aug = matrix.map((row, i) => [...row, rhs[i] ?? 0]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col]?.[col] ?? 0);
    for (let row = col + 1; row < n; row += 1) {
      const candidate = Math.abs(aug[row]?.[col] ?? 0);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = row;
      }
    }

    if (maxAbs < 1e-12) {
      throw new LocalCalibrationError("Ma trận biến đổi phối cảnh suy biến (không thể giải).");
    }

    if (pivotRow !== col) {
      const tmp = aug[col]!;
      aug[col] = aug[pivotRow]!;
      aug[pivotRow] = tmp;
    }

    const pivotVal = aug[col]![col]!;
    for (let j = col; j <= n; j += 1) {
      aug[col]![j] = aug[col]![j]! / pivotVal;
    }

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = aug[row]![col]!;
      if (Math.abs(factor) < 1e-15) continue;
      for (let j = col; j <= n; j += 1) {
        aug[row]![j] = aug[row]![j]! - factor * aug[col]![j]!;
      }
    }
  }

  return aug.map((row) => row[n]!);
}

function invertMatrix3x3(m: number[][]): number[][] {
  const a = m[0]![0]!;
  const b = m[0]![1]!;
  const c = m[0]![2]!;
  const d = m[1]![0]!;
  const e = m[1]![1]!;
  const f = m[1]![2]!;
  const g = m[2]![0]!;
  const h = m[2]![1]!;
  const i = m[2]![2]!;

  const det =
    a * (e * i - f * h) -
    b * (d * i - f * g) +
    c * (d * h - e * g);

  if (Math.abs(det) < 1e-12) {
    throw new LocalCalibrationError("Ma trận phối cảnh không khả nghịch.");
  }

  const invDet = 1 / det;
  return [
    [(e * i - f * h) * invDet, (c * h - b * i) * invDet, (b * f - c * e) * invDet],
    [(f * g - d * i) * invDet, (a * i - c * g) * invDet, (c * d - a * f) * invDet],
    [(d * h - e * g) * invDet, (b * g - a * h) * invDet, (a * e - b * d) * invDet],
  ];
}

export function projectPointWithHomography(
  point: Point2D,
  homography: readonly (readonly number[])[]
): Point2D {
  const r0 = homography[0];
  const r1 = homography[1];
  const r2 = homography[2];
  if (!r0 || !r1 || !r2) {
    throw new LocalCalibrationError("Ma trận Homography 3×3 không hợp lệ.");
  }
  const w = (r2[0] ?? 0) * point.x + (r2[1] ?? 0) * point.y + (r2[2] ?? 1);
  if (Math.abs(w) < 1e-12) {
    throw new LocalCalibrationError("Điểm chiếu nằm ở vô cực trong không gian phối cảnh.");
  }
  const x = ((r0[0] ?? 0) * point.x + (r0[1] ?? 0) * point.y + (r0[2] ?? 0)) / w;
  const y = ((r1[0] ?? 0) * point.x + (r1[1] ?? 0) * point.y + (r1[2] ?? 0)) / w;
  return { x, y };
}

/**
 * Pure TypeScript 2D Homography solver (4-point DLT with h33 = 1).
 * Works offline as a deterministic fallback when backend is unreachable.
 */
export function computeLocalTableCalibration(params: {
  readonly corners: CalibrationCorners;
  readonly sizeKey: TableSizeKey;
  readonly imageWidth: number;
  readonly imageHeight: number;
}): CalibrationResultData {
  const { corners, sizeKey, imageWidth, imageHeight } = params;
  validateCalibrationCorners(corners, imageWidth, imageHeight);

  const preset = POOL_TABLE_PRESETS[sizeKey];
  const srcPts = cornersToArray(corners);
  const dstPts: readonly Point2D[] = [
    { x: 0, y: 0 },
    { x: preset.widthMm, y: 0 },
    { x: preset.widthMm, y: preset.heightMm },
    { x: 0, y: preset.heightMm },
  ];

  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    const src = srcPts[i]!;
    const dst = dstPts[i]!;
    A.push([src.x, src.y, 1, 0, 0, 0, -dst.x * src.x, -dst.x * src.y]);
    b.push(dst.x);
    A.push([0, 0, 0, src.x, src.y, 1, -dst.y * src.x, -dst.y * src.y]);
    b.push(dst.y);
  }

  const h = solveLinearSystem8x8(A, b);
  const homographyMatrix: number[][] = [
    [h[0]!, h[1]!, h[2]!],
    [h[3]!, h[4]!, h[5]!],
    [h[6]!, h[7]!, 1],
  ];

  const inverseHomographyMatrix = invertMatrix3x3(homographyMatrix);

  let errorSum = 0;
  for (let i = 0; i < 4; i += 1) {
    const projected = projectPointWithHomography(srcPts[i]!, homographyMatrix);
    errorSum += distance(projected, dstPts[i]!);
  }
  const reprojectionErrorMm = Number((errorSum / 4).toFixed(6));

  const distortionScore = estimatePerspectiveDistortion(corners);
  const warnings: string[] = [];
  if (distortionScore > HIGH_DISTORTION_THRESHOLD) {
    warnings.push(
      "Góc chụp đang khá xiên (phối cảnh mạnh). Hãy kiểm tra kỹ vị trí bi ở phía xa bàn ở bước tiếp theo."
    );
  }

  const topEdge = distance(corners.topLeft, corners.topRight);
  const leftEdge = distance(corners.topLeft, corners.bottomLeft);
  if (topEdge * 1.15 < leftEdge && preset.widthMm > preset.heightMm) {
    warnings.push(
      "Cạnh trên đang ngắn hơn cạnh trái. Hãy kiểm tra lại thứ tự 4 góc Trên-Trái → Trên-Phải nếu bàn nằm dọc."
    );
  }

  const calibrationId = `cal_local_${Date.now()}`;
  const table = createPoolTable(sizeKey, `table_${calibrationId}`, homographyMatrix);

  return {
    calibrationId,
    source: "local-fallback",
    sizeKey,
    corners,
    table,
    homographyMatrix,
    inverseHomographyMatrix,
    reprojectionErrorMm,
    perspectiveDistortionScore: distortionScore,
    warnings,
    calibratedAtIso: new Date().toISOString(),
  };
}
