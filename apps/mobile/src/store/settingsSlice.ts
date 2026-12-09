import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { ENV_CONFIG } from "@/constants/env";
import {
  clampTablePhysicsProfile,
  TABLE_PHYSICS_PRESETS,
  type TablePhysicsPresetKey,
  type TablePhysicsProfile,
} from "@/constants/tableProfiles";
import { setApiBaseUrl } from "@/services/apiClient";
import type { TableSizeKey } from "@/types/domain";

export type SettingsState = {
  readonly defaultTableSize: TableSizeKey;
  readonly apiBaseUrl: string;
  readonly showCameraGuidance: boolean;
  readonly preferOfflineCalibrationFallback: boolean;
  readonly tablePhysicsProfile: TablePhysicsProfile;
};

const initialState: SettingsState = {
  defaultTableSize: "9ft",
  apiBaseUrl: ENV_CONFIG.defaultApiBaseUrl,
  showCameraGuidance: true,
  preferOfflineCalibrationFallback: true,
  tablePhysicsProfile: TABLE_PHYSICS_PRESETS.standard,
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
    selectTablePhysicsPreset(
      state,
      action: PayloadAction<Exclude<TablePhysicsPresetKey, "custom">>
    ) {
      state.tablePhysicsProfile = TABLE_PHYSICS_PRESETS[action.payload];
    },
    adjustTablePhysicsProfile(
      state,
      action: PayloadAction<{
        readonly rollingDecelerationMmS2?: number;
        readonly cushionRestitution?: number;
      }>
    ) {
      state.tablePhysicsProfile = clampTablePhysicsProfile(
        action.payload.rollingDecelerationMmS2 ?? state.tablePhysicsProfile.rollingDecelerationMmS2,
        action.payload.cushionRestitution ?? state.tablePhysicsProfile.cushionRestitution
      );
    },
  },
});

export const {
  setDefaultTableSize,
  updateApiBaseUrl,
  toggleCameraGuidance,
  toggleOfflineCalibrationFallback,
  selectTablePhysicsPreset,
  adjustTablePhysicsProfile,
} = settingsSlice.actions;

export const settingsReducer = settingsSlice.reducer;
