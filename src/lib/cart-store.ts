import { useCallback, useSyncExternalStore } from "react";

export type CartAddon = {
  id: string;
  name: string;
  price: number;
};

export type CartProduct = {
  id: string;
  name: string;
  price: number;
  unit: string;
  image_url: string | null;
  images: string[] | null;
  store_id?: string | null;
};

export type CartItem = {
  product: CartProduct;
  quantity: number;
  addons: CartAddon[];
  itemNote: string;
};

export type CartStore = {
  storeId: string | null;
  storeName: string | null;
};

// "food" if store order, null if empty
export type CartMode = "food" | null;

let cartItems: CartItem[] = [];
let cartStore: CartStore = { storeId: null, storeName: null };
let cartMode: CartMode = null;
let cartTableNumber: string | null = null;
let listeners: Set<() => void> = new Set();

function notify() {
  cartItems = [...cartItems];
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

const getSnapshot = () => cartItems;

function cartItemKey(productId: string, addons: CartAddon[]): string {
  const addonIds = addons.map(a => a.id).sort().join(",");
  return `${productId}__${addonIds}`;
}

export function useCart() {
  const items = useSyncExternalStore(subscribe, getSnapshot);

  const addToCart = useCallback((product: CartProduct, addons: CartAddon[] = [], itemNote = "") => {
    const key = cartItemKey(product.id, addons);
    const existing = cartItems.find((i) => cartItemKey(i.product.id, i.addons) === key);
    if (existing) {
      existing.quantity += 1;
      if (itemNote) existing.itemNote = itemNote;
    } else {
      cartItems.push({ product, quantity: 1, addons, itemNote });
    }
    notify();
  }, []);

  const removeFromCart = useCallback((productId: string, addons: CartAddon[] = []) => {
    const key = cartItemKey(productId, addons);
    cartItems = cartItems.filter((i) => cartItemKey(i.product.id, i.addons) !== key);
    if (cartItems.length === 0) {
      cartStore = { storeId: null, storeName: null };
      cartMode = null;
    }
    notify();
  }, []);

  const updateQuantity = useCallback((productId: string, quantity: number, addons: CartAddon[] = []) => {
    const key = cartItemKey(productId, addons);
    if (quantity <= 0) {
      cartItems = cartItems.filter((i) => cartItemKey(i.product.id, i.addons) !== key);
      if (cartItems.length === 0) {
        cartStore = { storeId: null, storeName: null };
        cartMode = null;
      }
    } else {
      const item = cartItems.find((i) => cartItemKey(i.product.id, i.addons) === key);
      if (item) item.quantity = quantity;
    }
    notify();
  }, []);

  const clearCart = useCallback(() => {
    cartItems = [];
    cartStore = { storeId: null, storeName: null };
    cartMode = null;
    cartTableNumber = null;
    notify();
  }, []);

  const setCartStoreInfo = useCallback((storeId: string, storeName: string) => {
    cartStore = { storeId, storeName };
    cartMode = "food";
  }, []);

  const getCartStore = useCallback(() => cartStore, []);
  const getCartMode = useCallback(() => cartMode, []);

  const setCartMode = useCallback((mode: CartMode) => {
    cartMode = mode;
  }, []);

  const setCartTableNumber = useCallback((table: string | null) => {
    cartTableNumber = table && table.trim() ? table.trim() : null;
    notify();
  }, []);

  const getCartTableNumber = useCallback(() => cartTableNumber, []);

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);

  const addToCartSimple = useCallback((product: CartProduct) => {
    const existing = cartItems.find((i) => i.product.id === product.id && i.addons.length === 0);
    if (existing) {
      existing.quantity += 1;
    } else {
      cartItems.push({ product, quantity: 1, addons: [], itemNote: "" });
    }
    notify();
  }, []);

  // Update an existing cart line at a given index (used by "edit món" in CartSheet).
  // Replaces addons + note in-place; keeps quantity. If the new key collides with another
  // existing line for the same product, merge by adding quantities and removing this line.
  const updateItemAt = useCallback((index: number, addons: CartAddon[], note: string) => {
    if (index < 0 || index >= cartItems.length) return;
    const item = cartItems[index];
    const newKey = cartItemKey(item.product.id, addons);
    const collidingIdx = cartItems.findIndex(
      (it, i) => i !== index && cartItemKey(it.product.id, it.addons) === newKey
    );
    if (collidingIdx >= 0) {
      cartItems[collidingIdx].quantity += item.quantity;
      cartItems.splice(index, 1);
    } else {
      cartItems[index] = { ...item, addons, itemNote: note };
    }
    notify();
  }, []);

  return { items, addToCart, addToCartSimple, removeFromCart, updateQuantity, updateItemAt, clearCart, totalItems, setCartStoreInfo, getCartStore, getCartMode, setCartMode, setCartTableNumber, getCartTableNumber };
}

export function formatPrice(price: number): string {
  return new Intl.NumberFormat("vi-VN").format(price) + "đ";
}

export function getItemTotal(item: CartItem): number {
  const addonTotal = item.addons.reduce((s, a) => s + a.price, 0);
  return (item.product.price + addonTotal) * item.quantity;
}
