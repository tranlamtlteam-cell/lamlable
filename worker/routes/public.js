import {
  HttpError,
  enforceRateLimit,
  generateOrderCode,
  getClientIp,
  json,
  nowIso,
  parseJson,
} from "../lib/http.js";
import { sendOrderNotificationEmails } from "../services/email.js";
import { signFileToken } from "./files.js";

function normalizePhone(phone) {
  return String(phone || "").replace(/[\s.-]/g, "").trim();
}

async function upsertCustomer(db, { fullName, phone, email, address, latitude, longitude }) {
  const normPhone = normalizePhone(phone);
  const existing = await db
    .prepare("SELECT * FROM customers WHERE REPLACE(REPLACE(phone, ' ', ''), '-', '') = ? AND deleted_at IS NULL LIMIT 1")
    .bind(normPhone)
    .first();

  if (existing) {
    await db
      .prepare(
        `UPDATE customers
         SET full_name = COALESCE(NULLIF(?, ''), full_name),
             email = COALESCE(NULLIF(?, ''), email),
             address = COALESCE(NULLIF(?, ''), address),
             latitude = COALESCE(?, latitude),
             longitude = COALESCE(?, longitude),
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(fullName, email || null, address || null, latitude ?? null, longitude ?? null, nowIso(), existing.id)
      .run();
    return existing.id;
  }

  const customerId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO customers (id, full_name, phone, email, address, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(customerId, fullName, normPhone, email || null, address || null, latitude ?? null, longitude ?? null)
    .run();
  return customerId;
}

async function createPublicOrderOrConsultation(request, env, orderType) {
  const db = env.DB;
  enforceRateLimit(`order:${getClientIp(request)}`, 15, 60_000);
  const body = await parseJson(request);

  // Simple honeypot anti-spam field
  if (body?.website_hp) {
    throw new HttpError(400, "Yêu cầu không hợp lệ");
  }

  const customerName = String(body?.customer_name || "").trim();
  const customerPhone = normalizePhone(body?.customer_phone || "");
  const customerEmail = body?.customer_email ? String(body.customer_email).trim() : null;
  const address = body?.address ? String(body.address).trim() : null;
  const latitude = body?.latitude !== undefined && body?.latitude !== null ? Number(body.latitude) : null;
  const longitude = body?.longitude !== undefined && body?.longitude !== null ? Number(body.longitude) : null;
  const locationLabel = body?.location_label ? String(body.location_label).trim() : null;
  const requirementNote = body?.requirement_note ? String(body.requirement_note).trim() : null;
  const source = body?.source === "chatbot" ? "chatbot" : "website";
  const itemsInput = Array.isArray(body?.items) ? body.items : [];
  const fileIds = Array.isArray(body?.file_ids) ? body.file_ids : [];

  if (!customerName || customerName.length < 2) {
    throw new HttpError(400, "Vui lòng nhập họ tên hợp lệ");
  }
  if (!customerPhone || customerPhone.length < 8) {
    throw new HttpError(400, "Vui lòng nhập số điện thoại hợp lệ");
  }

  const customerId = await upsertCustomer(db, {
    fullName: customerName,
    phone: customerPhone,
    email: customerEmail,
    address,
    latitude,
    longitude,
  });

  const orderId = crypto.randomUUID();
  const orderCode = generateOrderCode(orderType === "consultation" ? "TV" : "LL");
  const createdAt = nowIso();

  await db
    .prepare(
      `INSERT INTO orders (
        id, order_code, customer_id, order_type, source,
        customer_name, customer_phone, customer_email,
        address, latitude, longitude, location_label, requirement_note,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?)`,
    )
    .bind(
      orderId,
      orderCode,
      customerId,
      orderType,
      source,
      customerName,
      customerPhone,
      customerEmail,
      address,
      Number.isFinite(latitude) ? latitude : null,
      Number.isFinite(longitude) ? longitude : null,
      locationLabel,
      requirementNote,
      createdAt,
      createdAt,
    )
    .run();

  const savedItems = [];
  for (const item of itemsInput) {
    let productSnapshot = null;
    if (item?.product_id) {
      productSnapshot = await db
        .prepare("SELECT id, name, material, dimensions, print_technology FROM products WHERE id = ? LIMIT 1")
        .bind(item.product_id)
        .first();
    }
    const itemId = crypto.randomUUID();
    const productName = String(item?.product_name || productSnapshot?.name || "Sản phẩm đặt in theo yêu cầu").trim();
    const material = String(item?.material || productSnapshot?.material || "").trim() || null;
    const size = String(item?.size || productSnapshot?.dimensions || "").trim() || null;
    const printTech = String(item?.print_technology || productSnapshot?.print_technology || "").trim() || null;
    const quantity = item?.quantity ? String(item.quantity).trim() : null;
    const customSpecs = item?.custom_specs ? String(item.custom_specs).trim() : null;

    await db
      .prepare(
        `INSERT INTO order_items (
          id, order_id, product_id, product_name_snapshot,
          material_snapshot, size_snapshot, print_tech_snapshot,
          quantity, custom_specs
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        itemId,
        orderId,
        productSnapshot?.id || null,
        productName,
        material,
        size,
        printTech,
        quantity,
        customSpecs,
      )
      .run();

    savedItems.push({
      id: itemId,
      product_id: productSnapshot?.id || null,
      product_name_snapshot: productName,
      material_snapshot: material,
      size_snapshot: size,
      quantity,
    });
  }

  let attachedFilesCount = 0;
  for (const fileId of fileIds) {
    const asset = await db
      .prepare("SELECT id FROM file_assets WHERE id = ? AND deleted_at IS NULL LIMIT 1")
      .bind(fileId)
      .first();
    if (asset) {
      await db
        .prepare("INSERT INTO order_files (id, order_id, file_asset_id) VALUES (?, ?, ?)")
        .bind(crypto.randomUUID(), orderId, asset.id)
        .run();
      attachedFilesCount += 1;
    }
  }

  await db
    .prepare(
      `INSERT INTO order_history (id, order_id, actor_name, from_status, to_status, comment)
       VALUES (?, ?, 'Khách hàng', NULL, 'NEW', ?)`,
    )
    .bind(
      crypto.randomUUID(),
      orderId,
      orderType === "consultation" ? "Khách gửi yêu cầu tư vấn từ website" : "Khách đặt hàng từ website",
    )
    .run();

  const createdOrder = {
    id: orderId,
    order_code: orderCode,
    order_type: orderType,
    customer_name: customerName,
    customer_phone: customerPhone,
    customer_email: customerEmail,
    address,
    requirement_note: requirementNote,
    status: "NEW",
    created_at: createdAt,
  };

  // Trigger email notifications (logged in email_logs, non-blocking error handling)
  await sendOrderNotificationEmails(db, env, createdOrder, savedItems, attachedFilesCount).catch(() => null);

  return json({ order: createdOrder, items: savedItems, file_count: attachedFilesCount }, 201);
}

function computeIsNew(createdAt, newDays = 30) {
  if (!createdAt) return 0;
  const ts = new Date(createdAt).getTime();
  if (Number.isNaN(ts)) return 0;
  const ageMs = Date.now() - ts;
  return ageMs >= -86400_000 && ageMs <= newDays * 86400_000 ? 1 : 0;
}

async function attachMediaToProducts(db, products, newDays = 30) {
  const list = products || [];
  if (list.length === 0) return list;
  const ids = [...new Set(list.map((p) => p.id).filter(Boolean))];
  if (ids.length === 0) return list;

  const placeholders = ids.map(() => "?").join(",");
  const { results: mediaRows } = await db
    .prepare(
      `SELECT * FROM product_images
       WHERE product_id IN (${placeholders}) AND COALESCE(is_visible, 1) = 1
       ORDER BY sort_order ASC`,
    )
    .bind(...ids)
    .all();

  const byProd = new Map();
  for (const m of mediaRows || []) {
    if (!byProd.has(m.product_id)) byProd.set(m.product_id, []);
    byProd.get(m.product_id).push(m);
  }

  return list.map((p) => {
    const items = [...(byProd.get(p.id) || [])];
    if (p.video_url && !items.some((m) => m.image_url === p.video_url)) {
      items.push({
        id: `legacy-vid-${p.id}`,
        product_id: p.id,
        image_url: p.video_url,
        media_type: "video",
        media_role: "intro_video",
        poster_url: p.thumbnail_url || null,
        is_visible: 1,
        sort_order: items.length,
      });
    }
    return {
      ...p,
      is_new: computeIsNew(p.created_at, newDays),
      media: items,
    };
  });
}

export async function handlePublicRoutes(request, env, url) {
  const db = env.DB;

  // GET /api/v1/public/site
  if (url.pathname === "/api/v1/public/site" && request.method === "GET") {
    const { results: settingsRows } = await db.prepare("SELECT key, value FROM system_settings").all();
    const settings = {};
    for (const r of settingsRows || []) settings[r.key] = r.value;

    const { results: banners } = await db
      .prepare("SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order ASC")
      .all();

    const { results: categories } = await db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_visible = 1 AND p.deleted_at IS NULL) AS product_count
         FROM categories c
         WHERE c.is_active = 1 AND c.deleted_at IS NULL
         ORDER BY c.sort_order ASC, c.name ASC`,
      )
      .all();

    const newDays = Math.max(1, Math.min(365, Number(settings.new_product_days || 30)));
    const newCutoffIso = new Date(Date.now() - newDays * 86400_000).toISOString();

    const { results: featuredProducts } = await db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.is_visible = 1 AND p.deleted_at IS NULL AND p.is_featured = 1
         ORDER BY p.sort_order ASC,
                  (CASE WHEN p.video_url IS NOT NULL AND p.video_url != '' THEN 0 ELSE 1 END),
                  p.created_at DESC
         LIMIT 8`,
      )
      .all();

    const featuredIds = new Set((featuredProducts || []).map((p) => p.id));

    const { results: recentCandidates } = await db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.is_visible = 1 AND p.deleted_at IS NULL AND p.created_at >= ?
         ORDER BY p.created_at DESC
         LIMIT 20`,
      )
      .bind(newCutoffIso)
      .all();

    const newProducts = (recentCandidates || []).filter((p) => !featuredIds.has(p.id)).slice(0, 8);
    const allocatedIds = new Set([...featuredIds, ...newProducts.map((p) => p.id)]);

    const { results: galleryCandidates } = await db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.is_visible = 1 AND p.deleted_at IS NULL AND COALESCE(p.show_in_gallery, 1) = 1
         ORDER BY (CASE WHEN p.video_url IS NOT NULL AND p.video_url != '' THEN 0 ELSE 1 END), p.sort_order ASC, p.created_at DESC
         LIMIT 12`,
      )
      .all();

    const galleryProducts = galleryCandidates || [];

    const { results: consultants } = await db
      .prepare("SELECT * FROM support_contacts WHERE is_active = 1 ORDER BY sort_order ASC, created_at ASC")
      .all()
      .catch(() => ({ results: [] }));

    const [featuredWithMedia, newWithMedia, galleryWithMedia] = await Promise.all([
      attachMediaToProducts(db, featuredProducts || [], newDays),
      attachMediaToProducts(db, newProducts, newDays),
      attachMediaToProducts(db, galleryProducts, newDays),
    ]);

    return json({
      settings,
      banners: banners || [],
      categories: categories || [],
      featured_products: featuredWithMedia,
      new_products: newWithMedia,
      gallery_products: galleryWithMedia,
      consultants: consultants || [],
    });
  }

  // GET /api/v1/public/categories
  if (url.pathname === "/api/v1/public/categories" && request.method === "GET") {
    const { results } = await db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_visible = 1 AND p.deleted_at IS NULL) AS product_count
         FROM categories c
         WHERE c.is_active = 1 AND c.deleted_at IS NULL
         ORDER BY c.sort_order ASC, c.name ASC`,
      )
      .all();
    return json({ categories: results || [] });
  }

  // GET /api/v1/public/products
  if (url.pathname === "/api/v1/public/products" && request.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const categorySlug = (url.searchParams.get("category") || "").trim();
    const featured = url.searchParams.get("featured");
    const sort = url.searchParams.get("sort") || "featured";

    let sql = `
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.is_visible = 1 AND p.deleted_at IS NULL
    `;
    const binds = [];

    if (categorySlug) {
      sql += " AND c.slug = ?";
      binds.push(categorySlug);
    }
    if (featured === "1" || featured === "true") {
      sql += " AND p.is_featured = 1";
    }
    if (q) {
      sql += " AND (LOWER(p.name) LIKE ? OR LOWER(COALESCE(p.short_description, '')) LIKE ? OR LOWER(COALESCE(p.material, '')) LIKE ?)";
      const like = `%${q}%`;
      binds.push(like, like, like);
    }

    if (sort === "newest") sql += " ORDER BY p.created_at DESC";
    else if (sort === "name_asc") sql += " ORDER BY p.name ASC";
    else sql += " ORDER BY p.is_featured DESC, p.sort_order ASC, p.created_at DESC";

    const { results } = await db.prepare(sql).bind(...binds).all();
    const daysRow = await db.prepare("SELECT value FROM system_settings WHERE key = 'new_product_days' LIMIT 1").first();
    const newDays = Math.max(1, Math.min(365, Number(daysRow?.value || 30)));
    const withMedia = await attachMediaToProducts(db, results || [], newDays);
    return json({ products: withMedia });
  }

  // GET /api/v1/public/products/:slug
  const prodMatch = url.pathname.match(/^\/api\/v1\/public\/products\/([a-zA-Z0-9-]+)$/);
  if (prodMatch && request.method === "GET") {
    const slug = prodMatch[1];
    const product = await db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE (p.slug = ? OR p.id = ?) AND p.is_visible = 1 AND p.deleted_at IS NULL
         LIMIT 1`,
      )
      .bind(slug, slug)
      .first();

    if (!product) throw new HttpError(404, "Không tìm thấy sản phẩm");

    const { results: allMedia } = await db
      .prepare(
        `SELECT * FROM product_images
         WHERE product_id = ? AND COALESCE(is_visible, 1) = 1
         ORDER BY sort_order ASC`,
      )
      .bind(product.id)
      .all();

    const media = [...(allMedia || [])];
    if (product.video_url && !media.some((m) => m.image_url === product.video_url)) {
      media.push({
        id: `legacy-vid-${product.id}`,
        product_id: product.id,
        image_url: product.video_url,
        media_type: "video",
        media_role: "intro_video",
        poster_url: product.thumbnail_url || null,
        is_visible: 1,
        sort_order: media.length,
      });
    }
    const images = media.filter((m) => (m.media_type || "image") === "image");

    const { results: attributes } = await db
      .prepare("SELECT * FROM product_attributes WHERE product_id = ? ORDER BY sort_order ASC")
      .bind(product.id)
      .all();

    const { results: relatedExplicit } = await db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM product_related pr
         JOIN products p ON p.id = pr.related_product_id
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE pr.product_id = ? AND p.is_visible = 1 AND p.deleted_at IS NULL
         LIMIT 4`,
      )
      .bind(product.id)
      .all();

    let related = relatedExplicit || [];
    if (related.length === 0 && product.category_id) {
      const { results: sameCat } = await db
        .prepare(
          `SELECT p.*, c.name AS category_name, c.slug AS category_slug
           FROM products p
           LEFT JOIN categories c ON c.id = p.category_id
           WHERE p.category_id = ? AND p.id != ? AND p.is_visible = 1 AND p.deleted_at IS NULL
           ORDER BY p.is_featured DESC
           LIMIT 4`,
        )
        .bind(product.category_id, product.id)
        .all();
      related = sameCat || [];
    }

    const { results: reviews } = await db
      .prepare(
        `SELECT id, customer_name, rating, comment, image_urls_json, created_at
         FROM product_reviews
         WHERE product_id = ? AND is_approved = 1
         ORDER BY created_at DESC
         LIMIT 50`,
      )
      .bind(product.id)
      .all()
      .catch(() => ({ results: [] }));

    const reviewList = reviews || [];
    const ratingAvg =
      reviewList.length > 0
        ? Math.round((reviewList.reduce((acc, r) => acc + Number(r.rating || 0), 0) / reviewList.length) * 10) / 10
        : 0;

    const daysRow = await db.prepare("SELECT value FROM system_settings WHERE key = 'new_product_days' LIMIT 1").first();
    const newDays = Math.max(1, Math.min(365, Number(daysRow?.value || 30)));
    return json({
      product: { ...product, is_new: computeIsNew(product.created_at, newDays) },
      images: images || [],
      media: media || [],
      attributes: attributes || [],
      related,
      reviews: reviewList,
      rating_summary: { average: ratingAvg, count: reviewList.length },
    });
  }

  // GET /api/v1/public/reviews
  if (url.pathname === "/api/v1/public/reviews" && request.method === "GET") {
    const { results } = await db
      .prepare(
        `SELECT r.id, r.product_id, r.customer_name, r.rating, r.comment, r.image_urls_json, r.created_at,
                p.name AS product_name, p.slug AS product_slug
         FROM product_reviews r
         LEFT JOIN products p ON p.id = r.product_id
         WHERE r.is_approved = 1
         ORDER BY r.created_at DESC
         LIMIT 12`,
      )
      .all()
      .catch(() => ({ results: [] }));
    const reviewList = results || [];
    const avg =
      reviewList.length > 0
        ? Math.round((reviewList.reduce((acc, r) => acc + Number(r.rating || 0), 0) / reviewList.length) * 10) / 10
        : 5;
    return json({ reviews: reviewList, rating_summary: { average: avg, count: reviewList.length } });
  }

  // POST /api/v1/public/products/:slug/reviews
  const revMatch = url.pathname.match(/^\/api\/v1\/public\/products\/([a-zA-Z0-9-]+)\/reviews$/);
  if (revMatch && request.method === "POST") {
    enforceRateLimit(`review:${getClientIp(request)}`, 10, 60_000);
    const slug = revMatch[1];
    const product = await db
      .prepare("SELECT id FROM products WHERE (slug = ? OR id = ?) AND is_visible = 1 AND deleted_at IS NULL LIMIT 1")
      .bind(slug, slug)
      .first();
    if (!product) throw new HttpError(404, "Không tìm thấy sản phẩm");

    const body = await parseJson(request);
    const customerName = String(body?.customer_name || "").trim();
    const customerPhone = body?.customer_phone ? String(body.customer_phone).trim() : null;
    const rating = Number(body?.rating);
    const comment = String(body?.comment || "").trim();
    const rawImages = Array.isArray(body?.image_urls) ? body.image_urls : [];
    const cleanImages = rawImages
      .filter((u) => typeof u === "string" && u.trim().startsWith("/api/v1/public/files/"))
      .slice(0, 3);
    const imageUrlsJson = cleanImages.length > 0 ? JSON.stringify(cleanImages) : null;

    if (!customerName || customerName.length < 2) throw new HttpError(400, "Vui lòng nhập tên của bạn");
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, "Đánh giá phải từ 1 đến 5 sao");
    if (!comment || comment.length < 3) throw new HttpError(400, "Vui lòng nhập nội dung đánh giá");

    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO product_reviews (id, product_id, customer_name, customer_phone, rating, comment, image_urls_json, is_approved)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .bind(id, product.id, customerName, customerPhone, rating, comment, imageUrlsJson)
      .run();

    return json({ id, customer_name: customerName, rating, comment, image_urls_json: imageUrlsJson, created_at: nowIso() }, 201);
  }

  // POST /api/v1/public/orders
  if (url.pathname === "/api/v1/public/orders" && request.method === "POST") {
    return await createPublicOrderOrConsultation(request, env, "order");
  }

  // POST /api/v1/public/consultations
  if (url.pathname === "/api/v1/public/consultations" && request.method === "POST") {
    return await createPublicOrderOrConsultation(request, env, "consultation");
  }

  // POST /api/v1/public/orders/lookup (Supports order_code OR phone OR both; returns all matching orders + quotes)
  if (url.pathname === "/api/v1/public/orders/lookup" && request.method === "POST") {
    enforceRateLimit(`lookup:${getClientIp(request)}`, 20, 60_000);
    const body = await parseJson(request);
    const orderId = String(body?.order_id || "").trim();
    const orderCode = String(body?.order_code || "").trim().toUpperCase();
    const phone = normalizePhone(body?.phone || "");

    if (!orderId && !orderCode && !phone) {
      throw new HttpError(400, "Vui lòng nhập Mã đơn hàng hoặc Số điện thoại để tra cứu.");
    }

    let sql = `
      SELECT id, order_code, order_type, customer_name, customer_phone, customer_email,
             address, location_label, requirement_note, status, quoted_total, created_at, updated_at
      FROM orders
      WHERE deleted_at IS NULL
    `;
    const binds = [];
    if (orderId) {
      sql += " AND id = ?";
      binds.push(orderId);
    }
    if (orderCode) {
      sql += " AND UPPER(order_code) = ?";
      binds.push(orderCode);
    }
    if (phone) {
      sql += " AND REPLACE(REPLACE(customer_phone, ' ', ''), '-', '') = ?";
      binds.push(phone);
    }
    sql += " ORDER BY created_at DESC LIMIT 20";

    const { results: matchedOrders } = await db.prepare(sql).bind(...binds).all();
    if (!matchedOrders || matchedOrders.length === 0) {
      throw new HttpError(404, "Không tìm thấy đơn hàng khớp với thông tin đã nhập");
    }

    const enrichedOrders = [];
    for (const order of matchedOrders) {
      const { results: items } = await db
        .prepare("SELECT * FROM order_items WHERE order_id = ?")
        .bind(order.id)
        .all();

      const { results: history } = await db
        .prepare("SELECT to_status, comment, created_at FROM order_history WHERE order_id = ? ORDER BY created_at ASC")
        .bind(order.id)
        .all();

      const { results: quotes } = await db
        .prepare("SELECT id, amount, subtotal, discount_amount, vat_percent, vat_amount, notes, status, created_at FROM order_quotes WHERE order_id = ? ORDER BY created_at DESC")
        .bind(order.id)
        .all();

      const { results: files } = await db
        .prepare(
          `SELECT fa.id, fa.original_name, fa.mime_type, fa.size_bytes
           FROM order_files ofi
           JOIN file_assets fa ON fa.id = ofi.file_asset_id
           WHERE ofi.order_id = ? AND fa.deleted_at IS NULL`,
        )
        .bind(order.id)
        .all();

      const signedFiles = [];
      for (const f of files || []) {
        const token = await signFileToken(f.id, env.FILE_SIGNING_SECRET, 600);
        signedFiles.push({
          ...f,
          url: `/api/v1/files/${f.id}?token=${encodeURIComponent(token)}`,
        });
      }

      enrichedOrders.push({
        order,
        items: items || [],
        history: history || [],
        quotes: quotes || [],
        files: signedFiles,
      });
    }

    const first = enrichedOrders[0];
    return json({
      orders: enrichedOrders,
      order: first.order,
      items: first.items,
      history: first.history,
      quotes: first.quotes,
      files: first.files,
    });
  }

  // GET /api/v1/public/geocode (Supports dedicated Mapbox / Google Maps key in system_settings, or free OpenStreetMap Nominatim)
  if (url.pathname === "/api/v1/public/geocode" && request.method === "GET") {
    enforceRateLimit(`geo:${getClientIp(request)}`, 40, 60_000);
    const q = (url.searchParams.get("q") || "").trim();
    const lat = url.searchParams.get("lat");
    const lng = url.searchParams.get("lng");
    const limit = Math.min(10, Math.max(1, Number(url.searchParams.get("limit") || 5)));

    const { results: mapCfgRows } = await db
      .prepare("SELECT key, value FROM system_settings WHERE key IN ('map_provider', 'map_api_key')")
      .all()
      .catch(() => ({ results: [] }));
    const mapCfg = {};
    for (const r of mapCfgRows || []) mapCfg[r.key] = r.value;
    const mapProvider = mapCfg.map_provider || "osm";
    const mapKey = mapCfg.map_api_key || env.MAP_API_KEY || "";

    // Optional dedicated Mapbox provider
    if (mapProvider === "mapbox" && mapKey) {
      if (lat !== null && lng !== null) {
        const nLat = Number(lat);
        const nLng = Number(lng);
        const res = await fetch(
          `https://api.mapbox.com/geocoding/v5/mapbox.places/${nLng},${nLat}.json?language=vi&limit=1&access_token=${encodeURIComponent(mapKey)}`,
        ).catch(() => null);
        const data = res && res.ok ? await res.json().catch(() => null) : null;
        return json({ display_name: data?.features?.[0]?.place_name || null });
      }
      if (q) {
        const res = await fetch(
          `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json?country=vn&language=vi&limit=${limit}&access_token=${encodeURIComponent(mapKey)}`,
        ).catch(() => null);
        const data = res && res.ok ? await res.json().catch(() => null) : null;
        const results = (data?.features || []).map((f) => ({
          display_name: f.place_name,
          lat: String(f.center?.[1] ?? ""),
          lon: String(f.center?.[0] ?? ""),
        }));
        return json({ results });
      }
      return json({ results: [] });
    }

    const headers = {
      "User-Agent": "Lamlable/1.0 (https://lamlable.com)",
      "Accept-Language": "vi",
    };

    if (lat !== null && lng !== null) {
      const nLat = Number(lat);
      const nLng = Number(lng);
      if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) {
        throw new HttpError(400, "Tọa độ không hợp lệ");
      }
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${nLat}&lon=${nLng}&zoom=18&addressdetails=0`,
        { headers },
      ).catch(() => null);
      if (!res || !res.ok) return json({ display_name: null });
      const data = await res.json().catch(() => null);
      return json({ display_name: data?.display_name || null });
    }

    if (q) {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=0&limit=${limit}&countrycodes=vn&q=${encodeURIComponent(q)}`,
        { headers },
      ).catch(() => null);
      if (!res || !res.ok) return json({ results: [] });
      const results = await res.json().catch(() => []);
      return json({ results: Array.isArray(results) ? results : [] });
    }

    return json({ results: [] });
  }

  // POST /api/v1/public/track (Lightweight anonymous page_view / product_view / search analytics)
  if (url.pathname === "/api/v1/public/track" && request.method === "POST") {
    enforceRateLimit(`track:${getClientIp(request)}`, 60, 60_000);
    const body = await parseJson(request).catch(() => ({}));
    const eventType = String(body?.event_type || "").trim();
    if (!["page_view", "product_view", "search"].includes(eventType)) {
      return json({ ok: true });
    }
    const path = body?.path ? String(body.path).slice(0, 200) : null;
    const searchQuery = body?.search_query ? String(body.search_query).trim().toLowerCase().slice(0, 120) : null;
    const productId = body?.product_id ? String(body.product_id).slice(0, 64) : null;
    const visitorId = body?.visitor_id ? String(body.visitor_id).slice(0, 64) : getClientIp(request);

    await db
      .prepare(
        `INSERT INTO analytics_events (id, event_type, path, search_query, product_id, visitor_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), eventType, path, searchQuery, productId, visitorId)
      .run()
      .catch(() => null);

    return json({ ok: true });
  }

  return null;
}
