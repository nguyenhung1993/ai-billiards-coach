import { createAppStore } from "@/store";
import { computeLocalTableCalibration } from "@/features/calibration/homography";
import { validateLocalTableImage } from "@/features/camera/imageValidation";
import {
  setCalibrationSuccess,
  setCapturedPhoto,
  setSelectedTableSize,
  startNewSession,
} from "@/store/sessionSlice";
import { setDefaultTableSize } from "@/store/settingsSlice";

describe("Redux Store (session + settings)", () => {
  it("manages complete Milestone 1 session flow cleanly", () => {
    const appStore = createAppStore();

    appStore.dispatch(setDefaultTableSize("8ft"));
    expect(appStore.getState().settings.defaultTableSize).toBe("8ft");

    appStore.dispatch(startNewSession({ tableSize: "8ft" }));
    expect(appStore.getState().session.sessionId).toBeTruthy();
    expect(appStore.getState().session.selectedTableSize).toBe("8ft");

    const quality = validateLocalTableImage({
      width: 1280,
      height: 720,
      fileSizeBytes: 500_000,
    });

    appStore.dispatch(
      setCapturedPhoto({
        photo: {
          uri: "file:///mock/table.jpg",
          width: 1280,
          height: 720,
          fileSizeBytes: 500_000,
          mimeType: "image/jpeg",
          capturedAtIso: "2026-12-08T00:00:00.000Z",
        },
        quality,
      })
    );

    expect(appStore.getState().session.capturedPhoto?.uri).toBe("file:///mock/table.jpg");
    expect(appStore.getState().session.qualityReport?.isAcceptable).toBe(true);

    appStore.dispatch(setSelectedTableSize("9ft"));
    const calibration = computeLocalTableCalibration({
      corners: {
        topLeft: { x: 100, y: 100 },
        topRight: { x: 1100, y: 100 },
        bottomRight: { x: 1100, y: 600 },
        bottomLeft: { x: 100, y: 600 },
      },
      sizeKey: "9ft",
      imageWidth: 1280,
      imageHeight: 720,
    });

    appStore.dispatch(setCalibrationSuccess(calibration));
    const state = appStore.getState().session;
    expect(state.calibrationResult?.table.width).toBe(2540);
    expect(state.calibrationState.status).toBe("success");
  });
});
