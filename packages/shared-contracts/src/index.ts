/**
 * Domain contracts shared between mobile app and backend API.
 * Coordinate conventions:
 * - Origin (0, 0) is the top-left corner of the calibrated playing surface.
 * - X increases left -> right; Y increases top -> bottom.
 * - Length unit: millimeters (mm).
 * - Time unit: seconds (s).
 * - Internal angles: radians (degrees only for UI/API presentation fields).
 */

export type Point2D = {
  readonly x: number;
  readonly y: number;
};

export type TableSizeKey = "7ft" | "8ft" | "9ft";

export type PocketType = "corner" | "side";

export type Pocket = {
  readonly id: string;
  readonly type: PocketType;
  readonly position: Point2D;
  readonly radius: number;
};

export type Matrix3x3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

export type Table = {
  readonly id: string;
  readonly type: "pool";
  readonly sizeKey: TableSizeKey;
  readonly width: number;
  readonly height: number;
  readonly unit: "mm";
  readonly ballRadius: number;
  readonly pockets: Pocket[];
  readonly calibrationMatrix?: number[][];
};

export type BallType = "cue" | "solid" | "stripe" | "eight";

export type Ball = {
  readonly id: string;
  readonly type: BallType;
  readonly label?: string;
  readonly position: Point2D;
  readonly radius: number;
  readonly confidence?: number;
  readonly manuallyAdjusted?: boolean;
};

export type PositionGoal = {
  readonly center: Point2D;
  readonly radius: number;
};

export type ShotConstraints = {
  readonly allowCushion: boolean;
  readonly allowSpin: boolean;
  readonly allowIndirectShots?: boolean;
  readonly maxIndirectRails?: number;
  readonly maxOptions: number;
};

export type ShotAnalysisRequest = {
  readonly table: Table;
  readonly balls: Ball[];
  readonly cueBallId: string;
  readonly targetBallId: string;
  readonly targetPocketId: string;
  readonly positionGoal?: PositionGoal;
  readonly constraints: ShotConstraints;
};

export type SpeedLevel = "low" | "medium" | "high";

export type CueContactPoint = {
  readonly horizontal: number;
  readonly vertical: number;
};

export type SpinVector = {
  readonly horizontal: number;
  readonly vertical: number;
};

export type DifficultyLabel = "Dễ" | "Trung bình" | "Khó";

export type ShotCandidate = {
  readonly id: string;
  readonly category?: "overall" | "position" | "safe";
  readonly aimAngle: number;
  readonly aimAngleDegrees?: number;
  readonly ghostBallPosition: Point2D;
  readonly cueContactPoint: CueContactPoint;
  readonly speedLevel: SpeedLevel;
  readonly spin: SpinVector;
  readonly cueTrajectory: Point2D[];
  readonly objectTrajectory: Point2D[];
  readonly landingPosition: Point2D;
  readonly pocketSuccessScore: number;
  readonly positionScore: number;
  readonly robustnessScore?: number;
  readonly overallScore: number;
  readonly difficultyLabel?: DifficultyLabel;
  readonly confidence: number;
  readonly explanation?: string;
  readonly warnings: string[];
};

export type CalibrationCornerKey =
  | "topLeft"
  | "topRight"
  | "bottomRight"
  | "bottomLeft";

export type CalibrationCorners = {
  readonly topLeft: Point2D;
  readonly topRight: Point2D;
  readonly bottomRight: Point2D;
  readonly bottomLeft: Point2D;
};

export type ImageQualityIssueCode =
  | "LOW_RESOLUTION"
  | "BLURRY"
  | "TOO_DARK"
  | "TOO_BRIGHT"
  | "POOR_ASPECT_RATIO"
  | "FILE_TOO_LARGE";

export type ImageQualitySeverity = "warning" | "error";

export type ImageQualityIssue = {
  readonly code: ImageQualityIssueCode;
  readonly severity: ImageQualitySeverity;
  readonly message: string;
  readonly suggestion: string;
};

export type ImageQualityMetrics = {
  readonly width: number;
  readonly height: number;
  readonly fileSizeBytes: number;
  readonly aspectRatio: number;
  readonly brightnessMean?: number;
  readonly sharpnessScore?: number;
};

export type ImageQualityReport = {
  readonly isAcceptable: boolean;
  readonly metrics: ImageQualityMetrics;
  readonly issues: ImageQualityIssue[];
};

export type TablePreset = {
  readonly sizeKey: TableSizeKey;
  readonly displayName: string;
  readonly description: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly ballRadiusMm: number;
  readonly cornerPocketRadiusMm: number;
  readonly sidePocketRadiusMm: number;
};

export const POOL_TABLE_PRESETS = {
  "7ft": {
    sizeKey: "7ft",
    displayName: "Bàn 7 feet",
    description: "Bàn nhỏ phổ biến tại quán café / bar (1981 × 991 mm)",
    widthMm: 1981,
    heightMm: 991,
    ballRadiusMm: 28.575,
    cornerPocketRadiusMm: 57,
    sidePocketRadiusMm: 62,
  },
  "8ft": {
    sizeKey: "8ft",
    displayName: "Bàn 8 feet",
    description: "Bàn tiêu chuẩn câu lạc bộ / gia đình (2235 × 1118 mm)",
    widthMm: 2235,
    heightMm: 1118,
    ballRadiusMm: 28.575,
    cornerPocketRadiusMm: 57,
    sidePocketRadiusMm: 62,
  },
  "9ft": {
    sizeKey: "9ft",
    displayName: "Bàn 9 feet",
    description: "Bàn thi đấu tiêu chuẩn quốc tế (2540 × 1270 mm)",
    widthMm: 2540,
    heightMm: 1270,
    ballRadiusMm: 28.575,
    cornerPocketRadiusMm: 57,
    sidePocketRadiusMm: 62,
  },
} as const satisfies Record<TableSizeKey, TablePreset>;

export function createStandardPoolPockets(preset: TablePreset): Pocket[] {
  const { widthMm, heightMm, cornerPocketRadiusMm, sidePocketRadiusMm } = preset;
  return [
    {
      id: "top-left",
      type: "corner",
      position: { x: 0, y: 0 },
      radius: cornerPocketRadiusMm,
    },
    {
      id: "top-middle",
      type: "side",
      position: { x: widthMm / 2, y: 0 },
      radius: sidePocketRadiusMm,
    },
    {
      id: "top-right",
      type: "corner",
      position: { x: widthMm, y: 0 },
      radius: cornerPocketRadiusMm,
    },
    {
      id: "bottom-left",
      type: "corner",
      position: { x: 0, y: heightMm },
      radius: cornerPocketRadiusMm,
    },
    {
      id: "bottom-middle",
      type: "side",
      position: { x: widthMm / 2, y: heightMm },
      radius: sidePocketRadiusMm,
    },
    {
      id: "bottom-right",
      type: "corner",
      position: { x: widthMm, y: heightMm },
      radius: cornerPocketRadiusMm,
    },
  ];
}

export function createPoolTable(
  sizeKey: TableSizeKey,
  id = `table-${sizeKey}`,
  calibrationMatrix?: number[][]
): Table {
  const preset = POOL_TABLE_PRESETS[sizeKey];
  return {
    id,
    type: "pool",
    sizeKey,
    width: preset.widthMm,
    height: preset.heightMm,
    unit: "mm",
    ballRadius: preset.ballRadiusMm,
    pockets: createStandardPoolPockets(preset),
    ...(calibrationMatrix ? { calibrationMatrix } : {}),
  };
}
