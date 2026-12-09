import { configureStore } from "@reduxjs/toolkit";
import { analysisReducer } from "@/store/analysisSlice";
import { historyReducer } from "@/store/historySlice";
import { sessionReducer } from "@/store/sessionSlice";
import { settingsReducer } from "@/store/settingsSlice";
import { tableEditorReducer } from "@/store/tableEditorSlice";

export function createAppStore() {
  return configureStore({
    reducer: {
      settings: settingsReducer,
      session: sessionReducer,
      history: historyReducer,
      tableEditor: tableEditorReducer,
      analysis: analysisReducer,
    },
    // Disable expensive deep-tree dev checks (took >100ms per drag action on Android emulator)
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }),
  });
}

export const store = createAppStore();

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
