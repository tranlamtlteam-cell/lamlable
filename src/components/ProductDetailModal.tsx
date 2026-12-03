import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronLeft, ChevronRight, Minus, Plus, ShoppingCart, X } from "lucide-react";
import { formatPrice, type CartProduct, type CartAddon, useCart } from "@/lib/cart-store";

export type AddonOption = { id: string; name: string; price: number; image_url?: string | null };

interface ProductDetailModalProps {
  product: (CartProduct & { description?: string | null }) | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  addons?: AddonOption[];
  storeId?: string;
  storeName?: string;
  onAddToCart?: (product: CartProduct) => void;
  /** Edit-mode: pre-fill addons & note + change button to "Cập nhật". */
  initialAddons?: CartAddon[];
  initialNote?: string;
  editMode?: boolean;
  onSaveEdit?: (next: { addons: CartAddon[]; note: string }) => void;
}

export function ProductDetailModal({
  product, open, onOpenChange, addons = [], storeId, storeName,
  onAddToCart, initialAddons, initialNote, editMode, onSaveEdit,
}: ProductDetailModalProps) {
  const [idx, setIdx] = useState(0);
  const { items, addToCart, updateQuantity, setCartStoreInfo, getCartStore } = useCart();
  const [selectedAddons, setSelectedAddons] = useState<CartAddon[]>([]);
  const [itemNote, setItemNote] = useState("");

  useEffect(() => {
    setSelectedAddons(initialAddons ?? []);
    setItemNote(initialNote ?? "");
    setIdx(0);
  }, [product?.id, initialAddons, initialNote, open]);

  if (!product) return null;

  const images = product.images?.filter(Boolean) ?? (product.image_url ? [product.image_url] : []);
  const cartItem = items.find((i) => i.product.id === product.id && i.addons.length === 0);
  const qty = cartItem?.quantity ?? 0;

  const addonTotal = selectedAddons.reduce((s, a) => s + a.price, 0);
  const unitPrice = product.price + addonTotal;

  const toggleAddon = (addon: AddonOption) => {
    setSelectedAddons((prev) => {
      const exists = prev.find((a) => a.id === addon.id);
      if (exists) return prev.filter((a) => a.id !== addon.id);
      return [...prev, { id: addon.id, name: addon.name, price: addon.price }];
    });
  };

  const handleAdd = () => {
    if (editMode && onSaveEdit) {
      onSaveEdit({ addons: selectedAddons, note: itemNote });
      handleClose();
      return;
    }
    if (storeId && storeName) {
      const cs = getCartStore();
      if (!cs.storeId) setCartStoreInfo(storeId, storeName);
      if (onAddToCart && cs.storeId && cs.storeId !== storeId) {
        onAddToCart(product);
        return;
      }
    }
    addToCart(product, selectedAddons, itemNote);
    handleClose();
  };

  const handleIncrease = () => updateQuantity(product.id, qty + 1);
  const handleDecrease = () => updateQuantity(product.id, qty - 1);

  const handleClose = () => {
    setIdx(0);
    setSelectedAddons([]);
    setItemNote("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); else onOpenChange(v); }}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[86vw] max-w-[320px] sm:max-w-[340px] max-h-[85vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border-0 [&>button]:hidden"
      >
        {/* Custom close button — large, prominent */}
        <button
          onClick={handleClose}
          aria-label="Đóng"
          className="absolute right-2 top-2 z-50 flex items-center gap-1.5 px-3 h-9 rounded-full bg-destructive text-destructive-foreground shadow-lg hover:opacity-90 transition-opacity text-sm font-semibold"
        >
          <span>Đóng</span>
          <X className="w-4 h-4" />
        </button>

        {/* Image slider — smaller aspect, rounded top */}
        <div className="relative aspect-[4/3] bg-muted rounded-t-2xl overflow-hidden">
          {images.length > 0 ? (
            <>
              <img src={images[idx]} alt={product.name} className="w-full h-full object-cover" />
              {images.length > 1 && (
                <>
                  <button
                    onClick={() => setIdx((i) => (i - 1 + images.length) % images.length)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 bg-background/80 rounded-full p-1"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setIdx((i) => (i + 1) % images.length)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 bg-background/80 rounded-full p-1"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex gap-1">
                    {images.map((_, i) => (
                      <button
                        key={i}
                        onClick={() => setIdx(i)}
                        className={`w-1.5 h-1.5 rounded-full transition-colors ${i === idx ? "bg-primary" : "bg-background/60"}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm">Chưa có ảnh</div>
          )}
        </div>

        <div className="p-3 space-y-2.5">
          <DialogHeader className="space-y-0.5">
            <DialogTitle className="text-base leading-tight">{product.name}</DialogTitle>
          </DialogHeader>

          <div className="flex items-center justify-between">
            <div>
              <span className="text-primary font-bold text-lg">{formatPrice(unitPrice)}</span>
              <span className="text-xs text-muted-foreground ml-1">{product.unit}</span>
            </div>
          </div>

          {product.description && (
            <p className="text-xs text-muted-foreground whitespace-pre-line line-clamp-3">{product.description}</p>
          )}

          {/* Addons with images */}
          {addons.length > 0 && (
            <div className="border-t pt-2 space-y-1.5">
              <h4 className="text-xs font-semibold text-foreground">🍳 Món thêm</h4>
              {addons.map((addon) => {
                const checked = !!selectedAddons.find((a) => a.id === addon.id);
                return (
                  <label key={addon.id} className={`flex items-center gap-2 p-1.5 rounded-md border cursor-pointer transition-colors ${checked ? "bg-primary/10 border-primary/40" : "hover:bg-muted/50"}`}>
                    <Checkbox checked={checked} onCheckedChange={() => toggleAddon(addon)} />
                    {addon.image_url ? (
                      <img src={addon.image_url} alt={addon.name} className="w-9 h-9 rounded object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded bg-muted flex items-center justify-center text-base flex-shrink-0">🍳</div>
                    )}
                    <span className="flex-1 text-sm truncate">{addon.name}</span>
                    <span className="text-xs text-primary font-medium">+{formatPrice(addon.price)}</span>
                  </label>
                );
              })}
            </div>
          )}

          {/* Item note */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-foreground">📝 Ghi chú món này</label>
            <Input
              placeholder="VD: Không hành, cay vừa..."
              value={itemNote}
              onChange={(e) => setItemNote(e.target.value)}
              className="h-9 text-sm"
            />
          </div>

          {/* Action */}
          <div className="pt-1 space-y-2">
            {editMode ? (
              <Button onClick={handleAdd} className="w-full" size="default">
                💾 Cập nhật món - {formatPrice(unitPrice)}
              </Button>
            ) : addons.length > 0 ? (
              <Button onClick={handleAdd} className="w-full" size="default">
                <ShoppingCart className="w-4 h-4 mr-2" /> Thêm vào giỏ - {formatPrice(unitPrice)}
              </Button>
            ) : qty === 0 ? (
              <Button onClick={handleAdd} className="w-full" size="default">
                <ShoppingCart className="w-4 h-4 mr-2" /> Thêm vào giỏ
              </Button>
            ) : (
              <div className="flex items-center justify-center gap-3">
                <Button variant="outline" size="icon" onClick={handleDecrease}>
                  <Minus className="w-4 h-4" />
                </Button>
                <span className="text-lg font-bold w-10 text-center">{qty}</span>
                <Button variant="outline" size="icon" onClick={handleIncrease}>
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            )}

          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
