---
name: CPMV Play
description: Giao diện xem phim tiếng Việt cho web và app, nền tối và điểm nhấn tím nhạt.
colors:
  primary: "#B9A3F5"
  on-primary: "#181222"
  background: "#101014"
  surface: "#1A1920"
  surface-raised: "#22212A"
  outline: "#34313E"
  on-surface: "#F4F2F7"
  on-surface-muted: "#ADA8B8"
  selected-surface: "#2B233D"
  selected-outline: "#76649C"
typography:
  body:
    fontFamily: Be Vietnam Pro
  title:
    fontFamily: Be Vietnam Pro
    fontWeight: 700
rounded:
  panel: 18px
  episode: 10px
spacing:
  episode-gap: 10px
  desktop-player-gap: 20px
---

# CPMV Play

## Overview

Thiết kế một màn hình CPMV Play bằng tiếng Việt. Dùng ảnh chụp đúng nền tảng để đối chiếu logo, kích thước và vị trí của các thành phần chung. Chỉ thay đổi vùng nội dung được nêu trong yêu cầu. Thứ tự ưu tiên là các quy tắc điều hướng trong tệp này, ảnh tham chiếu CPMV Play của nền tảng đang thiết kế, rồi ý tưởng bố cục từ các ảnh khác.

## Colors

Dùng nền tối `background`, mặt thẻ `surface` và lớp nổi `surface-raised`. Viền mặc định dùng `outline`. Chữ chính dùng `on-surface`, mô tả và thông tin phụ dùng `on-surface-muted`. Nút chính có nền `primary` và chữ `on-primary`. Tập đang phát có nền `selected-surface`, viền `selected-outline` và nhãn **Đang phát** khi có trạng thái thực.

## Typography

Dùng Be Vietnam Pro với các độ đậm 400, 500, 600, 700 và 800 theo UI hiện tại. Tên phim là tiêu đề chính. Tên tập, mùa, thời lượng và tiến độ xem có thứ bậc riêng. Giữ nguyên dấu tiếng Việt. Cho phép tên phim dài xuống dòng ở màn hình hẹp.

## Layout

### Web

**Bắt buộc giữ nguyên navbar web CPMV Play.** Logo ở trái. Nhóm danh mục theo thứ tự **Khám phá → Phim bộ → Phim lẻ → Chiếu rạp**. Nhóm tiện ích bên phải có ô **Tìm phim…**, **Tủ phim**, **Xem tiếp** và nút cài app khi có sẵn. Giữ vị trí, thứ tự, nhãn, icon, trạng thái đang chọn và cách co giãn của navbar theo ảnh tham chiếu. Mọi đề xuất bố cục mới chỉ áp dụng dưới navbar.

Chiều rộng tối đa của khung nội dung là 1568 px. Lề ngang dùng `clamp(20px, 4.5vw, 72px)` trước các điều chỉnh theo kích thước màn hình. Dùng mốc 1440 px để xem trước desktop.

### App

**Bắt buộc giữ nguyên bottom tab của app CPMV Play.** Năm tab theo thứ tự **Khám phá → Phim bộ → Tìm kiếm → Xem tiếp → Tủ phim**. Giữ icon, nhãn, trạng thái đang chọn, huy hiệu số phim đã lưu, khoảng an toàn ở đáy màn hình và quy tắc ẩn hoặc hiện của UI hiện tại. Mọi đề xuất bố cục mới chỉ áp dụng trong phần nội dung. Dùng mốc 390 px để xem trước app.

### Màn hình xem phim bộ

- Web từ 980 px đặt trình phát bên trái và danh sách tập cuộn riêng bên phải. Cột danh sách rộng tối thiểu 320 px, khoảng cách hai cột là 20 px.
- App và màn hình hẹp đặt danh sách tập dưới video. Dùng danh sách dọc để người xem đọc được tên tập và chọn tập bằng cảm ứng.
- Dòng tập có ảnh ngang 16:9 khi nguồn cung cấp. Khi thiếu ảnh, hiển thị số tập trong ô cùng kích thước. Hiển thị thời lượng, tiến độ và trạng thái xem khi có dữ liệu.
- Nhóm chọn mùa, chọn phiên bản và chuyển tập dùng các thành phần tương ứng đang có. Giữ cách bố trí riêng của phim lẻ.

## Components

- Web hiện dùng React và các thành phần Button, Pressable, Icon từ Gluestack UI. Mô phỏng hình thức của nút và icon hiện tại để bản thiết kế dễ triển khai.
- Ưu tiên một nút chính rõ ràng cho thao tác như **Xem phim** hoặc **Xem tiếp**. Nút phụ dùng nền tối và viền mảnh. Giữ trạng thái focus bàn phím dễ nhận biết.
- Dùng ảnh phim từ danh mục. Dữ liệu mẫu về lượt xem, chất lượng hoặc thời lượng phải được nhận biết là minh họa khi cần dùng trong mockup.

## Yêu cầu tạo màn hình trong Stitch

Tạo đúng một màn hình theo yêu cầu. Chọn web desktop hoặc app mobile trước khi tạo. Dùng ảnh CPMV Play đính kèm để đối chiếu màu, bố cục và điều hướng. Giữ nguyên navbar web hoặc bottom tab app theo đúng nền tảng. Hoàn thiện vùng nội dung được yêu cầu và xuất bản xem trước để duyệt.
