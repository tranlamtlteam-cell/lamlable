// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
// @ts-ignore - Node 22 built-in sqlite
import { DatabaseSync } from "node:sqlite";
import worker from "../../worker/index.js";
import { resetSeedCache } from "../../worker/lib/seed.js";

function createD1Adapter(sqliteDb: any) {
  return {
    prepare(sql: string) {
      let boundArgs: any[] = [];
      const stmt = sqliteDb.prepare(sql);
      const api = {
        bind(...args: any[]) {
          boundArgs = args;
          return api;
        },
        async first() {
          return stmt.get(...boundArgs) ?? null;
        },
        async all() {
          return { results: stmt.all(...boundArgs) };
        },
        async run() {
          const info = stmt.run(...boundArgs);
          return { success: true, meta: info };
        },
      };
      return api;
    },
  };
}

describe("Lamlable Worker Backend & RBAC", () => {
  let env: any;
  let adminToken = "";
  let staffToken = "";
  let createdOrderId = "";
  let createdOrderCode = "";

  beforeAll(() => {
    resetSeedCache();
    const sqlite = new DatabaseSync(":memory:");
    const schema1 = fs.readFileSync(path.resolve("migrations/0001_init.sql"), "utf8");
    const schema2 = fs.readFileSync(path.resolve("migrations/0002_consultants_reviews.sql"), "utf8");
    const schema3 = fs.readFileSync(path.resolve("migrations/0003_password_reset.sql"), "utf8");
    const schema4 = fs.readFileSync(path.resolve("migrations/0004_analytics.sql"), "utf8");
    const schema5 = fs.readFileSync(path.resolve("migrations/0005_quote_vat_discount.sql"), "utf8");
    const schema6 = fs.readFileSync(path.resolve("migrations/0006_item_original_price.sql"), "utf8");
    const schema7 = fs.readFileSync(path.resolve("migrations/0007_product_original_price_and_review_images.sql"), "utf8");
    const schema8 = fs.readFileSync(path.resolve("migrations/0008_product_video.sql"), "utf8");
    const schema9 = fs.readFileSync(path.resolve("migrations/0009_commercial_quotes_module.sql"), "utf8");
    const schema10 = fs.readFileSync(path.resolve("migrations/0010_ai_assistant_v2.sql"), "utf8");
    const schema11 = fs.readFileSync(path.resolve("migrations/0011_order_quote_snapshots.sql"), "utf8");
    const schema12 = fs.readFileSync(path.resolve("migrations/0012_product_showcase_media.sql"), "utf8");
    sqlite.exec(schema1);
    sqlite.exec(schema2);
    sqlite.exec(schema3);
    sqlite.exec(schema4);
    sqlite.exec(schema5);
    sqlite.exec(schema6);
    sqlite.exec(schema7);
    sqlite.exec(schema8);
    sqlite.exec(schema9);
    sqlite.exec(schema10);
    sqlite.exec(schema11);
    sqlite.exec(schema12);
    env = {
      DB: createD1Adapter(sqlite),
      FILE_SIGNING_SECRET: "test-secret",
      ASSETS: {
        fetch: async () => new Response("<html></html>", { status: 200 }),
      },
    };
  });

  async function api(pathname: string, init: RequestInit = {}, token?: string) {
    const headers = new Headers(init.headers || {});
    if (token) headers.set("authorization", `Bearer ${token}`);
    const req = new Request(`http://localhost${pathname}`, { ...init, headers });
    const res = await worker.fetch(req, env);
    const text = await res.text();
    let jsonBody: any = null;
    try {
      jsonBody = JSON.parse(text);
    } catch {
      jsonBody = text;
    }
    return { status: res.status, body: jsonBody };
  }

  it("returns health and public site data with seeded categories & products", async () => {
    const health = await api("/api/v1/health");
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const site = await api("/api/v1/public/site");
    expect(site.status).toBe(200);
    expect(site.body.settings.brand_name).toBe("Lamlable");
    expect(site.body.categories.length).toBeGreaterThanOrEqual(5);
    expect(site.body.featured_products.length).toBeGreaterThanOrEqual(1);
  });

  it("authenticates Super Admin and rejects invalid credentials", async () => {
    const bad = await api("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "admin", password: "wrong" }),
    });
    expect(bad.status).toBe(401);

    const good = await api("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "admin", password: "Lamlable@2026" }),
    });
    expect(good.status).toBe(200);
    expect(good.body.user.is_super_admin).toBe(true);
    adminToken = good.body.access_token;
  });

  it("enforces RBAC: staff cannot create employees or access unpermitted endpoints", async () => {
    // Super admin creates a limited sales staff account
    const rolesRes = await api("/api/v1/admin/roles", {}, adminToken);
    const salesRole = rolesRes.body.roles.find((r: any) => r.code === "sales");
    expect(salesRole).toBeTruthy();

    const createRes = await api(
      "/api/v1/admin/users",
      {
        method: "POST",
        body: JSON.stringify({
          username: "nhanvien1",
          full_name: "Nhân viên Tư vấn 1",
          password: "Staff@2026",
          data_scope: "assigned",
          role_ids: [salesRole.id],
        }),
      },
      adminToken,
    );
    expect(createRes.status).toBe(201);

    const staffLogin = await api("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "nhanvien1", password: "Staff@2026" }),
    });
    expect(staffLogin.status).toBe(200);
    staffToken = staffLogin.body.access_token;

    // Staff cannot create another employee (Super Admin only)
    const forbiddenUserCreate = await api(
      "/api/v1/admin/users",
      {
        method: "POST",
        body: JSON.stringify({ username: "hacker", full_name: "Hacker", password: "Password1" }),
      },
      staffToken,
    );
    expect(forbiddenUserCreate.status).toBe(403);

    // Staff cannot update system settings
    const forbiddenSettings = await api(
      "/api/v1/admin/settings",
      { method: "PUT", body: JSON.stringify({ system: { brand_name: "Hacked" } }) },
      staffToken,
    );
    expect(forbiddenSettings.status).toBe(403);
  });

  it("creates public order and enforces request-bound guest order lookup", async () => {
    const orderRes = await api("/api/v1/public/orders", {
      method: "POST",
      body: JSON.stringify({
        customer_name: "Nguyễn Văn A",
        customer_phone: "0912345678",
        requirement_note: "In 5000 tem decal PVC",
        items: [{ product_name: "Tem nhãn Decal nhựa PVC", quantity: "5000", size: "40x60mm" }],
      }),
    });
    expect(orderRes.status).toBe(201);
    createdOrderId = orderRes.body.order.id;
    createdOrderCode = orderRes.body.order.order_code;

    // Empty lookup -> 400
    const missing = await api("/api/v1/public/orders/lookup", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(missing.status).toBe(400);

    // Wrong phone -> 404
    const wrongPhone = await api("/api/v1/public/orders/lookup", {
      method: "POST",
      body: JSON.stringify({ order_code: createdOrderCode, phone: "0999999999" }),
    });
    expect(wrongPhone.status).toBe(404);

    // Phone alone -> 200 with orders array
    const byPhone = await api("/api/v1/public/orders/lookup", {
      method: "POST",
      body: JSON.stringify({ phone: "0912 345 678" }),
    });
    expect(byPhone.status).toBe(200);
    expect(byPhone.body.orders.length).toBeGreaterThanOrEqual(1);
    expect(byPhone.body.order.id).toBe(createdOrderId);
    expect(byPhone.body.items.length).toBe(1);
  });

  it("validates uploaded files by magic bytes and protects private order files", async () => {
    const badForm = new FormData();
    badForm.append("files", new File([new Uint8Array([0x00, 0x01, 0x02, 0x03])], "fake.png", { type: "image/png" }));
    const badUpload = await api("/api/v1/public/files/upload", { method: "POST", body: badForm });
    expect(badUpload.status).toBe(400);

    // Valid PNG magic bytes
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const goodForm = new FormData();
    goodForm.append("files", new File([pngBytes], "design.png", { type: "image/png" }));
    const goodUpload = await api("/api/v1/public/files/upload", { method: "POST", body: goodForm });
    expect(goodUpload.status).toBe(201);
    const fileId = goodUpload.body.files[0].id;

    // Unauthenticated access without signed token -> 403
    const unauth = await api(`/api/v1/files/${fileId}`);
    expect(unauth.status).toBe(403);

    // Authenticated admin access -> 200
    const auth = await api(`/api/v1/files/${fileId}`, {}, adminToken);
    expect(auth.status).toBe(200);
  });

  it("handles AI chat session and stops AI auto-reply after human handoff", async () => {
    const sessRes = await api("/api/v1/public/ai/sessions", { method: "POST", body: "{}" });
    expect(sessRes.status).toBe(201);
    const sessionId = sessRes.body.session.id;

    const msgRes = await api(`/api/v1/public/ai/sessions/${sessionId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content: "Tư vấn decal nhựa chống nước" }),
    });
    expect(msgRes.status).toBe(200);
    expect(msgRes.body.reply.content).toContain("PVC");

    const handoffRes = await api(`/api/v1/public/ai/sessions/${sessionId}/handoff`, {
      method: "POST",
      body: JSON.stringify({ customer_name: "Anh Bình", customer_phone: "0988777666" }),
    });
    expect(handoffRes.status).toBe(201);
    expect(handoffRes.body.mode).toBe("human");

    const afterHandoff = await api(`/api/v1/public/ai/sessions/${sessionId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content: "Alo có ai ở đó không?" }),
    });
    expect(afterHandoff.status).toBe(200);
    expect(afterHandoff.body.mode).toBe("human");
    expect(afterHandoff.body.reply).toBeNull();
  });

  it("enforces backend calculation, versioning, idempotent order conversion, and payment/receipt separation on quotations", async () => {
    const createRes = await api(
      "/api/v1/admin/quotations",
      {
        method: "POST",
        body: JSON.stringify({
          customer_name: "Công ty ABC",
          customer_phone: "0909888777",
          status: "ISSUED",
          discount_vnd: 100000,
          shipping_fee_vnd: 50000,
          vat_percent: 10,
          deposit_vnd: 2000000,
          items: [{ product_name: "Tem Decal PVC", quantity_value: 100, unit_price_vnd: 50000 }],
        }),
      },
      adminToken,
    );
    expect(createRes.status).toBe(201);
    const q1 = createRes.body.quotation;
    expect(q1.subtotal_vnd).toBe(5000000);
    expect(q1.vat_vnd).toBe(490000);
    expect(q1.total_vnd).toBe(5440000);
    expect(q1.version).toBe(1);

    const v2Res = await api(
      `/api/v1/admin/quotations/${q1.id}`,
      {
        method: "PUT",
        body: JSON.stringify({
          customer_name: "Công ty ABC",
          customer_phone: "0909888777",
          vat_percent: 0,
          items: [{ product_name: "Tem Decal PVC", quantity_value: 100, unit_price_vnd: 50000 }],
        }),
      },
      adminToken,
    );
    expect(v2Res.status).toBe(201);
    expect(v2Res.body.quotation.version).toBe(2);
    expect(v2Res.body.quotation.total_vnd).toBe(5000000);

    const reqRes = await api(
      `/api/v1/admin/quotations/${v2Res.body.quotation.id}/payments`,
      {
        method: "POST",
        body: JSON.stringify({ doc_type: "PAYMENT_REQUEST", amount_vnd: 2000000 }),
      },
      adminToken,
    );
    expect(reqRes.status).toBe(201);
    expect(reqRes.body.quotation.paid_vnd).toBe(0);

    const recRes = await api(
      `/api/v1/admin/quotations/${v2Res.body.quotation.id}/payments`,
      {
        method: "POST",
        body: JSON.stringify({ doc_type: "PAYMENT_RECEIPT", amount_vnd: 2000000 }),
      },
      adminToken,
    );
    expect(recRes.status).toBe(201);
    expect(recRes.body.quotation.paid_vnd).toBe(2000000);

    const conv1 = await api(`/api/v1/admin/quotations/${v2Res.body.quotation.id}/convert-to-order`, { method: "POST" }, adminToken);
    expect(conv1.status).toBe(200);
    expect(conv1.body.order_id).toBeTruthy();

    const conv2 = await api(`/api/v1/admin/quotations/${v2Res.body.quotation.id}/convert-to-order`, { method: "POST" }, adminToken);
    expect(conv2.status).toBe(200);
    expect(conv2.body.already_converted).toBe(true);
    expect(conv2.body.order_id).toBe(conv1.body.order_id);
  });

  it("unifies manual Zalo order creation, versioned quote snapshots, and COMPLETED-only revenue", async () => {
    const manualRes = await api(
      "/api/v1/admin/orders",
      {
        method: "POST",
        body: JSON.stringify({
          source: "zalo",
          customer_name: "Khách Zalo",
          customer_phone: "0908111222",
          items: [
            { product_name: "Tem decal PVC", material: "Decal PVC", size: "5x3cm", quantity: "1000", unit_price: 1200 },
          ],
        }),
      },
      adminToken,
    );
    expect(manualRes.status).toBe(201);
    const orderId = manualRes.body.id;

    // Issue V1 quote
    const q1 = await api(
      `/api/v1/admin/orders/${orderId}/quotes`,
      { method: "POST", body: JSON.stringify({ amount: 1200000, subtotal: 1200000 }) },
      adminToken,
    );
    expect(q1.status).toBe(201);

    // Issue V2 quote
    const q2 = await api(
      `/api/v1/admin/orders/${orderId}/quotes`,
      { method: "POST", body: JSON.stringify({ amount: 1500000, subtotal: 1500000 }) },
      adminToken,
    );
    expect(q2.status).toBe(201);

    const detail = await api(`/api/v1/admin/orders/${orderId}`, {}, adminToken);
    expect(detail.body.quotes.length).toBe(3);
    expect(detail.body.quotes[0].version).toBe(3);
    expect(JSON.parse(detail.body.quotes[0].snapshot_json).amount).toBe(1500000);
    expect(detail.body.quotes[1].version).toBe(2);
    expect(JSON.parse(detail.body.quotes[1].snapshot_json).amount).toBe(1200000);

    // While QUOTED, realized revenue must be 0
    const dashBefore = await api("/api/v1/admin/dashboard", {}, adminToken);
    expect(dashBefore.body.kpis.total_revenue).toBe(0);

    // Mark COMPLETED -> revenue = 1,500,000
    await api(`/api/v1/admin/orders/${orderId}/status`, { method: "PATCH", body: JSON.stringify({ status: "COMPLETED" }) }, adminToken);
    const dashDone = await api("/api/v1/admin/dashboard", {}, adminToken);
    expect(dashDone.body.kpis.total_revenue).toBe(1500000);

    // Mark CANCELLED -> revenue returns to 0
    await api(`/api/v1/admin/orders/${orderId}/status`, { method: "PATCH", body: JSON.stringify({ status: "CANCELLED" }) }, adminToken);
    const dashCancelled = await api("/api/v1/admin/dashboard", {}, adminToken);
    expect(dashCancelled.body.kpis.total_revenue).toBe(0);
  });

  it("supports multi-image & multi-video showcase media, roles, posters, and visibility", async () => {
    const createRes = await api(
      "/api/v1/admin/products",
      {
        method: "POST",
        body: JSON.stringify({
          name: "Tem Nhãn Showcase Test",
          product_code: "LL-SHOW-01",
          price_display: "1500 đ/tem",
          thumbnail_url: "https://lamlable.test/img1.webp",
          auto_slide_images: true,
          autoplay_video: true,
          show_in_gallery: true,
          media: [
            { image_url: "https://lamlable.test/img1.webp", media_type: "image", is_visible: 1, is_primary: 1 },
            { image_url: "https://lamlable.test/img2.webp", media_type: "image", is_visible: 1 },
            { image_url: "https://lamlable.test/hidden.webp", media_type: "image", is_visible: 0 },
            {
              image_url: "https://lamlable.test/intro.mp4",
              media_type: "video",
              media_role: "intro_video",
              poster_url: "https://lamlable.test/poster1.webp",
              is_visible: 1,
            },
            {
              image_url: "https://lamlable.test/op.mp4",
              media_type: "video",
              media_role: "operation_video",
              poster_url: "https://lamlable.test/poster2.webp",
              is_visible: 1,
            },
          ],
        }),
      },
      adminToken,
    );
    expect(createRes.status).toBe(201);
    const slug = createRes.body.slug;

    const detailRes = await api(`/api/v1/public/products/${slug}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.product.product_code).toBe("LL-SHOW-01");
    // Hidden media must NOT appear on public endpoint
    expect(detailRes.body.media.length).toBe(4);
    expect(detailRes.body.images.length).toBe(2);
    expect(detailRes.body.media.some((m: any) => m.media_role === "operation_video")).toBe(true);

    const siteRes = await api("/api/v1/public/site");
    expect(siteRes.status).toBe(200);
    expect(Array.isArray(siteRes.body.gallery_products)).toBe(true);
  });

  it("enforces auto-New (30d), zero-duplicate homepage allocation, hidden filter, and featured reorder", async () => {
    // 1. Create a fresh product that is BOTH Featured and New
    const pBoth = await api(
      "/api/v1/admin/products",
      { method: "POST", body: JSON.stringify({ name: "SP Vừa Mới Vừa Nổi Bật", is_featured: 1, is_visible: 1 }) },
      adminToken,
    );
    // 2. Create a fresh product that is NOT Featured (should appear in new_products)
    const pNewOnly = await api(
      "/api/v1/admin/products",
      { method: "POST", body: JSON.stringify({ name: "SP Mới Riêng", is_featured: 0, is_visible: 1 }) },
      adminToken,
    );
    // 3. Create an old product (> 45 days ago) that is NOT Featured (must expire is_new=0)
    const pOld = await api(
      "/api/v1/admin/products",
      { method: "POST", body: JSON.stringify({ name: "SP Cũ Hết Hạn Mới", is_featured: 0, is_visible: 1 }) },
      adminToken,
    );
    const oldDate = new Date(Date.now() - 45 * 86400_000).toISOString();
    await api(`/api/v1/admin/products/${pOld.body.id}`, { method: "PUT", body: JSON.stringify({ created_at: oldDate }) }, adminToken);

    // 4. Create a hidden product (must never appear on homepage)
    const pHidden = await api(
      "/api/v1/admin/products",
      { method: "POST", body: JSON.stringify({ name: "SP Đang Ẩn", is_featured: 1, is_visible: 0 }) },
      adminToken,
    );

    // Reorder featured products
    const reorderRes = await api(
      "/api/v1/admin/products/reorder",
      { method: "PATCH", body: JSON.stringify({ ordered_ids: [pBoth.body.id] }) },
      adminToken,
    );
    expect(reorderRes.status).toBe(200);

    const site = await api("/api/v1/public/site");
    const featIds = new Set(site.body.featured_products.map((p: any) => p.id));
    const newIds = new Set(site.body.new_products.map((p: any) => p.id));
    const galIds = new Set(site.body.gallery_products.map((p: any) => p.id));

    // Both-status product appears in Featured with is_new=1, and NOT duplicated in New
    const bothInFeat = site.body.featured_products.find((p: any) => p.id === pBoth.body.id);
    expect(bothInFeat).toBeTruthy();
    expect(bothInFeat.is_new).toBe(1);
    expect(newIds.has(pBoth.body.id)).toBe(false);

    // New-only product appears in New
    expect(newIds.has(pNewOnly.body.id)).toBe(true);

    // Expired product has is_new=0 and is NOT in new_products
    expect(newIds.has(pOld.body.id)).toBe(false);
    const oldDetail = await api(`/api/v1/public/products/${pOld.body.slug}`);
    expect(oldDetail.body.product.is_new).toBe(0);

    // Hidden product does NOT appear anywhere
    expect(featIds.has(pHidden.body.id)).toBe(false);
    expect(newIds.has(pHidden.body.id)).toBe(false);
    expect(galIds.has(pHidden.body.id)).toBe(false);
  });
});
