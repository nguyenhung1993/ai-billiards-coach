# AI Billiards Coach — MVP

Ứng dụng di động hỗ trợ người chơi bi-a **Pool 6 lỗ** phân tích thế bi từ ảnh chụp mặt bàn (hoặc thiết lập bàn 2D thủ công), tính toán điểm tiếp xúc **Ghost Ball**, mô phỏng quỹ đạo bi cái – bi mục tiêu bằng **Physics Engine 2D tất định độc lập**, và gợi ý tối đa **3 phương án đánh ưu tiên điều bi (Position Play)**.

---

## Tính năng đã hoàn thiện (PHASE 0 → PHASE 10)

1. **Chụp ảnh & kiểm tra chất lượng**: Khung căn bàn 6 lỗ, bật/tắt/auto Flash, chọn ảnh thư viện, xử lý quyền Camera tiếng Việt, tự resize ảnh lớn và kiểm tra độ phân giải, độ sáng, độ nét (Laplacian OpenCV).
2. **Hiệu chuẩn 4 góc bàn (Calibration)**: Kéo thả 4 điểm góc, hỗ trợ bàn Pool tiêu chuẩn `7ft`, `8ft`, `9ft`, tính Homography `3×3` hai chiều (pixel ↔ `mm`), tạo ảnh top-down warped trên Backend và có dự phòng hiệu chuẩn cục bộ thuần TypeScript khi ngoại tuyến.
3. **Nhận diện bi OpenCV & Chỉnh sửa thủ công**: Phát hiện bi bằng phân đoạn mặt vải HSV + Contour + Hough Circle Transform, lọc trùng lặp, loại trừ 6 lỗ, gắn cờ độ tin cậy thấp; kết hợp `PoolTableCanvas` (**React Native Skia**) cho phép kéo thả trong biên bàn, thêm/xóa/đổi loại bi, **Undo/Redo**, zoom & pan.
4. **Cấu hình cú đánh & Vùng điều bi (Position Play)**: Chọn Bi cái (A), Bi mục tiêu (B), Lỗ đích (6 lỗ), và vùng dừng bi cái mong muốn (4 preset: *Gần bi tiếp theo*, *Giữa bàn*, *Vùng góc thuận*, *Tùy chỉnh* + chỉnh bán kính & chạm trực tiếp lên bàn).
5. **Physics Engine 2D độc lập**: Hình học vector, Ghost Ball, phát hiện bi chắn, va chạm đàn hồi có hệ số phục hồi bảo toàn động lượng, băng thụ động, ma sát lăn, xoáy giản lược (kéo bi / chết bi / cu-lê / ép ngang), chấm điểm Position Play cấu hình trọng số và đánh giá độ bền vững (**Robustness**).
6. **Giao diện kết quả & Hướng dẫn tiếng Việt**: Trực quan hóa quỹ đạo trên Skia (`Trắng`: bi cái, `Cam`: bi mục tiêu, `Xanh lá`: vùng điều bi, `Xanh dương`: phương án thay thế, `Đỏ`: cảnh báo), sơ đồ điểm chạm đầu cơ (`CueTipDiagram`), 3 thẻ phương án (*Tối ưu tổng thể*, *Điều bi đẹp nhất*, *An toàn & ổn định nhất*) với nhãn độ khó trung thực (`Dễ` / `Trung bình` / `Khó`).
7. **Lịch sử & Lưu trữ bền vững**: Lưu phiên & kết quả vào PostgreSQL/SQLite (SQLAlchemy 2 + Alembic) và `AsyncStorage` trên thiết bị, cho phép mở lại kết quả hoặc xóa phiên đồng bộ.

---

## Yêu cầu môi trường

- **Node.js** `20+` (đã kiểm thử trên `v24.12.0`) & **npm** `10+`
- **Python** `3.12+` (đã kiểm thử trên `3.14.3`)
- **Docker** (tùy chọn, dùng cho PostgreSQL + Backend trong `infrastructure/compose.yaml`; môi trường dev không cần Docker vẫn chạy mượt với SQLite fallback)

---

## Cài đặt & Khởi chạy

### 1. Backend (FastAPI + OpenCV + Physics Engine)

```powershell
cd D:\Phoenix\ai-billiards-coach\services\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Swagger UI: `http://localhost:8000/docs`

### 2. Mobile App (Expo + React Native)

```powershell
cd D:\Phoenix\ai-billiards-coach\apps\mobile
npm install --legacy-peer-deps
npx expo start
```

> Cấu hình `EXPO_PUBLIC_API_URL` theo môi trường trong `.env` (hoặc chỉnh trực tiếp trong tab **Hồ sơ**):
> - iOS Simulator / Web: `http://localhost:8000/api/v1`
> - Android Emulator: `http://10.0.2.2:8000/api/v1`
> - Điện thoại thật (cùng Wi-Fi): `http://<IP_LAN_MÁY_TÍNH>:8000/api/v1`

### 3. Docker Compose (PostgreSQL + Backend)

```powershell
cd D:\Phoenix\ai-billiards-coach
docker compose -f infrastructure/compose.yaml up --build
```

---

## Lệnh chạy kiểm thử

```powershell
# Backend (39 tests: Vision, Calibration, Physics Scenarios A–H, API Integration, Alembic)
cd D:\Phoenix\ai-billiards-coach\services\backend
.\.venv\Scripts\pytest.exe -v

# Mobile (TypeScript strict + 11 suites / 25 Jest tests)
cd D:\Phoenix\ai-billiards-coach\apps\mobile
npm run typecheck
npm test -- --watchAll=false
```

---

## Tài liệu dự án

- [Kiến trúc hệ thống](docs/architecture.md)
- [Mô hình vật lý & giả định](docs/physics-model.md)
- [Đặc tả REST API](docs/api-spec.md)
- [Hướng dẫn kiểm thử](docs/testing.md)
- [Hướng dẫn phát triển](docs/development-guide.md)
- [Tiến độ triển khai](docs/implementation-progress.md)
