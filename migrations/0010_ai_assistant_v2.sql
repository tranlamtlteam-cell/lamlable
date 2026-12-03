-- ============================================================================
-- Migration 0010: AI Assistant v2 (Memory, Usage/Cost Logs, FAQ Cache, Ratings)
-- ============================================================================

ALTER TABLE chat_sessions ADD COLUMN memory_json TEXT;
ALTER TABLE chat_sessions ADD COLUMN summary_text TEXT;
ALTER TABLE chat_sessions ADD COLUMN last_intent TEXT;

ALTER TABLE chat_messages ADD COLUMN metadata_json TEXT;
ALTER TABLE chat_messages ADD COLUMN rating INTEGER;

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES chat_sessions(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  route_tier TEXT NOT NULL DEFAULT 'fast', -- 'fast' | 'reasoning' | 'fallback' | 'cache'
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OK', -- 'OK' | 'ERROR' | 'FALLBACK_OK'
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_session ON ai_usage_logs(session_id);

CREATE TABLE IF NOT EXISTS ai_faq_cache (
  question_hash TEXT PRIMARY KEY,
  normalized_question TEXT NOT NULL,
  answer TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO ai_settings (key, value) VALUES
  ('ai_provider', 'gemini'),
  ('fast_model', 'gemini-2.5-flash'),
  ('reasoning_model', 'gemini-2.5-pro'),
  ('fallback_provider', ''),
  ('fallback_model', ''),
  ('timeout_ms', '15000'),
  ('max_tokens', '900'),
  ('daily_cost_limit_usd', '5.0');
