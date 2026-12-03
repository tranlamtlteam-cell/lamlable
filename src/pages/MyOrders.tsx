import { useState, useEffect } from "react";
import { lookupOrderByCodeAndPhone } from "@/lib/customer-orders";
import { formatPrice } from "@/lib/cart-store";
import { ArrowLeft, ChevronDown, ChevronUp, Package, Store } from "lucide-react";
import { Link } from "react-router-dom";
import logo from "@/assets/logo.png";
import { getStoredOrderCodes } from "@/lib/shipping";

const STATUS_MAP: Record<string, string> = {
  pending: "⏳ Chưa xử lý",
  processing: "🔄 Đang chuẩn bị",
  shipping: "🚚 Đang giao",
  processed: "✅ Đã giao",
  cancelled: "❌ Đã hủy",
};

export default function MyOrders() {
  const [orders, setOrders] = useState<any[]>([]);
  const [items, setItems] = useState<Record<string, any[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const phone = localStorage.getItem("shophome_phone");
  const codes = getStoredOrderCodes();

  useEffect(() => {
    (async () => {
      if (!phone || codes.length === 0) {
        setOrders([]);
        setItems({});
        setLoading(false);
        return;
      }
      const results = await Promise.all(codes.map((code) => lookupOrderByCodeAndPhone(code, phone)));
      const matches = results.filter((result): result is NonNullable<typeof result> => result !== null);
      const foundOrders = matches.map((result) => result.order);
      foundOrders.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setOrders(foundOrders);
      setItems(Object.fromEntries(matches.map((result) => [result.order.id, result.items])));
      setLoading(false);
    })();
  }, [phone, codes.join(",")]);

  const toggleOrder = async (oid: string) => {
    if (expanded === oid) { setExpanded(null); return; }
    if (!items[oid]) {
      setExpanded(oid);
      return;
    }
    setExpanded(oid);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/" className="hover:bg-primary-foreground/20 rounded p-1 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <img src={logo} alt="ShopHome" className="w-8 h-8 rounded-full" />
          <h1 className="font-bold">Đơn hàng của tôi</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-lg space-y-4">
        {loading && <div className="text-center py-8 text-muted-foreground">Đang tải...</div>}

        {!loading && orders.length === 0 && (
          <div className="text-center py-12 space-y-4">
            <Package className="w-16 h-16 mx-auto text-muted-foreground" />
            <p className="text-muted-foreground">Bạn chưa có đơn hàng nào.</p>
            <p className="text-sm text-muted-foreground">Đơn đã đặt trên thiết bị này sẽ hiện ở đây.</p>
            <Link to="/tra-cuu" className="inline-block text-primary underline text-sm">
              Tra cứu bằng mã đơn và số điện thoại
            </Link>
          </div>
        )}

        {orders.map((o) => (
          <div key={o.id} className="bg-card border rounded-lg overflow-hidden">
            <button onClick={() => toggleOrder(o.id)} className="w-full p-4 flex justify-between items-start text-left">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-primary">#{o.order_code}</p>
                {o.store_name && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Store className="w-3 h-3" /> {o.store_name}
                  </p>
                )}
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
                  {o.distance_km != null && Number(o.distance_km) > 0 && (
                    <p><span className="text-muted-foreground">Khoảng cách:</span> {Number(o.distance_km).toFixed(2)} km</p>
                  )}
                </div>
                {items[o.id]?.map((item) => (
                  <div key={item.id} className="flex justify-between text-sm border-t pt-1">
                    <span>{item.product_name} × {item.quantity}{item.unit}</span>
                    <span>{formatPrice(item.price * item.quantity)}</span>
                  </div>
                ))}
                <div className="border-t pt-2 space-y-1 text-sm">
                  <div className="flex justify-between"><span>Tạm tính:</span><span>{formatPrice(Number(o.subtotal))}</span></div>
                  {Number(o.discount) > 0 && (
                    <div className="flex justify-between text-primary">
                      <span>Giảm{o.voucher_code ? ` (${o.voucher_code})` : ""}:</span>
                      <span>-{formatPrice(Number(o.discount))}</span>
                    </div>
                  )}
                  {Number(o.shipping_fee) > 0 && (
                    <div className="flex justify-between">
                      <span>Phí ship:</span>
                      <span>
                        {Number(o.shipping_fee_original) > Number(o.shipping_fee) && (
                          <span className="line-through text-muted-foreground mr-1">{formatPrice(Number(o.shipping_fee_original))}</span>
                        )}
                        {formatPrice(Number(o.shipping_fee))}
                      </span>
                    </div>
                  )}
                  {Number(o.shipping_fee) === 0 && Number(o.shipping_fee_original) > 0 && (
                    <div className="flex justify-between text-green-600 dark:text-green-400 font-medium">
                      <span>Phí ship:</span>
                      <span>🎁 <span className="line-through text-muted-foreground font-normal">{formatPrice(Number(o.shipping_fee_original))}</span> Miễn phí</span>
                    </div>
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
