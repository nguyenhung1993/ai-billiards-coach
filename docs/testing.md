# Hướng Dẫn Kiểm Thử — AI Billiards Coach

## 1. Lệnh chạy kiểm thử

### Backend (Python + Pytest + FastAPI TestClient + Alembic)

```powershell
cd D:\Phoenix\ai-billiards-coach\services\backend
.\.venv\Scripts\pytest.exe -v
```

### Mobile (TypeScript Strict + Jest + React Native Testing Library)

```powershell
cd D:\Phoenix\ai-billiards-coach\apps\mobile
npm run typecheck
npm test -- --watchAll=false
```

---

## 2. Kết quả kiểm thử đã thực thi (MVP Complete)

| Thành phần | Công cụ | Kết quả |
| :--- | :--- | :---: |
| **Backend Unit & Physics (A–H + TOI)** | `pytest` | **29/29 PASS** |
| **Backend Integration, Live Uvicorn E2E & Alembic** | `pytest` + `TestClient` + Live HTTP | **12/12 PASS** |
| **Mobile TypeScript Strict & Shared Contracts** | `tsc --noEmit` | **0 lỗi (PASS)** |
| **Mobile Unit & UI Tests** | `jest` + `@testing-library/react-native` | **11/11 suites, 25/25 tests PASS** |
| **Tổng cộng** | | **66/66 tests PASS** |

---

## 3. Các kịch bản đã kiểm chứng

1. **Hiệu chuẩn phối cảnh (5 kịch bản)**: Ảnh top-down chuẩn, phối cảnh nhẹ, phối cảnh mạnh (sinh cảnh báo), ảnh xoay 35°, và từ chối 4 góc không hợp lệ (bow-tie, thẳng hàng, ngược chiều, ngoài ảnh, quá nhỏ) trên cả Backend OpenCV và Mobile DLT fallback.
2. **Chất lượng ảnh & Nhận diện bi OpenCV**: Đánh giá độ mờ/sáng/phân giải; phát hiện bi trắng/8/trơn từ ảnh phẳng & ảnh phối cảnh; loại trừ 6 lỗ; lọc trùng lặp; xử lý bàn trống an toàn.
3. **Physics Engine (8 kịch bản Scenario A → H)**:
   - **A**: Cú đánh thẳng (Ghost ball chính xác, `cut_angle ≈ 0`, vào lỗ không va chạm giả).
   - **B**: Cú đánh cắt 28° (hướng bi mục tiêu vào đúng lỗ).
   - **C**: Bi cái bị chắn → từ chối ứng viên.
   - **D**: Bi mục tiêu bị chắn → từ chối ứng viên.
   - **E**: Va chạm băng thụ động → phản xạ trong biên, không tăng năng lượng.
   - **F**: Backspin (kéo bi) khác biệt rõ rệt (> 120 mm) so với đánh tâm và Topspin (cu-lê).
   - **G**: Position Play ưu tiên cú kéo bi về vùng mục tiêu thay vì cú đánh tâm đơn giản + kiểm chứng tất định lặp lại.
   - **H**: Chồng bi, bi ngoài biên, trùng ID, `dt < 0` → báo lỗi cấu trúc `PhysicsValidationError`.
4. **Backend API & Persistence**: Vòng đời đầy đủ `/sessions` CRUD, `/images`, `/tables/calibrate`, `/balls/detect`, `/shots/analyze`, `/shots/{id}`, cascade delete và Alembic `upgrade head → downgrade base → upgrade head`.
5. **Mobile UI, Store & Contracts**: Quyền Camera, chọn cỡ bàn, `tableGeometry`, `tableEditorSlice` (kéo giới hạn biên + Undo/Redo), `ShotConfigPanel`, `shotAnalysisApi` (Zod), `ShotCandidateCard` + `CueTipDiagram`, và `analysisSlice` + `historySlice`.

---

## 4. Giới hạn đã biết

- Chưa chạy kiểm thử trực tiếp trên iOS Simulator / Android Emulator hoặc điện thoại thật trong phiên CLI này (chỉ chạy Jest, TypeScript strict, Pytest và FastAPI OpenAPI).
- Chưa chạy `docker compose up` do máy hiện tại chưa cài Docker Desktop.
- Mô hình vật lý là 2D tất định giản lược (chưa có 3D massé, squirt, CIT hay xác suất hiệu chuẩn thực nghiệm).
