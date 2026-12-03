-- ============================================================================
-- Migration 0011: Order Quote Version Snapshots (Unified Order -> Quote PDF)
-- ============================================================================

ALTER TABLE order_quotes ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE order_quotes ADD COLUMN snapshot_json TEXT;
