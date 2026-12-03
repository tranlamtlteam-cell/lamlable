import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { lookupOrderByCodeAndPhone } from "@/lib/customer-orders";
import { ArrowLeft, ChevronDown, ChevronUp, Package, Store as StoreIcon } from "lucide-react";
import { formatPrice } from "@/lib/cart-store";
import { getStoredOrderCodes } from "@/lib/shipping";

const STATUS_MAP: Record<string, string> = {
  pending: "⏳ Chưa xử lý",
  processing: "🔄 Đang chuẩn bị",
  shipping: "🚚 Đang giao",
  processed: "✅ Đã giao",
  cancelled: "❌ Đã hủy",
};

/**
 * Customer-facing list of THEIR OWN orders at a single store (matched by slug).
 * Filters by phone (saved on last order) OR order_codes saved in localStorage,
 * then narrows to orders that belong to this store.
 */
export default function StoreCustomerOrders() {
  const { slug } = useParams<{ slug: string }>();
  const [expanded, setExpanded] = useState<string | null>(null);

  const phone = typeof window !== "undefined" ? localStorage.getItem("shophome_phone") : null;
  const codes = getStoredOrderCodes();

  const { data: store } = useQuery({
    queryKey: ["store-by-slug-light", slug],
    queryFn: async () => {
      if (!slug) return null;
      const { data } = await api.from("stores").select("id, name, slug").eq("slug", slug).maybeSingle();
      return data;
    },
    enabled: !!slug,
  });

  const { data: orderRecords = [], isLoading } = useQuery({
    queryKey: ["store-my-orders", store?.id, phone, codes.join(",")],
    queryFn: async () => {
      if (!store?.id) return [];
      if (!phone || codes.length === 0) return [];
      const results = await Promise.all(codes.map((code) => lookupOrderByCodeAndPhone(code, phone)));
      return results.filter((record): record is NonNullable<typeof record> => !!record?.order && record.order.store_id === store.id);
    },
    enabled: !!store?.id,
  });

  const orders = orderRecords.map((record) => record.order);
  const itemsByOrder = Object.fromEntries(orderRecords.map((record) => [record.order.id, record.items]));

  const toggleOrder = (oid: string) => {
    if (expanded === oid) { setExpanded(null); return; }
    setExpanded(oid);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Link to={slug ? `/s/${slug}` : "/"} className="hover:bg-primary-foreground/20 rounded p-1 transition-colors" aria-label="Quay lại">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <StoreIcon className="w-5 h-5" />
          <div className="flex-1 min-w-0">
            <h1 className="font-bold leading-tight truncate">Đơn của tôi</h1>
            {store?.name && <p className="text-xs opacity-80 truncate">tại {store.name}</p>}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-lg space-y-4">
        {isLoading && <div className="text-center py-8 text-muted-foreground">Đang tải...</div>}

        {!isLoading && (!phone || codes.length === 0) && (
          <div className="text-center py-12 space-y-3">
            <Package className="w-16 h-16 mx-auto text-muted-foreground" />
            <p className="text-muted-foreground">Bạn chưa đặt đơn nào. Hãy đặt đơn để được lưu lại tự động.</p>
            <Link to={store?.slug ? `/s/${store.slug}` : `/cua-hang/${store?.id ?? ""}`} className="inline-block text-primary underline text-sm">
              Đặt món tại đây
            </Link>
          </div>
        )}

        {!isLoading && orders.length === 0 && (phone || codes.length > 0) && (
          <div className="text-center py-12 text-muted-foreground">
            <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
            <p>Bạn chưa có đơn nào tại cửa hàng này.</p>
          </div>
        )}

        {orders.map((o) => (
          <div key={o.id} className="bg-card border rounded-lg overflow-hidden">
            <button onClick={() => toggleOrder(o.id)} className="w-full p-4 flex justify-between items-start text-left">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-primary">#{o.order_code}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{new Date(o.created_at).toLocaleString("vi-VN")}</p>
              </div>
              <div className="text-right flex items-center gap-2">
                <div>
                  <span className="text-xs block">{STATUS_MAP[o.status] ?? o.status}</span>
                  <p className="font-bold text-sm text-primary">{formatPrice(Number(o.total))}</p>
                </div>
                {expanded === o.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {expanded === o.id && (
              <div className="border-t px-4 pb-4 pt-3 space-y-2">
                <div className="text-sm space-y-1">
                  <p><span className="text-muted-foreground">Khách:</span> {o.customer_name} - {o.phone}</p>
                  <p><span className="text-muted-foreground">Địa chỉ:</span> {o.address}</p>
                  {o.address_note && (
                    <p><span className="text-muted-foreground">Ghi chú địa chỉ:</span> {o.address_note}</p>
                  )}
                </div>
                {itemsByOrder[o.id]?.map((item) => (
                  <div key={item.id} className="flex justify-between text-sm border-t pt-1">
                    <span>{item.product_name} × {item.quantity}{item.unit}</span>
                    <span>{formatPrice(item.price * item.quantity)}</span>
                  </div>
                ))}
                <div className="border-t pt-2 space-y-1 text-sm">
                  <div className="flex justify-between"><span>Tạm tính:</span><span>{formatPrice(Number(o.subtotal))}</span></div>
                  {Number(o.shipping_fee) > 0 && (
                    <div className="flex justify-between"><span>Phí ship:</span><span>{formatPrice(Number(o.shipping_fee))}</span></div>
                  )}
                  <div className="flex justify-between font-bold text-base">
                    <span>Thành tiền:</span>
                    <span className="text-primary">{formatPrice(Number(o.total))}</span>
                  </div>
                </div>
                {o.note && (
                  <div className="bg-muted text-xs p-2 rounded">
                    <span className="font-medium">📝 Ghi chú:</span> {o.note}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </main>
    </div>
  );
}
