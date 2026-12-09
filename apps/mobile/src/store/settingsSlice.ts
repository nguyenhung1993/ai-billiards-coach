import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { ENV_CONFIG } from "@/constants/env";
import { setApiBaseUrl } from "@/services/apiClient";
import type { TableSizeKey } from "@/types/domain";

export type SettingsState = {
  readonly defaultTableSize: TableSizeKey;
  readonly apiBaseUrl: string;
  readonly showCameraGuidance: boolean;
  readonly preferOfflineCalibrationFallback: boolean;
};

const initialState: SettingsState = {
  defaultTableSize: "9ft",
  apiBaseUrl: ENV_CONFIG.defaultApiBaseUrl,
  showCameraGuidance: true,
  preferOfflineCalibrationFallback: true,
};

const settingsSlice = createSlice({
  name: "settings",
  initialState,
  reducers: {
    setDefaultTableSize(state, action: PayloadAction<TableSizeKey>) {
      state.defaultTableSize = action.payload;
    },
    updateApiBaseUrl(state, action: PayloadAction<string>) {
      const cleaned = action.payload.trim().replace(/\/+$/, "");
      if (cleaned.length > 0) {
        state.apiBaseUrl = cleaned;
        setApiBaseUrl(cleaned);
      }
    },
    toggleCameraGuidance(state) {
      state.showCameraGuidance = !state.showCameraGuidance;
    },
    toggleOfflineCalibrationFallback(state) {
      state.preferOfflineCalibrationFallback = !state.preferOfflineCalibrationFallback;
    },
  },
});

export const {
  setDefaultTableSize,
  updateApiBaseUrl,
  toggleCameraGuidance,
  toggleOfflineCalibrationFallback,
} = settingsSlice.actions;

export const settingsReducer = settingsSlice.reducer;
