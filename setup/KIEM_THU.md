# Kịch bản kiểm tra sau khi cài đặt

| Tình huống | Cách thử | Kết quả cần đối chiếu |
|---|---|---|
| Khởi động | Truy cập `http://127.0.0.1:8000/health`, sau đó mở `http://localhost:3000` | Dịch vụ phản hồi. Trang chủ tải được danh sách món và hình ảnh. |
| Gợi ý | Chọn sườn heo, đậu que, su hào và bún | Với bộ dữ liệu ở Hình 4.8, có 9 món gợi ý. Canh bóng thả Hà Nội khớp 1/5 nhóm, tức 20%. |
| Thay thế | Dùng công thức đậu hũ sốt cà chua ở mục 2.7.4, chọn 7/8 nhóm, sau đó thêm nước tương hoặc nước mắm | Tỷ lệ tăng từ 88% lên 100%. Chọn cả hai không làm tăng thêm số nhóm. |
| Tùy chọn | Thêm hoặc bỏ nước lọc trong ví dụ trên | Tỷ lệ giữ nguyên. |
| Dụng cụ | Đối chiếu dụng cụ làm bánh cống Sóc Trăng theo Hình 4.10 | Trong lần thử của báo cáo, còn thiếu âu trộn thực phẩm và khuôn bánh cống. |
| Tài khoản | Đăng ký bằng email thử nghiệm, xác thực OTP, đăng nhập và lưu món | Tài khoản xem lại được món yêu thích. |
| Đánh giá | Chấm sao kèm nhận xét, sau đó sửa đánh giá | Công thức ghi nhận thay đổi đánh giá của tài khoản. |

Chỉ so sánh số món và tỷ lệ khi dữ liệu thử có cùng công thức, nhóm nguyên liệu và dụng cụ như trong báo cáo. Nếu dữ liệu đã thay đổi, ghi rõ phiên bản dữ liệu và kết quả quan sát.

## Chạy bộ kiểm thử tự động

Từ thư mục `scr`, chạy `npm test` sau khi cài thư viện. Để kiểm tra riêng FastAPI, mở PowerShell trong thư mục `scr/fastapi_service` đã tạo môi trường Python rồi chạy

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-test.txt
.\.venv\Scripts\python.exe -m pytest -q
```

Trong bản đóng gói, phép kiểm tra đường dẫn của `yummyday-ingredient-explorer.js` trong `tests/yummyday-v55-regressions.test.js` đã cập nhật từ `v=55` sang `v=60` để khớp với `public/index.html`. Các bài kiểm thử tự động này tách biệt với các kịch bản kiểm thử ở chương 4.
