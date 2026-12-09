# Hướng dẫn Deploy Backend lên Hugging Face Spaces (Free 2 vCPU, 16 GB RAM)

Thư mục [services/backend](file:///D:/Phoenix/ai-billiards-coach/services/backend) đã được cấu hình sẵn toàn bộ các file tiêu chuẩn của **Hugging Face Spaces (Docker SDK)**:
- [Dockerfile](file:///D:/Phoenix/ai-billiards-coach/services/backend/Dockerfile): chạy non-root `uid=1000`, mở cổng `7860`, cài sẵn thư viện Linux cho OpenCV (`libgl1`, `libglib2.0-0`), hỗ trợ SQLite mặc định và PostgreSQL (`psycopg[binary]`).
- [README.md](file:///D:/Phoenix/ai-billiards-coach/services/backend/README.md): chứa YAML metadata bắt buộc (`sdk: docker`, `app_port: 7860`).
- [.dockerignore](file:///D:/Phoenix/ai-billiards-coach/services/backend/.dockerignore): loại bỏ `.venv`, DB local và cache để build nhanh và sạch.
- Endpoint `GET /` trong [main.py](file:///D:/Phoenix/ai-billiards-coach/services/backend/app/main.py) trả về `200 OK` để Hugging Face Spaces xác nhận container **Running** ngay lập tức.

---

## Bước 1: Tạo Space mới trên Hugging Face
1. Truy cập https://huggingface.co/new-space (đăng nhập tài khoản Hugging Face miễn phí — không cần thẻ tín dụng).
2. Điền thông tin:
   - **Space name**: `ai-billiards-coach-api` (hoặc tên bạn muốn).
   - **Select the Space SDK**: chọn **Docker** → chọn **Blank**.
   - **Space hardware**: giữ mặc định **CPU basic · 2 vCPU · 16 GB · FREE**.
   - **Visibility**: chọn **Public** (để điện thoại/FE gọi API trực tiếp không cần token).
3. Bấm **Create Space**.

---

## Bước 2: Đẩy code Backend lên Space

### Cách A: Đẩy bằng Git (Khuyên dùng — dễ cập nhật về sau)
1. Tạo Access Token có quyền **Write** tại: https://huggingface.co/settings/tokens
2. Mở PowerShell tại thư mục `D:\Phoenix\ai-billiards-coach\services\backend` và chạy:

```powershell
# Tạo bản sao sạch tạm để push (không đụng .venv hay DB local)
$tmp = "$env:TEMP\hf-billiards-deploy"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory -Path $tmp | Out-Null

Copy-Item "D:\Phoenix\ai-billiards-coach\services\backend\Dockerfile" $tmp
Copy-Item "D:\Phoenix\ai-billiards-coach\services\backend\README.md" $tmp
Copy-Item "D:\Phoenix\ai-billiards-coach\services\backend\.dockerignore" $tmp
Copy-Item "D:\Phoenix\ai-billiards-coach\services\backend\requirements.txt" $tmp
Copy-Item "D:\Phoenix\ai-billiards-coach\services\backend\alembic.ini" $tmp
Copy-Item "D:\Phoenix\ai-billiards-coach\services\backend\alembic" "$tmp\alembic" -Recurse
Copy-Item "D:\Phoenix\ai-billiards-coach\services\backend\app" "$tmp\app" -Recurse

Set-Location $tmp
git init
git checkout -b main
git add .
git commit -m "Deploy AI Billiards Coach Backend to Hugging Face Spaces"
git remote add space https://<HF_USERNAME>:<HF_WRITE_TOKEN>@huggingface.co/spaces/<HF_USERNAME>/ai-billiards-coach-api
git push --force space main
```

### Cách B: Upload trực tiếp trên trình duyệt (Không cần Git)
1. Mở tab **Files** trong Space vừa tạo → bấm **Add file → Upload files**.
2. Kéo thả toàn bộ các mục sau trong `D:\Phoenix\ai-billiards-coach\services\backend\`:
   - `Dockerfile`, `README.md`, `.dockerignore`, `requirements.txt`, `alembic.ini`
   - Thư mục `app/` và `alembic/`
   - *(Không upload `.venv/`, `*.db`, `storage/`, `tests/`)*
3. Bấm **Commit changes to main**.

---

## Bước 3: Kiểm tra sau khi Build xong (~2–3 phút)
Khi trạng thái Space chuyển sang **Running** màu xanh lá, URL backend của bạn sẽ có dạng:

```
https://<HF_USERNAME>-ai-billiards-coach-api.hf.space
```

Mở thử 3 đường dẫn sau trên trình duyệt để xác nhận:
- `https://<HF_USERNAME>-ai-billiards-coach-api.hf.space/` → trả về `{"status":"ok",...}`
- `https://<HF_USERNAME>-ai-billiards-coach-api.hf.space/api/v1/health` → trả về `{"status":"ok","service":"ai-billiards-coach-backend"}`
- `https://<HF_USERNAME>-ai-billiards-coach-api.hf.space/docs` → giao diện Swagger UI đầy đủ.

---

## Bước 4: (Tùy chọn) Lưu lịch sử vĩnh viễn bằng PostgreSQL miễn phí
Mặc định Space dùng SQLite tại `/home/user/app/data/billiards.db` (chạy ngay không cần cấu hình thêm, nhưng sẽ reset nếu bạn rebuild Space).
Nếu muốn lưu vĩnh viễn:
1. Tạo 1 database miễn phí trên **Neon.tech** hoặc **Supabase** và copy chuỗi kết nối `postgresql://...`.
2. Vào Space → **Settings** → **Variables and secrets** → **New secret**:
   - Name: `DATABASE_URL`
   - Value: dán chuỗi `postgresql://...` (backend tự chuẩn hóa sang `postgresql+psycopg://` và tự chạy migration Alembic).

---

## Bước 5: Kết nối App Mobile (FE) vào Server Online
1. **Cách nhanh nhất ngay trong App**: Mở app → tab **Hồ sơ (Profile)** → nhập URL:
   `https://<HF_USERNAME>-ai-billiards-coach-api.hf.space/api/v1` → bấm lưu & kiểm tra kết nối.
2. **Đặt làm URL mặc định khi build app**: Sửa file `D:\Phoenix\ai-billiards-coach\apps\mobile\.env`:
   ```env
   EXPO_PUBLIC_API_URL=https://<HF_USERNAME>-ai-billiards-coach-api.hf.space/api/v1
   EXPO_PUBLIC_APP_ENV=production
   ```
