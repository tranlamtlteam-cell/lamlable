// Exact integer VND & basis-points arithmetic (no floating-point currency drift)

export function toIntVnd(val) {
  if (val === null || val === undefined || val === "") return 0;
  const n = Math.round(Number(String(val).replace(/[^\d.-]/g, "")));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function toVatBps(vatPercent) {
  const n = Number(String(vatPercent ?? "0").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(10000, Math.round(n * 100));
}

export function calcQuotationTotals({ items = [], discountVnd = 0, shippingFeeVnd = 0, vatPercent = 0 }) {
  const normalizedItems = (Array.isArray(items) ? items : [])
    .filter((it) => String(it?.product_name || "").trim().length > 0)
    .map((it, idx) => {
      const qty = Math.max(1, Math.round(Number(it?.quantity_value ?? it?.quantity ?? 1) || 1));
      const unitPriceVnd = toIntVnd(it?.unit_price_vnd ?? it?.unit_price);
      const originalUnitPriceVnd = toIntVnd(it?.original_unit_price_vnd ?? it?.original_unit_price);
      const lineTotalVnd = qty * unitPriceVnd;
      return {
        sort_order: idx,
        product_id: it?.product_id || null,
        product_name: String(it.product_name).trim(),
        material: it?.material ? String(it.material).trim() : null,
        dimensions: it?.dimensions ? String(it.dimensions).trim() : null,
        unit: String(it?.unit || "cái").trim() || "cái",
        custom_specs: it?.custom_specs ? String(it.custom_specs).trim() : null,
        quantity_value: qty,
        original_unit_price_vnd: originalUnitPriceVnd,
        unit_price_vnd: unitPriceVnd,
        line_total_vnd: lineTotalVnd,
      };
    });

  const subtotalVnd = normalizedItems.reduce((sum, it) => sum + it.line_total_vnd, 0);
  const cleanDiscount = Math.min(subtotalVnd, toIntVnd(discountVnd));
  const cleanShipping = toIntVnd(shippingFeeVnd);
  const vatBps = toVatBps(vatPercent);
  const taxableBase = Math.max(0, subtotalVnd - cleanDiscount);
  const vatVnd = vatBps > 0 ? Math.round((taxableBase * vatBps) / 10000) : 0;
  const totalVnd = Math.max(0, taxableBase + cleanShipping + vatVnd);

  return {
    items: normalizedItems,
    subtotal_vnd: subtotalVnd,
    discount_vnd: cleanDiscount,
    shipping_fee_vnd: cleanShipping,
    vat_percent_bps: vatBps,
    vat_vnd: vatVnd,
    total_vnd: totalVnd,
  };
}

const UNITS = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];
const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

function readThreeDigits(num, full) {
  const hundred = Math.floor(num / 100);
  const ten = Math.floor((num % 100) / 10);
  const unit = num % 10;
  let res = "";
  if (hundred > 0 || full) {
    res += `${DIGITS[hundred]} trăm `;
    if (ten === 0 && unit > 0) res += "lẻ ";
  }
  if (ten > 1) {
    res += `${DIGITS[ten]} mươi `;
    if (unit === 1) res += "mốt";
    else if (unit === 5) res += "lăm";
    else if (unit > 0) res += DIGITS[unit];
  } else if (ten === 1) {
    res += "mười ";
    if (unit === 5) res += "lăm";
    else if (unit > 0) res += DIGITS[unit];
  } else if (unit > 0) {
    res += DIGITS[unit];
  }
  return res.trim();
}

export function numberToVietnameseWords(amount) {
  const n = Math.round(Number(amount || 0));
  if (!Number.isFinite(n) || n <= 0) return "Không đồng";
  const groups = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }
  const parts = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g > 0) {
      const full = i < groups.length - 1;
      parts.push(`${readThreeDigits(g, full)} ${UNITS[i]}`.trim());
    }
  }
  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  return joined.charAt(0).toUpperCase() + joined.slice(1) + " đồng chẵn";
}
