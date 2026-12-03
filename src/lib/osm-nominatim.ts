// OpenStreetMap Nominatim helpers via Lamlable Worker proxy (/api/v1/public/geocode)
// Avoids browser CORS/User-Agent blocks and supports server-side caching.

export interface NominatimSearchResult {
  display_name: string;
  lat: string;
  lon: string;
}

export async function nominatimSearch(query: string, limit = 5): Promise<NominatimSearchResult[]> {
  if (!query.trim()) return [];
  try {
    const res = await fetch(
      `/api/v1/public/geocode?q=${encodeURIComponent(query)}&limit=${limit}`,
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.results) ? data.results : [];
  } catch {
    return [];
  }
}

export async function nominatimSearchSmart(
  query: string,
  limit = 5,
): Promise<{ results: NominatimSearchResult[]; approximate: boolean; usedQuery: string }> {
  const original = query.trim();
  if (!original) return { results: [], approximate: false, usedQuery: original };

  const exact = await nominatimSearch(original, limit);
  if (exact.length > 0) {
    const startsWithNumber = /^\s*\d/.test(original);
    const topHasNumber = /\d/.test(exact[0].display_name.split(",")[0] || "");
    return { results: exact, approximate: startsWithNumber && !topHasNumber, usedQuery: original };
  }

  const fallbacks: string[] = [];
  const stripped = original
    .replace(/^(số|so|ngõ|ngo|hẻm|hem|kp|kp\.)\s+/i, "")
    .replace(/^[\d/.\-,\s]+/, "")
    .trim();
  if (stripped && stripped !== original) fallbacks.push(stripped);

  const parts = original.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    const dropFirst = parts.slice(1).join(", ");
    if (dropFirst && !fallbacks.includes(dropFirst)) fallbacks.push(dropFirst);
  }

  for (const q of fallbacks) {
    const r = await nominatimSearch(q, limit);
    if (r.length > 0) return { results: r, approximate: true, usedQuery: q };
  }

  return { results: [], approximate: false, usedQuery: original };
}

export async function nominatimReverse(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(
      `/api/v1/public/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.display_name ?? null;
  } catch {
    return null;
  }
}
