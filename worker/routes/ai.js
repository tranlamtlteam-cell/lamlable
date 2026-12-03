import { buildRollingSummary, DEFAULT_MEMORY, extractStructuredMemory } from "../lib/ai-memory.js";
import { runAiCompletionWithRouting } from "../lib/ai-providers.js";
import { executeAiTool, normalizeVietnamese, searchCatalogProducts, searchKnowledgeChunks } from "../lib/ai-tools.js";
import { sendHandoffNotificationEmails } from "../services/email.js";
import { HttpError, json, nowIso, parseJson, parseJsonSafe } from "../lib/http.js";

const DEFAULT_SYSTEM_PROMPT = `Bạn là Trợ lý tư vấn in ấn chuyên nghiệp của Lamlable (xưởng in tem nhãn, nhãn mác quần áo, decal, tem bảo hành, tem cuộn).

NGUYÊN TẮC BẮT BUỘC:
1. Chỉ tư vấn dựa trên dữ liệu thực tế từ hệ thống Lamlable (danh mục sản phẩm, bảng thông số, Knowledge Base và kết quả Tool). KHÔNG BAO GIỜ bịa thông số kỹ thuật, giá thành chính xác khi chưa có quy cách, hoặc chính sách bảo hành/vận chuyển không có trong dữ liệu.
2. Nếu không chắc chắn hoặc vượt ngoài phạm vi dữ liệu: thừa nhận thẳng thắn và đề xuất chuyển sang nhân viên tư vấn kỹ thuật.
3. Tư vấn tự nhiên, từng bước, mỗi lượt chỉ hỏi tối đa 1-2 câu hỏi trọng tâm (sản phẩm -> môi trường sử dụng -> đề xuất 1-2 chất liệu phù hợp -> kích thước -> số lượng -> gia công -> tóm tắt & đề xuất báo giá).
4. Tuyệt đối KHÔNG hỏi lại những thông tin khách đã xác nhận trong Bộ nhớ hội thoại. Phân biệt rõ thông tin đã xác nhận và thông tin khách đang cân nhắc.
5. Khi khách hỏi kiểm tra đơn hàng: luôn yêu cầu cả mã đơn hàng VÀ số điện thoại trước khi gọi tool lookup_order_verified.
6. KHÔNG BAO GIỜ tự xác nhận đơn hàng chính thức hoặc tạo phiếu thu; chỉ dùng tool create_consultation_or_quote_request để ghi nhận yêu cầu báo giá khi khách đã cung cấp SĐT.
7. Trả lời bằng tiếng Việt thân thiện, rõ ràng, súc tích, dùng markdown nhẹ (bullet, in đậm) để dễ đọc trên điện thoại.`;

export async function getAiSettings(db) {
  const { results } = await db.prepare("SELECT key, value FROM ai_settings").all();
  const map = {};
  for (const r of results || []) map[r.key] = r.value;
  return map;
}

function buildSystemPrompt({ aiSettings, memory, summaryText, kbChunks, catalogProducts }) {
  const basePrompt = aiSettings.system_prompt?.trim() || DEFAULT_SYSTEM_PROMPT;
  const nowStr = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const kbSection =
    kbChunks.length > 0
      ? kbChunks.map((c, i) => `[KB-${i + 1} | ${c.title}]: ${c.chunk_text}`).join("\n")
      : "Chưa có đoạn tài liệu khớp trực tiếp — hãy dùng tool search_knowledge hoặc search_products nếu cần.";

  const productSection =
    catalogProducts.length > 0
      ? catalogProducts
        .map(
          (p) =>
            `- ${p.name} (slug: ${p.slug}, giá: ${p.price_display || (p.base_price ? `${Number(p.base_price).toLocaleString("vi-VN")}đ` : "Liên hệ")}, chất liệu: ${p.material || (p.materials || []).join(", ") || "theo yêu cầu"})`,
        )
        .join("\n")
      : "Dùng tool search_products hoặc list_categories để xem danh mục hiện có.";

  return `${basePrompt}

THỜI GIAN HIỆN TẠI (GMT+7): ${nowStr}

BỘ NHỚ HỘI THOẠI HIỆN TẠI:
- Đã xác nhận: ${JSON.stringify(memory.confirmed)}
- Đang cân nhắc: ${JSON.stringify(memory.considering)}
- Còn thiếu để báo giá: ${JSON.stringify(memory.unknown)}
${summaryText ? `\nTÓM TẮT NGỮ CẢNH:\n${summaryText}` : ""}

NGUỒN KIẾN THỨC LIÊN QUAN:
${kbSection}

SẢN PHẨM THAM KHẢO TRONG DANH MỤC:
${productSection}`;
}

function extractCustomerNameFromPhoneMessage(content) {
  const withoutPhone = String(content || "")
    .replace(/(?:\+84|0)(?:[\s.-]*\d){9,10}/g, " ")
    .replace(/[-:|,/\\]+/g, " ")
    .replace(/^(?:ten(?:\s+la)?|em\s+ten|minh\s+ten|toi\s+ten|sdt|so\s+dien\s+thoai|zalo|lien\s+he)\s+/i, "")
    .replace(/\b(?:sdt|so\s+dien\s+thoai|zalo)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!withoutPhone || withoutPhone.length > 40) return null;
  const words = withoutPhone.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > 5) return null;
  if (!/\p{L}/u.test(withoutPhone)) return null;
  return withoutPhone;
}

const ORDER_STATUS_VI = {
  NEW: "Mới tiếp nhận",
  QUOTED: "Đã báo giá",
  CONFIRMED: "Đã xác nhận",
  IN_PRODUCTION: "Đang sản xuất",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

async function buildGroundedFallbackReply({
  db,
  env,
  session,
  history = [],
  userMessage,
  memory,
  kbChunks,
  catalogProducts,
  aiAskedForOrder = false,
}) {
  const norm = normalizeVietnamese(userMessage);
  if (/^(xin chao|chao|hello|hi|hey|alo)\b/.test(norm)) {
    return "Dạ em chào anh/chị! Em là Trợ lý tư vấn in ấn Lamlable. Anh/chị đang cần in **loại tem nhãn nào** (decal dán sản phẩm, tem bảo hành, tem cuộn hay nhãn mác quần áo) để em gợi ý chất liệu phù hợp ạ?";
  }
  if (/(ban la ai|may la ai|ai day|ten gi|gioi thieu|lam duoc gi)/.test(norm)) {
    return "Dạ em là **Trợ lý tư vấn AI của Lamlable** — xưởng in tem nhãn, decal, tem bảo hành và nhãn mác quần áo theo yêu cầu. Em có thể giúp anh/chị chọn chất liệu phù hợp, tư vấn quy cách in, báo giá tham khảo và tra cứu đơn hàng. Anh/chị đang cần in mẫu tem nào ạ?";
  }
  if (/(thu may|hom nay ngay|may gio)/.test(norm)) {
    const nowStr = new Date().toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    return `Dạ hôm nay là **${nowStr}** (giờ Việt Nam) ạ. Anh/chị đang cần tư vấn in tem nhãn hay kiểm tra đơn hàng nào để em hỗ trợ ngay nhé?`;
  }

  // Order lookup support even when LLM is unavailable
  const recentCombined = [...history.slice(-4).map((m) => m.content || ""), userMessage].join(" ");
  const orderCodeMatch = userMessage.toUpperCase().match(/\b(?:LL|TV)[A-Z0-9-]{4,20}\b/)
    || recentCombined.toUpperCase().match(/\b(?:LL|TV)[A-Z0-9-]{4,20}\b/);
  const phoneMatch = userMessage.replace(/[\s.-]/g, "").match(/(?:\+84|0)(?:3|5|7|8|9)\d{8}/)
    || recentCombined.replace(/[\s.-]/g, "").match(/(?:\+84|0)(?:3|5|7|8|9)\d{8}/);
  const asksOrder =
    /(don hang|tra cuu|kiem tra don|tinh trang don|don toi|don cua toi|ma don)/.test(norm) ||
    Boolean(orderCodeMatch) ||
    Boolean(aiAskedForOrder);

  if (asksOrder) {
    if (orderCodeMatch && phoneMatch && db) {
      const lookup = await executeAiTool({
        db,
        env,
        session,
        toolName: "lookup_order_verified",
        args: { order_code: orderCodeMatch[0], customer_phone: phoneMatch[0] },
      });
      if (lookup?.verified && lookup.order) {
        const o = lookup.order;
        const statusText = ORDER_STATUS_VI[o.status] || o.status;
        const priceText = o.quoted_total ? `${Number(o.quoted_total).toLocaleString("vi-VN")} đ` : "Đang cập nhật";
        return `Dạ em đã kiểm tra được đơn hàng **${o.order_code}** của anh/chị:\n- **Trạng thái:** ${statusText}\n- **Tổng tiền dự kiến:** ${priceText}\n- **Cập nhật gần nhất:** ${new Date(o.updated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}\n\nAnh/chị cần hỗ trợ thêm thông tin gì về đơn này không ạ?`;
      }
      return `Dạ ${lookup?.message || "em chưa tìm thấy đơn hàng khớp với mã đơn và số điện thoại anh/chị cung cấp."} Anh/chị kiểm tra lại giúp em nhé!`;
    }
    if (orderCodeMatch && !phoneMatch) {
      return `Dạ em đã nhận mã đơn **${orderCodeMatch[0]}**. Anh/chị vui lòng nhập thêm **số điện thoại đặt hàng** để em xác minh và tra cứu trạng thái đơn ngay nhé!`;
    }
    if (!orderCodeMatch && phoneMatch) {
      return `Dạ để bảo mật thông tin đơn hàng gắn với SĐT **${phoneMatch[0]}**, anh/chị vui lòng cung cấp thêm **mã đơn hàng** (ví dụ: \`LL...\`) để em kiểm tra ngay ạ!`;
    }
    return "Dạ để kiểm tra đơn hàng đã đặt, anh/chị vui lòng cung cấp giúp em **mã đơn hàng** (ví dụ: `LL...`) **và số điện thoại đặt hàng** nhé!";
  }

  const hasDimensionInput = /\b\d+(?:[.,]\d+)?\s*[x*]\s*\d+(?:[.,]\d+)?\b/i.test(norm);
  if (hasDimensionInput) {
    const dim = memory?.confirmed?.dimensions || userMessage.trim();
    const prodText = memory?.confirmed?.product ? ` cho **${memory.confirmed.product}**` : "";
    if (!memory?.confirmed?.material) {
      return `Dạ em đã ghi nhận kích thước **${dim}**${prodText}. Anh/chị dự định in **chất liệu nào** (Decal giấy, Decal nhựa PVC chống nước, Xi bạc, hay Tem vỡ) và **số lượng khoảng bao nhiêu tem** ạ?`;
    }
    if (!memory?.confirmed?.quantity) {
      return `Dạ em đã ghi nhận kích thước **${dim}** (${memory.confirmed.material})${prodText}. Anh/chị dự kiến in **số lượng khoảng bao nhiêu tem** để bên em lên báo giá tốt nhất ạ?`;
    }
  }
  if (kbChunks.length > 0 && kbChunks[0].score >= 3) {
    const top = kbChunks[0].chunk_text;
    return `Dạ theo thông tin tại Lamlable:\n\n${top}\n\nAnh/chị cho em biết thêm **kích thước và số lượng dự kiến** để em tư vấn chi tiết hơn nhé!`;
  }
  if (catalogProducts.length > 0) {
    const list = catalogProducts
      .slice(0, 3)
      .map(
        (p) =>
          `- **${p.name}** (${p.price_display || (p.base_price ? `từ ${Number(p.base_price).toLocaleString("vi-VN")}đ` : "Liên hệ báo giá")}${p.material ? ` — ${p.material}` : ""})`,
      )
      .join("\n");
    return `Dạ Lamlable có các dòng sản phẩm phù hợp với nhu cầu của anh/chị:\n${list}\n\nAnh/chị dự định dán lên **bề mặt nào** và in khoảng **bao nhiêu tem** ạ?`;
  }
  if (memory?.confirmed?.product && memory?.unknown?.length > 0) {
    return `Dạ em đã ghi nhận anh/chị quan tâm **${memory.confirmed.product}**. Để em tư vấn chất liệu và báo giá sát nhất, anh/chị cho em biết thêm **kích thước tem** và **số lượng dự kiến** ạ?`;
  }
  return "Dạ để tư vấn chính xác nhất về chất liệu, quy cách và báo giá theo số lượng thực tế, anh/chị vui lòng bấm **\"Chuyển nhân viên tư vấn\"** hoặc để lại **số điện thoại** để kỹ thuật viên Lamlable hỗ trợ trực tiếp ngay nhé!";
}

async function checkFaqCache(db, userMessage, memory) {
  // Only use FAQ cache when the message is a standalone question without active product memory
  if (memory?.confirmed?.product || Object.keys(memory?.considering || {}).length > 0) return null;
  const norm = normalizeVietnamese(userMessage);
  if (!norm || norm.length < 8 || norm.length > 90) return null;
  const cached = await db
    .prepare("SELECT question_hash, answer FROM ai_faq_cache WHERE question_hash = ? LIMIT 1")
    .bind(norm)
    .first();
  if (cached?.answer) {
    await db
      .prepare("UPDATE ai_faq_cache SET hit_count = hit_count + 1, updated_at = ? WHERE question_hash = ?")
      .bind(nowIso(), norm)
      .run()
      .catch(() => null);
    return cached.answer;
  }
  return null;
}

async function processUserChatTurn({ db, env, session, content }) {
  const aiSettings = await getAiSettings(db);
  if (aiSettings.ai_enabled === "false") {
    return { mode: session.mode, reply: null };
  }

  const { results: historyRows } = await db
    .prepare("SELECT sender_type, content FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 30")
    .bind(session.id)
    .all();
  const history = historyRows || [];

  // Phone number auto-detection -> handoff to human staff
  // Skip auto-handoff ONLY when the current message has order-lookup context OR the immediately preceding AI turn asked for order code + phone
  const phoneMatch = content.replace(/[\s.-]/g, "").match(/(?:\+84|0)(?:3|5|7|8|9)\d{8}/);
  const normCurrent = normalizeVietnamese(content);
  const lastAiText = normalizeVietnamese(history.filter((m) => m.sender_type === "ai").slice(-1)[0]?.content || "");
  const aiAskedForOrder = lastAiText.includes("ma don hang") && lastAiText.includes("so dien thoai");
  const currentIsOrderLookup =
    /\b(?:LL|TV)[A-Z0-9-]{4,20}\b/i.test(content) ||
    /(don hang|tra cuu|kiem tra don|ma don|tinh trang don)/.test(normCurrent);
  const isOrderLookupIntent = currentIsOrderLookup || aiAskedForOrder;

  if (phoneMatch && !isOrderLookupIntent) {
    const detectedPhone = phoneMatch[0];
    const extractedName = extractCustomerNameFromPhoneMessage(content);
    const resolvedName = extractedName || session.visitor_name || "Khách hàng từ Chatbot";
    await db
      .prepare(
        `UPDATE chat_sessions
         SET mode = 'human',
             visitor_name = COALESCE(NULLIF(?, ''), visitor_name),
             visitor_phone = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(extractedName || "", detectedPhone, nowIso(), session.id)
      .run();

    const existingHandoff = await db
      .prepare("SELECT id FROM chat_handoffs WHERE session_id = ? AND status != 'RESOLVED' LIMIT 1")
      .bind(session.id)
      .first();
    if (!existingHandoff) {
      await db
        .prepare(
          `INSERT INTO chat_handoffs (id, session_id, customer_name, customer_phone, reason, status)
           VALUES (?, ?, ?, ?, ?, 'PENDING')`,
        )
        .bind(
          crypto.randomUUID(),
          session.id,
          resolvedName,
          detectedPhone,
          `Khách để lại SĐT ${detectedPhone} trong khung chat`,
        )
        .run();
    } else if (extractedName) {
      await db
        .prepare("UPDATE chat_handoffs SET customer_name = ? WHERE id = ?")
        .bind(extractedName, existingHandoff.id)
        .run();
    }

    const autoMsgId = crypto.randomUUID();
    const autoReply = `Dạ em đã ghi nhận số điện thoại ${detectedPhone} của anh/chị và chuyển ngay cho nhân viên tư vấn Lamlable vào hỗ trợ trực tiếp trong khung chat này ạ!`;
    await db
      .prepare(
        `INSERT INTO chat_messages (id, session_id, sender_type, sender_name, content)
         VALUES (?, ?, 'system', 'Hệ thống', ?)`,
      )
      .bind(autoMsgId, session.id, autoReply)
      .run();

    await sendHandoffNotificationEmails(db, env, {
      customerName: resolvedName,
      customerPhone: detectedPhone,
      reason: `Khách để lại SĐT ${detectedPhone} trong khung chat`,
    }).catch(() => null);

    return {
      mode: "human",
      reply: {
        id: autoMsgId,
        sender_type: "system",
        sender_name: "Hệ thống",
        content: autoReply,
        created_at: nowIso(),
      },
    };
  }

  // Update structured conversation memory
  const prevMemory = parseJsonSafe(session.memory_json, DEFAULT_MEMORY);
  const memory = extractStructuredMemory(prevMemory, content);

  const summaryText = buildRollingSummary(session.summary_text, history, memory);

  await db
    .prepare("UPDATE chat_sessions SET memory_json = ?, summary_text = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(memory), summaryText, nowIso(), session.id)
    .run();

  // Check FAQ cache for simple standalone questions
  const cachedFaq = await checkFaqCache(db, content, memory);
  const aiName = aiSettings.assistant_name || "Trợ lý Lamlable";

  if (cachedFaq) {
    const aiMsgId = crypto.randomUUID();
    const meta = { route_tier: "cache", memory };
    await db
      .prepare(
        `INSERT INTO chat_messages (id, session_id, sender_type, sender_name, content, metadata_json)
         VALUES (?, ?, 'ai', ?, ?, ?)`,
      )
      .bind(aiMsgId, session.id, aiName, cachedFaq, JSON.stringify(meta))
      .run();

    return {
      mode: "ai",
      reply: {
        id: aiMsgId,
        sender_type: "ai",
        sender_name: aiName,
        content: cachedFaq,
        metadata: meta,
        created_at: nowIso(),
      },
    };
  }

  // Retrieve RAG chunks & products using current message + confirmed product/material context
  const retrievalQuery = [content, memory.confirmed.product, memory.confirmed.material].filter(Boolean).join(" ");
  const [kbChunks, catalogProducts] = await Promise.all([
    searchKnowledgeChunks(db, retrievalQuery, 6),
    searchCatalogProducts(db, { query: retrievalQuery, limit: 4 }),
  ]);

  const systemPrompt = buildSystemPrompt({
    aiSettings,
    memory,
    summaryText,
    kbChunks,
    catalogProducts,
  });

  // Send only recent 8 turns (excluding the just-inserted user message if duplicated)
  const recentMessages = history
    .filter((m) => m.sender_type === "user" || m.sender_type === "ai")
    .slice(-8)
    .map((m) => ({
      role: m.sender_type === "user" ? "user" : "assistant",
      content: m.content,
    }));

  const completion = await runAiCompletionWithRouting({
    db,
    env,
    session,
    aiSettings,
    systemPrompt,
    messages: recentMessages,
    userMessage: content,
    memory,
  });

  const replyText =
    completion.ok && completion.text
      ? completion.text
      : await buildGroundedFallbackReply({
          db,
          env,
          session,
          history,
          userMessage: content,
          memory,
          kbChunks,
          catalogProducts,
          aiAskedForOrder,
        });

  // Deduplicate product cards from tools or top retrieval match
  const cardsMap = new Map();
  for (const p of completion.toolCards || []) {
    if (p?.slug) cardsMap.set(p.slug, p);
  }
  const products = Array.from(cardsMap.values()).slice(0, 3);

  // Refresh session mode in case handoff_to_human tool was invoked
  const latestSession = await db.prepare("SELECT mode FROM chat_sessions WHERE id = ?").bind(session.id).first();
  const finalMode = latestSession?.mode || session.mode || "ai";

  const meta = {
    provider: completion.provider,
    model: completion.model,
    route_tier: completion.routeTier,
    latency_ms: completion.latencyMs || 0,
    products,
    memory,
  };

  const aiMsgId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO chat_messages (id, session_id, sender_type, sender_name, content, metadata_json)
       VALUES (?, ?, 'ai', ?, ?, ?)`,
    )
    .bind(aiMsgId, session.id, aiName, replyText, JSON.stringify(meta))
    .run();

  return {
    mode: finalMode,
    reply: {
      id: aiMsgId,
      sender_type: "ai",
      sender_name: aiName,
      content: replyText,
      metadata: meta,
      created_at: nowIso(),
    },
  };
}

export async function handleAiPublicRoutes(request, env, url) {
  const db = env.DB;

  // POST /api/v1/public/ai/sessions
  if (url.pathname === "/api/v1/public/ai/sessions" && request.method === "POST") {
    const body = await parseJson(request).catch(() => ({}));
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO chat_sessions (id, visitor_name, visitor_phone, mode, memory_json)
         VALUES (?, ?, ?, 'ai', ?)`,
      )
      .bind(id, body?.visitor_name || null, body?.visitor_phone || null, JSON.stringify(DEFAULT_MEMORY))
      .run();

    const welcome =
      "Xin chào! Em là Trợ lý tư vấn in ấn của **Lamlable**. Anh/chị cần tư vấn **chất liệu tem**, **kích thước**, **báo giá**, hay **kiểm tra đơn hàng** ạ?";
    await db
      .prepare(
        `INSERT INTO chat_messages (id, session_id, sender_type, sender_name, content)
         VALUES (?, ?, 'ai', 'Trợ lý Lamlable', ?)`,
      )
      .bind(crypto.randomUUID(), id, welcome)
      .run();

    const { results: messages } = await db
      .prepare("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC")
      .bind(id)
      .all();

    return json({ session: { id, mode: "ai" }, session_id: id, mode: "ai", messages: messages || [] }, 201);
  }

  // GET /api/v1/public/ai/sessions/:id
  const sessMatch = url.pathname.match(/^\/api\/v1\/public\/ai\/sessions\/([a-zA-Z0-9-]+)$/);
  if (sessMatch && request.method === "GET") {
    const session = await db
      .prepare("SELECT id, mode, visitor_name, visitor_phone, memory_json, updated_at FROM chat_sessions WHERE id = ? LIMIT 1")
      .bind(sessMatch[1])
      .first();
    if (!session) throw new HttpError(404, "Không tìm thấy phiên chat");
    const { results: messages } = await db
      .prepare("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC")
      .bind(session.id)
      .all();
    const mapped = (messages || []).map((m) => ({
      ...m,
      metadata: parseJsonSafe(m.metadata_json, null),
    }));
    return json({ session: { ...session, memory: parseJsonSafe(session.memory_json, DEFAULT_MEMORY) }, messages: mapped });
  }

  // POST /api/v1/public/ai/sessions/:id/messages  OR  /stream
  const msgMatch = url.pathname.match(/^\/api\/v1\/public\/ai\/sessions\/([a-zA-Z0-9-]+)\/(messages|stream)$/);
  if (msgMatch && request.method === "POST") {
    const sessionId = msgMatch[1];
    const isStream = msgMatch[2] === "stream";
    const body = await parseJson(request);
    const content = String(body?.content || "").trim();
    if (!content) throw new HttpError(400, "Nội dung tin nhắn không được trống");
    if (content.length > 2000) throw new HttpError(400, "Tin nhắn quá dài (tối đa 2000 ký tự)");

    const session = await db.prepare("SELECT * FROM chat_sessions WHERE id = ? LIMIT 1").bind(sessionId).first();
    if (!session) throw new HttpError(404, "Không tìm thấy phiên chat");

    // Per-session spam rate limit (max 15 user messages / 60s)
    const oneMinAgo = new Date(Date.now() - 60_000).toISOString();
    const recentCount = await db
      .prepare("SELECT COUNT(*) AS cnt FROM chat_messages WHERE session_id = ? AND sender_type = 'user' AND created_at >= ?")
      .bind(sessionId, oneMinAgo)
      .first();
    if (Number(recentCount?.cnt || 0) >= 15) {
      throw new HttpError(429, "Anh/chị gửi tin nhắn hơi nhanh, vui lòng chờ vài giây rồi thử lại ạ.");
    }

    const userMsgId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO chat_messages (id, session_id, sender_type, sender_name, content)
         VALUES (?, ?, 'user', ?, ?)`,
      )
      .bind(userMsgId, sessionId, session.visitor_name || "Khách hàng", content)
      .run();

    await db.prepare("UPDATE chat_sessions SET updated_at = ? WHERE id = ?").bind(nowIso(), sessionId).run();

    if (session.mode === "human") {
      const payload = {
        mode: "human",
        reply: null,
        message: "Phiên chat đang được nhân viên tư vấn tiếp nhận.",
      };
      if (!isStream) return json(payload);
      const sseBody = `event: done\ndata: ${JSON.stringify(payload)}\n\n`;
      return new Response(sseBody, {
        headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
      });
    }

    const result = await processUserChatTurn({ db, env, session, content });
    if (!isStream) return json(result);

    // Progressive SSE stream for smooth typing UX
    const encoder = new TextEncoder();
    const fullText = result.reply?.content || "";
    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encoder.encode(`event: meta\ndata: ${JSON.stringify({ mode: result.mode, reply_id: result.reply?.id })}\n\n`),
        );
        const words = fullText.split(/(\s+)/);
        const chunkSize = 6;
        for (let i = 0; i < words.length; i += chunkSize) {
          const piece = words.slice(i, i + chunkSize).join("");
          controller.enqueue(encoder.encode(`event: chunk\ndata: ${JSON.stringify({ delta: piece })}\n\n`));
        }
        controller.enqueue(encoder.encode(`event: done\ndata: ${JSON.stringify(result)}\n\n`));
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  }

  // POST /api/v1/public/ai/sessions/:id/handoff
  const handoffMatch = url.pathname.match(/^\/api\/v1\/public\/ai\/sessions\/([a-zA-Z0-9-]+)\/handoff$/);
  if (handoffMatch && request.method === "POST") {
    const sessionId = handoffMatch[1];
    const body = await parseJson(request);
    const name = String(body?.customer_name || "").trim() || "Khách hàng từ Chatbot";
    const phone = String(body?.customer_phone || "").trim();
    const reason = String(body?.reason || "").trim() || "Khách yêu cầu gặp nhân viên tư vấn";

    const session = await db.prepare("SELECT * FROM chat_sessions WHERE id = ? LIMIT 1").bind(sessionId).first();
    if (!session) throw new HttpError(404, "Không tìm thấy phiên chat");

    await db
      .prepare(
        `UPDATE chat_sessions
         SET mode = 'human',
             visitor_name = COALESCE(NULLIF(?, ''), visitor_name),
             visitor_phone = COALESCE(NULLIF(?, ''), visitor_phone),
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(name, phone, nowIso(), sessionId)
      .run();

    const handoffId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO chat_handoffs (id, session_id, customer_name, customer_phone, reason, status)
         VALUES (?, ?, ?, ?, ?, 'PENDING')`,
      )
      .bind(handoffId, sessionId, name, phone || null, reason)
      .run();

    const sysMsg = phone
      ? `Đã chuyển tiếp yêu cầu tới nhân viên tư vấn (${name} - ${phone}). Nhân viên sẽ phản hồi trong giây lát.`
      : "Đã chuyển tiếp phiên chat tới nhân viên tư vấn. Vui lòng chờ trong giây lát.";
    await db
      .prepare(
        `INSERT INTO chat_messages (id, session_id, sender_type, sender_name, content)
         VALUES (?, ?, 'system', 'Hệ thống', ?)`,
      )
      .bind(crypto.randomUUID(), sessionId, sysMsg)
      .run();

    await sendHandoffNotificationEmails(db, env, { customerName: name, customerPhone: phone, reason }).catch(() => null);

    return json({ ok: true, handoff_id: handoffId, mode: "human", system_message: sysMsg }, 201);
  }

  return null;
}
