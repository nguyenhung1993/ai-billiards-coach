jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
  clear: jest.fn(async () => undefined),
}));

jest.mock("@shopify/react-native-skia", () => {
  const ReactActual = require("react");
  const { View } = require("react-native");
  const passthrough = ({ children }: { children?: React.ReactNode }) =>
    ReactActual.createElement(View, null, children);
  return {
    Canvas: passthrough,
    Circle: passthrough,
    Line: passthrough,
    Path: passthrough,
    Rect: passthrough,
    RoundedRect: passthrough,
    DashPathEffect: () => null,
    vec: (x: number, y: number) => ({ x, y }),
    Skia: {
      Path: {
        Make: () => ({
          moveTo: jest.fn(),
          lineTo: jest.fn(),
        }),
      },
    },
  };
});
