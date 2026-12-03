const UNITS = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];
const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

function readThreeDigits(num: number, full: boolean): string {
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

export function numberToVietnameseWords(amount: number): string {
  const n = Math.round(Number(amount || 0));
  if (!Number.isFinite(n) || n <= 0) return "Không đồng";
  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }
  const parts: string[] = [];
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

export function formatVnd(amount: number | string | null | undefined): string {
  const n = Math.round(Number(amount || 0));
  return `${(Number.isFinite(n) ? n : 0).toLocaleString("vi-VN")} đ`;
}
