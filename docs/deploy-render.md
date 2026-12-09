# Hướng dẫn Deploy Backend miễn phí lên Render.com (Không cần thẻ tín dụng)

Do Hugging Face Spaces hiện yêu cầu gói PRO cho Docker Spaces, **Render.com (Free Web Service)** là lựa chọn **miễn phí 100%, không cần thẻ tín dụng**, hỗ trợ sẵn Docker (`Dockerfile`), **750 giờ/tháng** (đủ chạy cả tháng) và có server ngay tại **Singapore** (ping thấp từ Việt Nam).

Dự án đã cấu hình sẵn:
- [render.yaml](file:///D:/Phoenix/ai-billiards-coach/render.yaml): Blueprint tự động khai báo Web Service Docker miễn phí (`region: singapore`, `healthCheckPath: /api/v1/health`).
- [Dockerfile](file:///D:/Phoenix/ai-billiards-coach/services/backend/Dockerfile): Tự động đọc biến `${PORT}` của Render (`10000`), cài sẵn OpenCV headless & PostgreSQL driver (`psycopg[binary]`).

---

## Bước 1: Đẩy dự án lên GitHub
Tạo 1 repo GitHub mới (Public hoặc Private đều được) rồi đẩy thư mục `D:\Phoenix\ai-billiards-coach` lên nhánh `main`:

```powershell
Set-Location "D:\Phoenix\ai-billiards-coach"
git init
git checkout -b main
git add .
git commit -m "AI Billiards Coach with Render Docker deploy config"
git remote add origin https://github.com/<GITHUB_USERNAME>/ai-billiards-coach.git
git push -u origin main
```

---

## Bước 2: Deploy 1-click trên Render.com (Không cần thẻ)
1. Truy cập https://dashboard.render.com → đăng nhập bằng tài khoản **GitHub** (không yêu cầu nhập thẻ tín dụng).
2. Chọn **New +** → **Blueprint** (khuyên dùng) hoặc **Web Service**:
   - **Nếu chọn Blueprint**: Chọn repo `ai-billiards-coach` → Render tự đọc file `render.yaml` (Docker, gói Free, Singapore, health check `/api/v1/health`) → bấm **Apply**.
   - **Nếu chọn Web Service thủ công**:
     - **Root Directory**: `services/backend`
     - **Language / Runtime**: `Docker`
     - **Region**: `Singapore (Southeast Asia)`
     - **Instance Type**: `Free` (`512 MB RAM`, `$0/month`)
     - **Health Check Path**: `/api/v1/health`
     - Bấm **Deploy Web Service**.

---

## Bước 3: Kiểm tra & nối vào App Mobile (FE)
Sau ~3–4 phút build xong, bạn nhận được URL HTTPS dạng:
```
https://ai-billiards-coach-api.onrender.com
```
1. Kiểm tra trên trình duyệt:
   - `https://ai-billiards-coach-api.onrender.com/api/v1/health` → `{"status":"ok","service":"ai-billiards-coach-backend"}`
   - `https://ai-billiards-coach-api.onrender.com/docs` → Swagger UI.
2. Dán URL `https://ai-billiards-coach-api.onrender.com/api/v1` vào tab **Hồ sơ (Profile)** trên app (hoặc `EXPO_PUBLIC_API_URL` trong [apps/mobile/.env](file:///D:/Phoenix/ai-billiards-coach/apps/mobile/.env)).

---

## Mẹo khắc phục 2 giới hạn của gói Free Render
1. **Tự ngủ sau 15 phút không dùng**: Tạo tài khoản miễn phí trên https://uptimerobot.com → thêm 1 monitor kiểu HTTP(s) ping `https://ai-billiards-coach-api.onrender.com/api/v1/health` mỗi **10 phút/lần** để giữ server thức gần như liên tục (hoặc giữ nguyên vì khi thức dậy chỉ mất ~35–50 giây ở request đầu tiên).
2. **Giữ lịch sử DB vĩnh viễn**: Tạo 1 DB PostgreSQL miễn phí trên https://neon.tech → vào Render Dashboard → **Environment** → đổi giá trị `DATABASE_URL` sang chuỗi `postgresql://...` của Neon.
