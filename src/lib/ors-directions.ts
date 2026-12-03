import { api } from "@/lib/api";

export type LatLng = { lat: number; lng: number };
export type OrsRoute = {
  distanceKm: number;
  durationMin: number;
  path: LatLng[];
};

const CACHE_PREFIX = "ors_route_v1:";
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24h

function cacheKey(a: LatLng, b: LatLng) {
  const r = (n: number) => n.toFixed(5);
  return `${CACHE_PREFIX}${r(a.lat)},${r(a.lng)}->${r(b.lat)},${r(b.lng)}`;
}

function readCache(key: string): OrsRoute | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw) as { ts: number; data: OrsRoute };
    if (Date.now() - obj.ts > CACHE_TTL_MS) return null;
    return obj.data;
  } catch {
    return null;
  }
}

function writeCache(key: string, data: OrsRoute) {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* quota */
  }
}

/**
 * Fetch driving route from start -> end using OpenRouteService.
 * Cached in localStorage to save daily quota.
 */
export async function getOrsRoute(start: LatLng, end: LatLng): Promise<OrsRoute> {
  const key = cacheKey(start, end);
  const cached = readCache(key);
  if (cached) return cached;

  const { data, error } = await api.functions.invoke("ors-directions", {
    body: {
      startLat: start.lat,
      startLng: start.lng,
      endLat: end.lat,
      endLng: end.lng,
    },
  });
  if (error) throw new Error(error.message);
  const route = data as OrsRoute;
  writeCache(key, route);
  return route;
}
