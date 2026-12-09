# Đặc Tả REST API — AI Billiards Coach (`/api/v1`)

Base URL cục bộ: `http://localhost:8000/api/v1`  
Swagger UI tương tác: `http://localhost:8000/docs`

---

## 1. Danh sách Endpoint

| Phương thức | Đường dẫn | Mô tả | Mã thành công |
| :--- | :--- | :--- | :---: |
| `GET` | `/api/v1/health` | Kiểm tra tình trạng dịch vụ Backend | `200` |
| `POST` | `/api/v1/sessions` | Tạo mới một phiên phân tích | `201` |
| `GET` | `/api/v1/sessions` | Lấy danh sách phiên phân tích đã lưu (mới nhất trước) | `200` |
| `GET` | `/api/v1/sessions/{session_id}` | Lấy chi tiết 1 phiên phân tích kèm danh sách shot đã chạy | `200` |
| `PATCH` | `/api/v1/sessions/{session_id}` | Cập nhật ảnh, hiệu chuẩn, danh sách bi hoặc ghi chú của phiên | `200` |
| `DELETE` | `/api/v1/sessions/{session_id}` | Xóa phiên phân tích (tự cascade xóa các shot liên quan) | `204` |
| `POST` | `/api/v1/images` | Tải ảnh bàn bi-a (`multipart/form-data`) + đánh giá chất lượng OpenCV | `201` |
| `GET` | `/api/v1/images/{image_id}` | Truy xuất ảnh đã tải lên hoặc ảnh warped top-down | `200` |
| `DELETE` | `/api/v1/images/{image_id}` | Xóa tệp ảnh khỏi lưu trữ | `204` |
| `POST` | `/api/v1/tables/calibrate` | Hiệu chuẩn 4 góc bàn, tính Homography `3×3` và ảnh top-down | `200` |
| `POST` | `/api/v1/balls/detect` | Nhận diện vị trí bi bằng OpenCV trong hệ tọa độ bàn `mm` | `200` |
| `POST` | `/api/v1/shots/analyze` | Phân tích cú đánh & Position Play bằng Physics Engine và lưu DB | `200` |
| `GET` | `/api/v1/shots/{shot_id}` | Mở lại kết quả phân tích cú đánh đã lưu | `200` |

---

## 2. Cấu trúc phản hồi `POST /api/v1/shots/analyze`

API phân tách rõ ràng 4 loại thông tin để **không tạo ra độ chính xác ảo**:

1. **`geometryDerived`**: Kết quả hình học giải tích chính xác (`ghostBallPosition`, `aimAngleRad`, `aimAngleDegrees`, `cutAngleDegrees`, `isCuePathBlocked`, `isObjectPathBlocked`, `blockingBallIds`).
2. **`candidates[]`**: Tối đa 3 phương án (`overall`, `position`, `safe`) từ mô phỏng vật lý 2D tất định, gồm quỹ đạo `cueTrajectory`, `objectTrajectory`, `cueContactPoint`, `speedLevel`, `spin`, `landingPosition`, các điểm thành phần (`pocketSuccessScore`, `positionScore`, `safetyScore`, `riskScore`, `robustnessScore`, `overallScore`), nhãn độ khó trung thực (`Dễ` / `Trung bình` / `Khó`) và lời giải thích tiếng Việt (`explanation`).
3. **`metadata.visionConfidence`**: Tóm tắt độ tin cậy nhận diện thị giác máy tính của các bi đầu vào (`minBallConfidence`, `meanBallConfidence`, `manuallyAdjustedCount`).
4. **`metadata.probabilityCalibrationStatus`**: Luôn ghi rõ `"not_calibrated"` kèm ghi chú rằng nhãn độ khó là ước lượng dựa trên mô phỏng vật lý tất định, **không phải xác suất hiệu chuẩn thực nghiệm**.

---

## 3. Cấu trúc lỗi chuẩn hóa

Mọi lỗi nghiệp vụ trả về JSON chuẩn:

```json
{
  "detail": {
    "code": "OVERLAPPING_BALLS",
    "message": "Bi 'cue' và bi 'obj' đang bị chồng đè lên nhau. Vui lòng tách hai bi ra trước khi phân tích."
  }
}
```

| HTTP Status | Mã lỗi phổ biến | Ý nghĩa |
| :---: | :--- | :--- |
| `400` | `INVALID_IMAGE` | Tệp tải lên sai định dạng, trống, quá dung lượng hoặc lỗi giải mã ảnh |
| `404` | `IMAGE_NOT_FOUND`, `SESSION_NOT_FOUND`, `SHOT_NOT_FOUND` | Không tìm thấy tài nguyên yêu cầu |
| `422` | `INVALID_CALIBRATION_CORNERS`, `OVERLAPPING_BALLS`, `BALL_OUT_OF_BOUNDS`, `IDENTICAL_CUE_AND_TARGET` | Dữ liệu hình học hoặc hiệu chuẩn không hợp lệ |
