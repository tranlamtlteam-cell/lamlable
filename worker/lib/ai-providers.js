import { AI_TOOL_DEFINITIONS, executeAiTool } from "./ai-tools.js";
import { nowIso } from "./http.js";

const MODEL_PRICING_PER_1M = {
  // USD per 1M tokens [input, output]
  "gemini-3.8-flash": [0.15, 0.6],
  "gemini-3.8-pro": [1.25, 5.0],
  "gemini-2.5-flash": [0.15, 0.6],
  "gemini-2.5-pro": [1.25, 5.0],
  "gemini-2.0-flash": [0.1, 0.4],
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4o": [2.5, 10.0],
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4.1": [2.0, 8.0],
  "claude-3-5-haiku-latest": [0.8, 4.0],
  "claude-3-5-sonnet-latest": [3.0, 15.0],
  "claude-3-7-sonnet-latest": [3.0, 15.0],
};

const DEPRECATED_GEMINI_MODELS = new Set(["gemini-2.0-flash", "gemini-2.5-flash", "gemini-1.5-flash", "gemini-1.5-pro"]);

function normalizeGeminiModel(model, fallback = "gemini-3.8-flash") {
  const m = String(model || "").trim();
  if (!m || DEPRECATED_GEMINI_MODELS.has(m)) return fallback;
  return m;
}

export function estimateCostUsd(model, promptTokens, completionTokens) {
  const pricing = MODEL_PRICING_PER_1M[model] || [0.3, 1.2];
  return Number(
    (((promptTokens || 0) * pricing[0] + (completionTokens || 0) * pricing[1]) / 1_000_000).toFixed(6),
  );
}

export function classifyRouteTier(userMessage, memory = {}) {
  const q = String(userMessage || "").trim().toLowerCase();
  const wordCount = q.split(/\s+/).filter(Boolean).length;

  // Simple greetings / acknowledgements -> fast
  if (
    wordCount <= 5 &&
    /^(xin chào|chào|hello|hi|hey|alo|cảm ơn|thanks|ok|oke|dạ|vâng|tạm biệt)\b/i.test(q)
  ) {
    return "fast";
  }

  // Complex consultation, comparison, specs, pricing, order check, multi-constraint -> reasoning
  const reasoningSignals = [
    "so sánh",
    "khác nhau",
    "nên chọn",
    "tư vấn",
    "chống nước",
    "tủ đông",
    "đông lạnh",
    "mỹ phẩm",
    "hóa chất",
    "dầu",
    "ngoài trời",
    "báo giá",
    "giá",
    "chiết khấu",
    "gia công",
    "cán màng",
    "ép kim",
    "bế demi",
    "cuộn",
    "mã vạch",
    "qr",
    "bảo hành",
    "niêm phong",
    "kiểm tra đơn",
    "đơn hàng",
    "file thiết kế",
    "chất liệu",
  ];
  if (wordCount >= 14 || reasoningSignals.some((s) => q.includes(s))) {
    return "reasoning";
  }
  if (memory?.product && !memory?.material) {
    return "reasoning";
  }
  return "fast";
}

export function resolveProviderApiKey(provider, aiSettings, env) {
  const legacyKey =
    (aiSettings.llm_api_key && aiSettings.llm_api_key !== "••••••••" ? aiSettings.llm_api_key : "") ||
    env.LLM_API_KEY ||
    "";

  if (provider === "gemini") {
    return aiSettings.gemini_api_key || env.GEMINI_API_KEY || (isGoogleKey(legacyKey) ? legacyKey : "");
  }
  if (provider === "openai") {
    return aiSettings.openai_api_key || env.OPENAI_API_KEY || (legacyKey && !isGoogleKey(legacyKey) && !legacyKey.startsWith("sk-ant-") ? legacyKey : "");
  }
  if (provider === "claude") {
    return aiSettings.claude_api_key || env.ANTHROPIC_API_KEY || env.CLAUDE_API_KEY || (legacyKey.startsWith("sk-ant-") ? legacyKey : "");
  }
  return legacyKey;
}

function isGoogleKey(key) {
  return Boolean(key && (key.startsWith("AIza") || key.startsWith("AQ.")));
}

export function resolvePrimaryProvider(aiSettings, env) {
  const configured = (aiSettings.ai_provider || "").toLowerCase().trim();
  if (configured === "gemini" || configured === "openai" || configured === "claude") {
    return configured;
  }
  const legacy = aiSettings.llm_api_key || env.LLM_API_KEY || "";
  if (isGoogleKey(legacy) || env.GEMINI_API_KEY) return "gemini";
  if (legacy.startsWith("sk-ant-") || env.ANTHROPIC_API_KEY || env.CLAUDE_API_KEY) return "claude";
  return "openai";
}

export function resolveModelForTier(provider, tier, aiSettings) {
  if (tier === "reasoning") {
    if (provider === "gemini") return normalizeGeminiModel(aiSettings.reasoning_model, "gemini-3.8-flash");
    if (aiSettings.reasoning_model) return aiSettings.reasoning_model;
    if (provider === "claude") return "claude-3-5-sonnet-latest";
    return "gpt-4o";
  }
  if (provider === "gemini") {
    return normalizeGeminiModel(aiSettings.fast_model || aiSettings.llm_model, "gemini-3.8-flash");
  }
  if (aiSettings.fast_model) return aiSettings.fast_model;
  if (aiSettings.llm_model) return aiSettings.llm_model;
  if (provider === "claude") return "claude-3-5-haiku-latest";
  return "gpt-4o-mini";
}

async function logAiUsage(db, entry) {
  try {
    await db
      .prepare(
        `INSERT INTO ai_usage_logs
         (id, session_id, provider, model, route_tier, prompt_tokens, completion_tokens, estimated_cost_usd, latency_ms, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        entry.sessionId || null,
        entry.provider || "unknown",
        entry.model || "unknown",
        entry.routeTier || "fast",
        entry.promptTokens || 0,
        entry.completionTokens || 0,
        entry.estimatedCostUsd || 0,
        entry.latencyMs || 0,
        entry.status || "OK",
        entry.errorMessage ? String(entry.errorMessage).slice(0, 500) : null,
        nowIso(),
      )
      .run();
  } catch {
    // Non-blocking telemetry
  }
}

export async function isDailyCostLimitExceeded(db, aiSettings) {
  const limit = Number(aiSettings.daily_cost_limit_usd || 0);
  if (!limit || limit <= 0) return false;
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const row = await db
    .prepare("SELECT COALESCE(SUM(estimated_cost_usd), 0) AS total FROM ai_usage_logs WHERE created_at LIKE ?")
    .bind(`${todayPrefix}%`)
    .first();
  return Number(row?.total || 0) >= limit;
}

async function callGeminiWithTools({ apiKey, model, systemPrompt, messages, toolContext, timeoutMs, maxTokens }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const geminiTools = [
    {
      functionDeclarations: AI_TOOL_DEFINITIONS.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      })),
    },
  ];

  let promptTokens = 0;
  let completionTokens = 0;
  const toolCards = [];
  const toolActions = [];

  for (let round = 0; round < 3; round++) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        tools: geminiTools,
        generationConfig: { temperature: 0.35, maxOutputTokens: maxTokens },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    promptTokens += Number(data?.usageMetadata?.promptTokenCount || 0);
    completionTokens += Number(data?.usageMetadata?.candidatesTokenCount || 0);

    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const fnCalls = parts.filter((p) => p.functionCall);

    if (fnCalls.length === 0) {
      const text = parts
        .map((p) => p.text || "")
        .join("")
        .trim();
      return { text, promptTokens, completionTokens, toolCards, toolActions };
    }

    contents.push({ role: "model", parts });
    const fnResponseParts = [];
    for (const part of fnCalls) {
      const { name, args } = part.functionCall;
      const result = await executeAiTool({ ...toolContext, toolName: name, args: args || {} });
      toolActions.push({ name, args });
      if (Array.isArray(result?.products) && result.products.length > 0) {
        toolCards.push(...result.products.slice(0, 4));
      } else if (result?.product) {
        toolCards.push(result.product);
      }
      fnResponseParts.push({
        functionResponse: {
          name,
          response: { result },
        },
      });
    }
    contents.push({ role: "user", parts: fnResponseParts });
  }

  return { text: "", promptTokens, completionTokens, toolCards, toolActions };
}

async function callOpenAiWithTools({ apiKey, endpoint, model, systemPrompt, messages, toolContext, timeoutMs, maxTokens }) {
  const url = endpoint || "https://api.openai.com/v1/chat/completions";
  const openAiMessages = [{ role: "system", content: systemPrompt }, ...messages];
  const tools = AI_TOOL_DEFINITIONS.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  let promptTokens = 0;
  let completionTokens = 0;
  const toolCards = [];
  const toolActions = [];

  for (let round = 0; round < 3; round++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: openAiMessages,
        tools,
        tool_choice: "auto",
        temperature: 0.35,
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`OpenAI HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    promptTokens += Number(data?.usage?.prompt_tokens || 0);
    completionTokens += Number(data?.usage?.completion_tokens || 0);

    const msg = data?.choices?.[0]?.message;
    const toolCalls = msg?.tool_calls || [];
    if (toolCalls.length === 0) {
      return {
        text: String(msg?.content || "").trim(),
        promptTokens,
        completionTokens,
        toolCards,
        toolActions,
      };
    }

    openAiMessages.push(msg);
    for (const tc of toolCalls) {
      const name = tc.function?.name;
      let args = {};
      try {
        args = JSON.parse(tc.function?.arguments || "{}");
      } catch {
        args = {};
      }
      const result = await executeAiTool({ ...toolContext, toolName: name, args });
      toolActions.push({ name, args });
      if (Array.isArray(result?.products) && result.products.length > 0) {
        toolCards.push(...result.products.slice(0, 4));
      } else if (result?.product) {
        toolCards.push(result.product);
      }
      openAiMessages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }

  return { text: "", promptTokens, completionTokens, toolCards, toolActions };
}

async function callClaudeWithTools({ apiKey, model, systemPrompt, messages, toolContext, timeoutMs, maxTokens }) {
  const url = "https://api.anthropic.com/v1/messages";
  const claudeMessages = messages.map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));
  const tools = AI_TOOL_DEFINITIONS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));

  let promptTokens = 0;
  let completionTokens = 0;
  const toolCards = [];
  const toolActions = [];

  for (let round = 0; round < 3; round++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        system: systemPrompt,
        messages: claudeMessages,
        tools,
        max_tokens: maxTokens,
        temperature: 0.35,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Claude HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    promptTokens += Number(data?.usage?.input_tokens || 0);
    completionTokens += Number(data?.usage?.output_tokens || 0);

    const blocks = data?.content || [];
    const toolUses = blocks.filter((b) => b.type === "tool_use");
    if (toolUses.length === 0) {
      const text = blocks
        .filter((b) => b.type === "text")
        .map((b) => b.text || "")
        .join("")
        .trim();
      return { text, promptTokens, completionTokens, toolCards, toolActions };
    }

    claudeMessages.push({ role: "assistant", content: blocks });
    const toolResults = [];
    for (const tu of toolUses) {
      const result = await executeAiTool({ ...toolContext, toolName: tu.name, args: tu.input || {} });
      toolActions.push({ name: tu.name, args: tu.input || {} });
      if (Array.isArray(result?.products) && result.products.length > 0) {
        toolCards.push(...result.products.slice(0, 4));
      } else if (result?.product) {
        toolCards.push(result.product);
      }
      toolResults.push({
        type: "tool_result",
        tool_use_id: tu.id,
        content: JSON.stringify(result),
      });
    }
    claudeMessages.push({ role: "user", content: toolResults });
  }

  return { text: "", promptTokens, completionTokens, toolCards, toolActions };
}

async function invokeSingleProvider({ provider, apiKey, model, endpoint, systemPrompt, messages, toolContext, timeoutMs, maxTokens }) {
  if (!apiKey) {
    throw new Error(`Chưa cấu hình API key cho nhà cung cấp ${provider}`);
  }
  if (provider === "gemini") {
    return callGeminiWithTools({ apiKey, model, systemPrompt, messages, toolContext, timeoutMs, maxTokens });
  }
  if (provider === "claude") {
    return callClaudeWithTools({ apiKey, model, systemPrompt, messages, toolContext, timeoutMs, maxTokens });
  }
  return callOpenAiWithTools({ apiKey, endpoint, model, systemPrompt, messages, toolContext, timeoutMs, maxTokens });
}

export async function runAiCompletionWithRouting({
  db,
  env,
  session,
  aiSettings,
  systemPrompt,
  messages,
  userMessage,
  memory,
}) {
  const timeoutMs = Math.min(Math.max(Number(aiSettings.timeout_ms || 15000), 4000), 30000);
  const maxTokens = Math.min(Math.max(Number(aiSettings.max_tokens || 900), 250), 2500);
  const routeTier = classifyRouteTier(userMessage, memory);
  const primaryProvider = resolvePrimaryProvider(aiSettings, env);
  const primaryModel = resolveModelForTier(primaryProvider, routeTier, aiSettings);
  const primaryKey = resolveProviderApiKey(primaryProvider, aiSettings, env);

  const toolContext = { db, env, session };

  if (await isDailyCostLimitExceeded(db, aiSettings)) {
    return {
      ok: false,
      reason: "cost_limit",
      provider: primaryProvider,
      model: primaryModel,
      routeTier,
      text: "",
      toolCards: [],
      toolActions: [],
    };
  }

  const startedAt = Date.now();
  try {
    const res = await invokeSingleProvider({
      provider: primaryProvider,
      apiKey: primaryKey,
      model: primaryModel,
      endpoint: aiSettings.llm_endpoint,
      systemPrompt,
      messages,
      toolContext,
      timeoutMs,
      maxTokens,
    });
    const latencyMs = Date.now() - startedAt;
    const cost = estimateCostUsd(primaryModel, res.promptTokens, res.completionTokens);
    await logAiUsage(db, {
      sessionId: session?.id,
      provider: primaryProvider,
      model: primaryModel,
      routeTier,
      promptTokens: res.promptTokens,
      completionTokens: res.completionTokens,
      estimatedCostUsd: cost,
      latencyMs,
      status: "OK",
    });
    return {
      ok: true,
      provider: primaryProvider,
      model: primaryModel,
      routeTier,
      latencyMs,
      cost,
      ...res,
    };
  } catch (primaryErr) {
    const primaryLatency = Date.now() - startedAt;
    await logAiUsage(db, {
      sessionId: session?.id,
      provider: primaryProvider,
      model: primaryModel,
      routeTier,
      latencyMs: primaryLatency,
      status: "ERROR",
      errorMessage: primaryErr?.message || "Primary provider failed",
    });

    // Try fallback provider/model if configured (or secondary Gemini model)
    const fallbackProvider = (aiSettings.fallback_provider || "").toLowerCase().trim() || (primaryProvider === "gemini" ? "gemini" : "");
    const fallbackModel =
      (fallbackProvider === "gemini"
        ? normalizeGeminiModel(
            aiSettings.fallback_model,
            primaryModel === "gemini-3.8-flash" ? "gemini-2.5-pro" : "gemini-3.8-flash",
          )
        : aiSettings.fallback_model) || "";
    const fallbackKey = fallbackProvider ? resolveProviderApiKey(fallbackProvider, aiSettings, env) : "";

    if (fallbackProvider && fallbackModel && fallbackKey) {
      const fbStart = Date.now();
      try {
        const fbRes = await invokeSingleProvider({
          provider: fallbackProvider,
          apiKey: fallbackKey,
          model: fallbackModel,
          endpoint: aiSettings.llm_endpoint,
          systemPrompt,
          messages,
          toolContext,
          timeoutMs,
          maxTokens,
        });
        const fbLatency = Date.now() - fbStart;
        const cost = estimateCostUsd(fallbackModel, fbRes.promptTokens, fbRes.completionTokens);
        await logAiUsage(db, {
          sessionId: session?.id,
          provider: fallbackProvider,
          model: fallbackModel,
          routeTier: "fallback",
          promptTokens: fbRes.promptTokens,
          completionTokens: fbRes.completionTokens,
          estimatedCostUsd: cost,
          latencyMs: fbLatency,
          status: "FALLBACK_OK",
        });
        return {
          ok: true,
          provider: fallbackProvider,
          model: fallbackModel,
          routeTier: "fallback",
          latencyMs: fbLatency,
          cost,
          ...fbRes,
        };
      } catch (fbErr) {
        await logAiUsage(db, {
          sessionId: session?.id,
          provider: fallbackProvider,
          model: fallbackModel,
          routeTier: "fallback",
          latencyMs: Date.now() - fbStart,
          status: "ERROR",
          errorMessage: fbErr?.message || "Fallback provider failed",
        });
      }
    }

    return {
      ok: false,
      reason: "provider_error",
      error: primaryErr?.message || "AI provider unavailable",
      provider: primaryProvider,
      model: primaryModel,
      routeTier,
      text: "",
      toolCards: [],
      toolActions: [],
    };
  }
}
