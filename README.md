# Lamlable — Hệ thống Website Kinh doanh Tem Mác & In Ấn

## Cài đặt & Chạy Local
1. Cài dependencies: `npm install`
2. Áp dụng migration D1 local: `npm run db:local`
3. Chạy build & preview với Cloudflare Worker:
   - `npm run build`
   - `npx wrangler dev`
4. Chạy kiểm thử & kiểm tra kiểu:
   - `npm run typecheck`
   - `npm test`

## Tài khoản Super Admin mặc định (Local/Khởi tạo)
- **Username**: `admin`
- **Password**: `Lamlable@2026` (hoặc cấu hình biến môi trường `ADMIN_DEFAULT_PASSWORD`)
- Khuyến nghị đổi mật khẩu ngay sau khi đăng nhập lần đầu tại `/admin`.

## Triển khai Cloudflare Workers
1. Tạo D1 database: `npx wrangler d1 create lamlable` và cập nhật `database_id` vào `wrangler.jsonc`.
2. (Tùy chọn) Gắn R2 bucket `R2` trong `wrangler.jsonc` để lưu file thiết kế dung lượng lớn.
3. Chạy migration remote: `npm run db:remote`
4. Deploy: `npm run deploy`
