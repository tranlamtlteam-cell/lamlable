export interface LamlableUser {
  id: string;
  username: string;
  email?: string;
  phone?: string;
  full_name: string;
  is_super_admin: boolean;
  data_scope: "all" | "assigned";
  must_change_password?: boolean;
  permissions: string[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image_url?: string;
  sort_order: number;
  is_active: number;
  product_count?: number;
}

export interface ProductMediaItem {
  id?: string;
  product_id?: string;
  image_url: string;
  media_type: "image" | "video";
  media_role?: "gallery" | "intro_video" | "operation_video";
  poster_url?: string | null;
  alt_text?: string | null;
  sort_order?: number;
  is_visible?: number;
  is_primary?: number;
}

export interface Product {
  id: string;
  product_code?: string | null;
  category_id?: string;
  category_name?: string;
  category_slug?: string;
  name: string;
  slug: string;
  short_description?: string;
  description?: string;
  material?: string;
  dimensions?: string;
  print_technology?: string;
  features?: string;
  applications?: string;
  price_display: string;
  base_price?: number;
  original_price?: number | null;
  thumbnail_url?: string;
  video_url?: string | null;
  is_featured: number;
  is_new: number;
  is_visible: number;
  auto_slide_images?: number;
  autoplay_video?: number;
  show_in_gallery?: number;
  sort_order: number;
  created_at?: string;
  media?: ProductMediaItem[];
}

export interface UploadedFileMeta {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  url: string;
}

export function formatPriceDisplay(priceDisplay?: string | null, basePrice?: number | null): string {
  const raw = String(priceDisplay || "").trim();
  if (!raw || raw === "Liên hệ báo giá") {
    if (basePrice && Number.isFinite(Number(basePrice)) && Number(basePrice) > 0) {
      return `${Number(basePrice).toLocaleString("vi-VN")} đ`;
    }
    return "Liên hệ báo giá";
  }
  // Purely numeric input like "300000" or "300,000"
  const normalizedNum = raw.replace(/[.,\s]/g, "");
  if (/^\d+$/.test(normalizedNum)) {
    return `${Number(normalizedNum).toLocaleString("vi-VN")} đ`;
  }
  // Number followed by unit like "300000/cuộn" or "300000 / 1000 tem"
  const unitMatch = raw.match(/^(\d[\d.,\s]*)(.*)$/);
  if (unitMatch) {
    const digits = unitMatch[1].replace(/[.,\s]/g, "");
    const unit = unitMatch[2].trim();
    if (/^\d+$/.test(digits)) {
      const formatted = Number(digits).toLocaleString("vi-VN");
      const hasCurrency = /(đ|vnd|vnđ)/i.test(unit);
      return hasCurrency ? `${formatted} ${unit}` : `${formatted} đ${unit.startsWith("/") ? unit : ` ${unit}`}`;
    }
  }
  return raw;
}

export function extractNumericPrice(priceDisplay?: string | null, basePrice?: number | null): number | null {
  if (basePrice && Number.isFinite(Number(basePrice)) && Number(basePrice) > 0) {
    return Number(basePrice);
  }
  const raw = String(priceDisplay || "").trim();
  if (!raw || /liên hệ/i.test(raw)) return null;
  const numPart = raw.split("/")[0].replace(/[^\d]/g, "");
  if (numPart && /^\d+$/.test(numPart)) {
    const val = Number(numPart);
    return val > 0 ? val : null;
  }
  return null;
}

export function parseNumericQty(qtyStr?: string | null): number | null {
  const raw = String(qtyStr || "").trim().replace(/[.,\s]/g, "");
  const m = raw.match(/^(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const TOKEN_KEY = "lamlable_admin_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (options.auth) {
    const token = getStoredToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    throw new Error(data?.error || `Lỗi máy chủ (${res.status})`);
  }
  return data as T;
}

export async function uploadPublicFiles(files: File[]): Promise<UploadedFileMeta[]> {
  const form = new FormData();
  for (const f of files) form.append("files", f);
  const res = await apiRequest<{ files: UploadedFileMeta[] }>("/api/v1/public/files/upload", {
    method: "POST",
    body: form,
  });
  return res.files;
}

export async function uploadAdminFile(file: File, purpose = "product"): Promise<UploadedFileMeta> {
  const form = new FormData();
  form.append("file", file);
  form.append("purpose", purpose);
  form.append("is_public", "true");
  const res = await apiRequest<{ files: UploadedFileMeta[] }>("/api/v1/admin/files/upload", {
    method: "POST",
    body: form,
    auth: true,
  });
  return res.files[0];
}

function getVisitorId(): string {
  try {
    let id = localStorage.getItem("lamlable_visitor_id");
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem("lamlable_visitor_id", id);
    }
    return id;
  } catch {
    return "anon";
  }
}

export function trackEvent(payload: {
  event_type: "page_view" | "product_view" | "search";
  path?: string;
  search_query?: string;
  product_id?: string;
}) {
  fetch("/api/v1/public/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, visitor_id: getVisitorId() }),
    keepalive: true,
  }).catch(() => {});
}
