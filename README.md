# YummyDay

**Xây dựng hệ thống đánh giá và gợi ý công thức nấu ăn theo nguyên liệu**

Đồ án chuyên ngành, Khoa Công nghệ thông tin, Trường Kỹ thuật và Công nghệ, Đại học Trà Vinh.

| Thông tin | Chi tiết |
|---|---|
| Sinh viên | Lê Ngọc Sơn |
| MSSV | 110123169 |
| Lớp | DA23TTD |
| Giảng viên hướng dẫn | ThS. Nguyễn Khắc Quốc |
| Email | son93392@gmail.com |
| Điện thoại | 0368970319 |

[Báo cáo PDF](thesis/pdf/BAOCAO_DACN_LENGOCSON_110123169_Da23TTD.pdf) · [Báo cáo Word](thesis/doc/BAOCAO_DACN_LENGOCSON_110123169_Da23TTD.docx) · [Đề cương](thesis/doc/CN.DCCT.LeNgocSon.DA23TTD.110123169.doc) · [Poster](thesis/abs/poster.webp) · [Slide](thesis/abs/YummyDay_LeNgocSon_MauMoi.pptx)

## YummyDay hỗ trợ gì?

Người dùng chọn nguyên liệu đang có. Website xếp hạng công thức, hiển thị tỷ lệ phù hợp và liệt kê những nguyên liệu còn thiếu. Người dùng có thể đối chiếu riêng các dụng cụ cần cho từng món.

- Khách có thể tìm kiếm, lọc món và nhận gợi ý theo nguyên liệu.
- Thành viên đăng ký bằng email, xác thực OTP, lưu món yêu thích, xem lịch sử, đánh dấu đã nấu và đánh giá công thức kèm ảnh.
- Quản trị viên quản lý công thức, nguyên liệu, dụng cụ, tài khoản, nội dung và phản hồi. Trang quản trị hiển thị thống kê hoạt động.

## Cách gợi ý món ăn

Tỷ lệ phù hợp bằng số nhóm nguyên liệu bắt buộc đã đáp ứng chia cho tổng số nhóm bắt buộc, nhân 100 và làm tròn đến số nguyên. Khi công thức không có nhóm bắt buộc, hệ thống trả về 0%. Các nguyên liệu thay thế trong một nhóm chỉ được tính một lần. Nguyên liệu tùy chọn không làm thay đổi tỷ lệ.

Hệ thống ưu tiên món đủ nhóm bắt buộc, tiếp đến là món thiếu ít nhóm hơn. Nếu cùng số nhóm thiếu, món có tỷ lệ phù hợp cao hơn được ưu tiên.

## Công nghệ và chạy thử

Giao diện dùng HTML5, CSS3, JavaScript và Bootstrap. Máy chủ Node.js/Express.js truy vấn cơ sở dữ liệu `smart_recipe_db`, gửi yêu cầu xếp hạng tới Python/FastAPI qua `POST /rank` và trả kết quả cho trình duyệt.

1. Cài Node.js, npm, Python và máy chủ cơ sở dữ liệu tương thích với bản SQL đi kèm.
2. Làm theo [hướng dẫn cài đặt trên Windows](setup/README.md) để nhập dữ liệu và điền cấu hình cục bộ. Sau khi cài thư viện, chạy lệnh khởi tạo tài khoản mẫu theo hướng dẫn để thử đăng nhập.
3. Chạy FastAPI trên cổng 8000 và Node.js trên cổng 3000.
4. Mở [YummyDay](http://localhost:3000) rồi chọn mục gợi ý.

## Cấu trúc thư mục

| Thư mục | Nội dung |
|---|---|
| [scr](scr/) | Mã nguồn giao diện, máy chủ và dịch vụ gợi ý |
| [setup](setup/) | Hướng dẫn cài đặt, cấu hình mẫu và dữ liệu thử |
| [progress-report](progress-report/) | Mẫu báo cáo và các mốc kế hoạch theo đề cương |
| [thesis/doc](thesis/doc/) · [thesis/pdf](thesis/pdf/) | Báo cáo Word và bản PDF |
| [thesis/html](thesis/html/) | Trang giới thiệu đồ án có thể mở trên máy |
| [thesis/abs](thesis/abs/) | [Slide thuyết trình](thesis/abs/YummyDay_LeNgocSon_MauMoi.pptx) và [video xem nhanh](thesis/abs/YummyDay_XemTruoc_MauMoi.mp4) |
| [thesis/refs](thesis/refs/README.md) | Danh mục tài liệu tham khảo |

## Dữ liệu đi kèm

Bản SQL thử nghiệm lấy từ bản sao ngày 13/12/2026. Dữ liệu gồm 229 công thức, 354 nguyên liệu, 21 dụng cụ và 11 điểm đánh giá. Hệ thống dùng 16 tài khoản mô phỏng thay cho tài khoản gốc. Dữ liệu đăng nhập, phản hồi cá nhân và lịch sử hoạt động thật đã được loại bỏ. Dữ liệu cá nhân hóa và một số số liệu trên trang quản trị vì vậy có thể khác ảnh báo cáo.

## Kiểm thử

Bảng 4.2 và 4.3 trong báo cáo ghi nhận 8/8 ca kiểm thử chức năng và 6/6 ca kiểm thử gợi ý đạt kết quả mong đợi. Các số liệu này chỉ phản ánh những tình huống đã kiểm thử. Xem [kịch bản chạy thử](setup/KIEM_THU.md) để đối chiếu khi cài đặt lại.
