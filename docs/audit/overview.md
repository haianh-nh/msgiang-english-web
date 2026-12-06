# Rà soát: Tổng quan, Đăng nhập, Khung app

Bản cũ: `public/v15/modules/dashboard.js`, `renderLogin()`/`navItems()` trong `public/v15/app.js`.

| # | Loại | Lỗi ở bản cũ | Bản mới |
|---|---|---|---|
| 1 | Logic | Thông báo và "việc cần làm" trên Tổng quan là chữ **viết cứng** (vd "Còn một số đánh giá tháng đang lưu nháp", "Có phụ huynh chưa nhận thông tin học phí") — hiện ra kể cả khi không có dữ liệu như vậy. | Thay bằng số liệu thật: lịch hôm nay, số chờ xếp bù, số lớp/học sinh, học phí chưa đóng. |
| 2 | Logic | "Bài cần chấm" đếm `db.submissions` — dữ liệu demo, không có bảng thật. | Bỏ. |
| 3 | Logic | Admin có thêm vai trò giáo viên bị rơi về menu giáo viên (mất Lớp học, Học phí, Cài đặt) vì `navItems()` xét "giáo viên" trước "admin". | Xét admin/quản lí trước. |
| 4 | Logic | Giáo viên thấy cả **buổi học thường** của lớp mà họ chỉ dạy một buổi bù (API trả lớp đó để hiển thị buổi bù, bản cũ đưa luôn vào lịch tuần). | Tổng quan chỉ tính lớp giáo viên dạy chính/trợ giảng; buổi bù lấy riêng từ API lịch. *(Sẽ áp dụng tương tự khi làm trang Lịch dạy.)* |
| 5 | Hiển thị | Ô đăng nhập đặt `autocomplete="off"` → điện thoại/trình duyệt không gợi ý lưu mật khẩu. | `autocomplete="username"` / `current-password`, bàn phím số cho SĐT. |
| 6 | Hiển thị | Nút Đăng nhập chỉ bắt sự kiện click, không có `<form>` → bấm Enter/"Đi" trên bàn phím điện thoại không đăng nhập. | Dùng `<form>`; Enter gửi được. |
| 7 | Hiển thị | Ô nhập < 16px trên iOS → Safari tự phóng to khi chạm vào. | Ô nhập 16px. |
| 8 | Bảo mật | — | Sau đăng nhập chỉ chuyển tới đường dẫn nội bộ (`next=//evil.com` bị bỏ qua). |
| 9 | Hiệu năng | Server Vercel chạy ở Mỹ (mặc định `iad1`) trong khi database ở Sydney. | `vercel.json` chạy server ở `sin1` (Singapore), database thử cũng ở Singapore. |
