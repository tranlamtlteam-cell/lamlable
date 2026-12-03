-- Commercial Quotations, Versioning, History & Payment/Receipt Separation

CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  quote_code TEXT UNIQUE NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  parent_quote_id TEXT REFERENCES quotations(id) ON DELETE SET NULL,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  converted_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_company TEXT,
  customer_contact TEXT,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  customer_address TEXT,
  customer_tax_code TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT | ISSUED | SENT | ACCEPTED | REJECTED | EXPIRED | CONVERTED | CANCELLED
  subtotal_vnd INTEGER NOT NULL DEFAULT 0,
  discount_vnd INTEGER NOT NULL DEFAULT 0,
  shipping_fee_vnd INTEGER NOT NULL DEFAULT 0,
  vat_percent_bps INTEGER NOT NULL DEFAULT 0, -- e.g. 10% = 1000
  vat_vnd INTEGER NOT NULL DEFAULT 0,
  total_vnd INTEGER NOT NULL DEFAULT 0,
  deposit_vnd INTEGER NOT NULL DEFAULT 0,
  paid_vnd INTEGER NOT NULL DEFAULT 0,
  valid_until TEXT,
  production_time TEXT,
  payment_terms TEXT,
  delivery_terms TEXT,
  notes TEXT,
  other_terms TEXT,
  created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_by_name TEXT NOT NULL,
  assigned_staff_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_staff_name TEXT,
  accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_quotations_code ON quotations(quote_code);
CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotations(status);
CREATE INDEX IF NOT EXISTS idx_quotations_phone ON quotations(customer_phone);
CREATE INDEX IF NOT EXISTS idx_quotations_order ON quotations(order_id);
CREATE INDEX IF NOT EXISTS idx_quotations_staff ON quotations(assigned_staff_id);

CREATE TABLE IF NOT EXISTS quotation_items (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  material TEXT,
  dimensions TEXT,
  unit TEXT DEFAULT 'cái',
  custom_specs TEXT,
  quantity_value INTEGER NOT NULL DEFAULT 1,
  original_unit_price_vnd INTEGER DEFAULT 0,
  unit_price_vnd INTEGER NOT NULL DEFAULT 0,
  line_total_vnd INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_quotation_items_q ON quotation_items(quotation_id);

CREATE TABLE IF NOT EXISTS quotation_history (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  summary TEXT,
  snapshot_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_quotation_history_q ON quotation_history(quotation_id);

CREATE TABLE IF NOT EXISTS commercial_payments (
  id TEXT PRIMARY KEY,
  doc_code TEXT UNIQUE NOT NULL,
  doc_type TEXT NOT NULL, -- PAYMENT_REQUEST | PAYMENT_RECEIPT
  quotation_id TEXT REFERENCES quotations(id) ON DELETE CASCADE,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  amount_vnd INTEGER NOT NULL,
  payment_method TEXT DEFAULT 'Chuyển khoản',
  reference_no TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | PAID | CANCELLED
  created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_by_name TEXT NOT NULL,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_commercial_payments_q ON commercial_payments(quotation_id);
CREATE INDEX IF NOT EXISTS idx_commercial_payments_o ON commercial_payments(order_id);
