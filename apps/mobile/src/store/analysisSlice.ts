import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { ShotAnalysisResponseApi } from "@/services/shotAnalysisApi";
import type { ShotConstraints } from "@/types/domain";

export type AnalysisRunState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly stageText: string; readonly progressPercent: number }
  | { readonly status: "success"; readonly analysisId: string }
  | { readonly status: "cancelled" }
  | { readonly status: "error"; readonly errorMessage: string; readonly code?: string };

export type AnalysisState = {
  readonly runState: AnalysisRunState;
  readonly currentResult: ShotAnalysisResponseApi | null;
  readonly selectedCandidateIndex: number;
  readonly cachedResults: Record<string, ShotAnalysisResponseApi>;
  readonly constraints: ShotConstraints;
};

const initialState: AnalysisState = {
  runState: { status: "idle" },
  currentResult: null,
  selectedCandidateIndex: 0,
  cachedResults: {},
  constraints: {
    allowCushion: true,
    allowSpin: true,
    allowIndirectShots: true,
    maxIndirectRails: 4,
    maxOptions: 3,
  },
};

const analysisSlice = createSlice({
  name: "analysis",
  initialState,
  reducers: {
    setAnalysisProgress(
      state,
      action: PayloadAction<{ readonly stageText: string; readonly progressPercent: number }>
    ) {
      state.runState = {
        status: "loading",
        stageText: action.payload.stageText,
        progressPercent: action.payload.progressPercent,
      };
    },
    setAnalysisSuccess(state, action: PayloadAction<ShotAnalysisResponseApi>) {
      const result = action.payload;
      state.currentResult = result;
      state.selectedCandidateIndex = 0;
      state.cachedResults[result.analysisId] = result;
      state.runState = { status: "success", analysisId: result.analysisId };
    },
    setAnalysisError(
      state,
      action: PayloadAction<{ readonly message: string; readonly code?: string }>
    ) {
      state.runState = {
        status: "error",
        errorMessage: action.payload.message,
        ...(action.payload.code ? { code: action.payload.code } : {}),
      };
    },
    setAnalysisCancelled(state) {
      state.runState = { status: "cancelled" };
    },
    selectCandidateIndex(state, action: PayloadAction<number>) {
      const maxIdx = Math.max(0, (state.currentResult?.candidates.length ?? 1) - 1);
      state.selectedCandidateIndex = Math.max(0, Math.min(maxIdx, action.payload));
    },
    openCachedAnalysis(state, action: PayloadAction<ShotAnalysisResponseApi>) {
      state.currentResult = action.payload;
      state.cachedResults[action.payload.analysisId] = action.payload;
      state.selectedCandidateIndex = 0;
      state.runState = { status: "success", analysisId: action.payload.analysisId };
    },
    toggleAllowCushion(state) {
      state.constraints.allowCushion = !state.constraints.allowCushion;
    },
    toggleAllowSpin(state) {
      state.constraints.allowSpin = !state.constraints.allowSpin;
    },
    toggleAllowIndirectShots(state) {
      state.constraints.allowIndirectShots = !(state.constraints.allowIndirectShots ?? true);
    },
    resetAnalysisState(state) {
      state.runState = { status: "idle" };
      state.currentResult = null;
      state.selectedCandidateIndex = 0;
    },
  },
});

export const {
  setAnalysisProgress,
  setAnalysisSuccess,
  setAnalysisError,
  setAnalysisCancelled,
  selectCandidateIndex,
  openCachedAnalysis,
  toggleAllowCushion,
  toggleAllowSpin,
  toggleAllowIndirectShots,
  resetAnalysisState,
} = analysisSlice.actions;

export const analysisReducer = analysisSlice.reducer;
