export {
  POOL_TABLE_PRESETS,
  createPoolTable,
  createStandardPoolPockets,
  type Ball,
  type BallType,
  type CalibrationCornerKey,
  type CalibrationCorners,
  type CueContactPoint,
  type DifficultyLabel,
  type ImageQualityIssue,
  type ImageQualityIssueCode,
  type ImageQualityMetrics,
  type ImageQualityReport,
  type ImageQualitySeverity,
  type Matrix3x3,
  type Pocket,
  type PocketType,
  type Point2D,
  type PositionGoal,
  type ShotAnalysisRequest,
  type ShotCandidate,
  type ShotConstraints,
  type SpeedLevel,
  type SpinVector,
  type Table,
  type TablePreset,
  type TableSizeKey,
} from "@shared/index";

import type {
  Ball,
  CalibrationCorners,
  ImageQualityReport,
  ShotCandidate,
  Table,
  TableSizeKey,
} from "@shared/index";

export type CapturedPhoto = {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly fileSizeBytes: number;
  readonly mimeType: string;
  readonly capturedAtIso: string;
  readonly backendImageId?: string;
  readonly backendImageUrl?: string;
};

export type CalibrationResultData = {
  readonly calibrationId: string;
  readonly source: "backend" | "local-fallback";
  readonly sizeKey: TableSizeKey;
  readonly corners: CalibrationCorners;
  readonly table: Table;
  readonly homographyMatrix: number[][];
  readonly inverseHomographyMatrix: number[][];
  readonly warpedImageUrl?: string;
  readonly reprojectionErrorMm: number;
  readonly perspectiveDistortionScore: number;
  readonly warnings: string[];
  readonly calibratedAtIso: string;
};

export type AsyncRequestState<T> =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly message?: string }
  | { readonly status: "success"; readonly data: T }
  | { readonly status: "error"; readonly errorMessage: string; readonly code?: string };

import type { ShotAnalysisResponseApi } from "@/services/shotAnalysisApi";

export type AnalysisSessionSummary = {
  readonly id: string;
  readonly backendSessionId?: string;
  readonly title?: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly tableSizeKey: TableSizeKey;
  readonly status: "draft" | "calibrated" | "analyzed";
  readonly photoUri?: string;
  readonly calibration?: CalibrationResultData;
  readonly table?: Table;
  readonly balls: Ball[];
  readonly cueBallId?: string | null;
  readonly targetBallId?: string | null;
  readonly targetPocketId?: string | null;
  readonly positionGoal?: { readonly center: { readonly x: number; readonly y: number }; readonly radius: number } | null;
  readonly candidates: ShotCandidate[];
  readonly latestAnalysisId?: string;
  readonly latestAnalysis?: ShotAnalysisResponseApi;
  readonly note?: string;
};

export type TutorialStep = {
  readonly stepNumber: number;
  readonly title: string;
  readonly description: string;
};

export type LocalValidationPayload = {
  readonly photo: CapturedPhoto;
  readonly quality: ImageQualityReport;
};
