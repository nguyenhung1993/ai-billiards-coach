import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { AnalysisSessionSummary } from "@/types/domain";

const STORAGE_KEY = "@ai_billiards_coach/sessions_v1";
const MAX_SAVED_SESSIONS = 12;

export type HistoryState = {
  readonly sessions: AnalysisSessionSummary[];
  readonly loaded: boolean;
};

const initialState: HistoryState = {
  sessions: [],
  loaded: false,
};

export const loadSavedSessions = createAsyncThunk(
  "history/loadSavedSessions",
  async (): Promise<AnalysisSessionSummary[]> => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed as AnalysisSessionSummary[];
    } catch {
      return [];
    }
  }
);

export const persistSessions = async (sessions: readonly AnalysisSessionSummary[]): Promise<void> => {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Non-fatal storage error; in-memory Redux state remains intact.
  }
};

const historySlice = createSlice({
  name: "history",
  initialState,
  reducers: {
    upsertSession(state, action: PayloadAction<AnalysisSessionSummary>) {
      const incoming = action.payload;
      const existingIndex = state.sessions.findIndex((s) => s.id === incoming.id);
      if (existingIndex >= 0) {
        state.sessions[existingIndex] = incoming;
      } else {
        state.sessions.unshift(incoming);
      }
      if (state.sessions.length > MAX_SAVED_SESSIONS) {
        state.sessions = state.sessions.slice(0, MAX_SAVED_SESSIONS);
      }
      void persistSessions(state.sessions);
    },
    deleteSessionById(state, action: PayloadAction<string>) {
      state.sessions = state.sessions.filter((s) => s.id !== action.payload);
      void persistSessions(state.sessions);
    },
  },
  extraReducers: (builder) => {
    builder.addCase(loadSavedSessions.fulfilled, (state, action) => {
      state.sessions = action.payload.slice(0, MAX_SAVED_SESSIONS);
      state.loaded = true;
    });
  },
});

export const { upsertSession, deleteSessionById } = historySlice.actions;
export const historyReducer = historySlice.reducer;
