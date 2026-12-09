---
title: AI Billiards Coach API
emoji: 🎱
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# 🎱 AI Billiards Coach Backend API

Backend REST API cho ứng dụng **AI Billiards Coach** (FastAPI + OpenCV + 2D Billiards Physics Engine 1–4 băng có ép phê thuận/nghịch).

## Endpoints chính
- `GET /` — Trạng thái dịch vụ (health probe của Hugging Face Spaces)
- `GET /api/v1/health` — Kiểm tra tình trạng API
- `GET /docs` — Swagger UI tài liệu API tương tác
- `POST /api/v1/images/upload` — Tải ảnh chụp bàn Pool & kiểm tra chất lượng
- `POST /api/v1/tables/calibrate` — Hiệu chuẩn phối cảnh 4 góc bàn (Homography)
- `POST /api/v1/balls/detect` — Nhận diện tọa độ bi Pool bằng OpenCV
- `POST /api/v1/shots/analyze` — Phân tích Ghost Ball, A băng 1–4 băng (có ép phê) & điều bi
- `GET /api/v1/sessions` — Lịch sử phiên phân tích

## Biến môi trường tùy chọn (Space Secrets / Variables)
- `DATABASE_URL`: Chuỗi kết nối PostgreSQL miễn phí (Neon.tech / Supabase) nếu muốn lưu lịch sử vĩnh viễn qua mỗi lần rebuild. Nếu bỏ trống, server tự dùng SQLite tại `/home/user/app/data/billiards.db`.
- `CORS_ORIGINS`: Mặc định `*` (hỗ trợ Expo / Android / iOS / Web).
