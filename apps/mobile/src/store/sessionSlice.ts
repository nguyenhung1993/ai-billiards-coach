import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type {
  AsyncRequestState,
  CalibrationCorners,
  CalibrationResultData,
  CapturedPhoto,
  ImageQualityReport,
  TableSizeKey,
} from "@/types/domain";

export type SessionState = {
  readonly sessionId: string | null;
  readonly selectedTableSize: TableSizeKey;
  readonly capturedPhoto: CapturedPhoto | null;
  readonly qualityReport: ImageQualityReport | null;
  readonly uploadState: AsyncRequestState<{ readonly imageId: string; readonly imageUrl: string }>;
  readonly calibrationCorners: CalibrationCorners | null;
  readonly calibrationResult: CalibrationResultData | null;
  readonly calibrationState: AsyncRequestState<CalibrationResultData>;
};

const initialState: SessionState = {
  sessionId: null,
  selectedTableSize: "9ft",
  capturedPhoto: null,
  qualityReport: null,
  uploadState: { status: "idle" },
  calibrationCorners: null,
  calibrationResult: null,
  calibrationState: { status: "idle" },
};

const sessionSlice = createSlice({
  name: "session",
  initialState,
  reducers: {
    startNewSession(state, action: PayloadAction<{ readonly tableSize: TableSizeKey }>) {
      state.sessionId = `sess_${Date.now()}`;
      state.selectedTableSize = action.payload.tableSize;
      state.capturedPhoto = null;
      state.qualityReport = null;
      state.uploadState = { status: "idle" };
      state.calibrationCorners = null;
      state.calibrationResult = null;
      state.calibrationState = { status: "idle" };
    },
    setCapturedPhoto(
      state,
      action: PayloadAction<{
        readonly photo: CapturedPhoto;
        readonly quality: ImageQualityReport;
      }>
    ) {
      if (!state.sessionId) {
        state.sessionId = `sess_${Date.now()}`;
      }
      state.capturedPhoto = action.payload.photo;
      state.qualityReport = action.payload.quality;
      state.uploadState = { status: "idle" };
      state.calibrationCorners = null;
      state.calibrationResult = null;
      state.calibrationState = { status: "idle" };
    },
    clearCapturedPhoto(state) {
      state.capturedPhoto = null;
      state.qualityReport = null;
      state.uploadState = { status: "idle" };
    },
    setUploadLoading(state, action: PayloadAction<string | undefined>) {
      state.uploadState = {
        status: "loading",
        ...(action.payload ? { message: action.payload } : {}),
      };
    },
    setUploadSuccess(
      state,
      action: PayloadAction<{
        readonly imageId: string;
        readonly imageUrl: string;
        readonly quality: ImageQualityReport;
      }>
    ) {
      state.uploadState = {
        status: "success",
        data: { imageId: action.payload.imageId, imageUrl: action.payload.imageUrl },
      };
      state.qualityReport = action.payload.quality;
      if (state.capturedPhoto) {
        state.capturedPhoto = {
          ...state.capturedPhoto,
          backendImageId: action.payload.imageId,
          backendImageUrl: action.payload.imageUrl,
        };
      }
    },
    setUploadError(state, action: PayloadAction<{ readonly message: string; readonly code?: string }>) {
      state.uploadState = {
        status: "error",
        errorMessage: action.payload.message,
        ...(action.payload.code ? { code: action.payload.code } : {}),
      };
    },
    setSelectedTableSize(state, action: PayloadAction<TableSizeKey>) {
      state.selectedTableSize = action.payload;
    },
    setCalibrationCorners(state, action: PayloadAction<CalibrationCorners>) {
      state.calibrationCorners = action.payload;
    },
    setCalibrationLoading(state, action: PayloadAction<string | undefined>) {
      state.calibrationState = {
        status: "loading",
        ...(action.payload ? { message: action.payload } : {}),
      };
    },
    setCalibrationSuccess(state, action: PayloadAction<CalibrationResultData>) {
      state.calibrationResult = action.payload;
      state.calibrationCorners = action.payload.corners;
      state.selectedTableSize = action.payload.sizeKey;
      state.calibrationState = { status: "success", data: action.payload };
    },
    setCalibrationError(
      state,
      action: PayloadAction<{ readonly message: string; readonly code?: string }>
    ) {
      state.calibrationState = {
        status: "error",
        errorMessage: action.payload.message,
        ...(action.payload.code ? { code: action.payload.code } : {}),
      };
    },
    hydrateSessionFromHistory(
      state,
      action: PayloadAction<{
        readonly sessionId: string;
        readonly tableSize: TableSizeKey;
        readonly photoUri?: string;
        readonly calibration?: CalibrationResultData;
      }>
    ) {
      state.sessionId = action.payload.sessionId;
      state.selectedTableSize = action.payload.tableSize;
      state.calibrationResult = action.payload.calibration ?? null;
      state.calibrationCorners = action.payload.calibration?.corners ?? null;
      state.calibrationState = action.payload.calibration
        ? { status: "success", data: action.payload.calibration }
        : { status: "idle" };
      if (action.payload.photoUri) {
        state.capturedPhoto = {
          uri: action.payload.photoUri,
          width: 1280,
          height: 720,
          fileSizeBytes: 0,
          mimeType: "image/jpeg",
          capturedAtIso: new Date().toISOString(),
        };
      }
    },
    resetSession() {
      return initialState;
    },
  },
});

export const {
  startNewSession,
  setCapturedPhoto,
  clearCapturedPhoto,
  setUploadLoading,
  setUploadSuccess,
  setUploadError,
  setSelectedTableSize,
  setCalibrationCorners,
  setCalibrationLoading,
  setCalibrationSuccess,
  setCalibrationError,
  hydrateSessionFromHistory,
  resetSession,
} = sessionSlice.actions;

export const sessionReducer = sessionSlice.reducer;
