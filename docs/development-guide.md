# Hướng Dẫn Phát Triển — AI Billiards Coach

## 1. Môi trường phát triển đã kiểm tra (Phase 0)

| Công cụ | Phiên bản trên máy hiện tại | Ghi chú |
| :--- | :--- | :--- |
| **OS** | Windows | PowerShell 5.1 |
| **Node.js** | `v24.12.0` | Đạt yêu cầu (Expo SDK mới nhất) |
| **npm** | `11.6.2` | Dùng cho monorepo & Expo |
| **Python** | `3.14.3` (qua `py` launcher) | Tạo virtualenv trong `services/backend/.venv` |
| **Docker** | Chưa cài trên máy | Đã cung cấp sẵn `infrastructure/compose.yaml` và `Dockerfile`; phát triển cục bộ hỗ trợ SQLite fallback |

---

## 2. Cấu trúc thư mục

```text
ai-billiards-coach/
├── apps/mobile/               # React Native + Expo + TypeScript + Redux Toolkit
├── services/backend/          # FastAPI + OpenCV + Physics Engine + Pytest
├── packages/shared-contracts/ # Shared TypeScript types, Zod schemas, table presets
├── infrastructure/            # Docker Compose (PostgreSQL + Backend)
├── docs/                      # Tài liệu kiến trúc, vật lý, API, kiểm thử
├── .env.example
└── README.md
```

---

## 3. Cài đặt & Khởi chạy

### 3.1. Backend (Python + FastAPI)

```powershell
cd D:\Phoenix\ai-billiards-coach\services\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Truy cập Swagger UI tại: `http://localhost:8000/docs`

### 3.2. Mobile App (Expo + React Native)

```powershell
cd D:\Phoenix\ai-billiards-coach\apps\mobile
npm install
npx expo start
```

### 3.3. Cấu hình API URL cho từng môi trường Mobile

Sao chép `.env.example` sang `apps/mobile/.env` và chỉnh `EXPO_PUBLIC_API_URL`:

| Môi trường chạy | Giá trị `EXPO_PUBLIC_API_URL` |
| :--- | :--- |
| **iOS Simulator / Web** | `http://localhost:8000/api/v1` |
| **Android Emulator** | `http://10.0.2.2:8000/api/v1` |
| **Điện thoại thật (Expo Go / Dev Build)** | `http://<IP_LAN_CỦA_MÁY_TÍNH>:8000/api/v1` |
| **Docker Compose Network** | `http://backend:8000/api/v1` |

### 3.4. Chạy với Docker (khi máy đã cài Docker Desktop)

```powershell
cd D:\Phoenix\ai-billiards-coach
docker compose -f infrastructure/compose.yaml up --build
```

---

## 4. Lệnh kiểm thử

### Mobile (TypeScript + Jest)

```powershell
cd D:\Phoenix\ai-billiards-coach\apps\mobile
npm run typecheck
npm test
```

### Backend (Pytest)

```powershell
cd D:\Phoenix\ai-billiards-coach\services\backend
.\.venv\Scripts\pytest -v
```
