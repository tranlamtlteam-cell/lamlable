# Lamlable — Phân quyền hệ thống (RBAC)

Định nghĩa đầy đủ tại [rbac.js](file:///d:/Kiet_Software/Lamlable/worker/lib/rbac.js).

- **Super Admin (`is_super_admin = 1`)**: Toàn quyền hệ thống, là vai trò duy nhất được tạo/sửa/khóa/xóa tài khoản nhân viên và cấp quyền. Tài khoản Super Admin được bảo vệ không thể bị khóa hoặc xóa.
- **Phạm vi dữ liệu (`data_scope`)**:
  - `all`: Xem tất cả đơn hàng.
  - `assigned`: Chỉ xem và cập nhật các đơn hàng được phân công cho nhân viên đó.
- **Nhóm quyền chi tiết**:
  - `products.view`, `products.create`, `products.update`, `products.delete`, `products.toggle_visibility`
  - `categories.view`, `categories.manage`
  - `orders.view`, `orders.create`, `orders.update`, `orders.assign`, `orders.delete`, `orders.export`
  - `customers.view`, `customers.update`, `customers.export`
  - `employees.view`, `employees.create`, `employees.update`, `employees.delete`
  - `settings.view`, `settings.update`
  - `ai.view`, `ai.manage`, `ai.knowledge.manage`
  - `files.view`, `files.delete`, `audit.view`
