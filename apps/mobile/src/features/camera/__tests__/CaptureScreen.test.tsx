import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { Provider } from "react-redux";
import CaptureScreen from "../../../../app/capture/index";
import { createAppStore } from "@/store";

const mockRequestPermission = jest.fn();
let mockPermissionState: { granted: boolean; canAskAgain: boolean } | null = {
  granted: false,
  canAskAgain: true,
};

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  }),
}));

jest.mock("expo-camera", () => ({
  CameraView: () => null,
  useCameraPermissions: () => [mockPermissionState, mockRequestPermission],
}));

jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: jest.fn(async (uri: string) => ({ uri, width: 1280, height: 720 })),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("react-native-safe-area-context", () => {
  const ReactActual = require("react");
  const { View } = require("react-native");
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(View, null, children),
  };
});

describe("CaptureScreen camera permissions", () => {
  beforeEach(() => {
    mockRequestPermission.mockReset();
  });

  it("shows Vietnamese permission prompt and calls requestPermission when denied (canAskAgain=true)", async () => {
    mockPermissionState = { granted: false, canAskAgain: true };
    const appStore = createAppStore();

    const { getByTestId, getByText } = await render(
      <Provider store={appStore}>
        <CaptureScreen />
      </Provider>
    );

    expect(getByText("Cần quyền truy cập máy ảnh")).toBeTruthy();
    await fireEvent.press(getByTestId("request-camera-permission-btn"));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
    expect(getByTestId("pick-gallery-permission-btn")).toBeTruthy();
  });

  it("shows settings guidance when camera permission is permanently denied", async () => {
    mockPermissionState = { granted: false, canAskAgain: false };
    const appStore = createAppStore();

    const { getByText } = await render(
      <Provider store={appStore}>
        <CaptureScreen />
      </Provider>
    );

    expect(getByText("Quyền máy ảnh đang bị tắt")).toBeTruthy();
    expect(getByText("Mở Cài đặt thiết bị")).toBeTruthy();
  });
});
