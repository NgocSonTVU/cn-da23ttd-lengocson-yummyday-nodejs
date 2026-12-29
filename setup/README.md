# Cài đặt YummyDay trên Windows

Các lệnh dưới đây bắt đầu từ thư mục gốc của kho mã nguồn. Thư mục `scr` chứa `server.js`, `package.json`, `package-lock.json`, `public`, `utils`, `fastapi_service` và các tệp mà ứng dụng sử dụng.

## 1. Chuẩn bị cơ sở dữ liệu

1. Chuẩn bị Node.js kèm npm, Python 3.10 trở lên và MariaDB tương thích với bản xuất từ MariaDB 10.4.32. Có thể dùng XAMPP và phpMyAdmin.
2. Khởi động dịch vụ cơ sở dữ liệu. Tạo cơ sở dữ liệu trống `smart_recipe_db` trên máy thử bằng bộ ký tự `utf8mb4`. Nếu đã có dữ liệu của mình, hãy dùng một máy chủ thử riêng để tránh ghi đè.
3. Trong phpMyAdmin, chọn cơ sở dữ liệu vừa tạo, vào **Import**, chọn `setup/smart_recipe_db_demo.sql` và thực hiện nhập. Kiểm tra các bảng `recipes`, `recipe_ingredients`, `recipe_kitchen_tools` và `reviews`.
4. Nếu bản dữ liệu dùng ảnh cục bộ, giữ đúng tên tệp và đường dẫn tương ứng dưới `scr/uploads`.

## 2. Cấu hình máy chủ

Chỉ sao chép cấu hình mẫu nếu chưa có tệp cục bộ.

```powershell
if (-not (Test-Path .\scr\.env)) { Copy-Item .\setup\.env.example .\scr\.env }
notepad .\scr\.env
```

- Điền tài khoản kết nối và cổng của máy chủ cơ sở dữ liệu vào `DB_USER`, `DB_PASSWORD` và `DB_PORT`. Cổng 3307 trong báo cáo và bản xuất SQL khác với cổng 3308 trong cấu hình chạy kèm mã nguồn. Tệp mẫu dùng 3308. Đặt lại theo cổng dịch vụ trên máy của bạn. Chỉ cần một máy chủ dữ liệu.
- Tạo khóa riêng cho máy thử bằng lệnh dưới đây rồi dán kết quả vào `JWT_SECRET` trong `scr/.env`.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

- Điền các biến `SMTP_*` theo tài khoản gửi thư thử nghiệm nếu cần kiểm tra đăng ký và quên mật khẩu qua OTP. Chỉ lưu thông tin đăng nhập trên máy chạy.
- Dịch vụ xếp hạng nhận yêu cầu tại `http://127.0.0.1:8000/rank`.

## 3. Mở hai cửa sổ PowerShell ở thư mục gốc

**Cửa sổ 1 — dịch vụ gợi ý**

```powershell
Set-Location .\scr\fastapi_service
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Nếu máy cài Python dưới tên `python`, thay `py -3` bằng `python`. Từ lần sau chỉ cần chuyển đến đúng thư mục và chạy dòng cuối nếu môi trường vẫn còn và thư viện không thay đổi.

**Cửa sổ 2 — website**

```powershell
Set-Location .\scr
npm ci
node ..\setup\tao-tai-khoan-mau.cjs
npm start
```

Chỉ chạy `tao-tai-khoan-mau.cjs` một lần sau khi nhập bản SQL thử trên máy cục bộ. Lệnh tạo mật khẩu ngẫu nhiên cho `demo_admin` và `demo_member` rồi in ra cửa sổ PowerShell. Lưu riêng hai mật khẩu. Các tài khoản mô phỏng khác không dùng để đăng nhập. Nếu đã kích hoạt, chương trình giữ nguyên mật khẩu. Khi dùng tài khoản mẫu, bạn có thể thử đăng nhập trực tiếp. Để thử đăng ký tài khoản mới hoặc quên mật khẩu, cần cấu hình SMTP và dùng hộp thư thật do bạn quản lý.

Lệnh `npm ci` sử dụng bản khóa thư viện `package-lock.json`. Khi chưa có bản khóa, dùng `npm install` và lưu cả tệp khóa được tạo. Nếu các thư viện đã cài và không thay đổi, lần sau có thể chạy thẳng `npm start` trong `scr`.

## 4. Chạy thử và dừng

Trong những lần chạy tiếp theo, chỉ cần bật cơ sở dữ liệu, chạy lại Uvicorn và `npm start`.

Mở [trạng thái FastAPI](http://127.0.0.1:8000/health) và [website](http://localhost:3000), sau đó thực hiện [các bước kiểm thử](KIEM_THU.md). Khi chạy trên máy cá nhân, có thể thử trực tiếp qua localhost. Nhấn **Ctrl + C** ở từng cửa sổ để dừng hai dịch vụ. Dừng dịch vụ dữ liệu riêng nếu không còn ứng dụng nào sử dụng.
