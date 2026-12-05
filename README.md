# EWM - Quản lí vật tư kho điện

Hệ thống theo dõi vật tư điện cho đội thi công (Electrical Warehouse Management).

## Chạy
Cần Node.js 22.13 trở lên, không cần cài thư viện.

    npm start      # mở http://localhost:3000
    npm test

## Tài khoản mẫu (mật khẩu 123456, chỉ dùng để demo)
quanly · thukho · doitruong

## Công nghệ
HTML, CSS, JavaScript; Node.js (module http); SQLite.

## Cấu trúc
- src/server.js: Controller (REST API)
- src/service.js: nghiệp vụ, phân quyền
- src/repository.js, src/db.js: dữ liệu (file data.db)
- src/qr.js, src/xlsx.js: tạo mã QR, xuất Excel
- src/vendor/: bộ tạo mã QR mã nguồn mở (MIT)
- public/: giao diện web
- test/: kiểm thử

## Chức năng
- Đăng nhập, phân quyền 3 vai trò
- Yêu cầu, duyệt, xuất kho, xác nhận nhận hàng
- Nhập kho, hoàn trả, điều chỉnh, kiểm kê
- Báo cáo sử dụng kèm ảnh minh chứng
- Đối soát và cảnh báo hao hụt
- Quản lý vật tư, công trình, định mức, người dùng
- Tạo, in nhãn mã QR và tra cứu theo mã
- Xuất báo cáo Excel

## Hạn chế
- Chưa quét mã QR bằng camera
- Chưa xóa được vật tư, công trình, người dùng
- Chỉ chạy trên máy cục bộ (localhost)
