export const DEFAULT_MEMORY = {
  confirmed: {
    product: null,
    material: null,
    surface_env: null,
    dimensions: null,
    quantity: null,
    colors: null,
    print_tech: null,
    finishing: null,
    contact_name: null,
    contact_phone: null,
  },
  considering: {},
  unknown: ["product", "material", "dimensions", "quantity"],
};

const PRODUCT_PATTERNS = [
  [/tem\s*(?:nhan\s*)?chai\s*nuoc|nhan\s*chai\s*nuoc/i, "Tem nhãn chai nước"],
  [/tem\s*(?:nhan\s*)?my\s*pham|serum|kem\s*duong/i, "Tem nhãn mỹ phẩm"],
  [/tem\s*(?:nhan\s*)?thuc\s*pham|do\s*an|do\s*uong|tra\s*sua|ca\s*phe/i, "Tem nhãn thực phẩm / đồ uống"],
  [/mac\s*quan\s*ao|nhan\s*mac\s*quan\s*ao|mac\s*det|mac\s*ao/i, "Nhãn mác quần áo"],
  [/the\s*treo|hang\s*tag|hangtag/i, "Thẻ treo sản phẩm (Hangtag)"],
  [/tem\s*bao\s*hanh|tem\s*vo/i, "Tem bảo hành / Tem vỡ"],
  [/tem\s*niem\s*phong/i, "Tem niêm phong"],
  [/tem\s*chong\s*gia|hologram|7\s*mau/i, "Tem chống giả Hologram"],
  [/tem\s*qr|qr\s*code|ma\s*vach|barcode/i, "Tem QR Code / Mã vạch"],
  [/tem\s*cuon/i, "Tem cuộn"],
  [/decal|sticker|nhan\s*dan/i, "Tem decal nhãn dán"],
];

const MATERIAL_PATTERNS = [
  [/decal\s*nhua\s*pvc|nhua\s*pvc|decal\s*pvc/i, "Decal nhựa PVC"],
  [/decal\s*nhua\s*pp|nhua\s*pp|decal\s*pp/i, "Decal nhựa PP"],
  [/decal\s*trong|nhua\s*trong/i, "Decal nhựa trong"],
  [/decal\s*xi\s*bac|xi\s*bac/i, "Decal xi bạc"],
  [/decal\s*nhua/i, "Decal nhựa chống nước"],
  [/decal\s*kraft|giay\s*kraft/i, "Decal giấy Kraft"],
  [/decal\s*giay|giay\s*couche|couche/i, "Decal giấy"],
  [/tem\s*vo|decal\s*vo/i, "Decal vỡ (tem bảo hành)"],
  [/satin|vai\s*satin/i, "Vải Satin"],
  [/cotton/i, "Vải Cotton"],
  [/giay\s*ivory|ivory/i, "Giấy Ivory"],
];

const SURFACE_PATTERNS = [
  [/chai\s*nhua|hop\s*nhua/i, "Chai/hộp nhựa"],
  [/chai\s*thuy\s*tinh|hu\s*thuy\s*tinh|thuy\s*tinh/i, "Chai/hũ thủy tinh"],
  [/tu\s*dong|dong\s*lanh|kho\s*lanh|ngan\s*da/i, "Môi trường tủ đông / kho lạnh"],
  [/ngoai\s*troi|nang\s*mua/i, "Ngoài trời"],
  [/chong\s*nuoc|tham\s*nuoc|ngam\s*nuoc|am\s*uot/i, "Chống nước / ẩm ướt"],
  [/dau\s*mo|hoa\s*chat/i, "Tiếp xúc dầu mỡ / hóa chất"],
];

const FINISHING_PATTERNS = [
  [/can\s*mang\s*mo|mang\s*mo/i, "Cán màng mờ"],
  [/can\s*mang\s*bong|mang\s*bong/i, "Cán màng bóng"],
  [/ep\s*kim|nhu\s*vang|nhu\s*bac/i, "Ép kim"],
  [/phu\s*uv|uv\s*dinh\s*hinh/i, "Phủ UV"],
  [/be\s*demi|be\s*hinh|cat\s*be/i, "Bế demi theo hình"],
  [/duc\s*lo/i, "Đục lỗ"],
];

const PRINT_TECH_PATTERNS = [
  [/offset/i, "In Offset"],
  [/flexo|in\s*cuon/i, "In Flexo cuộn"],
  [/ky\s*thuat\s*so|in\s*nhanh|digital/i, "In Kỹ thuật số"],
];

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function matchFirst(asciiText, patterns) {
  for (const [regex, label] of patterns) {
    if (regex.test(asciiText)) return label;
  }
  return null;
}

function matchAll(asciiText, patterns) {
  const hits = [];
  for (const [regex, label] of patterns) {
    if (regex.test(asciiText)) hits.push(label);
  }
  return hits;
}

export function extractStructuredMemory(prevMemory, userMessage) {
  const memory = {
    confirmed: { ...DEFAULT_MEMORY.confirmed, ...(prevMemory?.confirmed || {}) },
    considering: { ...(prevMemory?.considering || {}) },
    unknown: [],
  };

  const raw = String(userMessage || "").trim();
  const ascii = stripAccents(raw);
  const isUncertain = /\b(phan van|hoac|hay la|tham khao|giua|chua chac|tu van giup)\b/i.test(ascii);

  const prod = matchFirst(ascii, PRODUCT_PATTERNS);
  if (prod && (prod !== "Tem decal nhãn dán" || !memory.confirmed.product)) {
    memory.confirmed.product = prod;
  }

  let matHits = matchAll(ascii, MATERIAL_PATTERNS);
  if (matHits.some((m) => m !== "Decal nhựa chống nước" && m.startsWith("Decal nhựa"))) {
    matHits = matHits.filter((m) => m !== "Decal nhựa chống nước");
  }
  if (matHits.length === 1 && !isUncertain) {
    memory.confirmed.material = matHits[0];
    delete memory.considering.material;
  } else if (matHits.length >= 1) {
    memory.considering.material = matHits.join(" / ");
  }

  const surf = matchFirst(ascii, SURFACE_PATTERNS);
  if (surf) memory.confirmed.surface_env = surf;

  const dimMatch = raw.match(/(\d+(?:[.,]\d+)?\s*[x×*]\s*\d+(?:[.,]\d+)?(?:\s*(?:cm|mm))?)/i);
  const roundMatch = ascii.match(/(?:duong\s*kinh|phi|tron)\s*(\d+(?:[.,]\d+)?\s*(?:cm|mm)?)/i);
  if (dimMatch) memory.confirmed.dimensions = dimMatch[1].replace(/\s+/g, "");
  else if (roundMatch) memory.confirmed.dimensions = `Đường kính ${roundMatch[1].trim()}`;

  const qtyMatch = ascii.match(/(\d+(?:[.,]\d+)?)\s*(k|nghin|ngan|tem|cai|chiec|cuon|to|bo)?\b/i);
  if (qtyMatch && (qtyMatch[2] || /\b(so luong|sl|in)\b/i.test(ascii))) {
    const rawNum = Number(qtyMatch[1].replace(/\./g, "").replace(",", "."));
    const unit = qtyMatch[2]?.toLowerCase();
    const scaled = unit === "k" || unit === "nghin" || unit === "ngan" ? rawNum * 1000 : rawNum;
    if (!Number.isNaN(scaled) && scaled >= 50) {
      memory.confirmed.quantity = unit === "k" || unit === "nghin" || unit === "ngan" ? `${scaled}` : qtyMatch[0].trim();
    }
  }

  const finishHits = matchAll(ascii, FINISHING_PATTERNS);
  if (finishHits.length > 0) {
    memory.confirmed.finishing = finishHits.join(", ");
  }

  const tech = matchFirst(ascii, PRINT_TECH_PATTERNS);
  if (tech) memory.confirmed.print_tech = tech;

  const phoneMatch = raw.replace(/[\s.-]/g, "").match(/(?:\+84|0)(?:3|5|7|8|9)\d{8}/);
  if (phoneMatch) memory.confirmed.contact_phone = phoneMatch[0];

  const requiredKeys = ["product", "material", "dimensions", "quantity", "finishing"];
  memory.unknown = requiredKeys.filter((k) => !memory.confirmed[k]);

  return memory;
}

export function buildRollingSummary(prevSummary, historyMessages, memory) {
  const confirmedPairs = Object.entries(memory?.confirmed || {})
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}: ${v}`);
  const consideringPairs = Object.entries(memory?.considering || {})
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k} (đang cân nhắc): ${v}`);

  if ((historyMessages || []).length <= 8) {
    return [
      confirmedPairs.length ? `Đã xác nhận: ${confirmedPairs.join("; ")}` : "",
      consideringPairs.length ? `Đang cân nhắc: ${consideringPairs.join("; ")}` : "",
      memory?.unknown?.length ? `Cần hỏi thêm: ${memory.unknown.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const older = historyMessages.slice(0, -8);
  const snippets = older
    .filter((m) => m.sender_type === "user")
    .slice(-4)
    .map((m) => `- Khách từng nêu: ${String(m.content || "").slice(0, 110)}`);

  return [
    prevSummary ? `Tóm tắt trước đó: ${prevSummary.split("\n")[0]}` : "",
    ...snippets,
    confirmedPairs.length ? `Thông tin đã xác nhận: ${confirmedPairs.join("; ")}` : "",
    consideringPairs.length ? `Đang cân nhắc: ${consideringPairs.join("; ")}` : "",
    memory?.unknown?.length ? `Thông tin còn thiếu: ${memory.unknown.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
