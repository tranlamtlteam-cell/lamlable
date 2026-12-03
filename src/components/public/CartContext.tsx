import React, { createContext, useContext, useEffect, useState } from "react";
import { extractNumericPrice, Product } from "@/lib/lamlable-api";

export interface CartItem {
  key: string;
  product_id: string;
  slug?: string;
  name: string;
  thumbnail_url?: string;
  unit_price: number | null;
  original_price?: number | null;
  price_display: string;
  quantity: number;
  size?: string;
  material?: string;
  custom_specs?: string;
}

interface CartContextValue {
  items: CartItem[];
  totalCount: number;
  subtotal: number;
  totalSavings: number;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addProduct: (product: Product, qty?: number, opts?: { size?: string; material?: string; custom_specs?: string }) => void;
  updateQuantity: (key: string, qty: number) => void;
  updateItem: (key: string, patch: Partial<CartItem>) => void;
  removeItem: (key: string) => void;
  replaceCart: (nextItems: CartItem[]) => void;
  clearCart: () => void;
}

const STORAGE_KEY = "lamlable_cart_v1";

const CartContext = createContext<CartContextValue | null>(null);

function makeKey(productId: string, size?: string, material?: string) {
  return `${productId}__${(size || "").trim().toLowerCase()}__${(material || "").trim().toLowerCase()}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const addProduct = (
    product: Product,
    qty = 1,
    opts?: { size?: string; material?: string; custom_specs?: string },
  ) => {
    const cleanQty = Math.max(1, Math.floor(qty || 1));
    const size = opts?.size ?? product.dimensions ?? "";
    const material = opts?.material ?? product.material ?? "";
    const key = makeKey(product.id, size, material);
    const unitPrice = extractNumericPrice(product.price_display, product.base_price);
    const origPrice = Number(product.original_price || 0) || null;

    setItems((prev) => {
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) => (it.key === key ? { ...it, quantity: it.quantity + cleanQty } : it));
      }
      return [
        ...prev,
        {
          key,
          product_id: product.id,
          slug: product.slug,
          name: product.name,
          thumbnail_url: product.thumbnail_url,
          unit_price: unitPrice,
          original_price: origPrice,
          price_display: product.price_display,
          quantity: cleanQty,
          size,
          material,
          custom_specs: opts?.custom_specs || "",
        },
      ];
    });
  };

  const updateQuantity = (key: string, qty: number) => {
    if (qty <= 0) {
      setItems((prev) => prev.filter((it) => it.key !== key));
      return;
    }
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, quantity: Math.floor(qty) } : it)));
  };

  const updateItem = (key: string, patch: Partial<CartItem>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  const replaceCart = (nextItems: CartItem[]) => {
    setItems(nextItems);
  };

  const clearCart = () => setItems([]);

  const totalCount = items.reduce((sum, it) => sum + (it.quantity || 0), 0);
  const subtotal = items.reduce((sum, it) => sum + (it.unit_price ? it.unit_price * it.quantity : 0), 0);
  const totalSavings = items.reduce((sum, it) => {
    if (it.original_price && it.unit_price && it.original_price > it.unit_price) {
      return sum + (it.original_price - it.unit_price) * it.quantity;
    }
    return sum;
  }, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        totalCount,
        subtotal,
        totalSavings,
        cartOpen,
        setCartOpen,
        addProduct,
        updateQuantity,
        updateItem,
        removeItem,
        replaceCart,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
