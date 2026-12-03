-- Add subtotal, discount_amount, vat_percent, vat_amount to order_quotes
ALTER TABLE order_quotes ADD COLUMN subtotal REAL DEFAULT 0;
ALTER TABLE order_quotes ADD COLUMN discount_amount REAL DEFAULT 0;
ALTER TABLE order_quotes ADD COLUMN vat_percent REAL DEFAULT 0;
ALTER TABLE order_quotes ADD COLUMN vat_amount REAL DEFAULT 0;
