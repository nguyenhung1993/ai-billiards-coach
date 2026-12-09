# Mô Hình Vật Lý & Hình Học — AI Billiards Coach

Động cơ vật lý (`services/backend/app/physics/`) được xây dựng **độc lập hoàn toàn** với FastAPI, cơ sở dữ liệu, OpenCV và các mô hình ngôn ngữ (LLM). Mọi phép tính đều thuần khiết, tất định (deterministic) và có thể kiểm chứng bằng số học.

---

## 1. Quy ước hệ tọa độ & đơn vị

- **Gốc tọa độ `(0, 0)`**: Góc trên-trái của mặt vải chơi đã hiệu chuẩn.
- **Trục `X`**: Tăng từ trái sang phải (`0 → table.width`).
- **Trục `Y`**: Tăng từ trên xuống dưới (`0 → table.height`).
- **Đơn vị chiều dài**: Milimét (`mm`). Bán kính bi Pool tiêu chuẩn: `r = 28.575 mm`.
- **Đơn vị thời gian**: Giây (`s`).
- **Đơn vị vận tốc / gia tốc**: `mm/s` và `mm/s²`.
- **Đơn vị góc**: **Radian** cho mọi phép tính nội bộ; chỉ đổi sang **độ (`°`)** cho trường hiển thị UI/API.

---

## 2. Hình học Ghost Ball (`app/physics/geometry/ghost_ball.py`)

Cho tâm bi cái $A$, tâm bi mục tiêu $B$, tâm lỗ đích $P$ và bán kính bi $r$:

$$\vec{d}_{\text{obj}} = \frac{P - B}{\|P - B\|}$$

$$G = B - 2r \cdot \vec{d}_{\text{obj}}$$

- Hướng ngắm lý tưởng của bi cái: $\vec{d}_{\text{aim}} = \frac{G - A}{\|G - A\|}$.
- Góc cắt (cut angle): $\theta_{\text{cut}} = \arccos(\vec{d}_{\text{aim}} \cdot \vec{d}_{\text{obj}})$.
- **Kiểm tra hợp lệ bắt buộc**:
  1. Tâm ghost ball $G$ nằm trong vùng mặt vải hợp lệ $[r, W - r] \times [r, H - r]$.
  2. Góc cắt $\theta_{\text{cut}} \le 82^\circ$ và $\vec{d}_{\text{aim}} \cdot \vec{d}_{\text{obj}} > 0$.
  3. Đoạn $A \to G$ không bị chắn bởi bi khác hoặc va chạm sớm vào mặt sau của bi $B$.
  4. Đoạn $B \to P$ không bị chắn bởi bất kỳ bi nào khác.

---

## 3. Mô hình va chạm bi–bi 2D (`app/physics/collision/elastic.py`)

### Quy ước pháp tuyến va chạm (Normal Convention)

Với hai bi đồng khối lượng $A$ và $B$ khi $\|P_A - P_B\| < r_A + r_B$:

$$\vec{n} = \frac{P_A - P_B}{\|P_A - P_B\|} \quad (\text{hướng từ } B \text{ sang } A)$$

$$\vec{v}_{\text{rel}} = \vec{v}_A - \vec{v}_B, \qquad v_n = \vec{v}_{\text{rel}} \cdot \vec{n}$$

- Khi hai bi đang tiến lại gần nhau: $v_n < 0$.
- Khi $v_n \ge 0$ (đang tách rời): giữ nguyên vận tốc.
- Xung lượng (restitution $e = 0.93 \in [0, 1]$):

$$J = -\frac{(1 + e) \cdot v_n}{2}$$

$$\vec{v}_A' = \vec{v}_A + J\vec{n}, \qquad \vec{v}_B' = \vec{v}_B - J\vec{n}$$

- **Bảo toàn & ổn định**:
  - Bảo toàn chính xác tổng động lượng tuyến tính: $\vec{v}_A' + \vec{v}_B' = \vec{v}_A + \vec{v}_B$.
  - Động năng không bao giờ tăng ($E_k' \le E_k$ với mọi $e \le 1$; bảo toàn tuyệt đối khi $e = 1$).
  - Tách vị trí đối xứng theo $\vec{n}$ khi có xuyên thấu nhỏ để chống dính bi và xuyên bi.

---

## 4. Ma sát mặt vải & Băng thụ động (`app/physics/cushion/rail.py`)

- **Ma sát lăn đồng đều**: Giảm tốc độ theo phương chuyển động với $a = 420\,\text{mm/s}^2$, dừng hẳn khi $\|\vec{v}\| \le 12\,\text{mm/s}$.
- **Băng thụ động (Passive Cushion)**:
  - Phản xạ thành phần vận tốc vuông góc băng với hệ số phục hồi $e_{\text{cushion}} = 0.78$, suy hao nhẹ thành phần tiếp tuyến (`0.96`).
  - Vùng miệng lỗ (`dist <= 1.12 * pocket.radius`) mở qua đường băng danh nghĩa để bi có thể rơi vào lỗ (`dist <= 0.92 * pocket.radius`).
  - Ràng buộc cứng bảo đảm tốc độ sau chạm băng **không bao giờ vượt quá tốc độ trước va chạm** (không tự sinh năng lượng).

---

## 5. Mô hình xoáy giản lược (`app/physics/spin/simplified_spin.py`)

Đầu vào xoáy được chuẩn hóa trong đoạn $[-1.0, +1.0]$:
- `vertical < 0`: Kéo bi / Backspin (Draw); `0`: Đánh tâm (Stun); `vertical > 0`: Cu-lê / Topspin (Follow).
- `horizontal < 0`: Ép trái (Left English); `horizontal > 0`: Ép phải (Right English).

### Hiệu ứng được xấp xỉ
1. **Follow / Draw dọc sau va chạm**: Xoáy dọc của bi cái suy hao nhẹ theo quãng đường trước va chạm, sau đó giải phóng gia tốc ma sát vải dọc theo hướng tiếp cận $\vec{d}_{\text{approach}}$ trong cửa sổ trượt sau va chạm (`0.35 s`), tạo sự khác biệt rõ rệt giữa quỹ đạo kéo bi, chết bi và cu-lê.
2. **English khi chạm băng**: Xoáy ngang cộng thành phần lệch tiếp tuyến có chặn trên năng lượng khi bi cái bật băng và giảm mạnh sau mỗi lần chạm băng.
3. **Vị trí chạm đầu cơ (`cueContactPoint`)**: Ánh xạ vào vòng tròn an toàn bán kính tối đa `0.65 * r` để tránh trượt cơ (miscue).

### Giới hạn của mô hình (Cố ý không tuyên bố quá mức)
- **Không** mô phỏng động lực học vật rắn 3D đầy đủ (tensor quán tính 3 chiều).
- **Không** mô phỏng cú đánh cong đường cơ cao (massé / swerve).
- **Không** mô phỏng độ lệch đầu cơ (cue-tip deflection / squirt) và ma sát kéo lệch giữa bi–bi (collision-induced throw – CIT).
- Mọi nhãn độ khó (`Dễ`, `Trung bình`, `Khó`) và điểm đánh giá đều dựa trên **mô phỏng tất định và độ nhạy nhiễu**, **không phải xác suất hiệu chuẩn thực nghiệm**.

---

## 6. Mô phỏng bước thời gian & Tối ưu Position Play (`simulation/` & `optimization/`)

- Bước thời gian cố định `dt = 0.0025 s` (400 Hz) kèm **sub-stepping thích nghi** (giới hạn dịch chuyển tối đa mỗi bước con $\le 0.35 r$) và **giải thời điểm va chạm liên tục (Continuous Time-of-Impact – TOI)** để pháp tuyến va chạm bi–bi luôn khớp chính xác điểm tiếp xúc hình học ngay cả trên các cú cắt xa (> 1000 mm), kèm giới hạn tối đa `max_duration_s = 9.0 s` chống lặp vô hạn.
- **Đánh giá độ bền vững (Robustness)**: Với các ứng viên tốt nhất, chạy thêm 4 mô phỏng nhiễu tất định ($\Delta\text{aim} = \pm 0.010\,\text{rad} \approx \pm 0.57^\circ$ và $\Delta v = \pm 8\%$) để đo độ ổn định vào lỗ và độ trôi vị trí dừng.
- **Hàm mục tiêu có thể cấu hình**:

$$\text{overall} = 0.40 \cdot S_{\text{pocket}} + 0.30 \cdot S_{\text{position}} + 0.20 \cdot S_{\text{safety}} - 0.10 \cdot S_{\text{risk}}$$

- Trả về tối đa **3 phương án khác biệt**:
  1. `overall`: Cân bằng tốt nhất giữa khả năng vào lỗ và điều bi.
  2. `position`: Bi cái dừng gần tâm vùng mong muốn nhất.
  3. `safe`: Bền vững và an toàn nhất trước sai số tay người chơi.
