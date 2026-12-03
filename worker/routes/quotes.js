import { HttpError, generateOrderCode, getClientIp, json, nowIso, parseJson } from "../lib/http.js";
import { requirePermission, writeAuditLog } from "../lib/rbac.js";
import { calcQuotationTotals, numberToVietnameseWords, toIntVnd } from "../lib/money.js";
import { sendTransactionalEmail } from "../services/email.js";

const VALID_QUOTE_STATUSES = [
  "DRAFT",
  "ISSUED",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "EXPIRED",
  "CONVERTED",
  "CANCELLED",
];

function generateDocCode(prefix) {
  const d = new Date();
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 5).toUpperCase();
  return `${prefix}-${y}${m}${day}-${rand}`;
}

function assertStaffAccess(user, quote) {
  if (user.is_super_admin || user.data_scope !== "assigned") return;
  if (quote.created_by_id !== user.id && quote.assigned_staff_id !== user.id) {
    throw new HttpError(403, "Bạn chỉ có quyền thao tác báo giá do mình lập hoặc phụ trách");
  }
}

async function loadFullQuote(db, quoteId) {
  const quotation = await db.prepare("SELECT * FROM quotations WHERE id = ? LIMIT 1").bind(quoteId).first();
  if (!quotation) return null;
  const [{ results: items }, { results: history }, { results: payments }] = await Promise.all([
    db.prepare("SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC").bind(quoteId).all(),
    db.prepare("SELECT * FROM quotation_history WHERE quotation_id = ? ORDER BY created_at DESC").bind(quoteId).all(),
    db.prepare("SELECT * FROM commercial_payments WHERE quotation_id = ? ORDER BY created_at DESC").bind(quoteId).all(),
  ]);
  const rootId = quotation.parent_quote_id || quotation.id;
  const { results: versions } = await db
    .prepare(
      `SELECT id, quote_code, version, status, total_vnd, created_at
       FROM quotations
       WHERE id = ? OR parent_quote_id = ?
       ORDER BY version DESC`,
    )
    .bind(rootId, rootId)
    .all();

  return {
    quotation,
    items: items || [],
    history: history || [],
    payments: payments || [],
    versions: versions || [],
  };
}

export async function handleQuoteAdminRoutes(request, env, url) {
  if (!url.pathname.startsWith("/api/v1/admin/quotations")) return null;
  const db = env.DB;
  const ip = getClientIp(request);

  // GET /api/v1/admin/quotations
  if (url.pathname === "/api/v1/admin/quotations" && request.method === "GET") {
    const { user } = await requirePermission(db, request, "orders.view");
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const status = (url.searchParams.get("status") || "").trim();
    const staffId = (url.searchParams.get("assigned_staff_id") || "").trim();
    const dateFrom = (url.searchParams.get("date_from") || "").trim();
    const dateTo = (url.searchParams.get("date_to") || "").trim();

    let sql = `
      SELECT q.*,
             (SELECT COUNT(*) FROM quotation_items qi WHERE qi.quotation_id = q.id) AS item_count
      FROM quotations q
      WHERE 1=1
    `;
    const binds = [];

    if (!user.is_super_admin && user.data_scope === "assigned") {
      sql += " AND (q.created_by_id = ? OR q.assigned_staff_id = ?)";
      binds.push(user.id, user.id);
    }
    if (status) {
      sql += " AND q.status = ?";
      binds.push(status);
    }
    if (staffId) {
      sql += " AND q.assigned_staff_id = ?";
      binds.push(staffId);
    }
    if (dateFrom) {
      sql += " AND substr(q.created_at, 1, 10) >= ?";
      binds.push(dateFrom);
    }
    if (dateTo) {
      sql += " AND substr(q.created_at, 1, 10) <= ?";
      binds.push(dateTo);
    }
    if (q) {
      sql += " AND (lower(q.quote_code) LIKE ? OR lower(q.customer_name) LIKE ? OR lower(COALESCE(q.customer_company, '')) LIKE ? OR q.customer_phone LIKE ?)";
      const like = `%${q}%`;
      binds.push(like, like, like, like);
    }

    sql += " ORDER BY q.created_at DESC LIMIT 200";
    const { results } = await db.prepare(sql).bind(...binds).all();
    return json({ quotations: results || [] });
  }

  // POST /api/v1/admin/quotations (create standalone or from order_id)
  if (url.pathname === "/api/v1/admin/quotations" && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.update");
    const body = await parseJson(request);

    let sourceOrder = null;
    let sourceItems = [];
    if (body?.order_id) {
      sourceOrder = await db
        .prepare("SELECT * FROM orders WHERE id = ? AND deleted_at IS NULL LIMIT 1")
        .bind(body.order_id)
        .first();
      if (!sourceOrder) throw new HttpError(404, "Không tìm thấy đơn hàng nguồn");
      const { results } = await db
        .prepare("SELECT * FROM order_items WHERE order_id = ?")
        .bind(sourceOrder.id)
        .all();
      sourceItems = (results || []).map((it) => ({
        product_id: it.product_id,
        product_name: it.product_name_snapshot,
        material: it.material_snapshot,
        dimensions: it.size_snapshot,
        unit: "cái",
        custom_specs: it.custom_specs,
        quantity_value: Math.max(1, Math.round(parseFloat(String(it.quantity || "1").replace(/[^\d.]/g, "")) || 1)),
        original_unit_price_vnd: toIntVnd(it.original_unit_price),
        unit_price_vnd: toIntVnd(it.unit_price),
      }));
    }

    const customerName = String(body?.customer_name || sourceOrder?.customer_name || "").trim();
    const customerPhone = String(body?.customer_phone || sourceOrder?.customer_phone || "").trim();
    if (!customerName || !customerPhone) {
      throw new HttpError(400, "Vui lòng nhập Tên khách hàng và Số điện thoại");
    }

    const rawItems = Array.isArray(body?.items) && body.items.length > 0 ? body.items : sourceItems;
    if (!rawItems || rawItems.length === 0) {
      throw new HttpError(400, "Báo giá phải có ít nhất 1 dòng sản phẩm");
    }

    const calc = calcQuotationTotals({
      items: rawItems,
      discountVnd: body?.discount_vnd ?? 0,
      shippingFeeVnd: body?.shipping_fee_vnd ?? 0,
      vatPercent: body?.vat_percent ?? 0,
    });
    if (calc.items.length === 0) {
      throw new HttpError(400, "Vui lòng nhập tên sản phẩm hợp lệ");
    }

    const status = VALID_QUOTE_STATUSES.includes(body?.status) ? body.status : "DRAFT";
    const id = crypto.randomUUID();
    const quoteCode = generateDocCode("BG");
    const ts = nowIso();
    const depositVnd = Math.min(calc.total_vnd, toIntVnd(body?.deposit_vnd ?? 0));

    await db
      .prepare(
        `INSERT INTO quotations (
          id, quote_code, version, order_id, customer_id,
          customer_name, customer_company, customer_contact, customer_phone, customer_email, customer_address, customer_tax_code,
          status, subtotal_vnd, discount_vnd, shipping_fee_vnd, vat_percent_bps, vat_vnd, total_vnd, deposit_vnd, paid_vnd,
          valid_until, production_time, payment_terms, delivery_terms, notes, other_terms,
          created_by_id, created_by_name, assigned_staff_id, assigned_staff_name, created_at, updated_at
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        quoteCode,
        sourceOrder?.id || body?.order_id || null,
        body?.customer_id || sourceOrder?.customer_id || null,
        customerName,
        body?.customer_company || null,
        body?.customer_contact || null,
        customerPhone,
        body?.customer_email || sourceOrder?.customer_email || null,
        body?.customer_address || sourceOrder?.address || null,
        body?.customer_tax_code || null,
        status,
        calc.subtotal_vnd,
        calc.discount_vnd,
        calc.shipping_fee_vnd,
        calc.vat_percent_bps,
        calc.vat_vnd,
        calc.total_vnd,
        depositVnd,
        body?.valid_until || null,
        body?.production_time || null,
        body?.payment_terms || null,
        body?.delivery_terms || null,
        body?.notes || null,
        body?.other_terms || null,
        user.id,
        user.full_name,
        body?.assigned_staff_id || user.id,
        body?.assigned_staff_name || user.full_name,
        ts,
        ts,
      )
      .run();

    for (const it of calc.items) {
      await db
        .prepare(
          `INSERT INTO quotation_items (
            id, quotation_id, sort_order, product_id, product_name, material, dimensions, unit, custom_specs,
            quantity_value, original_unit_price_vnd, unit_price_vnd, line_total_vnd
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          id,
          it.sort_order,
          it.product_id,
          it.product_name,
          it.material,
          it.dimensions,
          it.unit,
          it.custom_specs,
          it.quantity_value,
          it.original_unit_price_vnd,
          it.unit_price_vnd,
          it.line_total_vnd,
        )
        .run();
    }

    await db
      .prepare(
        `INSERT INTO quotation_history (id, quotation_id, version, actor_id, actor_name, action, summary, snapshot_json)
         VALUES (?, ?, 1, ?, ?, 'CREATE', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        id,
        user.id,
        user.full_name,
        `Tạo báo giá ${quoteCode} (${calc.total_vnd.toLocaleString("vi-VN")} đ)`,
        JSON.stringify({ total_vnd: calc.total_vnd, items: calc.items }),
      )
      .run();

    await writeAuditLog(db, {
      user,
      action: "CREATE_QUOTATION",
      entityType: "quotation",
      entityId: id,
      details: { quote_code: quoteCode, total_vnd: calc.total_vnd },
      ip,
    });

    const full = await loadFullQuote(db, id);
    return json(full, 201);
  }

  // GET /api/v1/admin/quotations/:id
  const detailMatch = url.pathname.match(/^\/api\/v1\/admin\/quotations\/([a-zA-Z0-9-]+)$/);
  if (detailMatch && request.method === "GET") {
    const { user } = await requirePermission(db, request, "orders.view");
    const full = await loadFullQuote(db, detailMatch[1]);
    if (!full) throw new HttpError(404, "Không tìm thấy báo giá");
    assertStaffAccess(user, full.quotation);
    return json(full);
  }

  // PUT /api/v1/admin/quotations/:id (in-place if DRAFT; creates new version if already ISSUED/SENT/ACCEPTED)
  if (detailMatch && request.method === "PUT") {
    const { user } = await requirePermission(db, request, "orders.update");
    const quoteId = detailMatch[1];
    const existing = await db.prepare("SELECT * FROM quotations WHERE id = ? LIMIT 1").bind(quoteId).first();
    if (!existing) throw new HttpError(404, "Không tìm thấy báo giá");
    assertStaffAccess(user, existing);

    const body = await parseJson(request);
    const customerName = String(body?.customer_name || existing.customer_name).trim();
    const customerPhone = String(body?.customer_phone || existing.customer_phone).trim();
    if (!customerName || !customerPhone) throw new HttpError(400, "Thiếu tên hoặc SĐT khách hàng");

    const calc = calcQuotationTotals({
      items: body?.items || [],
      discountVnd: body?.discount_vnd ?? 0,
      shippingFeeVnd: body?.shipping_fee_vnd ?? 0,
      vatPercent: body?.vat_percent ?? 0,
    });
    if (calc.items.length === 0) throw new HttpError(400, "Báo giá phải có ít nhất 1 sản phẩm");
    const depositVnd = Math.min(calc.total_vnd, toIntVnd(body?.deposit_vnd ?? existing.deposit_vnd ?? 0));
    const ts = nowIso();

    // If DRAFT -> edit in place; if already issued/sent -> create new version to preserve old commercial doc!
    if (existing.status === "DRAFT") {
      await db
        .prepare(
          `UPDATE quotations
           SET customer_name = ?, customer_company = ?, customer_contact = ?, customer_phone = ?,
               customer_email = ?, customer_address = ?, customer_tax_code = ?,
               subtotal_vnd = ?, discount_vnd = ?, shipping_fee_vnd = ?, vat_percent_bps = ?, vat_vnd = ?, total_vnd = ?, deposit_vnd = ?,
               valid_until = ?, production_time = ?, payment_terms = ?, delivery_terms = ?, notes = ?, other_terms = ?,
               status = COALESCE(?, status), updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          customerName,
          body?.customer_company ?? null,
          body?.customer_contact ?? null,
          customerPhone,
          body?.customer_email ?? null,
          body?.customer_address ?? null,
          body?.customer_tax_code ?? null,
          calc.subtotal_vnd,
          calc.discount_vnd,
          calc.shipping_fee_vnd,
          calc.vat_percent_bps,
          calc.vat_vnd,
          calc.total_vnd,
          depositVnd,
          body?.valid_until ?? null,
          body?.production_time ?? null,
          body?.payment_terms ?? null,
          body?.delivery_terms ?? null,
          body?.notes ?? null,
          body?.other_terms ?? null,
          VALID_QUOTE_STATUSES.includes(body?.status) ? body.status : null,
          ts,
          quoteId,
        )
        .run();

      await db.prepare("DELETE FROM quotation_items WHERE quotation_id = ?").bind(quoteId).run();
      for (const it of calc.items) {
        await db
          .prepare(
            `INSERT INTO quotation_items (
              id, quotation_id, sort_order, product_id, product_name, material, dimensions, unit, custom_specs,
              quantity_value, original_unit_price_vnd, unit_price_vnd, line_total_vnd
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            quoteId,
            it.sort_order,
            it.product_id,
            it.product_name,
            it.material,
            it.dimensions,
            it.unit,
            it.custom_specs,
            it.quantity_value,
            it.original_unit_price_vnd,
            it.unit_price_vnd,
            it.line_total_vnd,
          )
          .run();
      }

      await db
        .prepare(
          `INSERT INTO quotation_history (id, quotation_id, version, actor_id, actor_name, action, summary, snapshot_json)
           VALUES (?, ?, ?, ?, ?, 'UPDATE_DRAFT', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          quoteId,
          existing.version,
          user.id,
          user.full_name,
          `Cập nhật bản nháp (${calc.total_vnd.toLocaleString("vi-VN")} đ)`,
          JSON.stringify({ total_vnd: calc.total_vnd, items: calc.items }),
        )
        .run();

      return json(await loadFullQuote(db, quoteId));
    }

    // Create new immutable version for already-issued quotes
    const rootId = existing.parent_quote_id || existing.id;
    const maxVerRow = await db
      .prepare("SELECT MAX(version) AS max_ver FROM quotations WHERE id = ? OR parent_quote_id = ?")
      .bind(rootId, rootId)
      .first();
    const nextVer = Number(maxVerRow?.max_ver || existing.version) + 1;
    const baseCode = existing.quote_code.replace(/-V\d+$/, "");
    const newCode = `${baseCode}-V${nextVer}`;
    const newId = crypto.randomUUID();

    await db
      .prepare(
        `INSERT INTO quotations (
          id, quote_code, version, parent_quote_id, order_id, customer_id,
          customer_name, customer_company, customer_contact, customer_phone, customer_email, customer_address, customer_tax_code,
          status, subtotal_vnd, discount_vnd, shipping_fee_vnd, vat_percent_bps, vat_vnd, total_vnd, deposit_vnd, paid_vnd,
          valid_until, production_time, payment_terms, delivery_terms, notes, other_terms,
          created_by_id, created_by_name, assigned_staff_id, assigned_staff_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        newId,
        newCode,
        nextVer,
        rootId,
        existing.order_id,
        existing.customer_id,
        customerName,
        body?.customer_company ?? null,
        body?.customer_contact ?? null,
        customerPhone,
        body?.customer_email ?? null,
        body?.customer_address ?? null,
        body?.customer_tax_code ?? null,
        VALID_QUOTE_STATUSES.includes(body?.status) ? body.status : "ISSUED",
        calc.subtotal_vnd,
        calc.discount_vnd,
        calc.shipping_fee_vnd,
        calc.vat_percent_bps,
        calc.vat_vnd,
        calc.total_vnd,
        depositVnd,
        body?.valid_until ?? null,
        body?.production_time ?? null,
        body?.payment_terms ?? null,
        body?.delivery_terms ?? null,
        body?.notes ?? null,
        body?.other_terms ?? null,
        user.id,
        user.full_name,
        existing.assigned_staff_id || user.id,
        existing.assigned_staff_name || user.full_name,
        ts,
        ts,
      )
      .run();

    for (const it of calc.items) {
      await db
        .prepare(
          `INSERT INTO quotation_items (
            id, quotation_id, sort_order, product_id, product_name, material, dimensions, unit, custom_specs,
            quantity_value, original_unit_price_vnd, unit_price_vnd, line_total_vnd
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          newId,
          it.sort_order,
          it.product_id,
          it.product_name,
          it.material,
          it.dimensions,
          it.unit,
          it.custom_specs,
          it.quantity_value,
          it.original_unit_price_vnd,
          it.unit_price_vnd,
          it.line_total_vnd,
        )
        .run();
    }

    await db
      .prepare(
        `INSERT INTO quotation_history (id, quotation_id, version, actor_id, actor_name, action, summary, snapshot_json)
         VALUES (?, ?, ?, ?, ?, 'NEW_VERSION', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        newId,
        nextVer,
        user.id,
        user.full_name,
        `Tạo phiên bản V${nextVer} từ ${existing.quote_code} (${calc.total_vnd.toLocaleString("vi-VN")} đ)`,
        JSON.stringify({ total_vnd: calc.total_vnd, items: calc.items }),
      )
      .run();

    return json(await loadFullQuote(db, newId), 201);
  }

  // PATCH /api/v1/admin/quotations/:id/status
  const statusMatch = url.pathname.match(/^\/api\/v1\/admin\/quotations\/([a-zA-Z0-9-]+)\/status$/);
  if (statusMatch && request.method === "PATCH") {
    const { user } = await requirePermission(db, request, "orders.update");
    const quoteId = statusMatch[1];
    const existing = await db.prepare("SELECT * FROM quotations WHERE id = ? LIMIT 1").bind(quoteId).first();
    if (!existing) throw new HttpError(404, "Không tìm thấy báo giá");
    assertStaffAccess(user, existing);

    const body = await parseJson(request);
    const nextStatus = String(body?.status || "").trim();
    if (!VALID_QUOTE_STATUSES.includes(nextStatus)) throw new HttpError(400, "Trạng thái báo giá không hợp lệ");

    const ts = nowIso();
    await db
      .prepare(
        `UPDATE quotations
         SET status = ?,
             accepted_at = CASE WHEN ? = 'ACCEPTED' AND accepted_at IS NULL THEN ? ELSE accepted_at END,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(nextStatus, nextStatus, ts, ts, quoteId)
      .run();

    await db
      .prepare(
        `INSERT INTO quotation_history (id, quotation_id, version, actor_id, actor_name, action, summary)
         VALUES (?, ?, ?, ?, ?, 'STATUS_CHANGE', ?)`,
      )
      .bind(
        crypto.randomUUID(),
        quoteId,
        existing.version,
        user.id,
        user.full_name,
        `Chuyển trạng thái ${existing.status} → ${nextStatus}`,
      )
      .run();

    return json(await loadFullQuote(db, quoteId));
  }

  // POST /api/v1/admin/quotations/:id/duplicate
  const dupMatch = url.pathname.match(/^\/api\/v1\/admin\/quotations\/([a-zA-Z0-9-]+)\/duplicate$/);
  if (dupMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.update");
    const full = await loadFullQuote(db, dupMatch[1]);
    if (!full) throw new HttpError(404, "Không tìm thấy báo giá");
    assertStaffAccess(user, full.quotation);

    const q = full.quotation;
    const newId = crypto.randomUUID();
    const newCode = generateDocCode("BG");
    const ts = nowIso();

    await db
      .prepare(
        `INSERT INTO quotations (
          id, quote_code, version, customer_id,
          customer_name, customer_company, customer_contact, customer_phone, customer_email, customer_address, customer_tax_code,
          status, subtotal_vnd, discount_vnd, shipping_fee_vnd, vat_percent_bps, vat_vnd, total_vnd, deposit_vnd, paid_vnd,
          valid_until, production_time, payment_terms, delivery_terms, notes, other_terms,
          created_by_id, created_by_name, assigned_staff_id, assigned_staff_name, created_at, updated_at
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        newId,
        newCode,
        q.customer_id,
        q.customer_name,
        q.customer_company,
        q.customer_contact,
        q.customer_phone,
        q.customer_email,
        q.customer_address,
        q.customer_tax_code,
        q.subtotal_vnd,
        q.discount_vnd,
        q.shipping_fee_vnd,
        q.vat_percent_bps,
        q.vat_vnd,
        q.total_vnd,
        q.deposit_vnd,
        q.valid_until,
        q.production_time,
        q.payment_terms,
        q.delivery_terms,
        q.notes,
        q.other_terms,
        user.id,
        user.full_name,
        user.id,
        user.full_name,
        ts,
        ts,
      )
      .run();

    for (const it of full.items) {
      await db
        .prepare(
          `INSERT INTO quotation_items (
            id, quotation_id, sort_order, product_id, product_name, material, dimensions, unit, custom_specs,
            quantity_value, original_unit_price_vnd, unit_price_vnd, line_total_vnd
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          newId,
          it.sort_order,
          it.product_id,
          it.product_name,
          it.material,
          it.dimensions,
          it.unit,
          it.custom_specs,
          it.quantity_value,
          it.original_unit_price_vnd,
          it.unit_price_vnd,
          it.line_total_vnd,
        )
        .run();
    }

    return json(await loadFullQuote(db, newId), 201);
  }

  // POST /api/v1/admin/quotations/:id/convert-to-order (Idempotent!)
  const convertMatch = url.pathname.match(/^\/api\/v1\/admin\/quotations\/([a-zA-Z0-9-]+)\/convert-to-order$/);
  if (convertMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.update");
    const full = await loadFullQuote(db, convertMatch[1]);
    if (!full) throw new HttpError(404, "Không tìm thấy báo giá");
    assertStaffAccess(user, full.quotation);
    const q = full.quotation;

    if (q.converted_order_id) {
      return json({ ok: true, order_id: q.converted_order_id, already_converted: true, ...(await loadFullQuote(db, q.id)) });
    }

    const ts = nowIso();
    let targetOrderId = q.order_id;
    let targetOrderCode = null;

    if (targetOrderId) {
      const existingOrder = await db.prepare("SELECT id, order_code FROM orders WHERE id = ? LIMIT 1").bind(targetOrderId).first();
      if (existingOrder) {
        targetOrderCode = existingOrder.order_code;
        await db
          .prepare("UPDATE orders SET quoted_total = ?, status = 'CONFIRMED', updated_at = ? WHERE id = ?")
          .bind(q.total_vnd, ts, targetOrderId)
          .run();
      } else {
        targetOrderId = null;
      }
    }

    if (!targetOrderId) {
      targetOrderId = crypto.randomUUID();
      targetOrderCode = generateOrderCode();
      await db
        .prepare(
          `INSERT INTO orders (
            id, order_code, customer_id, order_type, source,
            customer_name, customer_phone, customer_email, address,
            requirement_note, status, assigned_staff_id, quoted_total, created_at, updated_at
          ) VALUES (?, ?, ?, 'order', 'admin', ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)`,
        )
        .bind(
          targetOrderId,
          targetOrderCode,
          q.customer_id,
          q.customer_name,
          q.customer_phone,
          q.customer_email,
          q.customer_address,
          q.notes || `Chuyển từ báo giá ${q.quote_code}`,
          q.assigned_staff_id || user.id,
          q.total_vnd,
          ts,
          ts,
        )
        .run();

      for (const it of full.items) {
        await db
          .prepare(
            `INSERT INTO order_items (
              id, order_id, product_id, product_name_snapshot, material_snapshot, size_snapshot,
              quantity, custom_specs, original_unit_price, unit_price, line_total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            targetOrderId,
            it.product_id,
            it.product_name,
            it.material,
            it.dimensions,
            `${it.quantity_value} ${it.unit || ""}`.trim(),
            it.custom_specs,
            it.original_unit_price_vnd || null,
            it.unit_price_vnd,
            it.line_total_vnd,
          )
          .run();
      }
    }

    await db
      .prepare(
        `UPDATE quotations
         SET status = 'CONVERTED',
             converted_order_id = ?,
             accepted_at = COALESCE(accepted_at, ?),
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(targetOrderId, ts, ts, q.id)
      .run();

    await db
      .prepare(
        `INSERT INTO order_history (id, order_id, actor_id, actor_name, from_status, to_status, comment)
         VALUES (?, ?, ?, ?, 'QUOTED', 'CONFIRMED', ?)`,
      )
      .bind(crypto.randomUUID(), targetOrderId, user.id, user.full_name, `Chốt từ báo giá ${q.quote_code}`)
      .run();

    await db
      .prepare(
        `INSERT INTO quotation_history (id, quotation_id, version, actor_id, actor_name, action, summary)
         VALUES (?, ?, ?, ?, ?, 'CONVERT_TO_ORDER', ?)`,
      )
      .bind(crypto.randomUUID(), q.id, q.version, user.id, user.full_name, `Chuyển thành đơn hàng ${targetOrderCode}`)
      .run();

    return json({ ok: true, order_id: targetOrderId, order_code: targetOrderCode, ...(await loadFullQuote(db, q.id)) });
  }

  // POST /api/v1/admin/quotations/:id/payments (PAYMENT_REQUEST vs PAYMENT_RECEIPT)
  const payMatch = url.pathname.match(/^\/api\/v1\/admin\/quotations\/([a-zA-Z0-9-]+)\/payments$/);
  if (payMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.update");
    const quoteId = payMatch[1];
    const existing = await db.prepare("SELECT * FROM quotations WHERE id = ? LIMIT 1").bind(quoteId).first();
    if (!existing) throw new HttpError(404, "Không tìm thấy báo giá");
    assertStaffAccess(user, existing);

    const body = await parseJson(request);
    const docType = body?.doc_type === "PAYMENT_RECEIPT" ? "PAYMENT_RECEIPT" : "PAYMENT_REQUEST";
    const amountVnd = toIntVnd(body?.amount_vnd);
    if (!amountVnd || amountVnd <= 0) throw new HttpError(400, "Số tiền không hợp lệ");

    const remaining = Math.max(0, Number(existing.total_vnd) - Number(existing.paid_vnd || 0));
    if (docType === "PAYMENT_RECEIPT" && amountVnd > remaining) {
      throw new HttpError(400, `Số tiền thu vượt quá số còn phải thu (${remaining.toLocaleString("vi-VN")} đ)`);
    }

    const docCode = generateDocCode(docType === "PAYMENT_RECEIPT" ? "PT" : "DNTT");
    const ts = nowIso();
    const payStatus = docType === "PAYMENT_RECEIPT" ? "PAID" : "PENDING";

    await db
      .prepare(
        `INSERT INTO commercial_payments (
          id, doc_code, doc_type, quotation_id, order_id, amount_vnd, payment_method, reference_no, notes,
          status, created_by_id, created_by_name, paid_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        docCode,
        docType,
        quoteId,
        existing.converted_order_id || existing.order_id || null,
        amountVnd,
        body?.payment_method || "Chuyển khoản",
        body?.reference_no || null,
        body?.notes || null,
        payStatus,
        user.id,
        user.full_name,
        docType === "PAYMENT_RECEIPT" ? ts : null,
        ts,
      )
      .run();

    // ONLY actual PAYMENT_RECEIPT increments paid_vnd!
    if (docType === "PAYMENT_RECEIPT") {
      await db
        .prepare("UPDATE quotations SET paid_vnd = paid_vnd + ?, updated_at = ? WHERE id = ?")
        .bind(amountVnd, ts, quoteId)
        .run();
    }

    await db
      .prepare(
        `INSERT INTO quotation_history (id, quotation_id, version, actor_id, actor_name, action, summary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        quoteId,
        existing.version,
        user.id,
        user.full_name,
        docType,
        `${docType === "PAYMENT_RECEIPT" ? "Lập Phiếu thu" : "Tạo Đề nghị thanh toán"} ${docCode}: ${amountVnd.toLocaleString("vi-VN")} đ`,
      )
      .run();

    return json(await loadFullQuote(db, quoteId), 201);
  }

  // POST /api/v1/admin/quotations/:id/send-email
  const emailMatch = url.pathname.match(/^\/api\/v1\/admin\/quotations\/([a-zA-Z0-9-]+)\/send-email$/);
  if (emailMatch && request.method === "POST") {
    const { user } = await requirePermission(db, request, "orders.update");
    const full = await loadFullQuote(db, emailMatch[1]);
    if (!full) throw new HttpError(404, "Không tìm thấy báo giá");
    assertStaffAccess(user, full.quotation);
    const q = full.quotation;
    if (!q.customer_email) throw new HttpError(400, "Báo giá chưa có email khách hàng");

    const rowsHtml = full.items
      .map(
        (it, i) => `
          <tr>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:center;">${i + 1}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;"><strong>${it.product_name}</strong>${it.custom_specs ? `<br/><small>${it.custom_specs}</small>` : ""}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;">${[it.material, it.dimensions].filter(Boolean).join(" · ") || "-"}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${it.quantity_value} ${it.unit || ""}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${Number(it.unit_price_vnd).toLocaleString("vi-VN")} đ</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;font-weight:bold;">${Number(it.line_total_vnd).toLocaleString("vi-VN")} đ</td>
          </tr>`,
      )
      .join("");

    const emailRes = await sendTransactionalEmail(db, env, {
      to: q.customer_email,
      subject: `[Lamlable] Bảng Báo Giá ${q.quote_code} — ${Number(q.total_vnd).toLocaleString("vi-VN")} đ`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:680px;margin:auto;color:#0f2942;">
          <h2>BẢNG BÁO GIÁ: ${q.quote_code}</h2>
          <p>Kính gửi <strong>${q.customer_company || q.customer_name}</strong>,</p>
          <p>Lamlable trân trọng gửi đến Quý khách bảng báo giá chi tiết:</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;margin:12px 0;">
            <thead>
              <tr style="background:#0f2942;color:#fff;">
                <th style="padding:8px;border:1px solid #0f2942;">STT</th>
                <th style="padding:8px;border:1px solid #0f2942;text-align:left;">Sản phẩm</th>
                <th style="padding:8px;border:1px solid #0f2942;text-align:left;">Chất liệu / KT</th>
                <th style="padding:8px;border:1px solid #0f2942;text-align:right;">SL</th>
                <th style="padding:8px;border:1px solid #0f2942;text-align:right;">Đơn giá</th>
                <th style="padding:8px;border:1px solid #0f2942;text-align:right;">Thành tiền</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <p><strong>Tổng thanh toán:</strong> ${Number(q.total_vnd).toLocaleString("vi-VN")} đ<br/>
          <em>(${numberToVietnameseWords(q.total_vnd)})</em></p>
          ${q.valid_until ? `<p>Hiệu lực báo giá đến: <strong>${q.valid_until}</strong></p>` : ""}
          <p>Trân trọng,<br/><strong>Đội ngũ Lamlable</strong></p>
        </div>
      `,
      relatedEntityType: "quotation",
      relatedEntityId: q.id,
    });

    if (emailRes.ok && (q.status === "DRAFT" || q.status === "ISSUED")) {
      await db.prepare("UPDATE quotations SET status = 'SENT', updated_at = ? WHERE id = ?").bind(nowIso(), q.id).run();
    }

    return json({ email_sent: Boolean(emailRes.ok), email_error: emailRes.error || null, ...(await loadFullQuote(db, q.id)) });
  }

  return null;
}
