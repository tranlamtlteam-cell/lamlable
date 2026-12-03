import { generateOrderCode, nowIso, parseJsonSafe } from "./http.js";

const SYNONYM_GROUPS = [
  ["chống nước", "không thấm nước", "waterproof", "pvc", "nhựa", "pp", "xi bạc"],
  ["tủ đông", "đông lạnh", "kho lạnh", "lạnh", "ẩm"],
  ["mỹ phẩm", "serum", "kem", "chai lọ", "nước hoa"],
  ["quần áo", "may mặc", "mác", "nhãn vải", "satin", "cotton", "dệt", "hangtag", "thẻ treo"],
  ["bảo hành", "tem vỡ", "giòn", "niêm phong", "chống giả", "hologram", "7 màu"],
  ["cuộn", "máy dán", "mã vạch", "barcode", "qr", "qr code", "truy xuất"],
  ["cán màng", "màng mờ", "màng bóng", "ép kim", "phủ uv", "bế demi", "bế hình"],
  ["giá", "báo giá", "chi phí", "bao nhiêu tiền", "rẻ"],
];

export function normalizeVietnamese(input) {
  return String(input || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const VI_STOPWORDS = new Set([
  "la", "ai", "gi", "nao", "ban", "toi", "em", "anh", "chi", "minh", "nay", "thu", "may",
  "cua", "cho", "voi", "cac", "nhung", "duoc", "khong", "co", "va", "thi", "nhu", "de",
  "ve", "tu", "den", "trong", "ngoai", "tren", "duoi", "xin", "chao", "cam", "on", "vui",
  "long", "biet", "hoi", "xem", "nhe", "nha", "da", "vang", "ok", "alo", "hay", "hoac",
  "nhieu", "it", "the", "sao", "tai", "vi", "ma", "roi", "chua", "dang", "se", "can", "muon",
]);

export function expandQueryTokens(query) {
  const rawLower = String(query || "").toLowerCase();
  const norm = normalizeVietnamese(query);
  const baseTokens = norm.split(" ").filter((w) => w.length >= 2 && !VI_STOPWORDS.has(w));
  const expanded = new Set(baseTokens);

  for (const group of SYNONYM_GROUPS) {
    if (group.some((term) => rawLower.includes(term) || norm.includes(normalizeVietnamese(term)))) {
      for (const term of group) {
        for (const tok of normalizeVietnamese(term).split(" ")) {
          if (tok.length >= 2 && !VI_STOPWORDS.has(tok)) expanded.add(tok);
        }
      }
    }
  }
  return Array.from(expanded);
}

function scoreTokensAgainstText(tokens, normText) {
  const words = new Set(normText.split(" ").filter(Boolean));
  let score = 0;
  for (const tok of tokens) {
    const matched = tok.length <= 3 ? words.has(tok) : normText.includes(tok);
    if (matched) {
      score += tok.length >= 4 ? 2 : 1;
    }
  }
  return score;
}

export async function searchKnowledgeChunks(db, query, limit = 6) {
  const tokens = expandQueryTokens(query);
  if (tokens.length === 0) return [];

  const { results: chunks } = await db
    .prepare(
      `SELECT c.chunk_text, c.keywords, s.title, s.source_type
       FROM ai_knowledge_chunks c
       JOIN ai_knowledge_sources s ON s.id = c.source_id
       WHERE s.is_active = 1
       LIMIT 160`,
    )
    .all();

  const scored = (chunks || [])
    .map((c) => {
      const normText = normalizeVietnamese(`${c.title || ""} ${c.chunk_text || ""} ${c.keywords || ""}`);
      const score = scoreTokensAgainstText(tokens, normText);
      return {
        title: c.title,
        source_type: c.source_type,
        chunk_text: c.chunk_text,
        score,
      };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}

export async function searchCatalogProducts(db, { query = "", category_slug = "", limit = 5 } = {}) {
  const tokens = expandQueryTokens(query);
  const { results: products } = await db
    .prepare(
      `SELECT p.id, p.name, p.slug, p.short_description, p.material, p.dimensions, p.print_technology,
              p.features, p.applications, p.price_display, p.base_price, p.thumbnail_url,
              c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.is_visible = 1 AND p.deleted_at IS NULL
       ORDER BY p.is_featured DESC, p.created_at DESC
       LIMIT 80`,
    )
    .all();

  const filtered = (products || [])
    .filter((p) => !category_slug || p.category_slug === category_slug)
    .map((p) => {
      const hay = normalizeVietnamese(
        `${p.name} ${p.short_description || ""} ${p.category_name || ""} ${p.material || ""} ${p.features || ""} ${p.applications || ""}`,
      );
      const score = tokens.length === 0 ? 1 : scoreTokensAgainstText(tokens, hay);
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        category_name: p.category_name,
        short_description: p.short_description,
        material: p.material,
        dimensions: p.dimensions,
        print_technology: p.print_technology,
        price_display: p.price_display,
        base_price: p.base_price,
        thumbnail_url: p.thumbnail_url,
        materials: p.material ? String(p.material).split(/[,;|]/).map((s) => s.trim()).filter(Boolean) : [],
        url: `/san-pham/${p.slug}`,
        score,
      };
    })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(Math.max(Number(limit) || 5, 1), 8));

  return filtered;
}

export const AI_TOOL_DEFINITIONS = [
  {
    name: "search_products",
    description:
      "Tìm kiếm sản phẩm tem nhãn trong danh mục Lamlable theo từ khóa hoặc danh mục. Luôn dùng khi khách hỏi về loại tem, chất liệu hoặc giá tham khảo.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Từ khóa tìm kiếm, ví dụ: 'decal nhua', 'tem vo', 'mac satin'" },
        category_slug: { type: "string", description: "Slug danh mục nếu biết (tùy chọn)" },
        limit: { type: "number", description: "Số lượng tối đa (1-6)" },
      },
    },
  },
  {
    name: "get_product_detail",
    description: "Lấy thông số chi tiết của một sản phẩm tem nhãn cụ thể theo slug hoặc ID.",
    parameters: {
      type: "object",
      properties: {
        slug_or_id: { type: "string", description: "Slug hoặc ID sản phẩm" },
      },
      required: ["slug_or_id"],
    },
  },
  {
    name: "list_categories",
    description: "Liệt kê tất cả danh mục tem nhãn hiện có tại Lamlable.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "search_knowledge",
    description:
      "Tra cứu tài liệu kỹ thuật, chất liệu, công nghệ in, quy trình đặt hàng, file thiết kế, bảo hành và vận chuyển từ Knowledge Base.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Nội dung cần tra cứu" },
      },
      required: ["query"],
    },
  },
  {
    name: "lookup_order_verified",
    description:
      "Tra cứu trạng thái đơn hàng sau khi đã xác minh cả mã đơn hàng VÀ số điện thoại khách hàng.",
    parameters: {
      type: "object",
      properties: {
        order_code: { type: "string", description: "Mã đơn hàng, ví dụ: LL261126ABCD" },
        customer_phone: { type: "string", description: "Số điện thoại đặt hàng để xác minh" },
      },
      required: ["order_code", "customer_phone"],
    },
  },
  {
    name: "create_consultation_or_quote_request",
    description:
      "Tạo yêu cầu tư vấn / yêu cầu báo giá khi khách đã cung cấp đủ quy cách và số điện thoại liên hệ. KHÔNG tạo đơn hàng chính thức hoặc phiếu thu.",
    parameters: {
      type: "object",
      properties: {
        customer_name: { type: "string" },
        customer_phone: { type: "string" },
        product_name: { type: "string" },
        material: { type: "string" },
        dimensions: { type: "string" },
        quantity: { type: "number" },
        finishing: { type: "string" },
        notes: { type: "string" },
      },
      required: ["customer_phone"],
    },
  },
  {
    name: "handoff_to_human",
    description:
      "Chuyển cuộc trò chuyện sang nhân viên tư vấn khi khách yêu cầu gặp người thật, cần báo giá phức tạp, hoặc thông tin ngoài phạm vi kiến thức.",
    parameters: {
      type: "object",
      properties: {
        customer_name: { type: "string" },
        customer_phone: { type: "string" },
        reason: { type: "string" },
      },
    },
  },
];

export async function executeAiTool({ db, session, toolName, args }) {
  if (toolName === "search_products") {
    const products = await searchCatalogProducts(db, {
      query: args?.query || "",
      category_slug: args?.category_slug || "",
      limit: args?.limit || 5,
    });
    return { count: products.length, products };
  }

  if (toolName === "get_product_detail") {
    const key = String(args?.slug_or_id || "").trim();
    if (!key) return { error: "Thiếu slug_or_id" };
    const p = await db
      .prepare(
        `SELECT p.*, c.name AS category_name
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE (p.slug = ? OR p.id = ?) AND p.is_visible = 1 AND p.deleted_at IS NULL
         LIMIT 1`,
      )
      .bind(key, key)
      .first();
    if (!p) return { found: false, message: "Không tìm thấy sản phẩm này." };
    return {
      found: true,
      product: {
        id: p.id,
        name: p.name,
        slug: p.slug,
        category_name: p.category_name,
        short_description: p.short_description,
        description: p.description,
        material: p.material,
        dimensions: p.dimensions,
        print_technology: p.print_technology,
        features: p.features,
        applications: p.applications,
        price_display: p.price_display,
        base_price: p.base_price,
        thumbnail_url: p.thumbnail_url,
        materials: p.material ? String(p.material).split(/[,;|]/).map((s) => s.trim()).filter(Boolean) : [],
        url: `/san-pham/${p.slug}`,
      },
    };
  }

  if (toolName === "list_categories") {
    const { results } = await db
      .prepare(
        `SELECT c.name, c.slug, c.description, COUNT(p.id) AS product_count
         FROM categories c
         LEFT JOIN products p ON p.category_id = c.id AND p.is_visible = 1 AND p.deleted_at IS NULL
         WHERE c.is_active = 1 AND c.deleted_at IS NULL
         GROUP BY c.id
         ORDER BY c.sort_order ASC`,
      )
      .all();
    return { categories: results || [] };
  }

  if (toolName === "search_knowledge") {
    const chunks = await searchKnowledgeChunks(db, args?.query || "", 6);
    return { count: chunks.length, chunks };
  }

  if (toolName === "lookup_order_verified") {
    const orderCode = String(args?.order_code || "").trim().toUpperCase();
    const phoneDigits = String(args?.customer_phone || "").replace(/\D/g, "");
    if (!orderCode || phoneDigits.length < 9) {
      return {
        verified: false,
        message: "Cần cả mã đơn hàng và số điện thoại đặt hàng để xác minh trước khi tra cứu.",
      };
    }
    const order = await db
      .prepare(
        `SELECT order_code, order_type, customer_name, customer_phone, status, quoted_total, created_at, updated_at
         FROM orders
         WHERE UPPER(order_code) = ? AND deleted_at IS NULL
         LIMIT 1`,
      )
      .bind(orderCode)
      .first();
    if (!order) {
      return { verified: false, message: `Không tìm thấy đơn hàng mã ${orderCode}.` };
    }
    const storedDigits = String(order.customer_phone || "").replace(/\D/g, "");
    if (storedDigits.slice(-9) !== phoneDigits.slice(-9)) {
      return { verified: false, message: "Số điện thoại chưa khớp với đơn hàng này." };
    }
    return {
      verified: true,
      order: {
        order_code: order.order_code,
        order_type: order.order_type,
        status: order.status,
        quoted_total: order.quoted_total,
        updated_at: order.updated_at,
      },
    };
  }

  if (toolName === "create_consultation_or_quote_request") {
    const phone = String(args?.customer_phone || session?.visitor_phone || "").trim();
    if (!phone) {
      return { created: false, message: "Cần số điện thoại khách hàng để tạo yêu cầu báo giá." };
    }
    const id = crypto.randomUUID();
    const requestCode = generateOrderCode("TV");
    const customerName = String(args?.customer_name || session?.visitor_name || "Khách từ Chatbot").trim();
    const specSummary = [
      args?.product_name && `Sản phẩm: ${args.product_name}`,
      args?.material && `Chất liệu: ${args.material}`,
      args?.dimensions && `Kích thước: ${args.dimensions}`,
      args?.quantity && `Số lượng: ${args.quantity}`,
      args?.finishing && `Gia công: ${args.finishing}`,
      args?.notes && `Ghi chú: ${args.notes}`,
    ]
      .filter(Boolean)
      .join(" | ");

    await db
      .prepare(
        `INSERT INTO orders
         (id, order_code, order_type, source, customer_name, customer_phone, requirement_note, status, created_at, updated_at)
         VALUES (?, ?, 'consultation', 'chatbot', ?, ?, ?, 'NEW', ?, ?)`,
      )
      .bind(
        id,
        requestCode,
        customerName,
        phone,
        specSummary || "Yêu cầu tư vấn / báo giá qua Chatbot AI",
        nowIso(),
        nowIso(),
      )
      .run();

    await db
      .prepare(
        `INSERT INTO order_items
         (id, order_id, product_name_snapshot, material_snapshot, size_snapshot, quantity, custom_specs)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        id,
        args?.product_name || "Tư vấn tem nhãn theo yêu cầu",
        args?.material || null,
        args?.dimensions || null,
        args?.quantity ? String(args.quantity) : null,
        args?.finishing || args?.notes || null,
      )
      .run();

    if (session?.id) {
      await db
        .prepare(
          `UPDATE chat_sessions
           SET visitor_name = COALESCE(NULLIF(?, ''), visitor_name),
               visitor_phone = COALESCE(NULLIF(?, ''), visitor_phone),
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(customerName, phone, nowIso(), session.id)
        .run();
    }

    return {
      created: true,
      request_code: requestCode,
      message: `Đã ghi nhận yêu cầu tư vấn / báo giá mã ${requestCode} (chờ nhân viên xác nhận & lập báo giá).`,
    };
  }

  if (toolName === "handoff_to_human") {
    if (!session?.id) return { ok: false };
    const name = String(args?.customer_name || session.visitor_name || "Khách hàng từ Chatbot").trim();
    const phone = String(args?.customer_phone || session.visitor_phone || "").trim();
    const reason = String(args?.reason || "AI đề xuất chuyển nhân viên tư vấn").trim();

    await db
      .prepare(
        `UPDATE chat_sessions
         SET mode = 'human',
             visitor_name = COALESCE(NULLIF(?, ''), visitor_name),
             visitor_phone = COALESCE(NULLIF(?, ''), visitor_phone),
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(name, phone, nowIso(), session.id)
      .run();

    const existing = await db
      .prepare("SELECT id FROM chat_handoffs WHERE session_id = ? AND status != 'RESOLVED' LIMIT 1")
      .bind(session.id)
      .first();
    if (!existing) {
      await db
        .prepare(
          `INSERT INTO chat_handoffs (id, session_id, customer_name, customer_phone, reason, status)
           VALUES (?, ?, ?, ?, ?, 'PENDING')`,
        )
        .bind(crypto.randomUUID(), session.id, name, phone || null, reason)
        .run();
    }
    return { handed_off: true, mode: "human" };
  }

  return { error: `Unknown tool: ${toolName}` };
}
