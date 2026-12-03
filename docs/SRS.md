# Lamlable — Đặc tả Hệ thống (SRS)

## 1. Tổng quan
Hệ thống Website Kinh doanh Tem Mác & Dịch vụ In Ấn **Lamlable**, gồm:
- **Public Website (Mobile-First 360px+)**: Trang chủ động từ Admin, danh mục & tìm kiếm sản phẩm, chi tiết sản phẩm với thanh thao tác cố định trên điện thoại, form tư vấn, form đặt hàng đa sản phẩm + upload nhiều file thiết kế + chọn địa chỉ/bản đồ Leaflet, tra cứu đơn hàng theo cặp khóa bảo mật (`order_code + phone` hoặc `order_id + order_code`), và AI Chatbot tư vấn + chuyển tiếp nhân viên.
- **Admin Dashboard**: Dashboard KPI, quản lý sản phẩm & danh mục, quản lý đơn hàng theo quy trình `NEW → CONSULTING → QUOTED → CONFIRMED → PRODUCING → COMPLETED / CANCELLED`, quản lý khách hàng, quản lý nhân viên & RBAC (Super Admin protected), quản lý kiến thức AI & tiếp nhận chat, cấu hình thương hiệu/email/logs, nhật ký hoạt động.

## 2. Kiến trúc triển khai (theo chuẩn KITECH)
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui + Leaflet.
- **Backend**: Cloudflare Workers (`worker/index.js`) với REST API `/api/v1/*`.
- **Database**: Cloudflare D1 (SQLite) với schema UUID & ISO-8601 UTC (`migrations/0001_init.sql`).
- **Storage**: Cloudflare R2 (`env.R2`) hoặc D1 blob fallback khi chạy local/chưa gắn R2.
- **Email**: Resend API (`worker/services/email.js`) với `email_logs` và cơ chế thử gửi lại.
