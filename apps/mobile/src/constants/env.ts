import { Platform } from "react-native";

export type RuntimeEnvironment = "development" | "staging" | "production";

const DEFAULT_ANDROID_EMULATOR_API = "http://10.0.2.2:8000/api/v1";
const DEFAULT_LOCALHOST_API = "http://localhost:8000/api/v1";

export function resolveDefaultApiBaseUrl(): string {
  const envUrl = process.env["EXPO_PUBLIC_API_URL"];
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, "");
  }
  if (Platform.OS === "android") {
    return DEFAULT_ANDROID_EMULATOR_API;
  }
  return DEFAULT_LOCALHOST_API;
}

export const ENV_CONFIG = {
  appEnv: (process.env["EXPO_PUBLIC_APP_ENV"] ?? "development") as RuntimeEnvironment,
  defaultApiBaseUrl: resolveDefaultApiBaseUrl(),
  requestTimeoutMs: 45_000,
  maxImageSizeMb: 15,
} as const;
