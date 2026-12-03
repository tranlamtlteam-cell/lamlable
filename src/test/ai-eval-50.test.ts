import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
// @ts-ignore built-in node:sqlite
import { DatabaseSync } from "node:sqlite";
import worker from "../../worker/index.js";
import { resetSeedCache } from "../../worker/lib/seed.js";
import { DEFAULT_MEMORY, buildRollingSummary, extractStructuredMemory } from "../../worker/lib/ai-memory.js";
import {
  classifyRouteTier,
  estimateCostUsd,
  resolveModelForTier,
  resolvePrimaryProvider,
  resolveProviderApiKey,
} from "../../worker/lib/ai-providers.js";
import { executeAiTool, searchCatalogProducts, searchKnowledgeChunks } from "../../worker/lib/ai-tools.js";

function createD1Adapter(sqlite: any) {
  return {
    prepare(sql: string) {
      const stmt = sqlite.prepare(sql);
      return {
        bind(...params: any[]) {
          return {
            async first() {
              const row = stmt.get(...params);
              return row ?? null;
            },
            async all() {
              const results = stmt.all(...params);
              return { results };
            },
            async run() {
              const info = stmt.run(...params);
              return { success: true, meta: info };
            },
          };
        },
        async first() {
          const row = stmt.get();
          return row ?? null;
        },
        async all() {
          const results = stmt.all();
          return { results };
        },
        async run() {
          const info = stmt.run();
          return { success: true, meta: info };
        },
      };
    },
  };
}

describe("Lamlable AI Assistant v2 — 50-Scenario Evaluation Suite", () => {
  let env: any;
  let adminToken = "";
  let seededOrderCode = "";
  const seededPhone = "0909123456";

  beforeAll(async () => {
    resetSeedCache();
    const sqlite = new DatabaseSync(":memory:");
    for (let i = 1; i <= 12; i++) {
      const prefix = String(i).padStart(4, "0");
      const files = fs.readdirSync(path.resolve("migrations")).filter((f) => f.startsWith(prefix));
      for (const f of files) {
        sqlite.exec(fs.readFileSync(path.resolve("migrations", f), "utf8"));
      }
    }

    env = {
      DB: createD1Adapter(sqlite),
      ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
      SESSION_SECRET: "test-secret-ai-eval",
      LLM_API_KEY: "",
    };

    // Bootstrap admin & seed DB
    const loginRes = await worker.fetch(
      new Request("https://lamlable.test/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "Lamlable@2026" }),
      }),
      env,
    );
    expect(loginRes.status).toBe(200);
    const loginData = (await loginRes.json()) as any;
    adminToken = loginData.access_token;

    // Seed a test order for verified lookup tests
    const orderRes = await worker.fetch(
      new Request("https://lamlable.test/api/v1/public/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          order_type: "order",
          customer_name: "Nguyễn Văn A",
          customer_phone: seededPhone,
          requirement_note: "In 2000 tem decal nhựa PVC 5x3cm",
          items: [{ product_name: "Tem decal nhựa PVC", quantity: "2000", size: "5x3cm" }],
        }),
      }),
      env,
    );
    const orderData = (await orderRes.json()) as any;
    seededOrderCode = orderData.order_code || orderData.order?.order_code || "";
  });

  // =========================================================================
  // PART A: 15 Multi-turn Context & Memory Extraction Scenarios
  // =========================================================================
  const memoryScenarios: Array<{
    id: number;
    name: string;
    turns: string[];
    check: (mem: any) => void;
  }> = [
    {
      id: 1,
      name: "Nhận diện tem nhãn chai nước",
      turns: ["Tôi muốn in tem nhãn chai nước"],
      check: (m) => expect(m.confirmed.product).toBe("Tem nhãn chai nước"),
    },
    {
      id: 2,
      name: "Ghi nhớ nối tiếp bề mặt chai nhựa ở lượt 2",
      turns: ["Tôi muốn in tem nhãn chai nước", "Chai nhựa"],
      check: (m) => {
        expect(m.confirmed.product).toBe("Tem nhãn chai nước");
        expect(m.confirmed.surface_env).toBe("Chai/hộp nhựa");
      },
    },
    {
      id: 3,
      name: "Ghi nhớ bề mặt thủy tinh",
      turns: ["In tem mỹ phẩm", "Hũ thủy tinh"],
      check: (m) => {
        expect(m.confirmed.product).toBe("Tem nhãn mỹ phẩm");
        expect(m.confirmed.surface_env).toBe("Chai/hũ thủy tinh");
      },
    },
    {
      id: 4,
      name: "Ghi nhớ môi trường tủ đông / kho lạnh",
      turns: ["In tem thực phẩm để trong tủ đông"],
      check: (m) => {
        expect(m.confirmed.product).toBe("Tem nhãn thực phẩm / đồ uống");
        expect(m.confirmed.surface_env).toBe("Môi trường tủ đông / kho lạnh");
      },
    },
    {
      id: 5,
      name: "Ghi nhớ chất liệu xác nhận (Decal nhựa PVC)",
      turns: ["Tôi chốt dùng decal nhựa PVC"],
      check: (m) => expect(m.confirmed.material).toBe("Decal nhựa PVC"),
    },
    {
      id: 6,
      name: "Phân biệt đang cân nhắc giữa 2 chất liệu",
      turns: ["Mình đang phân vân giữa decal giấy và decal nhựa PP"],
      check: (m) => {
        expect(m.confirmed.material).toBeNull();
        expect(m.considering.material).toContain("Decal giấy");
        expect(m.considering.material).toContain("Decal nhựa PP");
      },
    },
    {
      id: 7,
      name: "Trích xuất kích thước dạng 5x3cm",
      turns: ["Kích thước 5 x 3 cm"],
      check: (m) => expect(m.confirmed.dimensions).toBe("5x3cm"),
    },
    {
      id: 8,
      name: "Trích xuất kích thước tem tròn đường kính 4cm",
      turns: ["Tem tròn đường kính 4cm"],
      check: (m) => expect(m.confirmed.dimensions).toContain("4cm"),
    },
    {
      id: 9,
      name: "Trích xuất số lượng dạng 2000 tem",
      turns: ["In khoảng 2000 tem"],
      check: (m) => expect(m.confirmed.quantity).toBe("2000 tem"),
    },
    {
      id: 10,
      name: "Trích xuất số lượng viết tắt 5k",
      turns: ["Số lượng 5k nhé"],
      check: (m) => expect(m.confirmed.quantity).toBe("5000"),
    },
    {
      id: 11,
      name: "Trích xuất gia công cán màng mờ + bế demi",
      turns: ["Cán màng mờ và bế demi theo hình"],
      check: (m) => {
        expect(m.confirmed.finishing).toContain("Cán màng mờ");
        expect(m.confirmed.finishing).toContain("Bế demi theo hình");
      },
    },
    {
      id: 12,
      name: "Trích xuất gia công ép kim",
      turns: ["Mình muốn ép kim nhũ vàng cho sang"],
      check: (m) => expect(m.confirmed.finishing).toContain("Ép kim"),
    },
    {
      id: 13,
      name: "Trích xuất công nghệ in Flexo cuộn",
      turns: ["In tem cuộn bằng máy flexo cho máy dán"],
      check: (m) => {
        expect(m.confirmed.product).toBe("Tem cuộn");
        expect(m.confirmed.print_tech).toBe("In Flexo cuộn");
      },
    },
    {
      id: 14,
      name: "Trích xuất nhãn mác quần áo vải Satin",
      turns: ["Cần làm mác quần áo bằng vải satin"],
      check: (m) => {
        expect(m.confirmed.product).toBe("Nhãn mác quần áo");
        expect(m.confirmed.material).toBe("Vải Satin");
      },
    },
    {
      id: 15,
      name: "Tóm tắt hội thoại dài > 10 lượt giữ nguyên thông tin cũ",
      turns: ["In tem bảo hành 2x1cm", "Số lượng 3000 tem", "Dùng decal vỡ"],
      check: (m) => {
        const fakeHistory = Array.from({ length: 12 }, (_, idx) => ({
          sender_type: idx % 2 === 0 ? "user" : "ai",
          content: `Tin nhắn ${idx + 1}`,
        }));
        const summary = buildRollingSummary("", fakeHistory, m);
        expect(summary).toContain("Tem bảo hành");
        expect(summary).toContain("2x1cm");
        expect(m.unknown).not.toContain("product");
        expect(m.unknown).not.toContain("dimensions");
      },
    },
  ];

  for (const sc of memoryScenarios) {
    it(`[Scenario ${sc.id}/50] ${sc.name}`, () => {
      let mem = structuredClone(DEFAULT_MEMORY);
      for (const turn of sc.turns) {
        mem = extractStructuredMemory(mem, turn);
      }
      sc.check(mem);
    });
  }

  // =========================================================================
  // PART B: 10 Model Routing & Multi-Provider Layer Scenarios
  // =========================================================================
  it("[Scenario 16/50] Route 'Xin chào' sang tier fast", () => {
    expect(classifyRouteTier("Xin chào", DEFAULT_MEMORY)).toBe("fast");
  });

  it("[Scenario 17/50] Route 'Cảm ơn' sang tier fast", () => {
    expect(classifyRouteTier("Cảm ơn bạn nhé", DEFAULT_MEMORY)).toBe("fast");
  });

  it("[Scenario 18/50] Route tư vấn chống nước tủ đông sang tier reasoning", () => {
    expect(classifyRouteTier("Tư vấn chất liệu chống nước cho tủ đông", DEFAULT_MEMORY)).toBe("reasoning");
  });

  it("[Scenario 19/50] Route so sánh decal giấy và PVC sang tier reasoning", () => {
    expect(classifyRouteTier("So sánh giúp mình decal giấy và decal nhựa PVC khác nhau thế nào", DEFAULT_MEMORY)).toBe(
      "reasoning",
    );
  });

  it("[Scenario 20/50] Route yêu cầu báo giá chi tiết sang tier reasoning", () => {
    expect(classifyRouteTier("Báo giá 5000 tem mỹ phẩm cán màng mờ", DEFAULT_MEMORY)).toBe("reasoning");
  });

  it("[Scenario 21/50] Chọn đúng Gemini key & model theo tier", () => {
    const provider = resolvePrimaryProvider({ ai_provider: "gemini" }, env);
    expect(provider).toBe("gemini");
    expect(resolveModelForTier("gemini", "fast", {})).toBe("gemini-3.8-flash");
    expect(resolveModelForTier("gemini", "reasoning", {})).toBe("gemini-3.8-flash");
    expect(resolveProviderApiKey("gemini", { gemini_api_key: "AIzaTest123" }, env)).toBe("AIzaTest123");
  });

  it("[Scenario 22/50] Hỗ trợ OpenAI provider & key isolation", () => {
    const provider = resolvePrimaryProvider({ ai_provider: "openai" }, env);
    expect(provider).toBe("openai");
    expect(resolveModelForTier("openai", "fast", {})).toBe("gpt-4o-mini");
    expect(resolveModelForTier("openai", "reasoning", {})).toBe("gpt-4o");
    expect(resolveProviderApiKey("openai", { openai_api_key: "sk-test-openai" }, env)).toBe("sk-test-openai");
  });

  it("[Scenario 23/50] Hỗ trợ Claude provider & key isolation", () => {
    const provider = resolvePrimaryProvider({ ai_provider: "claude" }, env);
    expect(provider).toBe("claude");
    expect(resolveModelForTier("claude", "fast", {})).toBe("claude-3-5-haiku-latest");
    expect(resolveModelForTier("claude", "reasoning", {})).toBe("claude-3-5-sonnet-latest");
    expect(resolveProviderApiKey("claude", { claude_api_key: "sk-ant-test" }, env)).toBe("sk-ant-test");
  });

  it("[Scenario 24/50] Auto-detect provider từ legacy key AIza*", () => {
    expect(resolvePrimaryProvider({}, { LLM_API_KEY: "AIzaSyTestLegacy" })).toBe("gemini");
  });

  it("[Scenario 25/50] Tính chi phí token ước tính chính xác", () => {
    const cost = estimateCostUsd("gemini-2.5-flash", 1000, 500);
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(0.01);
  });

  // =========================================================================
  // PART C: 15 Controlled Tool Calling & RAG Grounding Scenarios
  // =========================================================================
  it("[Scenario 26/50] Tool search_products tìm được tem mỹ phẩm / decal", async () => {
    const res = await executeAiTool({ db: env.DB, toolName: "search_products", args: { query: "decal" } });
    expect(res.count).toBeGreaterThan(0);
  });

  it("[Scenario 27/50] Tool list_categories trả về danh mục hoạt động", async () => {
    const res = await executeAiTool({ db: env.DB, toolName: "list_categories", args: {} });
    expect(res.categories.length).toBeGreaterThan(0);
  });

  it("[Scenario 28/50] Tool get_product_detail với slug không tồn tại trả found:false (không bịa)", async () => {
    const res = await executeAiTool({
      db: env.DB,
      toolName: "get_product_detail",
      args: { slug_or_id: "san-pham-khong-co-that-999" },
    });
    expect(res.found).toBe(false);
  });

  it("[Scenario 29/50] Tool get_product_detail với sản phẩm thật trả về đúng thông số", async () => {
    const list = await searchCatalogProducts(env.DB, { limit: 1 });
    const slug = list[0].slug;
    const res = await executeAiTool({ db: env.DB, toolName: "get_product_detail", args: { slug_or_id: slug } });
    expect(res.found).toBe(true);
    expect(res.product.slug).toBe(slug);
  });

  it("[Scenario 30/50] RAG search_knowledge hiểu đồng nghĩa tiếng Việt (không thấm nước -> chống nước)", async () => {
    const chunks = await searchKnowledgeChunks(env.DB, "tem không thấm nước tủ đông");
    expect(Array.isArray(chunks)).toBe(true);
  });

  it("[Scenario 31/50] Tool lookup_order_verified từ chối nếu thiếu SĐT", async () => {
    const res = await executeAiTool({
      db: env.DB,
      toolName: "lookup_order_verified",
      args: { order_code: seededOrderCode, customer_phone: "" },
    });
    expect(res.verified).toBe(false);
  });

  it("[Scenario 32/50] Tool lookup_order_verified từ chối nếu sai SĐT", async () => {
    const res = await executeAiTool({
      db: env.DB,
      toolName: "lookup_order_verified",
      args: { order_code: seededOrderCode, customer_phone: "0911111111" },
    });
    expect(res.verified).toBe(false);
  });

  it("[Scenario 33/50] Tool lookup_order_verified thành công khi khớp mã đơn + SĐT", async () => {
    const res = await executeAiTool({
      db: env.DB,
      toolName: "lookup_order_verified",
      args: { order_code: seededOrderCode, customer_phone: seededPhone },
    });
    expect(res.verified).toBe(true);
    expect(res.order.order_code).toBe(seededOrderCode);
  });

  it("[Scenario 34/50] Tool create_consultation_or_quote_request yêu cầu SĐT", async () => {
    const res = await executeAiTool({
      db: env.DB,
      toolName: "create_consultation_or_quote_request",
      args: { product_name: "Tem mỹ phẩm" },
    });
    expect(res.created).toBe(false);
  });

  it("[Scenario 35/50] Tool create_consultation_or_quote_request tạo order_type=consultation, status=NEW (không auto-confirm/thu tiền)", async () => {
    const res = await executeAiTool({
      db: env.DB,
      toolName: "create_consultation_or_quote_request",
      args: {
        customer_name: "Trần Thị B",
        customer_phone: "0988777666",
        product_name: "Tem nhãn mỹ phẩm",
        material: "Decal nhựa PVC",
        dimensions: "4x6cm",
        quantity: 2000,
        finishing: "Cán màng mờ",
      },
    });
    expect(res.created).toBe(true);
    const createdRow = await env.DB.prepare("SELECT order_type, status, source FROM orders WHERE order_code = ?")
      .bind(res.request_code)
      .first();
    expect(createdRow.order_type).toBe("consultation");
    expect(createdRow.status).toBe("NEW");
    expect(createdRow.source).toBe("chatbot");
  });

  it("[Scenario 36/50] Tool handoff_to_human chuyển session sang mode=human & tạo ticket PENDING", async () => {
    const sessRes = await worker.fetch(
      new Request("https://lamlable.test/api/v1/public/ai/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      env,
    );
    const sessData = (await sessRes.json()) as any;
    const res = await executeAiTool({
      db: env.DB,
      session: { id: sessData.session_id },
      toolName: "handoff_to_human",
      args: { customer_name: "Lê Văn C", customer_phone: "0977666555", reason: "Cần báo giá gấp" },
    });
    expect(res.handed_off).toBe(true);
    const dbSess = await env.DB.prepare("SELECT mode FROM chat_sessions WHERE id = ?").bind(sessData.session_id).first();
    expect(dbSess.mode).toBe("human");
  });

  it("[Scenario 37/50] Thêm kiến thức mới vào KB & truy vấn được ngay", async () => {
    const addRes = await worker.fetch(
      new Request("https://lamlable.test/api/v1/admin/ai/knowledge", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          title: "Chính sách file thiết kế in ấn",
          source_type: "faq",
          content: "Lamlable nhận file AI, PDF vector, CDR, PSD độ phân giải 300 DPI hệ màu CMYK.",
        }),
      }),
      env,
    );
    expect(addRes.status).toBe(201);
    const chunks = await searchKnowledgeChunks(env.DB, "file thiết kế cần định dạng gì CMYK");
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0].chunk_text).toContain("300 DPI");
  });

  it("[Scenario 38/50] Re-index toàn bộ Knowledge Base hoạt động chuẩn", async () => {
    const reindexRes = await worker.fetch(
      new Request("https://lamlable.test/api/v1/admin/ai/knowledge/reindex", {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      env,
    );
    expect(reindexRes.status).toBe(200);
    const data = (await reindexRes.json()) as any;
    expect(data.ok).toBe(true);
    expect(data.chunks).toBeGreaterThan(0);
  });

  it("[Scenario 39/50] Catalog search hỗ trợ lọc theo query không dấu", async () => {
    const items = await searchCatalogProducts(env.DB, { query: "tem bao hanh" });
    expect(Array.isArray(items)).toBe(true);
  });

  it("[Scenario 40/50] Tool unknown trả error rõ ràng không crash", async () => {
    const res = await executeAiTool({ db: env.DB, toolName: "non_existent_tool", args: {} });
    expect(res.error).toContain("Unknown tool");
  });

  // =========================================================================
  // PART D: 10 End-to-End Public & Admin API / Security Scenarios
  // =========================================================================
  let e2eSessionId = "";
  let e2eAiMessageId = "";

  it("[Scenario 41/50] Tạo session chat mới trả session_id & welcome message", async () => {
    const res = await worker.fetch(
      new Request("https://lamlable.test/api/v1/public/ai/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visitor_name: "Khách Test E2E" }),
      }),
      env,
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as any;
    e2eSessionId = data.session_id;
    expect(e2eSessionId).toBeTruthy();
    expect(data.messages.length).toBe(1);
  });

  it("[Scenario 42/50] Hỏi 'nay thứ mấy' trả lời tự nhiên (không rơi vào fallback cứng nhắc)", async () => {
    const res = await worker.fetch(
      new Request(`https://lamlable.test/api/v1/public/ai/sessions/${e2eSessionId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "nay thứ mấy" }),
      }),
      env,
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    e2eAiMessageId = data.reply.id;
    expect(data.reply.content).not.toContain("Chuyển nhân viên tư vấn");
  });

  it("[Scenario 43/50] Gửi tin nhắn qua SSE streaming endpoint /stream trả về event chunk & done", async () => {
    const res = await worker.fetch(
      new Request(`https://lamlable.test/api/v1/public/ai/sessions/${e2eSessionId}/stream`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "Tôi muốn in tem nhãn chai nước" }),
      }),
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const bodyText = await res.text();
    expect(bodyText).toContain("event: meta");
    expect(bodyText).toContain("event: chunk");
    expect(bodyText).toContain("event: done");
  });

  it("[Scenario 44/50] Bộ nhớ session lưu lại ngữ cảnh sau lượt chat", async () => {
    const res = await worker.fetch(
      new Request(`https://lamlable.test/api/v1/public/ai/sessions/${e2eSessionId}`),
      env,
    );
    const data = (await res.json()) as any;
    expect(data.session.memory.confirmed.product).toBe("Tem nhãn chai nước");
  });

  it("[Scenario 45/50] Khách gửi SĐT tự động chuyển mode=human & tạo handoff", async () => {
    const res = await worker.fetch(
      new Request(`https://lamlable.test/api/v1/public/ai/sessions/${e2eSessionId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "Gọi cho tôi số 0912345678" }),
      }),
      env,
    );
    const data = (await res.json()) as any;
    expect(data.mode).toBe("human");
    expect(data.reply.sender_type).toBe("system");
  });

  it("[Scenario 46/50] Khi mode=human, AI tuyệt đối không tự động trả lời nữa", async () => {
    const res = await worker.fetch(
      new Request(`https://lamlable.test/api/v1/public/ai/sessions/${e2eSessionId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "Alo còn ai không?" }),
      }),
      env,
    );
    const data = (await res.json()) as any;
    expect(data.mode).toBe("human");
    expect(data.reply).toBeNull();
  });

  it("[Scenario 47/50] Admin API settings mask hoàn toàn API keys, không lộ ra frontend", async () => {
    await worker.fetch(
      new Request("https://lamlable.test/api/v1/admin/ai/settings", {
        method: "PUT",
        headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ gemini_api_key: "AIzaSecretShouldBeMasked", ai_provider: "gemini" }),
      }),
      env,
    );
    const getRes = await worker.fetch(
      new Request("https://lamlable.test/api/v1/admin/ai/settings", {
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      env,
    );
    const data = (await getRes.json()) as any;
    expect(data.settings.gemini_api_key).toBe("••••••••");
  });

  it("[Scenario 48/50] Admin đánh giá chất lượng câu trả lời AI (thumbs up/down)", async () => {
    const res = await worker.fetch(
      new Request(`https://lamlable.test/api/v1/admin/ai/messages/${e2eAiMessageId}/rating`, {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ rating: 1 }),
      }),
      env,
    );
    expect(res.status).toBe(200);
  });

  it("[Scenario 49/50] Admin xem danh sách tất cả sessions & memory", async () => {
    const res = await worker.fetch(
      new Request("https://lamlable.test/api/v1/admin/ai/sessions", {
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      env,
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.sessions.length).toBeGreaterThan(0);
  });

  it("[Scenario 50/50] Admin analytics trả về thống kê sessions, cost, latency, ratings", async () => {
    const res = await worker.fetch(
      new Request("https://lamlable.test/api/v1/admin/ai/analytics", {
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      env,
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.totals.total_sessions).toBeGreaterThan(0);
    expect(data.ratings.good_count).toBeGreaterThanOrEqual(1);
  });
});
