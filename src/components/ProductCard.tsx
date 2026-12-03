import { useState } from "react";
import { formatPrice, type CartProduct, useCart } from "@/lib/cart-store";
import { ShoppingCart, ChevronLeft, ChevronRight, Minus, Plus, Flame, ImageOff } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ProductCardProps {
  product: CartProduct & { description?: string | null };
  onAdd: (product: CartProduct) => void;
  onClick?: () => void;
  hot?: boolean;
}

export function ProductCard({ product, onAdd, onClick, hot }: ProductCardProps) {
  const images = product.images?.filter(Boolean) ?? (product.image_url ? [product.image_url] : []);
  const [idx, setIdx] = useState(0);
  const { items, updateQuantity } = useCart();

  const cartItem = items.find((i) => i.product.id === product.id && i.addons.length === 0);
  const qty = cartItem?.quantity ?? 0;

  return (
    <div className="group relative bg-card rounded-2xl border border-border overflow-hidden shadow-card-warm hover:shadow-hover-warm hover:-translate-y-1 transition-all duration-300 animate-fade-in flex flex-col">
      <div className="aspect-square overflow-hidden bg-muted relative cursor-pointer" onClick={onClick}>
        {images.length > 0 ? (
          <>
            <img
              src={images[idx]}
              alt={product.name}
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
            {images.length > 1 && (
              <>
                <button
                  onClick={(e) => { e.stopPropagation(); setIdx((i) => (i - 1 + images.length) % images.length); }}
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 bg-background/85 backdrop-blur rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setIdx((i) => (i + 1) % images.length); }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 bg-background/85 backdrop-blur rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                  {images.map((_, i) => (
                    <span key={i} className={`w-1.5 h-1.5 rounded-full transition-all ${i === idx ? "bg-primary w-3" : "bg-background/70"}`} />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground text-xs gap-1 bg-gradient-to-br from-muted to-secondary">
            <ImageOff className="w-8 h-8 opacity-40" />
            Chưa có ảnh
          </div>
        )}
        {hot && (
          <span className="absolute top-2 left-2 bg-accent text-accent-foreground text-[10px] px-2 py-0.5 rounded-full font-black flex items-center gap-1 shadow-md animate-bounce-soft">
            <Flame className="w-3 h-3" /> HOT
          </span>
        )}
      </div>
      <div className="p-3 space-y-1.5 cursor-pointer flex-1 flex flex-col" onClick={onClick}>
        <h3 className="font-bold text-foreground text-sm leading-tight line-clamp-2 group-hover:text-primary transition-colors">{product.name}</h3>
        {product.description && <p className="text-xs text-muted-foreground line-clamp-2">{product.description}</p>}
        <div className="flex items-end justify-between pt-1 mt-auto">
          <span className="text-primary font-extrabold text-base leading-none">
            {formatPrice(product.price)}
            <span className="text-[10px] font-normal text-muted-foreground ml-0.5">{product.unit}</span>
          </span>
        </div>
      </div>
      <div className="px-3 pb-3" onClick={(e) => e.stopPropagation()}>
        {qty === 0 ? (
          <Button
            size="sm"
            onClick={() => onAdd(product)}
            className="w-full h-9 text-xs rounded-xl bg-gradient-warm hover:opacity-90 shadow-warm font-bold"
          >
            <ShoppingCart className="w-3.5 h-3.5 mr-1" /> Thêm vào giỏ
          </Button>
        ) : (
          <div className="flex items-center justify-between gap-2 bg-primary/10 rounded-xl p-1">
            <button
              onClick={() => updateQuantity(product.id, qty - 1)}
              className="w-8 h-8 rounded-lg bg-card border border-primary/20 flex items-center justify-center hover:bg-primary hover:text-primary-foreground transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-center text-sm font-extrabold text-primary">{qty}</span>
            <button
              onClick={() => updateQuantity(product.id, qty + 1)}
              className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition-opacity shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
