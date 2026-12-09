import axios, { AxiosError, type AxiosInstance } from "axios";
import { ENV_CONFIG } from "@/constants/env";

export type ApiErrorInfo = {
  readonly statusCode?: number;
  readonly code: string;
  readonly message: string;
  readonly isNetworkError: boolean;
};

let currentBaseUrl: string = ENV_CONFIG.defaultApiBaseUrl;

export const apiClient: AxiosInstance = axios.create({
  baseURL: currentBaseUrl,
  timeout: ENV_CONFIG.requestTimeoutMs,
  headers: {
    Accept: "application/json",
  },
});

export function setApiBaseUrl(baseUrl: string): void {
  const normalized = baseUrl.trim().replace(/\/+$/, "");
  if (normalized.length > 0) {
    currentBaseUrl = normalized;
    apiClient.defaults.baseURL = normalized;
  }
}

export function getApiBaseUrl(): string {
  return currentBaseUrl;
}

type BackendDetailPayload = {
  readonly detail?:
    | string
    | {
        readonly code?: string;
        readonly message?: string;
      };
};

export function normalizeApiError(error: unknown): ApiErrorInfo {
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<BackendDetailPayload>;
    if (!axiosErr.response) {
      return {
        code: "NETWORK_UNAVAILABLE",
        message:
          "Không thể kết nối đến máy chủ phân tích. Hãy kiểm tra địa chỉ API trong mục Hồ sơ hoặc tiếp tục ở chế độ hiệu chuẩn thủ công ngoại tuyến.",
        isNetworkError: true,
      };
    }

    const status = axiosErr.response.status;
    const detail = axiosErr.response.data?.detail;
    if (typeof detail === "object" && detail !== null) {
      return {
        statusCode: status,
        code: detail.code ?? `HTTP_${status}`,
        message: detail.message ?? "Yêu cầu không hợp lệ.",
        isNetworkError: false,
      };
    }
    if (typeof detail === "string" && detail.length > 0) {
      return {
        statusCode: status,
        code: `HTTP_${status}`,
        message: detail,
        isNetworkError: false,
      };
    }

    return {
      statusCode: status,
      code: `HTTP_${status}`,
      message: `Máy chủ trả về lỗi (${status}). Vui lòng thử lại.`,
      isNetworkError: false,
    };
  }

  if (error instanceof Error) {
    return {
      code: "UNEXPECTED_ERROR",
      message: error.message,
      isNetworkError: false,
    };
  }

  return {
    code: "UNKNOWN_ERROR",
    message: "Đã xảy ra lỗi không xác định.",
    isNetworkError: false,
  };
}
