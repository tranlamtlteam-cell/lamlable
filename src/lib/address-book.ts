// Simple address book stored in localStorage so customers can pick a previously
// used delivery address (with coordinates + label + note) without logging in.

const STORAGE_KEY = "shophome_address_book_v1";
const MAX_ENTRIES = 8;

export type SavedAddress = {
  id: string;
  label: string;          // e.g. "Nhà", "Công ty" or auto = customer name
  name: string;           // contact name
  phone: string;          // contact phone
  address: string;        // formatted address
  addressNote: string;    // shipper note
  lat: number;
  lng: number;
  updatedAt: number;
};

function read(): SavedAddress[] {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((a) => a && typeof a.lat === "number" && typeof a.lng === "number" && a.address);
  } catch {
    return [];
  }
}

function write(list: SavedAddress[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_ENTRIES)));
  } catch {}
}

export function getSavedAddresses(): SavedAddress[] {
  return read().sort((a, b) => b.updatedAt - a.updatedAt);
}

// Two addresses are considered the same delivery point if their coords are
// within ~15m AND (the same phone or same address string).
function sameSpot(a: SavedAddress, b: Omit<SavedAddress, "id" | "updatedAt">): boolean {
  const dLat = Math.abs(a.lat - b.lat);
  const dLng = Math.abs(a.lng - b.lng);
  const closeCoords = dLat < 0.00015 && dLng < 0.00015; // ~15m
  const samePhone = a.phone && b.phone && a.phone.trim() === b.phone.trim();
  const sameAddr = a.address.trim().toLowerCase() === b.address.trim().toLowerCase();
  return closeCoords && (samePhone || sameAddr);
}

export function saveAddress(entry: Omit<SavedAddress, "id" | "updatedAt">): SavedAddress {
  if (!entry.address?.trim() || typeof entry.lat !== "number" || typeof entry.lng !== "number") {
    return { ...entry, id: "", updatedAt: 0 } as SavedAddress;
  }
  const list = read();
  const existingIdx = list.findIndex((a) => sameSpot(a, entry));
  const now = Date.now();
  let saved: SavedAddress;
  if (existingIdx >= 0) {
    saved = { ...list[existingIdx], ...entry, updatedAt: now };
    list.splice(existingIdx, 1);
    list.unshift(saved);
  } else {
    saved = { ...entry, id: crypto.randomUUID(), updatedAt: now };
    list.unshift(saved);
  }
  write(list);
  return saved;
}

export function removeAddress(id: string) {
  const list = read().filter((a) => a.id !== id);
  write(list);
}

export function renameAddress(id: string, label: string) {
  const list = read().map((a) => (a.id === id ? { ...a, label, updatedAt: Date.now() } : a));
  write(list);
}
