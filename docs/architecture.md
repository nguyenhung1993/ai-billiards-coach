# Kiến Trúc Hệ Thống — AI Billiards Coach

## 1. Tổng quan

**AI Billiards Coach** là ứng dụng di động phân tích thế bi Pool 6 lỗ từ ảnh chụp mặt bàn, giúp người chơi không chỉ đánh trúng bi mục tiêu (bi B) vào lỗ mà còn **điều bi cái (bi A) về vùng mong muốn (Position Play)** cho cơ tiếp theo.

Hệ thống được thiết kế theo mô hình **Monorepo** với ranh giới tách biệt rõ ràng giữa:

1. **Mobile App (`apps/mobile`)**: React Native + Expo + TypeScript Strict + Expo Router + Redux Toolkit + React Native Skia.
2. **Backend API (`services/backend`)**: Python 3.12+ + FastAPI + Pydantic v2 + SQLAlchemy 2 + Alembic.
3. **Computer Vision (`services/backend/app/vision`)**: OpenCV xử lý tiền kiểm tra chất lượng ảnh, biến đổi phối cảnh (Perspective Transform / Homography) và phát hiện bi (Hough Circles + phân đoạn màu).
4. **Physics Engine (`services/backend/app/physics`)**: Động cơ hình học và mô phỏng vật lý 2D độc lập hoàn toàn với FastAPI và LLM, bảo đảm tính tất định (deterministic) và kiểm thử được bằng số học.
5. **Shared Contracts (`packages/shared-contracts`)**: Hợp đồng kiểu dữ liệu miền (Domain Types) và hằng số kích thước bàn Pool tiêu chuẩn (7ft, 8ft, 9ft).

---

## 2. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart LR
    subgraph Mobile["Mobile App (Expo + React Native)"]
        UI["Screens (Expo Router)"]
        Store["Redux Toolkit Store"]
        Canvas["PoolTableCanvas (Skia)"]
        ApiClient["Typed Axios + Zod Service"]
        UI --> Store
        UI --> Canvas
        Store --> ApiClient
    end

    subgraph Backend["Backend Service (FastAPI)"]
        Routes["API Routes (/api/v1)"]
        Services["Application Services"]
        Vision["Vision Module (OpenCV)"]
        Physics["Physics Engine (Pure Python/NumPy)"]
        Coaching["Coaching Explainer (Vietnamese)"]
        Repo["Repositories (SQLAlchemy 2)"]

        Routes --> Services
        Services --> Vision
        Services --> Physics
        Services --> Coaching
        Services --> Repo
    end

    subgraph Storage["Persistence & Files"]
        DB["PostgreSQL / SQLite Dev"]
        FS["Local Storage / S3 Adapter"]
    end

    ApiClient -- "HTTPS / REST JSON + Multipart" --> Routes
    Repo --> DB
    Services --> FS
```

---

## 3. Hệ tọa độ & Quy ước đơn vị (Bắt buộc)

- **Gốc tọa độ `(0, 0)`**: Góc trên cùng bên trái của **mặt vải chơi đã hiệu chuẩn** (calibrated playing surface).
- **Trục `X`**: Tăng từ trái sang phải (`0 → table.width`).
- **Trục `Y`**: Tăng từ trên xuống dưới (`0 → table.height`).
- **Đơn vị chiều dài**: **Milimét (`mm`)**.
- **Đơn vị thời gian**: **Giây (`s`)**.
- **Góc**: Nội bộ tính bằng **radian**, chỉ đổi sang **độ (`deg`)** khi hiển thị UI hoặc trường trình bày API.

### Kích thước bàn Pool tiêu chuẩn (Playing Surface)

| Loại bàn | Chiều dài `width` (mm) | Chiều rộng `height` (mm) | Bán kính bi chuẩn `ballRadius` (mm) |
| :--- | :---: | :---: | :---: |
| **7-foot** (Bar box) | `1981` | `991` | `28.575` |
| **8-foot** (Home/Club) | `2235` | `1118` | `28.575` |
| **9-foot** (Tournament) | `2540` | `1270` | `28.575` |

### Vị trí 6 lỗ tiêu chuẩn

- `top-left`: `(0, 0)` — loại `corner`
- `top-middle`: `(width / 2, 0)` — loại `side`
- `top-right`: `(width, 0)` — loại `corner`
- `bottom-left`: `(0, height)` — loại `corner`
- `bottom-middle`: `(width / 2, height)` — loại `side`
- `bottom-right`: `(width, height)` — loại `corner`

---

## 4. Ranh giới giữa các module

- **Mobile UI Components**: Không gọi trực tiếp `axios`/`fetch`; mọi lệnh gọi API đi qua `src/services/` và state quản lý qua Redux Toolkit (`src/store/`).
- **Vision Module (`app/vision`)**: Không phụ thuộc vào SQLAlchemy hay FastAPI `Request`. Nhận mảng NumPy / ảnh đầu vào và trả về đối tượng thuần (dataclass / Pydantic).
- **Physics Engine (`app/physics`)**: Không phụ thuộc vào FastAPI, Database, hay OpenCV. Mọi hàm hình học và mô phỏng đều thuần khiết (pure functions) và tất định (deterministic).
- **Storage Interface (`app/services/storage.py`)**: Giao diện trừu tượng hóa (`ImageStorage`) cho phép đổi giữa lưu cục bộ (`LocalImageStorage`) và S3-compatible storage sau này mà không sửa logic nghiệp vụ.

---

## 5. Luồng dữ liệu MVP (End-to-End)

1. **Chụp ảnh (`capture`)**: Người dùng chụp ảnh toàn bộ bàn bi-a → kiểm tra nhanh độ phân giải, độ sáng, độ nét (blur) và tỷ lệ khung hình → upload lên `/api/v1/images` hoặc giữ bản cục bộ để hiệu chuẩn.
2. **Hiệu chuẩn (`calibration`)**: Người dùng chọn kích thước bàn (7ft / 8ft / 9ft) và kéo 4 điểm góc mặt bàn (`TL, TR, BR, BL`) → tính ma trận Homography (`3x3`) để chuyển đổi giữa tọa độ ảnh pixel và tọa độ mặt bàn `mm` → lưu kết quả vào Redux + Backend `/api/v1/tables/calibrate`.
3. **Nhận diện & Chỉnh sửa bi (`table-editor`)**: OpenCV phát hiện bi (Milestone 2) và người dùng luôn có quyền kéo/thêm/xóa/chọn bi thủ công trên `PoolTableCanvas`.
4. **Cấu hình cú đánh (`analysis`)**: Chọn bi cái A, bi mục tiêu B, lỗ đích, vùng dừng mong muốn (`positionGoal`).
5. **Phân tích vật lý (`physics` + `/api/v1/shots/analyze`)**: Tính ghost ball, mô phỏng va chạm + băng + xoáy đơn giản, đánh giá độ bền vững (robustness) và chấm điểm Position Play → trả về tối đa 3 phương án tốt nhất.
6. **Hiển thị kết quả & Lưu lịch sử (`result/[id]`, `history`)**: Trực quan hóa quỹ đạo, giải thích tiếng Việt dễ hiểu, lưu phiên phân tích vào CSDL.
