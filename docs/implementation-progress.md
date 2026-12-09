# Tiến Độ Triển Khai — AI Billiards Coach

## Tổng quan theo Milestone

| Milestone | Phạm vi | Trạng thái |
| :--- | :--- | :--- |
| **Milestone 1** | **PHASE 0 – PHASE 3**: Foundation, Mobile Base, Table Capture, Table Calibration | ✅ Hoàn thành |
| **Milestone 2** | **PHASE 4 – PHASE 5**: OpenCV Ball Detection & Skia PoolTableCanvas Editor | ✅ Hoàn thành |
| **Milestone 3** | **PHASE 6**: Physics Engine độc lập (Geometry, Ghost Ball, Collision, Spin, Position Play) | ✅ Hoàn thành |
| **Milestone 4** | **PHASE 7**: FastAPI Backend hoàn chỉnh + DB persistence + Integration tests | ✅ Hoàn thành |
| **Milestone 5** | **PHASE 8 – PHASE 10**: Mobile-Backend Integration, Result Coaching UI, History | ✅ Hoàn thành |
| **Milestone 6** | **Final QA**: Rà soát kiến trúc, kiểm thử live Uvicorn E2E, sửa lỗi TOI & regression tests | ✅ Hoàn thành (66/66 tests PASS) |

---

## Chi tiết Checklist Milestone 1

### PHASE 0 – Repository inspection & planning
- [x] Kiểm tra workspace hiện tại (`D:\Phoenix`) và bảo toàn nguyên vẹn code Phoenix hiện có
- [x] Kiểm tra phiên bản Node.js (`v24.12.0`), npm (`11.6.2`), Python (`3.14.3`), Docker (chưa cài)
- [x] Tạo cấu trúc monorepo `D:\Phoenix\ai-billiards-coach`
- [x] Tạo `.env.example`, `.gitignore`, `infrastructure/compose.yaml`
- [x] Tạo tài liệu `docs/architecture.md`, `docs/development-guide.md`, `docs/implementation-progress.md`, `docs/testing.md`, `README.md`
- [x] Tạo `packages/shared-contracts` (Domain Model + 7ft/8ft/9ft Pool presets)

### PHASE 1 – Mobile application foundation
- [x] Khởi tạo Expo SDK 58 + TypeScript strict mode (`tsconfig.json`, `noUncheckedIndexedAccess`)
- [x] Cấu hình Expo Router (3 tab chính: Trang chủ, Lịch sử, Hồ sơ + flow routes)
- [x] Cấu hình Redux Toolkit store (`settingsSlice`, `sessionSlice`, `historySlice` + AsyncStorage persistence)
- [x] Thiết lập Theme system (dark charcoal, deep billiards green, neon green, amber warning)
- [x] Xây dựng Shared UI Components (`AppButton`, `SurfaceCard`, `StatusBadge`, `FeedbackBanner`, `EmptyState`, `BrandMark`)
- [x] Xây dựng API Client (Axios + Zod runtime validation + env config)
- [x] Hoàn thiện màn hình Trang chủ, Lịch sử, Hồ sơ (cấu hình cỡ bàn & API URL + test health)

### PHASE 2 – Table capture
- [x] Xử lý quyền truy cập Camera (Expo Camera) & trạng thái từ chối quyền có hướng dẫn tiếng Việt
- [x] Giao diện xem trước Camera + khung hướng dẫn căn bàn 6 lỗ + điều khiển đèn Flash
- [x] Chọn ảnh từ thư viện (fallback cho Simulator/Emulator) + tự động resize bằng `expo-image-manipulator`
- [x] Xem trước (preview), chụp lại (retake), xác nhận ảnh (confirm)
- [x] Kiểm tra chất lượng ảnh cục bộ & Backend OpenCV (độ phân giải, tỷ lệ khung, độ sáng, độ nét Laplacian) với cảnh báo tiếng Việt rõ ràng
- [x] Endpoint upload/get/delete ảnh backend (`/api/v1/images`) có kiểm tra định dạng & dung lượng

### PHASE 3 – Table calibration
- [x] Giao diện hiệu chuẩn hiển thị ảnh chụp + 4 điểm góc kéo thả (`PanResponder`) + khung cạnh neon + 2 chấm lỗ giữa
- [x] Bộ chọn kích thước bàn Pool tiêu chuẩn (`7-foot`, `8-foot`, `9-foot`)
- [x] Biến đổi phối cảnh Homography 3×3 (OpenCV Backend + Pure TypeScript DLT Fallback)
- [x] Biến đổi ảnh sang góc nhìn từ trên xuống (`warp_table_image`) và chuẩn hóa tọa độ về `mm` (gốc top-left)
- [x] Lưu ma trận hiệu chuẩn & phiên vào Redux + AsyncStorage
- [x] Unit & Integration tests đầy đủ cả 5 kịch bản hiệu chuẩn trên Mobile (Jest) và Backend (Pytest)

---

## Chi tiết Checklist Milestone 2

### PHASE 4 – Ball detection and manual correction
- [x] Module OpenCV độc lập (`app/vision/detection/ball_detector.py`): phân đoạn mặt vải HSV + Contour circularity + Hough Circle Transform
- [x] Lọc trùng non-maximum suppression (`filter_duplicate_detections`) & loại trừ 6 lỗ bàn tránh nhận diện nhầm bi số 8
- [x] Phân loại sơ bộ `cue` / `eight` / `stripe` / `solid`, gắn cờ `lowConfidence` khi độ tin cậy `< 0.65`, không ép nhãn khi không chắc chắn
- [x] Bảo toàn tọa độ đầu ra trong hệ mặt bàn đã hiệu chuẩn (`mm`)
- [x] Endpoint `POST /api/v1/balls/detect` + unit & integration tests Pytest

### PHASE 5 – Table editor and shot configuration
- [x] Cài đặt `@shopify/react-native-skia` và xây dựng `PoolTableCanvas` tái sử dụng (mặt vải, băng, diamond sights, 6 lỗ, bi có nhãn, vùng dừng điều bi, quỹ đạo overlay, zoom & pan)
- [x] Tách hoàn toàn toán học bố cục & giới hạn biên (`tableGeometry.ts`) khỏi phần render Skia
- [x] Redux `tableEditorSlice` hỗ trợ kéo thả bi trong biên hợp lệ, thêm/xóa/đổi loại bi, Undo/Redo stack
- [x] Cấu hình cú đánh: chọn Bi cái A, Bi mục tiêu B, Lỗ đích, và 4 preset vùng điều bi (Gần bi tiếp theo, Giữa bàn, Vùng góc thuận, Tùy chỉnh + bán kính + chạm trực tiếp lên bàn)
- [x] Lối tắt "Thiết lập bàn 2D thủ công (Không cần ảnh)" ngay tại Trang chủ
- [x] Unit & UI tests Jest cho `tableGeometry`, `tableEditorSlice`, `ShotConfigPanel`

---

## Chi tiết Checklist Milestone 3

### PHASE 6 – Physics Engine độc lập
- [x] `app/physics/models.py`: Dataclasses thuần, đơn vị `mm` / `s` / `rad`, không phụ thuộc FastAPI/DB/OpenCV
- [x] `app/physics/geometry/vector.py`: Đầy đủ phép toán vector 2D, giao cắt đường/đoạn–tròn, kiểm tra chồng bi & kiểm tra hợp lệ hình học
- [x] `app/physics/geometry/ghost_ball.py`: Tính Ghost Ball $B - 2r\hat{d}$, kiểm tra góc cắt, biên mặt vải, bi chắn đường bi cái & đường bi mục tiêu
- [x] `app/physics/collision/elastic.py`: Va chạm 2D đồng khối lượng bảo toàn động lượng & tiêu hao năng lượng đúng dấu pháp tuyến
- [x] `app/physics/cushion/rail.py`: Phản xạ 4 băng thụ động có nhận diện miệng lỗ và giới hạn năng lượng
- [x] `app/physics/spin/simplified_spin.py`: Xoáy dọc follow/draw và ép ngang English giản lược kèm giới hạn rõ ràng
- [x] `app/physics/simulation/simulator.py`: Mô phỏng bước thời gian tất định (400 Hz + sub-stepping chống xuyên bi + timeout guard)
- [x] `app/physics/optimization/position_play.py`: Sinh ứng viên, chấm điểm Position Play có trọng số cấu hình được, đo Robustness bằng nhiễu góc/lực và chọn top 3 phương án (`overall`, `position`, `safe`)
- [x] Kiểm thử đầy đủ 8 kịch bản Scenario A → H bằng Pytest (34/34 tests PASS)
- [x] Tài liệu hóa chi tiết tại `docs/physics-model.md`

---

## Chi tiết Checklist Milestone 4

### PHASE 7 – FastAPI Backend hoàn chỉnh
- [x] SQLAlchemy 2 ORM models tách riêng khỏi Pydantic schemas (`AnalysisSessionORM`, `ShotAnalysisORM`) + Repositories (`SessionRepository`, `ShotRepository`)
- [x] Alembic migration `0001_initial_schema` đã kiểm thử `upgrade head → downgrade base → upgrade head`
- [x] Module Coaching Explainer tiếng Việt (`app/coaching/explainer.py`) diễn giải góc ngắm, lực đánh, xoáy và vùng điều bi
- [x] Đầy đủ 10 nhóm REST endpoint `/api/v1`: `/health`, `/sessions` (CRUD), `/images`, `/tables/calibrate`, `/balls/detect`, `/shots/analyze`, `/shots/{shot_id}`
- [x] Phân tách rõ kết quả hình học (`geometryDerived`), mô phỏng vật lý (`physicsModel`), độ tin cậy thị giác (`visionConfidence`) và trạng thái chưa hiệu chuẩn xác suất (`not_calibrated`)
- [x] Bộ Pytest integration tests dùng DB tạm kiểm thử toàn bộ vòng đời API (39/39 tests PASS)
- [x] Hoàn thiện đặc tả `docs/api-spec.md`

---

## Chi tiết Checklist Milestone 5 (PHASE 8 – PHASE 10)

### PHASE 8 – Mobile & Backend integration
- [x] `src/services/shotAnalysisApi.ts` (`POST /shots/analyze`, `GET /shots/{id}`, `AbortSignal`, Zod validation)
- [x] `src/services/sessionApi.ts` (`POST/GET/DELETE /sessions`, Zod validation)
- [x] `src/store/analysisSlice.ts` (trạng thái tiến trình, hủy phân tích, cache kết quả theo `analysisId`, cấu hình băng/xoáy)

### PHASE 9 – Analysis result & coaching UI
- [x] Màn hình tiến trình `/analysis` với 3 bước rõ ràng, nút hủy (`AbortController`), nút thử lại khi lỗi mạng/hình học
- [x] `CueTipDiagram` minh họa trực quan vị trí đầu cơ trên bi cái + vòng an toàn chống trượt cơ
- [x] `ShotCandidateCard` hiển thị 3 phương án (*Tối ưu tổng thể*, *Điều bi đẹp nhất*, *An toàn & ổn định nhất*), nhãn độ khó trung thực (`Dễ`/`Trung bình`/`Khó`), chỉ số mô phỏng, cảnh báo & giải thích tiếng Việt
- [x] Màn hình kết quả `/result/[id]` tích hợp `PoolTableCanvas` hiển thị đầy đủ quỹ đạo trắng/cam/xanh lá/xanh dương/đỏ + ghost ball + giải thích minh bạch giả định mô phỏng

### PHASE 10 – History & persistence
- [x] Lưu toàn bộ phiên phân tích, hiệu chuẩn, danh sách bi, cấu hình cú đánh và kết quả vào Backend DB + `AsyncStorage`
- [x] Màn hình Lịch sử & Trang chủ cho phép mở lại trực tiếp kết quả phân tích, mở lại chỉnh bi hoặc xóa phiên đồng bộ cả Backend & cục bộ
- [x] Hoàn thiện kiểm thử Jest + RTL cho Phase 8–10 (tổng 64/64 tests toàn dự án PASS)
