# Lamlable — Thiết kế Cơ sở dữ liệu

Schema đầy đủ nằm tại [0001_init.sql](file:///d:/Kiet_Software/Lamlable/migrations/0001_init.sql).

## Nhóm bảng chính
1. **Tài khoản & RBAC**: `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `user_permissions`, `sessions`, `audit_logs`
2. **Sản phẩm & Danh mục**: `categories`, `products`, `product_images`, `product_attributes`, `product_related`
3. **Khách hàng & Đơn hàng**: `customers`, `orders`, `order_items` (lưu snapshot sản phẩm), `order_files`, `order_notes`, `order_history`, `order_quotes`, `order_communications`
4. **AI Chatbot**: `chat_sessions`, `chat_messages`, `ai_knowledge_sources`, `ai_knowledge_chunks`, `chat_handoffs`, `ai_settings`
5. **Cấu hình & Lưu trữ**: `system_settings`, `notification_settings`, `email_logs`, `file_assets`, `banners`, `pages`

## Nguyên tắc bảo toàn dữ liệu
- Khóa chính sử dụng UUID (`TEXT PRIMARY KEY`).
- Hỗ trợ soft-delete (`deleted_at`) cho sản phẩm, danh mục, khách hàng, đơn hàng, nhân viên, file.
- `order_items` lưu bản chụp (`product_name_snapshot`, `material_snapshot`, `size_snapshot`, `print_tech_snapshot`) để giữ nguyên lịch sử đơn hàng.
