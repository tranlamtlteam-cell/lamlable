import { Link } from "react-router-dom";
import { Minus, Plus, ShoppingBag, Trash2, ArrowRight } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useCart } from "./CartContext";

export function CartDrawer() {
  const { items, totalCount, subtotal, totalSavings, cartOpen, setCartOpen, updateQuantity, removeItem, clearCart } =
    useCart();

  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
      <SheetContent side="right" className="flex w-full sm:max-w-md flex-col p-0">
        <SheetHeader className="border-b border-slate-200 px-5 py-4 pr-12">
          <SheetTitle className="flex items-center gap-2 text-base font-bold text-primary">
            <ShoppingBag className="h-5 w-5" /> Giỏ hàng in ấn ({totalCount})
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12 space-y-3">
              <ShoppingBag className="h-12 w-12 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">Giỏ hàng của bạn đang trống</p>
              <p className="text-xs text-slate-400 max-w-[240px]">
                Chọn sản phẩm tem nhãn bạn muốn in để xem giá dự kiến và đặt hàng nhanh.
              </p>
              <Link to="/san-pham" onClick={() => setCartOpen(false)}>
                <Button variant="outline" size="sm">
                  Xem danh mục sản phẩm
                </Button>
              </Link>
            </div>
          ) : (
            items.map((it) => {
              const hasDiscount = it.original_price && it.unit_price && it.original_price > it.unit_price;
              return (
                <div key={it.key} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3">
                  <img
                    src={it.thumbnail_url || "/lamlable-cover.jpg"}
                    alt={it.name}
                    className="h-16 w-16 rounded-lg object-cover border border-slate-100 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 line-clamp-2">{it.name}</p>
                      <button
                        type="button"
                        onClick={() => removeItem(it.key)}
                        className="text-slate-400 hover:text-red-600 shrink-0"
                        aria-label="Xóa sản phẩm"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {(it.size || it.material) && (
                      <p className="text-[11px] text-slate-500 truncate">
                        {[it.size, it.material].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <div>
                        {hasDiscount && (
                          <span className="block text-[11px] text-slate-400 line-through">
                            {it.original_price!.toLocaleString("vi-VN")} đ
                          </span>
                        )}
                        <span className="text-xs font-bold text-primary">
                          {it.unit_price ? `${it.unit_price.toLocaleString("vi-VN")} đ` : it.price_display || "Liên hệ"}
                        </span>
                      </div>
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => updateQuantity(it.key, it.quantity - 1)}
                          className="p-1.5 text-slate-600 hover:text-primary"
                          aria-label="Giảm số lượng"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={it.quantity}
                          onChange={(e) => updateQuantity(it.key, Math.max(1, Number(e.target.value) || 1))}
                          className="w-10 bg-transparent text-center text-xs font-semibold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateQuantity(it.key, it.quantity + 1)}
                          className="p-1.5 text-slate-600 hover:text-primary"
                          aria-label="Tăng số lượng"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-3">
            {totalSavings > 0 && (
              <div className="flex justify-between text-xs text-emerald-700 font-medium">
                <span>Tiết kiệm từ ưu đãi:</span>
                <span>-{totalSavings.toLocaleString("vi-VN")} đ</span>
              </div>
            )}
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-slate-700">Tạm tính dự kiến:</span>
              <span className="text-lg font-extrabold text-primary">
                {subtotal > 0 ? `${subtotal.toLocaleString("vi-VN")} đ` : "Liên hệ báo giá"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={clearCart}
                className="h-11 px-3 text-xs text-slate-600 hover:text-red-600 shrink-0"
              >
                Xóa tất cả
              </Button>
              <Link to="/dat-hang" onClick={() => setCartOpen(false)} className="flex-1">
                <Button className="w-full h-11 font-bold gap-2">
                  Tiến hành đặt hàng <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
