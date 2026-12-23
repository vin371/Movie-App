# CPMV Play: phim rạp và khởi động

Mục tiêu đã được TK duyệt 23/12/2026: cả app/web có danh sách phim rạp mới tại Việt Nam, trailer chính thức thay nút xem phim khi không có bản online hợp lệ, và splash thay màn trắng khi đợi Render. Giữ UI gọn, không thêm tab thanh điều hướng chính hoặc banner lớn. Giữ nguồn phim sẵn có, tìm kiếm, tủ phim, tiến độ xem và player.

## Lựa chọn
- Tận dụng mục Chiếu rạp hiện có; TMDB Now Playing vùng VN (không phải lịch suất chiếu thực tế), cache tối đa 6 giờ, giữ danh mục online riêng. Không scrape lịch rạp hoặc trộn tự động phim khác tên/năm. Metadata và trailer chỉ từ nguồn được phép; token phía server, ghi nguồn TMDB/điều kiện sử dụng.
- Splash in-app + PWA cache + trang launcher tĩnh riêng để khởi động backend từ lần truy cập đầu tiên. HTML backend không thể hiển thị khi backend chưa phục vụ; Android cần native overlay và phiên bản APK cập nhật có chữ ký tương thích. Không dùng ping giữ Render thức liên tục hoặc đổi gói.
- Ước tính tiến trình từ thời gian (tối đa 90% khi chờ); chỉ hoàn thành sau tín hiệu sẵn sàng xác minh được, warm start không chờ ép buộc. Sau 90 giây hiển thị thử lại, phân biệt offline; không xem 429/trang HTML proxy là API ready.

## Non-goals
Không đặt vé, không hứa lịch suất chiếu hôm nay; không đưa phim chưa có nguồn online hợp lệ vào HLS; không thay đổi phí hosting hoặc ký APK giả, không xóa dữ liệu app.
