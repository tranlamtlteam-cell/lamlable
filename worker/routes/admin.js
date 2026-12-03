import { HttpError, generateOrderCode, getClientIp, json, nowIso, parseJson, parseJsonSafe, slugify } from "../lib/http.js";
import { normalizeVietnamese } from "../lib/ai-tools.js";
import { hashPassword } from "../lib/auth.js";
import {
  requireAnyPermission,
  requireAuth,
  requirePermission,
  requireSuperAdmin,
  writeAuditLog,
} from "../lib/rbac.js";
import { retryEmailLog, sendTransactionalEmail } from "../services/email.js";
import { signFileToken } from "./files.js";

const VALID_ORDER_STATUSES = [
  "NEW",
  "CONSULTING",
  "QUOTED",
  "CONFIRMED",
  "PRODUCING",
  "COMPLETED",
  "CANCELLED",
];

function csvEscape(v) {
  const s = String(v ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function handleAdminRoutes(request, env, url) {
  const db = env.DB;
  const ip = getClientIp(request);

  // =========================================================================
  // 1. DASHBOARD
  // =========================================================================
  if (url.pathname === "/api/v1/admin/dashboard" && request.method === "GET") {
    const { user } = await requireAuth(db, request);
    const fromParam = String(url.searchParams.get("from") || "").trim();
    const toParam = String(url.searchParams.get("to") || "").trim();

    const scopeFilter =
      !user.is_super_admin && user.data_scope === "assigned"
        ? " AND assigned_staff_id = ?"
        : "";
    const scopeBind = scopeFilter ? [user.id] : [];

    let dateFilter = "";
    const dateBind = [];
    if (/^\d{4}-\d{2}-\d{2}$/.test(fromParam)) {
      dateFilter += " AND date(created_at) >= ?";
      dateBind.push(fromParam);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
      dateFilter += " AND date(created_at) <= ?";
      dateBind.push(toParam);
    }

    const combinedFilter = `${scopeFilter}${dateFilter}`;
    const combinedBind = [...scopeBind, ...dateBind];

    const { results: statusCounts } = await db
      .prepare(
        `SELECT status, COUNT(*) AS cnt,
                COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN COALESCE(quoted_total, 0) ELSE 0 END), 0) AS realized_revenue
         FROM orders
         WHERE deleted_at IS NULL ${combinedFilter}
         GROUP BY status`,
      )
      .bind(...combinedBind)
      .all();

    const byStatus = {};
    let totalOrders = 0;
    let totalRevenue = 0;
    let processingOrders = 0;
    let completedOrders = 0;
    let cancelledOrders = 0;
    for (const r of statusCounts || []) {
      byStatus[r.status] = r.cnt;
      totalOrders += r.cnt;
      if (r.status === "COMPLETED") {
        completedOrders += r.cnt;
        totalRevenue += Number(r.realized_revenue || 0);
      } else if (r.status === "CANCELLED") {
        cancelledOrders += r.cnt;
      } else {
        processingOrders += r.cnt;
      }
    }

    const timeStats = await db
      .prepare(
        `SELECT
           SUM(CASE WHEN date(created_at) = date('now') THEN 1 ELSE 0 END) AS today_count,
           SUM(CASE WHEN datetime(created_at) >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS week_count,
           SUM(CASE WHEN datetime(created_at) >= datetime('now', '-30 days') THEN 1 ELSE 0 END) AS month_count
         FROM orders
         WHERE deleted_at IS NULL ${scopeFilter}`,
      )
      .bind(...scopeBind)
      .first();

    const customerCount = await db
      .prepare("SELECT COUNT(*) AS cnt FROM customers WHERE deleted_at IS NULL")
      .first();
    const productCount = await db
      .prepare("SELECT COUNT(*) AS cnt FROM products WHERE deleted_at IS NULL")
      .first();
    const pendingHandoffs = await db
      .prepare("SELECT COUNT(*) AS cnt FROM chat_handoffs WHERE status = 'PENDING'")
      .first();

    const { results: recentOrders } = await db
      .prepare(
        `SELECT o.id, o.order_code, o.order_type, o.customer_name, o.customer_phone, o.status, o.created_at,
                u.full_name AS assigned_staff_name
         FROM orders o
         LEFT JOIN users u ON u.id = o.assigned_staff_id
         WHERE o.deleted_at IS NULL ${scopeFilter.replace("assigned_staff_id", "o.assigned_staff_id")}
         ORDER BY o.created_at DESC
         LIMIT 8`,
      )
      .bind(...scopeBind)
      .all();

    // Revenue & Orders by day, month, year, staff, product (ONLY COMPLETED orders count toward realized revenue)
    const { results: ordersByDay } = await db
      .prepare(
        `SELECT date(created_at) AS label,
                SUM(CASE WHEN order_type = 'order' THEN 1 ELSE 0 END) AS orders,
                SUM(CASE WHEN order_type = 'consultation' THEN 1 ELSE 0 END) AS consultations,
                COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN COALESCE(quoted_total, 0) ELSE 0 END), 0) AS revenue
         FROM orders
         WHERE deleted_at IS NULL ${dateFilter ? dateFilter : "AND datetime(created_at) >= datetime('now', '-14 days')"} ${scopeFilter}
         GROUP BY date(created_at)
         ORDER BY label ASC`,
      )
      .bind(...(dateFilter ? [...dateBind, ...scopeBind] : scopeBind))
      .all();

    const { results: ordersByMonth } = await db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS label,
                SUM(CASE WHEN order_type = 'order' THEN 1 ELSE 0 END) AS orders,
                SUM(CASE WHEN order_type = 'consultation' THEN 1 ELSE 0 END) AS consultations,
                COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN COALESCE(quoted_total, 0) ELSE 0 END), 0) AS revenue
         FROM orders
         WHERE deleted_at IS NULL ${dateFilter ? dateFilter : "AND datetime(created_at) >= datetime('now', '-12 months')"} ${scopeFilter}
         GROUP BY strftime('%Y-%m', created_at)
         ORDER BY label ASC`,
      )
      .bind(...(dateFilter ? [...dateBind, ...scopeBind] : scopeBind))
      .all();

    const { results: revenueByYear } = await db
      .prepare(
        `SELECT strftime('%Y', created_at) AS label,
                COUNT(*) AS completed_orders,
                COALESCE(SUM(COALESCE(quoted_total, 0)), 0) AS revenue
         FROM orders
         WHERE deleted_at IS NULL AND status = 'COMPLETED' ${combinedFilter}
         GROUP BY strftime('%Y', created_at)
         ORDER BY label ASC`,
      )
      .bind(...combinedBind)
      .all();

    const { results: revenueByStaff } = await db
      .prepare(
        `SELECT COALESCE(u.full_name, 'Chưa phân công') AS staff_name,
                COUNT(*) AS completed_orders,
                COALESCE(SUM(COALESCE(o.quoted_total, 0)), 0) AS revenue
         FROM orders o
         LEFT JOIN users u ON u.id = o.assigned_staff_id
         WHERE o.deleted_at IS NULL AND o.status = 'COMPLETED' ${combinedFilter.replace(/assigned_staff_id/g, "o.assigned_staff_id").replace(/created_at/g, "o.created_at")}
         GROUP BY o.assigned_staff_id, u.full_name
         ORDER BY revenue DESC
         LIMIT 10`,
      )
      .bind(...combinedBind)
      .all();

    const { results: revenueByProduct } = await db
      .prepare(
        `SELECT oi.product_name_snapshot AS product_name,
                COUNT(DISTINCT o.id) AS order_count,
                COALESCE(SUM(COALESCE(oi.line_total, 0)), 0) AS revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.deleted_at IS NULL AND o.status = 'COMPLETED' ${combinedFilter.replace(/assigned_staff_id/g, "o.assigned_staff_id").replace(/created_at/g, "o.created_at")}
         GROUP BY oi.product_name_snapshot
         ORDER BY revenue DESC
         LIMIT 10`,
      )
      .bind(...combinedBind)
      .all();

    // Traffic & Searches analytics
    const trafficTotals = await db
      .prepare(
        `SELECT
           SUM(CASE WHEN event_type IN ('page_view', 'product_view') THEN 1 ELSE 0 END) AS total_views,
           COUNT(DISTINCT CASE WHEN event_type IN ('page_view', 'product_view') THEN visitor_id END) AS unique_visitors,
           SUM(CASE WHEN event_type = 'search' THEN 1 ELSE 0 END) AS total_searches
         FROM analytics_events`,
      )
      .first()
      .catch(() => ({ total_views: 0, unique_visitors: 0, total_searches: 0 }));

    const { results: trafficByDay } = await db
      .prepare(
        `SELECT date(created_at) AS label,
                SUM(CASE WHEN event_type IN ('page_view', 'product_view') THEN 1 ELSE 0 END) AS views,
                COUNT(DISTINCT CASE WHEN event_type IN ('page_view', 'product_view') THEN visitor_id END) AS visitors,
                SUM(CASE WHEN event_type = 'search' THEN 1 ELSE 0 END) AS searches
         FROM analytics_events
         WHERE datetime(created_at) >= datetime('now', '-14 days')
         GROUP BY date(created_at)
         ORDER BY label ASC`,
      )
      .all()
      .catch(() => ({ results: [] }));

    const { results: trafficByMonth } = await db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS label,
                SUM(CASE WHEN event_type IN ('page_view', 'product_view') THEN 1 ELSE 0 END) AS views,
                COUNT(DISTINCT CASE WHEN event_type IN ('page_view', 'product_view') THEN visitor_id END) AS visitors,
                SUM(CASE WHEN event_type = 'search' THEN 1 ELSE 0 END) AS searches
         FROM analytics_events
         WHERE datetime(created_at) >= datetime('now', '-6 months')
         GROUP BY strftime('%Y-%m', created_at)
         ORDER BY label ASC`,
      )
      .all()
      .catch(() => ({ results: [] }));

    const { results: topSearches } = await db
      .prepare(
        `SELECT search_query AS query, COUNT(*) AS count
         FROM analytics_events
         WHERE event_type = 'search' AND search_query IS NOT NULL AND search_query != ''
         GROUP BY search_query
         ORDER BY count DESC
         LIMIT 8`,
      )
      .all()
      .catch(() => ({ results: [] }));

    const unreadChatsRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM chat_handoffs h
         WHERE h.status = 'PENDING'
            OR (h.status = 'CLAIMED' AND (
              SELECT cm.sender_type FROM chat_messages cm
              WHERE cm.session_id = h.session_id
              ORDER BY cm.created_at DESC LIMIT 1
            ) = 'user')`,
      )
      .first()
      .catch(() => ({ cnt: 0 }));

    const latestUserChatRow = await db
      .prepare(
        `SELECT MAX(cm.created_at) AS latest_at
         FROM chat_messages cm
         JOIN chat_sessions cs ON cs.id = cm.session_id
         WHERE cs.mode = 'human' AND cm.sender_type = 'user'`,
      )
      .first()
      .catch(() => ({ latest_at: null }));

    return json({
      kpis: {
        total_orders: totalOrders,
        processing_orders: processingOrders,
        completed_orders: completedOrders,
        cancelled_orders: cancelledOrders,
        total_revenue: totalRevenue,
        by_status: byStatus,
        today_orders: timeStats?.today_count || 0,
        week_orders: timeStats?.week_count || 0,
        month_orders: timeStats?.month_count || 0,
        total_customers: customerCount?.cnt || 0,
        total_products: productCount?.cnt || 0,
        pending_handoffs: unreadChatsRow?.cnt ?? pendingHandoffs?.cnt ?? 0,
        latest_user_chat_at: latestUserChatRow?.latest_at || null,
        total_views: trafficTotals?.total_views || 0,
        unique_visitors: trafficTotals?.unique_visitors || 0,
        total_searches: trafficTotals?.total_searches || 0,
      },
      charts: {
        orders_by_day: ordersByDay || [],
        orders_by_month: ordersByMonth || [],
        revenue_by_year: revenueByYear || [],
        revenue_by_staff: revenueByStaff || [],
        revenue_by_product: revenueByProduct || [],
        traffic_by_day: trafficByDay || [],
        traffic_by_month: trafficByMonth || [],
        top_searches: topSearches || [],
      },
      recent_orders: recentOrders || [],
    });
  }

  // =========================================================================
  // 2. CATEGORIES
  // =========================================================================
  if (url.pathname === "/api/v1/admin/categories" && request.method === "GET") {
    await requireAnyPermission(db, request, ["categories.view", "categories.manage", "products.view"]);
    const { results } = await db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.deleted_at IS NULL) AS product_count
         FROM categories c
         WHERE c.deleted_at IS NULL
         ORDER BY c.sort_order ASC, c.name ASC`,
      )
      .all();
    return json({ categories: results || [] });
  }

  if (url.pathname === "/api/v1/admin/categories" && request.method === "POST") {
    const { user } = await requirePermission(db, request, "categories.manage");
    const body = await parseJson(request);
    const name = String(body?.name || "").trim();
    if (!name) throw new HttpError(400, "Tên danh mục không được để trống");
    const slug = slugify(body?.slug || name) || `cat-${Date.now()}`;
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO categories (id, name, slug, description, image_url, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        name,
        slug,
        body?.description || null,
        body?.image_url || null,
        Number(body?.sort_order || 0),
        body?.is_active === false ? 0 : 1,
      )
      .run();
    await writeAuditLog(db, { user, action: "CREATE_CATEGORY", entityType: "category", entityId: id, ip });
    return json({ id, slug }, 201);
  }

  const catMatch = url.pathname.match(/^\/api\/v1\/admin\/categories\/([a-zA-Z0-9-]+)$/);
  if (catMatch && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "categories.manage");
    const id = catMatch[1];
    const body = await parseJson(request);
    await db
      .prepare(
        `UPDATE categories
         SET name = COALESCE(?, name),
             slug = COALESCE(?, slug),
             description = ?,
             image_url = ?,
             sort_order = COALESCE(?, sort_order),
             is_active = COALESCE(?, is_active),
             updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(
        body?.name ? String(body.name).trim() : null,
        body?.slug ? slugify(body.slug) : null,
        body?.description ?? null,
        body?.image_url ?? null,
        body?.sort_order !== undefined ? Number(body.sort_order) : null,
        body?.is_active !== undefined ? (body.is_active ? 1 : 0) : null,
        nowIso(),
        id,
      )
      .run();
    await writeAuditLog(db, { user, action: "UPDATE_CATEGORY", entityType: "category", entityId: id, ip });
    return json({ ok: true });
  }

  if (catMatch && request.method === "DELETE") {
    const { user } = await requirePermission(db, request, "categories.manage");
    const id = catMatch[1];
    await db
      .prepare("UPDATE categories SET deleted_at = ?, is_active = 0 WHERE id = ?")
      .bind(nowIso(), id)
      .run();
    await writeAuditLog(db, { user, action: "DELETE_CATEGORY", entityType: "category", entityId: id, ip });
    return json({ ok: true });
  }

  // =========================================================================
  // 3. PRODUCTS
  // =========================================================================
  if (url.pathname === "/api/v1/admin/products" && request.method === "GET") {
    await requirePermission(db, request, "products.view");
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const categoryId = url.searchParams.get("category_id") || "";

    let sql = `
      SELECT p.*, c.name AS category_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.deleted_at IS NULL
    `;
    const binds = [];
    if (categoryId) {
      sql += " AND p.category_id = ?";
      binds.push(categoryId);
    }
    if (q) {
      sql += " AND (LOWER(p.name) LIKE ? OR LOWER(COALESCE(p.material, '')) LIKE ?)";
      binds.push(`%${q}%`, `%${q}%`);
    }
    sql += " ORDER BY p.sort_order ASC, p.created_at DESC";
    const { results } = await db.prepare(sql).bind(...binds).all();
    return json({ products: results || [] });
  }

  if (url.pathname === "/api/v1/admin/products" && request.method === "POST") {
    const { user } = await requirePermission(db, request, "products.create");
    const body = await parseJson(request);
    const name = String(body?.name || "").trim();
    if (!name) throw new HttpError(400, "Tên sản phẩm không được để trống");

    const id = crypto.randomUUID();
    let slug = slugify(body?.slug || name) || `sp-${Date.now()}`;
    const existingSlug = await db.prepare("SELECT id FROM products WHERE slug = ?").bind(slug).first();
    if (existingSlug) slug = `${slug}-${id.slice(0, 4)}`;

    await db
      .prepare(
        `INSERT INTO products (
          id, product_code, category_id, name, slug, short_description, description,
          material, dimensions, print_technology, features, applications,
          price_display, base_price, original_price, thumbnail_url, video_url,
          is_featured, is_new, is_visible, auto_slide_images, autoplay_video, show_in_gallery, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        body?.product_code || null,
        body?.category_id || null,
        name,
        slug,
        body?.short_description || null,
        body?.description || null,
        body?.material || null,
        body?.dimensions || null,
        body?.print_technology || null,
        body?.features || null,
        body?.applications || null,
        body?.price_display || "Liên hệ báo giá",
        body?.base_price ? Number(body.base_price) : null,
        body?.original_price ? Number(body.original_price) : null,
        body?.thumbnail_url || null,
        body?.video_url || null,
        body?.is_featured ? 1 : 0,
        body?.is_new === false || body?.is_new === 0 ? 0 : 1,
        body?.is_visible === false || body?.is_visible === 0 ? 0 : 1,
        body?.auto_slide_images === false || body?.auto_slide_images === 0 ? 0 : 1,
        body?.autoplay_video === false || body?.autoplay_video === 0 ? 0 : 1,
        body?.show_in_gallery === false || body?.show_in_gallery === 0 ? 0 : 1,
        Number(body?.sort_order || 0),
      )
      .run();

    const mediaItems = Array.isArray(body?.media)
      ? body.media
      : Array.isArray(body?.images)
        ? body.images.map((url, idx) => ({ image_url: url, media_type: "image", sort_order: idx }))
        : [];
    for (let i = 0; i < mediaItems.length; i++) {
      const m = mediaItems[i];
      if (!m?.image_url) continue;
      await db
        .prepare(
          `INSERT INTO product_images (id, product_id, image_url, alt_text, sort_order, media_type, media_role, poster_url, is_visible, is_primary)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          id,
          m.image_url,
          m.alt_text || null,
          i,
          m.media_type === "video" ? "video" : "image",
          m.media_role || "gallery",
          m.poster_url || null,
          m.is_visible === 0 || m.is_visible === false ? 0 : 1,
          m.is_primary ? 1 : 0,
        )
        .run();
    }

    await writeAuditLog(db, { user, action: "CREATE_PRODUCT", entityType: "product", entityId: id, details: { name }, ip });
    return json({ id, slug }, 201);
  }

  const prodDetailMatch = url.pathname.match(/^\/api\/v1\/admin\/products\/([a-zA-Z0-9-]+)$/);
  if (prodDetailMatch && request.method === "GET") {
    await requirePermission(db, request, "products.view");
    const id = prodDetailMatch[1];
    const product = await db.prepare("SELECT * FROM products WHERE id = ? AND deleted_at IS NULL").bind(id).first();
    if (!product) throw new HttpError(404, "Không tìm thấy sản phẩm");
    const { results: images } = await db
      .prepare("SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC")
      .bind(id)
      .all();
    const { results: attributes } = await db
      .prepare("SELECT * FROM product_attributes WHERE product_id = ? ORDER BY sort_order ASC")
      .bind(id)
      .all();
    return json({ product, images: images || [], attributes: attributes || [] });
  }

  if (prodDetailMatch && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "products.update");
    const id = prodDetailMatch[1];
    const body = await parseJson(request);
    await db
      .prepare(
        `UPDATE products
         SET product_code = ?,
             category_id = ?,
             name = COALESCE(?, name),
             short_description = ?,
             description = ?,
             material = ?,
             dimensions = ?,
             print_technology = ?,
             features = ?,
             applications = ?,
             price_display = COALESCE(?, price_display),
             base_price = ?,
             original_price = ?,
             thumbnail_url = ?,
             video_url = ?,
             is_featured = COALESCE(?, is_featured),
             is_new = COALESCE(?, is_new),
             is_visible = COALESCE(?, is_visible),
             auto_slide_images = COALESCE(?, auto_slide_images),
             autoplay_video = COALESCE(?, autoplay_video),
             show_in_gallery = COALESCE(?, show_in_gallery),
             sort_order = COALESCE(?, sort_order),
             updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(
        body?.product_code ?? null,
        body?.category_id ?? null,
        body?.name ? String(body.name).trim() : null,
        body?.short_description ?? null,
        body?.description ?? null,
        body?.material ?? null,
        body?.dimensions ?? null,
        body?.print_technology ?? null,
        body?.features ?? null,
        body?.applications ?? null,
        body?.price_display || null,
        body?.base_price ? Number(body.base_price) : null,
        body?.original_price ? Number(body.original_price) : null,
        body?.thumbnail_url ?? null,
        body?.video_url ?? null,
        body?.is_featured !== undefined ? (body.is_featured ? 1 : 0) : null,
        body?.is_new !== undefined ? (body.is_new ? 1 : 0) : null,
        body?.is_visible !== undefined ? (body.is_visible ? 1 : 0) : null,
        body?.auto_slide_images !== undefined ? (body.auto_slide_images ? 1 : 0) : null,
        body?.autoplay_video !== undefined ? (body.autoplay_video ? 1 : 0) : null,
        body?.show_in_gallery !== undefined ? (body.show_in_gallery ? 1 : 0) : null,
        body?.sort_order !== undefined ? Number(body.sort_order) : null,
        nowIso(),
        id,
      )
      .run();

    if (body?.created_at) {
      await db.prepare("UPDATE products SET created_at = ? WHERE id = ?").bind(String(body.created_at), id).run();
    }

    const mediaItems = Array.isArray(body?.media)
      ? body.media
      : Array.isArray(body?.images)
        ? body.images.map((url, idx) => ({ image_url: url, media_type: "image", sort_order: idx }))
        : null;
    if (mediaItems) {
      await db.prepare("DELETE FROM product_images WHERE product_id = ?").bind(id).run();
      for (let i = 0; i < mediaItems.length; i++) {
        const m = mediaItems[i];
        if (!m?.image_url) continue;
        await db
          .prepare(
            `INSERT INTO product_images (id, product_id, image_url, alt_text, sort_order, media_type, media_role, poster_url, is_visible, is_primary)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            id,
            m.image_url,
            m.alt_text || null,
            i,
            m.media_type === "video" ? "video" : "image",
            m.media_role || "gallery",
            m.poster_url || null,
            m.is_visible === 0 || m.is_visible === false ? 0 : 1,
            m.is_primary ? 1 : 0,
          )
          .run();
      }
    }

    await writeAuditLog(db, { user, action: "UPDATE_PRODUCT", entityType: "product", entityId: id, ip });
    return json({ ok: true });
  }

  if (url.pathname === "/api/v1/admin/gallery" && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "products.update");
    const body = await parseJson(request);
    const items = Array.isArray(body?.items) ? body.items : [];
    await db
      .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('gallery_items_json', ?, ?)")
      .bind(JSON.stringify(items), nowIso())
      .run();
    await writeAuditLog(db, { user, action: "UPDATE_GALLERY", entityType: "system_settings", details: { count: items.length }, ip });
    return json({ ok: true, count: items.length });
  }

  if (url.pathname === "/api/v1/admin/products/reorder" && request.method === "PATCH") {
    const { user } = await requirePermission(db, request, "products.update");
    const body = await parseJson(request);
    const ids = Array.isArray(body?.ordered_ids) ? body.ordered_ids : [];
    for (let i = 0; i < ids.length; i++) {
      await db.prepare("UPDATE products SET sort_order = ?, updated_at = ? WHERE id = ?").bind(i, nowIso(), ids[i]).run();
    }
    await writeAuditLog(db, { user, action: "REORDER_PRODUCTS", entityType: "product", details: { count: ids.length }, ip });
    return json({ ok: true });
  }

  const prodVisMatch = url.pathname.match(/^\/api\/v1\/admin\/products\/([a-zA-Z0-9-]+)\/visibility$/);
  if (prodVisMatch && request.method === "PATCH") {
    const { user } = await requirePermission(db, request, "products.toggle_visibility");
    const id = prodVisMatch[1];
    const body = await parseJson(request);
    await db
      .prepare("UPDATE products SET is_visible = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL")
      .bind(body?.is_visible ? 1 : 0, nowIso(), id)
      .run();
    await writeAuditLog(db, {
      user,
      action: "TOGGLE_PRODUCT_VISIBILITY",
      entityType: "product",
      entityId: id,
      details: { is_visible: Boolean(body?.is_visible) },
      ip,
    });
    return json({ ok: true });
  }

  if (prodDetailMatch && request.method === "DELETE") {
    const { user } = await requirePermission(db, request, "products.delete");
    const id = prodDetailMatch[1];
    // Preserve history if product is referenced by any order_items -> soft delete
    await db
      .prepare("UPDATE products SET deleted_at = ?, is_visible = 0, updated_at = ? WHERE id = ?")
      .bind(nowIso(), nowIso(), id)
      .run();
    await writeAuditLog(db, { user, action: "SOFT_DELETE_PRODUCT", entityType: "product", entityId: id, ip });
    return json({ ok: true });
  }

  // =========================================================================
  // 4. ORDERS & CRM
  // =========================================================================
  if (url.pathname === "/api/v1/admin/orders/export" && request.method === "GET") {
    const { user } = await requirePermission(db, request, "orders.export");
    const scopeFilter = !user.is_super_admin && user.data_scope === "assigned" ? " AND o.assigned_staff_id = ?" : "";
    const binds = scopeFilter ? [user.id] : [];
    const { results } = await db
      .prepare(
        `SELECT o.order_code, o.order_type, o.customer_name, o.customer_phone, o.customer_email,
                o.status, o.quoted_total, o.source, o.created_at, u.full_name AS staff_name
         FROM orders o
         LEFT JOIN users u ON u.id = o.assigned_staff_id
         WHERE o.deleted_at IS NULL ${scopeFilter}
         ORDER BY o.created_at DESC`,
      )
      .bind(...binds)
      .all();

    const header = "Ma don,Loai,Khach hang,SDT,Email,Trang thai,Bao gia,Nguon,Nhan vien,Ngay tao";
    const rows = (results || []).map((r) =>
      [
        r.order_code,
        r.order_type,
        r.customer_name,
        r.customer_phone,
        r.customer_email,
        r.status,
        r.quoted_total,
        r.source,
        r.staff_name,
        r.created_at,
      ]
        .map(csvEscape)
        .join(","),
    );
    const csv = "\uFEFF" + [header, ...rows].join("\n");
    return new Response(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="lamlable-orders.csv"`,
      },
    });
  }

  if (url.pathname === "/api/v1/admin/orders" && request.method === "GET") {
    const { user } = await requirePermission(db, request, "orders.view");
    const status = url.searchParams.get("status") || "";
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const dateFrom = url.searchParams.get("date_from") || "";
    const dateTo = url.searchParams.get("date_to") || "";

    let sql = `
      SELECT o.*, u.full_name AS assigned_staff_name,
             (SELECT GROUP_CONCAT(oi.product_name_snapshot, ', ') FROM order_items oi WHERE oi.order_id = o.id) AS items_summary,
             (SELECT COUNT(*) FROM order_files ofi WHERE ofi.order_id = o.id) AS file_count
      FROM orders o
      LEFT JOIN users u ON u.id = o.assigned_staff_id
      WHERE o.deleted_at IS NULL
    `;
    const binds = [];

    if (!user.is_super_admin && user.data_scope === "assigned") {
      sql += " AND o.assigned_staff_id = ?";
      binds.push(user.id);
    }
    if (status) {
      sql += " AND o.status = ?";
      binds.push(status);
    }
    if (dateFrom) {
      sql += " AND date(o.created_at) >= date(?)";
      binds.push(dateFrom);
    }
    if (dateTo) {
      sql += " AND date(o.created_at) <= date(?)";
      binds.push(dateTo);
    }
    if (q) {
      sql += " AND (LOWER(o.order_code) LIKE ? OR LOWER(o.customer_name) LIKE ? OR o.customer_phone LIKE ?)";
      const like = `%${q}%`;
      binds.push(like, like, like);
    }
    sql += " ORDER BY o.created_at DESC LIMIT 200";
    const { results } = await db.prepare(sql).bind(...binds).all();
    return json({ orders: results || [] });
  }

  const orderMatch = url.pathname.match(/^\/api\/v1\/admin\/orders\/([a-zA-Z0-9-]+)$/);
  if (orderMatch && request.method === "GET") {
    const { user } = await requirePermission(db, request, "orders.view");
    const orderId = orderMatch[1];
    const order = await db
      .prepare(
        `SELECT o.*, u.full_name AS assigned_staff_name
         FROM orders o
         LEFT JOIN users u ON u.id = o.assigned_staff_id
         WHERE o.id = ? AND o.deleted_at IS NULL
         LIMIT 1`,
      )
      .bind(orderId)
      .first();
    if (!order) throw new HttpError(404, "Không tìm thấy đơn hàng");
    if (!user.is_super_admin && user.data_scope === "assigned" && order.assigned_staff_id !== user.id) {
      throw new HttpError(403, "Bạn chỉ được xem đơn hàng được phân công cho mình");
    }

    const { results: items } = await db.prepare("SELECT * FROM order_items WHERE order_id = ?").bind(orderId).all();
    const { results: notes } = await db
      .prepare("SELECT * FROM order_notes WHERE order_id = ? ORDER BY created_at DESC")
      .bind(orderId)
      .all();
    const { results: history } = await db
      .prepare("SELECT * FROM order_history WHERE order_id = ? ORDER BY created_at DESC")
      .bind(orderId)
      .all();
    const { results: quotes } = await db
      .prepare("SELECT * FROM order_quotes WHERE order_id = ? ORDER BY version DESC, created_at DESC")
      .bind(orderId)
      .all();
    const { results: comms } = await db
      .prepare("SELECT * FROM order_communications WHERE order_id = ? ORDER BY created_at DESC")
      .bind(orderId)
      .all();
    const { results: files } = await db
      .prepare(
        `SELECT fa.id, fa.original_name, fa.mime_type, fa.size_bytes, fa.created_at
         FROM order_files ofi
         JOIN file_assets fa ON fa.id = ofi.file_asset_id
         WHERE ofi.order_id = ? AND fa.deleted_at IS NULL`,
      )
      .bind(orderId)
      .all();

    const signedFiles = [];
    for (const f of files || []) {
      const token = await signFileToken(f.id, env.FILE_SIGNING_SECRET, 3600);
      signedFiles.push({
        ...f,
        url: `/api/v1/files/${f.id}?token=${encodeURIComponent(token)}`,
        download_url: `/api/v1/files/${f.id}?token=${encodeURIComponent(token)}&download=1`,
      });
    }

    return json({
      order,
      items: items || [],
      notes: notes || [],
      history: history || [],
      quotes: quotes || [],
      communications: comms || [],
      files: signedFiles,
    });
  }

  // PATCH /api/v1/admin/orders/:id/status
  const orderStatusMatch = url.pathname.match(/^\/api\/v1\/admin\/orders\/([a-zA-Z0-9-]+)\/status$/);
  if (orderStatusMatch && request.method === "PATCH") {
    const { user } = await requirePermission(db, request, "orders.update");
    const orderId = orderStatusMatch[1];
    const body = await parseJson(request);
    const nextStatus = String(body?.status || "").toUpperCase();
    if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
      throw new HttpError(400, "Trạng thái đơn hàng không hợp lệ");
    }

    const order = await db.prepare("SELECT * FROM orders WHERE id = ? AND deleted_at IS NULL").bind(orderId).first();
    if (!order) throw new HttpError(404, "Không tìm thấy đơn hàng");
    if (!user.is_super_admin && user.data_scope === "assigned" && order.assigned_staff_id !== user.id) {
      throw new HttpError(403, "Bạn không được phân công đơn hàng này");
    }

    await db
      .prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?")
      .bind(nextStatus, nowIso(), orderId)
      .run();

    await db
      .prepare(
        `INSERT INTO order_history (id, order_id, actor_id, actor_name, from_status, to_status, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        orderId,
        user.id,
        user.full_name,
        order.status,
        nextStatus,
        body?.comment || `Cập nhật trạng thái từ ${order.status} sang ${nextStatus}`,
      )
      .run();

    await writeAuditLog(db, {
      user,
      action: "UPDATE_ORDER_STATUS",
      entityType: "order",
      entityId: orderId,
      details: { from: order.status, to: nextStatus },
      ip,
    });
    return json({ ok: true, status: nextStatus });
  }

  // PATCH /api/v1/admin/orders/:id/assign
  const orderAssignMatch = url.pathname.match(/^\/api\/v1\/admin\/orders\/([a-zA-Z0-9-]+)\/assign$/);
  if (orderAssignMatch && request.method === "PATCH") {
    const { user } = await requirePermission(db, request, "orders.assign");
    const orderId = orderAssignMatch[1];
    const body = await parseJson(request);
    const staffId = body?.staff_id || null;

    let staffName = "Chưa phân công";
    if (staffId) {
      const staff = await db.prepare("SELECT id, full_name FROM users WHERE id = ? AND deleted_at IS NULL").bind(staffId).first();
      if (!staff) throw new HttpError(404, "Không tìm thấy nhân viên");
      staffName = staff.full_name;
    }

    await db
      .prepare("UPDATE orders SET assigned_staff_id = ?, updated_at = ? WHERE id = ?")
      .bind(staffId, nowIso(), orderId)
      .run();

    await db
      .prepare(
        `INSERT INTO order_history (id, order_id, actor_id, actor_name, from_status, to_status, comment)
         SELECT ?, id, ?, ?, status, status, ? FROM orders WHERE id = ?`,
      )
      .bind(crypto.randomUUID(), user.id, user.full_name, `Phân công cho: ${staffName}`, orderId)
      .run();

    await writeAuditLog(db, {
      user,
      action: "ASSIGN_ORDER",
      entityType: "order",
      entityId: orderId,
      details: { staff_id: staffId, staff_name: staffName },
      ip,
    });
    return json({ ok: true });
  }

  // POST /api/v1/admin/orders/:id/notes
  const orderNotesMatch = url.pathname.match(/^\/api\/v1\/admin\/orders\/([a-zA-Z0-9-]+)\/notes$/);
  if (orderNotesMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.update");
    const orderId = orderNotesMatch[1];
    const body = await parseJson(request);
    const note = String(body?.note || "").trim();
    if (!note) throw new HttpError(400, "Nội dung ghi chú không được trống");

    await db
      .prepare(
        `INSERT INTO order_notes (id, order_id, author_id, author_name, note, is_internal)
         VALUES (?, ?, ?, ?, ?, 1)`,
      )
      .bind(crypto.randomUUID(), orderId, user.id, user.full_name, note)
      .run();

    return json({ ok: true }, 201);
  }

  // POST /api/v1/admin/orders/:id/quotes
  const orderQuotesMatch = url.pathname.match(/^\/api\/v1\/admin\/orders\/([a-zA-Z0-9-]+)\/quotes$/);
  if (orderQuotesMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.update");
    const orderId = orderQuotesMatch[1];
    const body = await parseJson(request);
    const amount = Number(body?.amount);
    const subtotal = Number(body?.subtotal || amount);
    const discountAmount = Math.max(0, Number(body?.discount_amount || 0));
    const vatPercent = Math.max(0, Number(body?.vat_percent || 0));
    const vatAmount = Math.max(0, Number(body?.vat_amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, "Số tiền báo giá không hợp lệ");

    const order = await db
      .prepare(
        `SELECT o.order_code, o.customer_name, o.customer_phone, o.customer_email, o.address,
                o.requirement_note, o.status, u.full_name AS assigned_staff_name
         FROM orders o
         LEFT JOIN users u ON u.id = o.assigned_staff_id
         WHERE o.id = ?`,
      )
      .bind(orderId)
      .first();
    if (!order) throw new HttpError(404, "Không tìm thấy đơn hàng");

    const { results: currentItems } = await db
      .prepare("SELECT * FROM order_items WHERE order_id = ?")
      .bind(orderId)
      .all();

    const verRow = await db
      .prepare("SELECT COALESCE(MAX(version), 0) AS max_ver FROM order_quotes WHERE order_id = ?")
      .bind(orderId)
      .first();
    const nextVersion = Number(verRow?.max_ver || 0) + 1;
    const issuedAt = nowIso();

    const snapshot = {
      version: nextVersion,
      issued_at: issuedAt,
      valid_until: body?.valid_until || null,
      order_code: order.order_code,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      customer_email: order.customer_email,
      address: order.address,
      assigned_staff_name: order.assigned_staff_name || user.full_name,
      items: currentItems || [],
      subtotal,
      discount_amount: discountAmount,
      vat_percent: vatPercent,
      vat_amount: vatAmount,
      amount,
      notes: body?.notes || order.requirement_note || null,
    };

    await db
      .prepare(
        `INSERT INTO order_quotes (id, order_id, created_by_id, created_by_name, amount, subtotal, discount_amount, vat_percent, vat_amount, valid_until, notes, status, version, snapshot_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SENT', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        orderId,
        user.id,
        user.full_name,
        amount,
        subtotal,
        discountAmount,
        vatPercent,
        vatAmount,
        body?.valid_until || null,
        body?.notes || null,
        nextVersion,
        JSON.stringify(snapshot),
      )
      .run();

    await db
      .prepare("UPDATE orders SET quoted_total = ?, status = 'QUOTED', updated_at = ? WHERE id = ?")
      .bind(amount, nowIso(), orderId)
      .run();

    await db
      .prepare(
        `INSERT INTO order_history (id, order_id, actor_id, actor_name, from_status, to_status, comment)
         VALUES (?, ?, ?, ?, ?, 'QUOTED', ?)`,
      )
      .bind(
        crypto.randomUUID(),
        orderId,
        user.id,
        user.full_name,
        order.status,
        `Tạo báo giá ${amount.toLocaleString("vi-VN")} đ`,
      )
      .run();

    let emailSent = false;
    let emailError = null;
    if (order.customer_email) {
      const lookupUrl = `https://lamlable.com/tra-cuu?code=${encodeURIComponent(order.order_code)}&phone=${encodeURIComponent(order.customer_phone)}`;
      try {
        await sendTransactionalEmail(db, env, {
          to: order.customer_email,
          orderId,
          subject: `[Lamlable] Báo giá đơn hàng ${order.order_code}`,
          preview: `Báo giá ${amount.toLocaleString("vi-VN")} đ cho đơn ${order.order_code}`,
          html: `
            <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f2942;">
              <h2 style="border-bottom:2px solid #c59b4f;padding-bottom:8px;">Báo giá đơn hàng ${order.order_code}</h2>
              <p>Xin chào <strong>${order.customer_name}</strong>,</p>
              <p>Lamlable xin gửi báo giá cho yêu cầu in ấn của quý khách:</p>
              <p style="font-size:22px;font-weight:bold;color:#0f2942;background:#f8fafc;padding:12px 16px;border-radius:8px;border:1px solid #e2e8f0;">
                Tổng báo giá: ${amount.toLocaleString("vi-VN")} đ
              </p>
              ${body?.notes ? `<p><strong>Ghi chú:</strong> ${body.notes}</p>` : ""}
              <p>Quý khách có thể xem chi tiết và theo dõi tiến độ đơn hàng tại:</p>
              <p><a href="${lookupUrl}" style="color:#0f2942;font-weight:bold;">${lookupUrl}</a></p>
            </div>
          `,
        });
        emailSent = true;
      } catch (err) {
        emailError = err?.message || "Gửi email thất bại";
      }
    }

    return json({ ok: true, email_sent: emailSent, email_error: emailError }, 201);
  }

  // POST /api/v1/admin/orders/:id/items
  const orderItemsMatch = url.pathname.match(/^\/api\/v1\/admin\/orders\/([a-zA-Z0-9-]+)\/items$/);
  if (orderItemsMatch && request.method === "POST") {
    await requirePermission(db, request, "orders.update");
    const orderId = orderItemsMatch[1];
    const body = await parseJson(request);
    let productSnapshot = null;
    if (body?.product_id) {
      productSnapshot = await db
        .prepare("SELECT id, name, material, dimensions, print_technology FROM products WHERE id = ? LIMIT 1")
        .bind(body.product_id)
        .first();
    }
    const productName = String(body?.product_name || productSnapshot?.name || "").trim();
    if (!productName) throw new HttpError(400, "Tên sản phẩm không được trống");

    await db
      .prepare(
        `INSERT INTO order_items (id, order_id, product_id, product_name_snapshot, material_snapshot, size_snapshot, print_tech_snapshot, quantity, custom_specs, original_unit_price, unit_price, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        orderId,
        productSnapshot?.id || body?.product_id || null,
        productName,
        body?.material || productSnapshot?.material || null,
        body?.size || productSnapshot?.dimensions || null,
        productSnapshot?.print_technology || null,
        body?.quantity || null,
        body?.custom_specs || null,
        body?.original_unit_price !== undefined && body?.original_unit_price !== null && body?.original_unit_price !== "" ? Number(body.original_unit_price) : null,
        body?.unit_price !== undefined && body?.unit_price !== null && body?.unit_price !== "" ? Number(body.unit_price) : null,
        body?.line_total !== undefined && body?.line_total !== null && body?.line_total !== "" ? Number(body.line_total) : null,
      )
      .run();
    return json({ ok: true }, 201);
  }

  // PUT /api/v1/admin/orders/:id/items/:itemId & DELETE
  const orderItemEditMatch = url.pathname.match(/^\/api\/v1\/admin\/orders\/([a-zA-Z0-9-]+)\/items\/([a-zA-Z0-9-]+)$/);
  if (orderItemEditMatch && request.method === "PUT") {
    await requirePermission(db, request, "orders.update");
    const [, orderId, itemId] = orderItemEditMatch;
    const body = await parseJson(request);
    await db
      .prepare(
        `UPDATE order_items
         SET product_name_snapshot = COALESCE(?, product_name_snapshot),
             material_snapshot = ?,
             size_snapshot = ?,
             quantity = ?,
             custom_specs = ?,
             original_unit_price = ?,
             unit_price = ?,
             line_total = ?
         WHERE id = ? AND order_id = ?`,
      )
      .bind(
        body?.product_name ? String(body.product_name).trim() : null,
        body?.material ?? null,
        body?.size ?? null,
        body?.quantity ?? null,
        body?.custom_specs ?? null,
        body?.original_unit_price !== undefined && body?.original_unit_price !== null && body?.original_unit_price !== "" ? Number(body.original_unit_price) : null,
        body?.unit_price !== undefined && body?.unit_price !== null && body?.unit_price !== "" ? Number(body.unit_price) : null,
        body?.line_total !== undefined && body?.line_total !== null && body?.line_total !== "" ? Number(body.line_total) : null,
        itemId,
        orderId,
      )
      .run();
    return json({ ok: true });
  }

  if (orderItemEditMatch && request.method === "DELETE") {
    await requirePermission(db, request, "orders.update");
    const [, orderId, itemId] = orderItemEditMatch;
    await db.prepare("DELETE FROM order_items WHERE id = ? AND order_id = ?").bind(itemId, orderId).run();
    return json({ ok: true });
  }

  // POST /api/v1/admin/orders (Admin creates order + items directly)
  if (url.pathname === "/api/v1/admin/orders" && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.create");
    const body = await parseJson(request);
    const customerName = String(body?.customer_name || "").trim();
    const customerPhone = String(body?.customer_phone || "").replace(/[\s.-]/g, "").trim();
    if (!customerName || !customerPhone) {
      throw new HttpError(400, "Vui lòng nhập họ tên và số điện thoại khách hàng");
    }

    let customer = await db
      .prepare("SELECT id FROM customers WHERE REPLACE(REPLACE(phone, ' ', ''), '-', '') = ? AND deleted_at IS NULL LIMIT 1")
      .bind(customerPhone)
      .first();
    if (!customer) {
      const cid = crypto.randomUUID();
      await db
        .prepare("INSERT INTO customers (id, full_name, phone, email, address, assigned_staff_id) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(cid, customerName, customerPhone, body?.customer_email || null, body?.address || null, user.id)
        .run();
      customer = { id: cid };
    }

    const orderId = crypto.randomUUID();
    const orderCode = generateOrderCode("LL");
    const createdAt = nowIso();
    const allowedSources = new Set(["website", "zalo", "phone", "direct", "chatbot", "admin"]);
    const source = allowedSources.has(String(body?.source || "").toLowerCase())
      ? String(body.source).toLowerCase()
      : "admin";
    const itemsList = Array.isArray(body?.items) ? body.items : [];
    const computedItemsTotal = itemsList.reduce((sum, item) => {
      if (item?.line_total && Number(item.line_total) > 0) return sum + Number(item.line_total);
      const qtyNum = parseFloat(String(item?.quantity || "0").replace(/[^\d.]/g, "")) || 0;
      const up = Number(item?.unit_price || 0);
      return sum + qtyNum * up;
    }, 0);
    const quotedTotal = body?.quoted_total ? Number(body.quoted_total) : (computedItemsTotal > 0 ? computedItemsTotal : null);
    const status = quotedTotal && quotedTotal > 0 ? "QUOTED" : "NEW";

    await db
      .prepare(
        `INSERT INTO orders (
          id, order_code, customer_id, order_type, source,
          customer_name, customer_phone, customer_email, address, requirement_note,
          status, assigned_staff_id, quoted_total, created_at, updated_at
        ) VALUES (?, ?, ?, 'order', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        orderId,
        orderCode,
        customer.id,
        source,
        customerName,
        customerPhone,
        body?.customer_email || null,
        body?.address || null,
        body?.requirement_note || null,
        status,
        user.id,
        quotedTotal,
        createdAt,
        createdAt,
      )
      .run();

    for (const item of Array.isArray(body?.items) ? body.items : []) {
      const pname = String(item?.product_name || "").trim();
      if (!pname) continue;
      await db
        .prepare(
          `INSERT INTO order_items (id, order_id, product_id, product_name_snapshot, material_snapshot, size_snapshot, quantity, original_unit_price, unit_price, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          orderId,
          item?.product_id || null,
          pname,
          item?.material || null,
          item?.size || null,
          item?.quantity || null,
          item?.original_unit_price ? Number(item.original_unit_price) : null,
          item?.unit_price ? Number(item.unit_price) : null,
          item?.line_total ? Number(item.line_total) : null,
        )
        .run();
    }

    if (quotedTotal && quotedTotal > 0) {
      await db
        .prepare(
          `INSERT INTO order_quotes (id, order_id, created_by_id, created_by_name, amount, notes, status)
           VALUES (?, ?, ?, ?, ?, ?, 'SENT')`,
        )
        .bind(crypto.randomUUID(), orderId, user.id, user.full_name, quotedTotal, body?.quote_notes || null)
        .run();
    }

    await db
      .prepare(
        `INSERT INTO order_history (id, order_id, actor_id, actor_name, from_status, to_status, comment)
         VALUES (?, ?, ?, ?, NULL, ?, 'Nhân viên tạo đơn từ Admin')`,
      )
      .bind(crypto.randomUUID(), orderId, user.id, user.full_name, status)
      .run();

    await writeAuditLog(db, { user, action: "ADMIN_CREATE_ORDER", entityType: "order", entityId: orderId, ip });
    return json({ id: orderId, order_code: orderCode }, 201);
  }

  // PUT /api/v1/admin/orders/:id (Admin edits order customer/info/quoted_total)
  if (orderMatch && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "orders.update");
    const orderId = orderMatch[1];
    const body = await parseJson(request);
    await db
      .prepare(
        `UPDATE orders
         SET customer_name = COALESCE(?, customer_name),
             customer_phone = COALESCE(?, customer_phone),
             customer_email = ?,
             address = ?,
             requirement_note = ?,
             quoted_total = ?,
             updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(
        body?.customer_name ? String(body.customer_name).trim() : null,
        body?.customer_phone ? String(body.customer_phone).trim() : null,
        body?.customer_email ?? null,
        body?.address ?? null,
        body?.requirement_note ?? null,
        body?.quoted_total !== undefined && body?.quoted_total !== null && body?.quoted_total !== "" ? Number(body.quoted_total) : null,
        nowIso(),
        orderId,
      )
      .run();
    await writeAuditLog(db, { user, action: "ADMIN_UPDATE_ORDER", entityType: "order", entityId: orderId, ip });
    return json({ ok: true });
  }

  // =========================================================================
  // 5. CUSTOMERS
  // =========================================================================
  if (url.pathname === "/api/v1/admin/customers" && request.method === "GET") {
    await requirePermission(db, request, "customers.view");
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    let sql = `
      SELECT c.*, u.full_name AS assigned_staff_name,
             (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL) AS order_count
      FROM customers c
      LEFT JOIN users u ON u.id = c.assigned_staff_id
      WHERE c.deleted_at IS NULL
    `;
    const binds = [];
    if (q) {
      sql += " AND (LOWER(c.full_name) LIKE ? OR c.phone LIKE ? OR LOWER(COALESCE(c.email, '')) LIKE ?)";
      const like = `%${q}%`;
      binds.push(like, like, like);
    }
    sql += " ORDER BY c.updated_at DESC LIMIT 200";
    const { results } = await db.prepare(sql).bind(...binds).all();
    return json({ customers: results || [] });
  }

  const custMatch = url.pathname.match(/^\/api\/v1\/admin\/customers\/([a-zA-Z0-9-]+)$/);
  if (custMatch && request.method === "GET") {
    await requirePermission(db, request, "customers.view");
    const id = custMatch[1];
    const customer = await db.prepare("SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL").bind(id).first();
    if (!customer) throw new HttpError(404, "Không tìm thấy khách hàng");
    const { results: orders } = await db
      .prepare("SELECT id, order_code, order_type, status, quoted_total, created_at FROM orders WHERE customer_id = ? AND deleted_at IS NULL ORDER BY created_at DESC")
      .bind(id)
      .all();
    return json({ customer, orders: orders || [] });
  }

  if (custMatch && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "customers.update");
    const id = custMatch[1];
    const body = await parseJson(request);
    await db
      .prepare(
        `UPDATE customers
         SET full_name = COALESCE(?, full_name),
             phone = COALESCE(?, phone),
             email = ?,
             address = ?,
             notes = ?,
             assigned_staff_id = ?,
             updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(
        body?.full_name || null,
        body?.phone || null,
        body?.email ?? null,
        body?.address ?? null,
        body?.notes ?? null,
        body?.assigned_staff_id ?? null,
        nowIso(),
        id,
      )
      .run();
    await writeAuditLog(db, { user, action: "UPDATE_CUSTOMER", entityType: "customer", entityId: id, ip });
    return json({ ok: true });
  }

  // =========================================================================
  // 6. EMPLOYEES, ROLES & PERMISSIONS (Super Admin protected)
  // =========================================================================
  if (url.pathname === "/api/v1/admin/permissions" && request.method === "GET") {
    await requireAnyPermission(db, request, ["employees.view", "employees.create", "employees.update"]);
    const { results } = await db.prepare("SELECT * FROM permissions ORDER BY module ASC, code ASC").all();
    return json({ permissions: results || [] });
  }

  if (url.pathname === "/api/v1/admin/roles" && request.method === "GET") {
    await requireAnyPermission(db, request, ["employees.view", "employees.create", "employees.update"]);
    const { results: roles } = await db.prepare("SELECT * FROM roles ORDER BY is_system DESC, name ASC").all();
    const { results: rp } = await db
      .prepare(
        `SELECT rp.role_id, p.code
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id`,
      )
      .all();
    const map = {};
    for (const row of rp || []) {
      if (!map[row.role_id]) map[row.role_id] = [];
      map[row.role_id].push(row.code);
    }
    return json({
      roles: (roles || []).map((r) => ({ ...r, permissions: map[r.id] || [] })),
    });
  }

  if (url.pathname === "/api/v1/admin/users" && request.method === "GET") {
    await requireAnyPermission(db, request, ["employees.view", "orders.assign"]);
    const { results: users } = await db
      .prepare(
        `SELECT id, username, email, phone, full_name, is_super_admin, is_active, data_scope, last_login_at, created_at
         FROM users
         WHERE deleted_at IS NULL
         ORDER BY is_super_admin DESC, created_at DESC`,
      )
      .all();

    const { results: userRoles } = await db
      .prepare(
        `SELECT ur.user_id, r.id AS role_id, r.code AS role_code, r.name AS role_name
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id`,
      )
      .all();

    const { results: userPerms } = await db
      .prepare(
        `SELECT up.user_id, p.code, up.granted
         FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id`,
      )
      .all();

    const rolesByUser = {};
    for (const ur of userRoles || []) {
      if (!rolesByUser[ur.user_id]) rolesByUser[ur.user_id] = [];
      rolesByUser[ur.user_id].push({ id: ur.role_id, code: ur.role_code, name: ur.role_name });
    }
    const permsByUser = {};
    for (const up of userPerms || []) {
      if (!permsByUser[up.user_id]) permsByUser[up.user_id] = [];
      if (up.granted) permsByUser[up.user_id].push(up.code);
    }

    return json({
      users: (users || []).map((u) => ({
        ...u,
        is_super_admin: Boolean(u.is_super_admin),
        is_active: Boolean(u.is_active),
        roles: rolesByUser[u.id] || [],
        custom_permissions: permsByUser[u.id] || [],
      })),
    });
  }

  // POST /api/v1/admin/users (Super Admin ONLY)
  if (url.pathname === "/api/v1/admin/users" && request.method === "POST") {
    const { user: actor } = await requireSuperAdmin(db, request);
    const body = await parseJson(request);
    const username = String(body?.username || "").trim().toLowerCase();
    const fullName = String(body?.full_name || "").trim();
    const password = String(body?.password || "");

    if (!username || !fullName || !password) {
      throw new HttpError(400, "Vui lòng nhập đầy đủ họ tên, tên đăng nhập và mật khẩu khởi tạo");
    }

    const exists = await db
      .prepare("SELECT id FROM users WHERE LOWER(username) = ? OR (email IS NOT NULL AND LOWER(email) = ?)")
      .bind(username, String(body?.email || "").trim().toLowerCase())
      .first();
    if (exists) throw new HttpError(409, "Tên đăng nhập hoặc email đã tồn tại");

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);

    await db
      .prepare(
        `INSERT INTO users (id, username, email, phone, full_name, password_hash, is_super_admin, is_active, data_scope, must_change_password)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 1)`,
      )
      .bind(
        userId,
        username,
        body?.email ? String(body.email).trim() : null,
        body?.phone || null,
        fullName,
        passwordHash,
        body?.is_active === false ? 0 : 1,
        body?.data_scope === "all" ? "all" : "assigned",
      )
      .run();

    if (Array.isArray(body?.role_ids)) {
      for (const roleId of body.role_ids) {
        await db.prepare("INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)").bind(userId, roleId).run();
      }
    }
    if (Array.isArray(body?.permission_codes)) {
      const { results: perms } = await db.prepare("SELECT id, code FROM permissions").all();
      const permByCode = Object.fromEntries((perms || []).map((p) => [p.code, p.id]));
      for (const code of body.permission_codes) {
        if (permByCode[code]) {
          await db
            .prepare("INSERT OR REPLACE INTO user_permissions (user_id, permission_id, granted) VALUES (?, ?, 1)")
            .bind(userId, permByCode[code])
            .run();
        }
      }
    }

    await writeAuditLog(db, {
      user: actor,
      action: "CREATE_EMPLOYEE",
      entityType: "user",
      entityId: userId,
      details: { username, full_name: fullName },
      ip,
    });
    return json({ id: userId }, 201);
  }

  const userMatch = url.pathname.match(/^\/api\/v1\/admin\/users\/([a-zA-Z0-9-]+)$/);
  if (userMatch && request.method === "PUT") {
    const { user: actor } = await requireSuperAdmin(db, request);
    const targetId = userMatch[1];
    const target = await db.prepare("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL").bind(targetId).first();
    if (!target) throw new HttpError(404, "Không tìm thấy nhân viên");

    const body = await parseJson(request);
    if (target.is_super_admin && body?.is_active === false) {
      throw new HttpError(400, "Không thể khóa tài khoản Super Admin");
    }

    await db
      .prepare(
        `UPDATE users
         SET full_name = COALESCE(?, full_name),
             email = ?,
             phone = ?,
             is_active = COALESCE(?, is_active),
             data_scope = COALESCE(?, data_scope),
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        body?.full_name || null,
        body?.email ?? target.email,
        body?.phone ?? target.phone,
        body?.is_active !== undefined ? (body.is_active ? 1 : 0) : null,
        body?.data_scope || null,
        nowIso(),
        targetId,
      )
      .run();

    if (body?.new_password) {
      const pwdHash = await hashPassword(String(body.new_password));
      await db
        .prepare("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?")
        .bind(pwdHash, targetId)
        .run();
    }

    if (!target.is_super_admin && Array.isArray(body?.role_ids)) {
      await db.prepare("DELETE FROM user_roles WHERE user_id = ?").bind(targetId).run();
      for (const roleId of body.role_ids) {
        await db.prepare("INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)").bind(targetId, roleId).run();
      }
    }

    if (!target.is_super_admin && Array.isArray(body?.permission_codes)) {
      await db.prepare("DELETE FROM user_permissions WHERE user_id = ?").bind(targetId).run();
      const { results: perms } = await db.prepare("SELECT id, code FROM permissions").all();
      const permByCode = Object.fromEntries((perms || []).map((p) => [p.code, p.id]));
      for (const code of body.permission_codes) {
        if (permByCode[code]) {
          await db
            .prepare("INSERT OR REPLACE INTO user_permissions (user_id, permission_id, granted) VALUES (?, ?, 1)")
            .bind(targetId, permByCode[code])
            .run();
        }
      }
    }

    await writeAuditLog(db, {
      user: actor,
      action: "UPDATE_EMPLOYEE",
      entityType: "user",
      entityId: targetId,
      ip,
    });
    return json({ ok: true });
  }

  if (userMatch && request.method === "DELETE") {
    const { user: actor } = await requireSuperAdmin(db, request);
    const targetId = userMatch[1];
    const target = await db.prepare("SELECT is_super_admin FROM users WHERE id = ?").bind(targetId).first();
    if (!target) throw new HttpError(404, "Không tìm thấy nhân viên");
    if (target.is_super_admin) {
      throw new HttpError(403, "Tài khoản Super Admin được bảo vệ, không thể xóa");
    }
    await db
      .prepare("UPDATE users SET deleted_at = ?, is_active = 0 WHERE id = ?")
      .bind(nowIso(), targetId)
      .run();
    await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(targetId).run();
    await writeAuditLog(db, { user: actor, action: "DELETE_EMPLOYEE", entityType: "user", entityId: targetId, ip });
    return json({ ok: true });
  }

  // =========================================================================
  // 7. AI KNOWLEDGE, HANDOFFS, ANALYTICS & SETTINGS
  // =========================================================================
  if (url.pathname === "/api/v1/admin/ai/knowledge" && request.method === "GET") {
    await requirePermission(db, request, "ai.view");
    const { results } = await db
      .prepare(
        `SELECT s.*, (SELECT COUNT(*) FROM ai_knowledge_chunks c WHERE c.source_id = s.id) AS chunk_count
         FROM ai_knowledge_sources s
         ORDER BY s.created_at DESC`,
      )
      .all();
    return json({ sources: results || [] });
  }

  if (url.pathname === "/api/v1/admin/ai/knowledge" && request.method === "POST") {
    const { user } = await requirePermission(db, request, "ai.knowledge.manage");
    const body = await parseJson(request);
    const title = String(body?.title || "").trim();
    const content = String(body?.content || "").trim();
    if (!title || !content) throw new HttpError(400, "Tiêu đề và nội dung kiến thức không được trống");

    const sourceId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO ai_knowledge_sources (id, title, source_type, content, is_active, created_by)
         VALUES (?, ?, ?, ?, 1, ?)`,
      )
      .bind(sourceId, title, body?.source_type || "text", content, user.id)
      .run();

    const chunks = content.match(/[\s\S]{1,700}(?:\s|$)/g) || [content];
    for (let i = 0; i < chunks.length; i++) {
      const chunkBody = chunks[i].trim();
      const keywords = normalizeVietnamese(`${title} ${chunkBody.slice(0, 200)}`).slice(0, 300);
      await db
        .prepare(
          `INSERT INTO ai_knowledge_chunks (id, source_id, chunk_index, chunk_text, keywords)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), sourceId, i, `${title}: ${chunkBody}`, keywords)
        .run();
    }

    await db.prepare("DELETE FROM ai_faq_cache").run().catch(() => null);
    await writeAuditLog(db, { user, action: "CREATE_AI_KNOWLEDGE", entityType: "ai_knowledge", entityId: sourceId, ip });
    return json({ id: sourceId, chunk_count: chunks.length }, 201);
  }

  if (url.pathname === "/api/v1/admin/ai/knowledge/reindex" && request.method === "POST") {
    const { user } = await requirePermission(db, request, "ai.knowledge.manage");
    const { results: sources } = await db
      .prepare("SELECT id, title, content FROM ai_knowledge_sources WHERE is_active = 1")
      .all();
    let totalChunks = 0;
    for (const s of sources || []) {
      await db.prepare("DELETE FROM ai_knowledge_chunks WHERE source_id = ?").bind(s.id).run();
      const chunks = String(s.content || "").match(/[\s\S]{1,700}(?:\s|$)/g) || [s.content];
      for (let i = 0; i < chunks.length; i++) {
        const chunkBody = String(chunks[i] || "").trim();
        if (!chunkBody) continue;
        const keywords = normalizeVietnamese(`${s.title} ${chunkBody.slice(0, 200)}`).slice(0, 300);
        await db
          .prepare(
            `INSERT INTO ai_knowledge_chunks (id, source_id, chunk_index, chunk_text, keywords)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(crypto.randomUUID(), s.id, i, `${s.title}: ${chunkBody}`, keywords)
          .run();
        totalChunks += 1;
      }
    }
    await db.prepare("DELETE FROM ai_faq_cache").run().catch(() => null);
    await writeAuditLog(db, { user, action: "REINDEX_AI_KNOWLEDGE", entityType: "ai_knowledge", ip });
    return json({ ok: true, sources: (sources || []).length, chunks: totalChunks });
  }

  const kbMatch = url.pathname.match(/^\/api\/v1\/admin\/ai\/knowledge\/([a-zA-Z0-9-]+)$/);
  if (kbMatch && request.method === "DELETE") {
    const { user } = await requirePermission(db, request, "ai.knowledge.manage");
    await db.prepare("DELETE FROM ai_knowledge_sources WHERE id = ?").bind(kbMatch[1]).run();
    await db.prepare("DELETE FROM ai_faq_cache").run().catch(() => null);
    await writeAuditLog(db, { user, action: "DELETE_AI_KNOWLEDGE", entityType: "ai_knowledge", entityId: kbMatch[1], ip });
    return json({ ok: true });
  }

  if (url.pathname === "/api/v1/admin/ai/handoffs" && request.method === "GET") {
    await requirePermission(db, request, "ai.view");
    const { results } = await db
      .prepare(
        `SELECT h.*, cs.mode AS session_mode, cs.updated_at AS session_updated_at,
                u.full_name AS claimed_by_name,
                (SELECT cm.sender_type FROM chat_messages cm WHERE cm.session_id = h.session_id ORDER BY cm.created_at DESC LIMIT 1) AS last_sender,
                (SELECT cm.content FROM chat_messages cm WHERE cm.session_id = h.session_id ORDER BY cm.created_at DESC LIMIT 1) AS last_message
         FROM chat_handoffs h
         JOIN chat_sessions cs ON cs.id = h.session_id
         LEFT JOIN users u ON u.id = h.claimed_by_id
         ORDER BY cs.updated_at DESC, h.created_at DESC
         LIMIT 100`,
      )
      .all();
    return json({ handoffs: results || [] });
  }

  const handoffClaimMatch = url.pathname.match(/^\/api\/v1\/admin\/ai\/handoffs\/([a-zA-Z0-9-]+)\/claim$/);
  if (handoffClaimMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "ai.manage");
    const handoffId = handoffClaimMatch[1];
    const handoff = await db.prepare("SELECT * FROM chat_handoffs WHERE id = ?").bind(handoffId).first();
    if (!handoff) throw new HttpError(404, "Không tìm thấy yêu cầu hỗ trợ");

    await db
      .prepare("UPDATE chat_handoffs SET status = 'CLAIMED', claimed_by_id = ?, updated_at = ? WHERE id = ?")
      .bind(user.id, nowIso(), handoffId)
      .run();
    await db
      .prepare("UPDATE chat_sessions SET mode = 'human', assigned_staff_id = ?, updated_at = ? WHERE id = ?")
      .bind(user.id, nowIso(), handoff.session_id)
      .run();
    return json({ ok: true });
  }

  const chatReplyMatch = url.pathname.match(/^\/api\/v1\/admin\/ai\/sessions\/([a-zA-Z0-9-]+)\/reply$/);
  if (chatReplyMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "ai.manage");
    const sessionId = chatReplyMatch[1];
    const body = await parseJson(request);
    const content = String(body?.content || "").trim();
    if (!content) throw new HttpError(400, "Nội dung trả lời không được trống");

    await db
      .prepare("UPDATE chat_sessions SET mode = 'human', assigned_staff_id = ?, updated_at = ? WHERE id = ?")
      .bind(user.id, nowIso(), sessionId)
      .run();

    const msgId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO chat_messages (id, session_id, sender_type, sender_name, content)
         VALUES (?, ?, 'staff', ?, ?)`,
      )
      .bind(msgId, sessionId, user.full_name, content)
      .run();

    return json({ ok: true, id: msgId }, 201);
  }

  if (url.pathname === "/api/v1/admin/ai/sessions" && request.method === "GET") {
    await requirePermission(db, request, "ai.view");
    const { results } = await db
      .prepare(
        `SELECT cs.id, cs.visitor_name, cs.visitor_phone, cs.mode, cs.memory_json, cs.summary_text, cs.created_at, cs.updated_at,
                (SELECT COUNT(*) FROM chat_messages cm WHERE cm.session_id = cs.id) AS message_count,
                (SELECT cm.content FROM chat_messages cm WHERE cm.session_id = cs.id ORDER BY cm.created_at DESC LIMIT 1) AS last_message
         FROM chat_sessions cs
         ORDER BY cs.updated_at DESC
         LIMIT 60`,
      )
      .all();
    return json({
      sessions: (results || []).map((s) => ({
        ...s,
        memory: parseJsonSafe(s.memory_json, null),
      })),
    });
  }

  const rateMsgMatch = url.pathname.match(/^\/api\/v1\/admin\/ai\/messages\/([a-zA-Z0-9-]+)\/rating$/);
  if (rateMsgMatch && request.method === "PATCH") {
    await requirePermission(db, request, "ai.manage");
    const body = await parseJson(request);
    const rating = Number(body?.rating ?? 0);
    if (![1, -1, 0].includes(rating)) throw new HttpError(400, "Đánh giá không hợp lệ");
    await db.prepare("UPDATE chat_messages SET rating = ? WHERE id = ?").bind(rating === 0 ? null : rating, rateMsgMatch[1]).run();
    return json({ ok: true, rating });
  }

  if (url.pathname === "/api/v1/admin/ai/analytics" && request.method === "GET") {
    await requirePermission(db, request, "ai.view");
    const [totals, usageSummary, byProvider, recentErrors, ratings] = await Promise.all([
      db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM chat_sessions) AS total_sessions,
             (SELECT COUNT(*) FROM chat_messages WHERE sender_type = 'ai') AS total_ai_messages,
             (SELECT COUNT(*) FROM chat_handoffs WHERE status = 'PENDING') AS pending_handoffs,
             (SELECT COUNT(*) FROM ai_faq_cache) AS faq_cache_entries`,
        )
        .first(),
      db
        .prepare(
          `SELECT
             COUNT(*) AS total_calls,
             COALESCE(SUM(prompt_tokens), 0) AS total_prompt_tokens,
             COALESCE(SUM(completion_tokens), 0) AS total_completion_tokens,
             COALESCE(SUM(estimated_cost_usd), 0) AS total_cost_usd,
             COALESCE(AVG(latency_ms), 0) AS avg_latency_ms,
             SUM(CASE WHEN status = 'ERROR' THEN 1 ELSE 0 END) AS error_count
           FROM ai_usage_logs`,
        )
        .first(),
      db
        .prepare(
          `SELECT provider, model, COUNT(*) AS calls,
                  COALESCE(SUM(estimated_cost_usd), 0) AS cost_usd,
                  COALESCE(AVG(latency_ms), 0) AS avg_latency_ms
           FROM ai_usage_logs
           GROUP BY provider, model
           ORDER BY calls DESC`,
        )
        .all(),
      db
        .prepare(
          `SELECT id, provider, model, error_message, created_at
           FROM ai_usage_logs
           WHERE status = 'ERROR'
           ORDER BY created_at DESC
           LIMIT 20`,
        )
        .all(),
      db
        .prepare(
          `SELECT
             SUM(CASE WHEN rating = 1 THEN 1 ELSE 0 END) AS good_count,
             SUM(CASE WHEN rating = -1 THEN 1 ELSE 0 END) AS bad_count
           FROM chat_messages`,
        )
        .first(),
    ]);
    return json({
      totals: totals || {},
      usage: usageSummary || {},
      by_provider: byProvider?.results || [],
      recent_errors: recentErrors?.results || [],
      ratings: ratings || { good_count: 0, bad_count: 0 },
    });
  }

  if (url.pathname === "/api/v1/admin/ai/settings" && request.method === "GET") {
    await requirePermission(db, request, "ai.view");
    const { results } = await db.prepare("SELECT key, value FROM ai_settings").all();
    const secretKeys = new Set(["llm_api_key", "gemini_api_key", "openai_api_key", "claude_api_key"]);
    const settings = {};
    for (const r of results || []) {
      settings[r.key] = secretKeys.has(r.key) && r.value ? "••••••••" : r.value;
    }
    return json({
      settings,
      env_keys_configured: {
        llm_api_key: Boolean(env.LLM_API_KEY),
        gemini_api_key: Boolean(env.GEMINI_API_KEY),
        openai_api_key: Boolean(env.OPENAI_API_KEY),
        claude_api_key: Boolean(env.ANTHROPIC_API_KEY || env.CLAUDE_API_KEY),
      },
    });
  }

  if (url.pathname === "/api/v1/admin/ai/settings" && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "ai.manage");
    const body = await parseJson(request);
    const secretKeys = new Set(["llm_api_key", "gemini_api_key", "openai_api_key", "claude_api_key"]);
    for (const [k, v] of Object.entries(body || {})) {
      if (secretKeys.has(k) && v === "••••••••") continue;
      await db
        .prepare("INSERT OR REPLACE INTO ai_settings (key, value, updated_at) VALUES (?, ?, ?)")
        .bind(k, String(v ?? ""), nowIso())
        .run();
    }
    await writeAuditLog(db, { user, action: "UPDATE_AI_SETTINGS", entityType: "ai_settings", ip });
    return json({ ok: true });
  }

  // =========================================================================
  // 8. SYSTEM SETTINGS, BANNERS, EMAILS, AUDIT LOGS
  // =========================================================================
  if (url.pathname === "/api/v1/admin/settings" && request.method === "GET") {
    await requirePermission(db, request, "settings.view");
    const { results: sysRows } = await db.prepare("SELECT key, value FROM system_settings").all();
    const { results: notifRows } = await db.prepare("SELECT key, value FROM notification_settings").all();
    const system = {};
    for (const r of sysRows || []) system[r.key] = r.value;
    const notifications = {};
    for (const r of notifRows || []) {
      notifications[r.key] = r.key === "resend_api_key" && r.value ? "••••••••" : r.value;
    }
    return json({ system, notifications });
  }

  if (url.pathname === "/api/v1/admin/settings" && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "settings.update");
    const body = await parseJson(request);
    if (body?.system && typeof body.system === "object") {
      for (const [k, v] of Object.entries(body.system)) {
        await db
          .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)")
          .bind(k, typeof v === "string" ? v : JSON.stringify(v), nowIso())
          .run();
      }
    }
    if (body?.notifications && typeof body.notifications === "object") {
      for (const [k, v] of Object.entries(body.notifications)) {
        if (k === "resend_api_key" && v === "••••••••") continue;
        await db
          .prepare("INSERT OR REPLACE INTO notification_settings (key, value, updated_at) VALUES (?, ?, ?)")
          .bind(k, String(v ?? ""), nowIso())
          .run();
      }
    }
    await writeAuditLog(db, { user, action: "UPDATE_SETTINGS", entityType: "system_settings", ip });
    return json({ ok: true });
  }

  if (url.pathname === "/api/v1/admin/banners" && request.method === "GET") {
    await requirePermission(db, request, "settings.view");
    const { results } = await db.prepare("SELECT * FROM banners ORDER BY sort_order ASC").all();
    return json({ banners: results || [] });
  }

  if (url.pathname === "/api/v1/admin/banners" && request.method === "POST") {
    await requirePermission(db, request, "settings.update");
    const body = await parseJson(request);
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO banners (id, title, subtitle, image_url, cta_label, cta_link, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        body?.title || "Banner mới",
        body?.subtitle || null,
        body?.image_url || "/lamlable-cover.jpg",
        body?.cta_label || "Đặt in ngay",
        body?.cta_link || "/dat-hang",
        Number(body?.sort_order || 0),
        body?.is_active === false ? 0 : 1,
      )
      .run();
    return json({ id }, 201);
  }

  const bannerMatch = url.pathname.match(/^\/api\/v1\/admin\/banners\/([a-zA-Z0-9-]+)$/);
  if (bannerMatch && request.method === "DELETE") {
    await requirePermission(db, request, "settings.update");
    await db.prepare("DELETE FROM banners WHERE id = ?").bind(bannerMatch[1]).run();
    return json({ ok: true });
  }

  if (url.pathname === "/api/v1/admin/email-logs" && request.method === "GET") {
    await requirePermission(db, request, "settings.view");
    const { results } = await db.prepare("SELECT * FROM email_logs ORDER BY created_at DESC LIMIT 100").all();
    return json({ logs: results || [] });
  }

  const retryMatch = url.pathname.match(/^\/api\/v1\/admin\/email-logs\/([a-zA-Z0-9-]+)\/retry$/);
  if (retryMatch && request.method === "POST") {
    await requirePermission(db, request, "settings.update");
    const result = await retryEmailLog(db, env, retryMatch[1]);
    return json(result);
  }

  if (url.pathname === "/api/v1/admin/audit-logs" && request.method === "GET") {
    await requirePermission(db, request, "audit.view");
    const { results } = await db.prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200").all();
    return json({ logs: results || [] });
  }

  // =========================================================================
  // 9. SUPPORT CONSULTANTS (Zalo / Messenger / Phone)
  // =========================================================================
  if (url.pathname === "/api/v1/admin/consultants" && request.method === "GET") {
    await requirePermission(db, request, "settings.view");
    const { results } = await db
      .prepare("SELECT * FROM support_contacts ORDER BY sort_order ASC, created_at ASC")
      .all()
      .catch(() => ({ results: [] }));
    return json({ consultants: results || [] });
  }

  if (url.pathname === "/api/v1/admin/consultants" && request.method === "POST") {
    await requirePermission(db, request, "settings.update");
    const body = await parseJson(request);
    const name = String(body?.name || "").trim();
    if (!name) throw new HttpError(400, "Tên nhân viên tư vấn không được trống");
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO support_contacts (id, name, role_title, phone, zalo_url, messenger_url, avatar_url, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        name,
        body?.role_title || null,
        body?.phone || null,
        body?.zalo_url || null,
        body?.messenger_url || null,
        body?.avatar_url || null,
        Number(body?.sort_order || 0),
        body?.is_active === false ? 0 : 1,
      )
      .run();
    return json({ id }, 201);
  }

  const consultantMatch = url.pathname.match(/^\/api\/v1\/admin\/consultants\/([a-zA-Z0-9-]+)$/);
  if (consultantMatch && request.method === "PUT") {
    await requirePermission(db, request, "settings.update");
    const body = await parseJson(request);
    await db
      .prepare(
        `UPDATE support_contacts
         SET name = COALESCE(?, name),
             role_title = ?,
             phone = ?,
             zalo_url = ?,
             messenger_url = ?,
             sort_order = COALESCE(?, sort_order),
             is_active = COALESCE(?, is_active)
         WHERE id = ?`,
      )
      .bind(
        body?.name ? String(body.name).trim() : null,
        body?.role_title ?? null,
        body?.phone ?? null,
        body?.zalo_url ?? null,
        body?.messenger_url ?? null,
        body?.sort_order !== undefined ? Number(body.sort_order) : null,
        body?.is_active !== undefined ? (body.is_active ? 1 : 0) : null,
        consultantMatch[1],
      )
      .run();
    return json({ ok: true });
  }

  if (consultantMatch && request.method === "DELETE") {
    await requirePermission(db, request, "settings.update");
    await db.prepare("DELETE FROM support_contacts WHERE id = ?").bind(consultantMatch[1]).run();
    return json({ ok: true });
  }

  // =========================================================================
  // 10. PRODUCT REVIEWS MODERATION
  // =========================================================================
  if (url.pathname === "/api/v1/admin/reviews" && request.method === "GET") {
    await requirePermission(db, request, "products.view");
    const { results } = await db
      .prepare(
        `SELECT r.*, p.name AS product_name, p.slug AS product_slug
         FROM product_reviews r
         JOIN products p ON p.id = r.product_id
         ORDER BY r.created_at DESC
         LIMIT 200`,
      )
      .all()
      .catch(() => ({ results: [] }));
    return json({ reviews: results || [] });
  }

  const reviewModMatch = url.pathname.match(/^\/api\/v1\/admin\/reviews\/([a-zA-Z0-9-]+)$/);
  if (reviewModMatch && request.method === "PATCH") {
    await requirePermission(db, request, "products.update");
    const body = await parseJson(request);
    await db
      .prepare("UPDATE product_reviews SET is_approved = ? WHERE id = ?")
      .bind(body?.is_approved ? 1 : 0, reviewModMatch[1])
      .run();
    return json({ ok: true });
  }

  if (reviewModMatch && request.method === "DELETE") {
    await requireAnyPermission(db, request, ["products.delete", "products.update"]);
    await db.prepare("DELETE FROM product_reviews WHERE id = ?").bind(reviewModMatch[1]).run();
    return json({ ok: true });
  }

  return null;
}
