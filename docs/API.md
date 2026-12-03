# Lamlable — REST API `/api/v1`

## Auth (`/api/v1/auth`)
- `POST /api/v1/auth/login` — Đăng nhập, trả về Bearer token + HttpOnly cookie `ll_session`.
- `POST /api/v1/auth/logout` — Thu hồi phiên đăng nhập.
- `GET /api/v1/auth/session` — Kiểm tra phiên hiện tại & danh sách quyền.
- `POST /api/v1/auth/change-password` — Đổi mật khẩu.

## Public (`/api/v1/public`)
- `GET /api/v1/public/site` — Lấy cấu hình thương hiệu, banner, danh mục, sản phẩm nổi bật/mới.
- `GET /api/v1/public/categories` — Danh mục đang kích hoạt.
- `GET /api/v1/public/products` — Tìm kiếm, lọc danh mục, lọc nổi bật, sắp xếp.
- `GET /api/v1/public/products/:slug` — Chi tiết sản phẩm, ảnh, thông số, sản phẩm liên quan.
- `POST /api/v1/public/orders` — Tạo đơn đặt hàng (đa dòng sản phẩm, nhiều file, tọa độ bản đồ).
- `POST /api/v1/public/consultations` — Tạo yêu cầu tư vấn.
- `POST /api/v1/public/orders/lookup` — Tra cứu đơn hàng ràng buộc `(order_code + phone)` hoặc `(order_id + order_code)`.
- `POST /api/v1/public/files/upload` — Upload nhiều file thiết kế (kiểm tra dung lượng & magic bytes).
- `POST /api/v1/public/ai/sessions` | `GET /api/v1/public/ai/sessions/:id` | `POST .../messages` | `POST .../handoff`

## Admin (`/api/v1/admin`)
Tất cả endpoint đều kiểm tra session + RBAC tại Backend (`worker/lib/rbac.js`):
- `/api/v1/admin/dashboard`
- `/api/v1/admin/categories`, `/api/v1/admin/products`
- `/api/v1/admin/orders`, `/api/v1/admin/orders/:id/status`, `/assign`, `/notes`, `/quotes`, `/items`, `/export`
- `/api/v1/admin/customers`
- `/api/v1/admin/users`, `/api/v1/admin/roles`, `/api/v1/admin/permissions` (Super Admin protected)
- `/api/v1/admin/ai/knowledge`, `/api/v1/admin/ai/handoffs`, `/api/v1/admin/ai/settings`
- `/api/v1/admin/settings`, `/api/v1/admin/banners`, `/api/v1/admin/email-logs`, `/api/v1/admin/audit-logs`
