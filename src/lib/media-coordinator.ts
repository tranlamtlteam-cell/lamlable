import { Product, ProductMediaItem } from "./lamlable-api";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function getProductImages(product: Product): ProductMediaItem[] {
  const fromMedia = (product.media || []).filter(
    (m) => (m.media_type || "image") === "image" && (m.is_visible ?? 1) === 1 && m.image_url,
  );
  const list: ProductMediaItem[] = [];
  if (product.thumbnail_url) {
    list.push({
      id: `thumb-${product.id}`,
      image_url: product.thumbnail_url,
      media_type: "image",
      alt_text: product.name,
      is_primary: 1,
    });
  }
  for (const m of fromMedia) {
    if (m.image_url !== product.thumbnail_url) list.push(m);
  }
  if (list.length === 0) {
    list.push({
      id: `fallback-${product.id}`,
      image_url: "/lamlable-cover.jpg",
      media_type: "image",
      alt_text: product.name,
    });
  }
  return list;
}

export function getProductVideos(product: Product): ProductMediaItem[] {
  const vids = (product.media || []).filter(
    (m) => m.media_type === "video" && (m.is_visible ?? 1) === 1 && m.image_url,
  );
  if (product.video_url && !vids.some((v) => v.image_url === product.video_url)) {
    vids.push({
      id: `vid-${product.id}`,
      image_url: product.video_url,
      media_type: "video",
      media_role: "intro_video",
      poster_url: product.thumbnail_url || null,
    });
  }
  return vids;
}

// Single-active-video coordinator so only 1 card video autoplays at a time
type Listener = (activeId: string | null) => void;
let currentActiveVideoId: string | null = null;
const listeners = new Set<Listener>();

export const videoCoordinator = {
  requestPlay(id: string) {
    if (currentActiveVideoId === id) return;
    currentActiveVideoId = id;
    listeners.forEach((fn) => fn(currentActiveVideoId));
  },
  release(id: string) {
    if (currentActiveVideoId !== id) return;
    currentActiveVideoId = null;
    listeners.forEach((fn) => fn(null));
  },
  getActiveId() {
    return currentActiveVideoId;
  },
  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
