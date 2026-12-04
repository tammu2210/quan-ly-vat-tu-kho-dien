# Theo dõi vật tư kho điện cho đội thi công

## Chạy
Cần Node.js 22.13 trở lên, không cần cài thư viện.

    npm start      # mở http://localhost:3000
    npm test

## Tài khoản mẫu (mật khẩu 123456, chỉ dùng để demo)
quanly · thukho · doitruong

## Cấu trúc
- src/server.js: Controller (REST API)
- src/service.js: nghiệp vụ, phân quyền
- src/repository.js, src/db.js: dữ liệu (SQLite, file data.db)
- public/: giao diện web

## Đã có
Đăng nhập, phân quyền, yêu cầu - duyệt - xuất - nhận, nhập kho, hoàn trả, điều chỉnh, báo cáo sử dụng, đối soát và cảnh báo hao hụt.

## Chưa có
Quản lý người dùng, công trình, định mức, danh mục vật tư trên giao diện; kiểm kê; tải ảnh minh chứng; quét QR; xuất Excel.
