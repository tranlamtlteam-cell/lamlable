import { api } from "@/lib/api";
import type { CartItem } from "@/lib/cart-store";

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Generic "shippable location" — used for both food stores and retail warehouses.
 * Both tables share the same shipping config columns.
 */
export type Warehouse = {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  base_distance_km: number;
  base_shipping_fee: number;
  per_km_fee: number;
  max_distance_km: number;
  freeship_radius_km: number;
  freeship_min_order: number;
  contact_phone?: string | null;
  zalo_link?: string | null;
  messenger_link?: string | null;
};

// Backward-compat alias
export type RetailStore = Warehouse;

export type StockRow = { product_id: string; warehouse_id: string; quantity: number };

export type ShippingCalc = {
  distanceKm: number;
  feeOriginal: number;
  feeFinal: number;
  freeReason: "radius" | "min_order" | "promo" | null;
  outOfRange: boolean;
};

export function computeShipping(
  store: Warehouse,
  customerLat: number,
  customerLng: number,
  subtotal: number,
  promoPercent = 0,
  promoMaxDiscount = 0,
  /** Optional override: actual driving distance from ORS (km). When omitted, falls back to haversine. */
  overrideDistanceKm?: number
): ShippingCalc {
  const distanceKm = overrideDistanceKm != null && Number.isFinite(overrideDistanceKm)
    ? overrideDistanceKm
    : (store.latitude != null && store.longitude != null)
      ? haversineKm(customerLat, customerLng, Number(store.latitude), Number(store.longitude))
      : 0;
  const maxDist = Number(store.max_distance_km) || 0;
  if (maxDist > 0 && distanceKm > maxDist) {
    return { distanceKm, feeOriginal: 0, feeFinal: 0, freeReason: null, outOfRange: true };
  }
  const baseDist = Number(store.base_distance_km) || 0;
  const baseFee = Number(store.base_shipping_fee) || 0;
  const perKm = Number(store.per_km_fee) || 0;
  const extra = Math.max(0, distanceKm - baseDist);
  const feeOriginal = Math.round(baseFee + extra * perKm);

  if (store.freeship_radius_km > 0 && distanceKm <= store.freeship_radius_km) {
    return { distanceKm, feeOriginal, feeFinal: 0, freeReason: "radius", outOfRange: false };
  }
  if (store.freeship_min_order > 0 && subtotal >= store.freeship_min_order) {
    return { distanceKm, feeOriginal, feeFinal: 0, freeReason: "min_order", outOfRange: false };
  }
  if (promoPercent > 0) {
    let disc = (feeOriginal * promoPercent) / 100;
    if (promoMaxDiscount > 0) disc = Math.min(disc, promoMaxDiscount);
    const after = Math.max(0, Math.round(feeOriginal - disc));
    return {
      distanceKm,
      feeOriginal,
      feeFinal: after,
      freeReason: after === 0 ? "promo" : null,
      outOfRange: false,
    };
  }
  return { distanceKm, feeOriginal, feeFinal: feeOriginal, freeReason: null, outOfRange: false };
}

export type WarehouseGroup = {
  store: Warehouse;
  items: CartItem[];
};
// Backward-compat alias
export type StoreGroup = WarehouseGroup;

/**
 * For each cart item, pick the NEAREST warehouse that has enough stock & is in range.
 * Items with no available warehouse → unavailable.
 *
 * Also returns `alternativesByItem` — for each unavailable item, list of farther warehouses
 * (sorted by distance) that DO still have stock (just out of normal range or beyond nearest in-stock).
 */
export function splitItemsByNearestWarehouse(
  items: CartItem[],
  warehouses: Warehouse[],
  stocks: StockRow[],
  customerLat: number,
  customerLng: number
): {
  groups: WarehouseGroup[];
  unavailable: CartItem[];
  alternativesByItem: Record<string, { warehouse: Warehouse; distanceKm: number }[]>;
} {
  const groupMap = new Map<string, WarehouseGroup>();
  const unavailable: CartItem[] = [];
  const alternativesByItem: Record<string, { warehouse: Warehouse; distanceKm: number }[]> = {};

  for (const item of items) {
    // All warehouses that have stock for this product (ignore range first)
    const stocked = warehouses
      .filter((w) => {
        if (w.latitude == null || w.longitude == null) return false;
        const stock = stocks.find(
          (st) => st.product_id === item.product.id && st.warehouse_id === w.id
        );
        return !!stock && stock.quantity >= item.quantity;
      })
      .map((w) => ({
        warehouse: w,
        distanceKm: haversineKm(customerLat, customerLng, Number(w.latitude), Number(w.longitude)),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    // Filter to in-range
    const inRange = stocked.filter(
      (c) => !(c.warehouse.max_distance_km > 0 && c.distanceKm > c.warehouse.max_distance_km)
    );

    if (inRange.length === 0) {
      unavailable.push(item);
      // Suggest any stocked warehouse (even out of range) as alternative
      if (stocked.length > 0) {
        alternativesByItem[item.product.id] = stocked;
      }
      continue;
    }
    const nearest = inRange[0].warehouse;
    if (!groupMap.has(nearest.id)) {
      groupMap.set(nearest.id, { store: nearest, items: [] });
    }
    groupMap.get(nearest.id)!.items.push(item);
  }

  return { groups: Array.from(groupMap.values()), unavailable, alternativesByItem };
}

// Backward-compat name
export const splitItemsByNearestStore = splitItemsByNearestWarehouse;

export async function geocodeForward(address: string) {
  const { data, error } = await api.functions.invoke("geocode", {
    body: { mode: "forward", address },
  });
  if (error) throw new Error(error.message);
  return data as { formatted_address: string; lat: number; lng: number };
}

export async function geocodeReverse(lat: number, lng: number) {
  const { data, error } = await api.functions.invoke("geocode", {
    body: { mode: "reverse", lat, lng },
  });
  if (error) throw new Error(error.message);
  return data as { formatted_address: string; lat: number; lng: number };
}

const ORDER_CODES_KEY = "shophome_order_codes";

export function saveOrderCodes(codes: string[]) {
  try {
    const existing = JSON.parse(localStorage.getItem(ORDER_CODES_KEY) || "[]");
    const merged = Array.from(new Set([...existing, ...codes]));
    localStorage.setItem(ORDER_CODES_KEY, JSON.stringify(merged));
  } catch {
    localStorage.setItem(ORDER_CODES_KEY, JSON.stringify(codes));
  }
}

export function getStoredOrderCodes(): string[] {
  try {
    return JSON.parse(localStorage.getItem(ORDER_CODES_KEY) || "[]");
  } catch {
    return [];
  }
}
