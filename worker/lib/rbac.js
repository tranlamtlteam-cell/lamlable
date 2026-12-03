import { HttpError } from "./http.js";
import { getSessionUser } from "./auth.js";

export const ALL_PERMISSIONS = [
  // Products
  { code: "products.view", module: "products", name: "Xem sản phẩm" },
  { code: "products.create", module: "products", name: "Thêm sản phẩm" },
  { code: "products.update", module: "products", name: "Sửa sản phẩm" },
  { code: "products.delete", module: "products", name: "Xóa sản phẩm" },
  { code: "products.toggle_visibility", module: "products", name: "Ẩn/hiện sản phẩm" },
  // Categories
  { code: "categories.view", module: "categories", name: "Xem danh mục" },
  { code: "categories.manage", module: "categories", name: "Quản lý danh mục" },
  // Orders
  { code: "orders.view", module: "orders", name: "Xem đơn hàng" },
  { code: "orders.create", module: "orders", name: "Tạo đơn hàng" },
  { code: "orders.update", module: "orders", name: "Cập nhật đơn hàng" },
  { code: "orders.assign", module: "orders", name: "Phân công nhân viên" },
  { code: "orders.delete", module: "orders", name: "Xóa đơn hàng" },
  { code: "orders.export", module: "orders", name: "Xuất dữ liệu đơn hàng" },
  // Customers
  { code: "customers.view", module: "customers", name: "Xem khách hàng" },
  { code: "customers.update", module: "customers", name: "Cập nhật khách hàng" },
  { code: "customers.export", module: "customers", name: "Xuất dữ liệu khách hàng" },
  // Employees & Roles
  { code: "employees.view", module: "employees", name: "Xem nhân viên" },
  { code: "employees.create", module: "employees", name: "Tạo nhân viên" },
  { code: "employees.update", module: "employees", name: "Cập nhật nhân viên" },
  { code: "employees.delete", module: "employees", name: "Xóa nhân viên" },
  // Settings & Content
  { code: "settings.view", module: "settings", name: "Xem cấu hình & nội dung" },
  { code: "settings.update", module: "settings", name: "Cập nhật cấu hình & nội dung" },
  // AI
  { code: "ai.view", module: "ai", name: "Xem AI & hội thoại" },
  { code: "ai.manage", module: "ai", name: "Quản lý cấu hình AI & tiếp nhận chat" },
  { code: "ai.knowledge.manage", module: "ai", name: "Quản lý kiến thức AI" },
  // Files & Audit
  { code: "files.view", module: "files", name: "Xem file thiết kế" },
  { code: "files.delete", module: "files", name: "Xóa file" },
  { code: "audit.view", module: "audit", name: "Xem nhật ký hoạt động" },
];

export async function getUserPermissions(db, user) {
  if (!user) return [];
  if (user.is_super_admin) {
    return ALL_PERMISSIONS.map((p) => p.code);
  }

  const { results: rolePerms } = await db
    .prepare(
      `SELECT DISTINCT p.code
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = ?`,
    )
    .bind(user.id)
    .all();

  const permSet = new Set((rolePerms || []).map((r) => r.code));

  const { results: userOverrides } = await db
    .prepare(
      `SELECT p.code, up.granted
       FROM user_permissions up
       JOIN permissions p ON p.id = up.permission_id
       WHERE up.user_id = ?`,
    )
    .bind(user.id)
    .all();

  for (const row of userOverrides || []) {
    if (row.granted) permSet.add(row.code);
    else permSet.delete(row.code);
  }

  return Array.from(permSet);
}

export async function requireAuth(db, request) {
  const user = await getSessionUser(db, request);
  if (!user) {
    throw new HttpError(401, "Vui lòng đăng nhập để tiếp tục");
  }
  const permissions = await getUserPermissions(db, user);
  return { user, permissions };
}

export async function requirePermission(db, request, permCode) {
  const ctx = await requireAuth(db, request);
  if (ctx.user.is_super_admin) return ctx;
  if (!ctx.permissions.includes(permCode)) {
    throw new HttpError(403, `Bạn không có quyền thực hiện thao tác này (${permCode})`);
  }
  return ctx;
}

export async function requireAnyPermission(db, request, permCodes) {
  const ctx = await requireAuth(db, request);
  if (ctx.user.is_super_admin) return ctx;
  if (!permCodes.some((code) => ctx.permissions.includes(code))) {
    throw new HttpError(403, "Bạn không có quyền truy cập chức năng này");
  }
  return ctx;
}

export async function requireSuperAdmin(db, request) {
  const ctx = await requireAuth(db, request);
  if (!ctx.user.is_super_admin) {
    throw new HttpError(403, "Chỉ Super Admin mới có quyền thực hiện thao tác này");
  }
  return ctx;
}

export async function writeAuditLog(db, { user, action, entityType, entityId = null, details = null, ip = null }) {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        user?.id || null,
        user?.full_name || user?.username || "system",
        action,
        entityType,
        entityId,
        details ? JSON.stringify(details) : null,
        ip,
      )
      .run();
  } catch {
    // Audit logging should not break primary business transaction if non-critical
  }
}
