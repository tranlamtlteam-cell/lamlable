import { useState } from "react";
import { lookupOrderByCodeAndPhone } from "@/lib/customer-orders";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/cart-store";
import { Search, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import logo from "@/assets/logo.png";

const STATUS_MAP: Record<string, string> = {
  pending: "⏳ Chưa xử lý",
  processing: "🔄 Đang chuẩn bị",
  shipping: "🚚 Đang giao",
  processed: "✅ Đã giao",
  cancelled: "❌ Đã hủy",
};

export default function OrderLookup() {
  const [orderCode, setOrderCode] = useState("");
  const [phone, setPhone] = useState("");
  const [orders, setOrders] = useState<any[]>([]);
  const [items, setItems] = useState<Record<string, any[]>>({});
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSearch = async () => {
    if (!orderCode.trim() || !phone.trim()) return;
    setLoading(true);
    setSearched(true);
    try {
      const match = await lookupOrderByCodeAndPhone(orderCode.trim().toUpperCase(), phone.trim());
      const order = match?.order ?? null;
      setOrders(order ? [order] : []);
      setItems(order ? { [order.id]: match.items } : {});
    } catch {
      setOrders([]);
      setItems({});
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/" className="hover:bg-primary-foreground/20 rounded p-1 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <img src={logo} alt="ShopHome" className="w-8 h-8 rounded-full" />
          <h1 className="font-bold">Tra cứu đơn hàng</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-lg space-y-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input
            placeholder="Mã đơn hàng"
            value={orderCode}
            onChange={(e) => setOrderCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          />
          <Input
            type="tel"
            placeholder="Số điện thoại đặt hàng"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          />
          <Button onClick={handleSearch} disabled={loading}>
            <Search className="w-4 h-4 mr-1" /> Tìm
          </Button>
        </div>

        {loading && <div className="text-center py-8 text-muted-foreground">Đang tìm kiếm...</div>}

        {searched && !loading && orders.length === 0 && (
          <div className="text-center py-8 text-muted-foreground">Không tìm thấy đơn hàng nào</div>
        )}

        {orders.map((o) => (
          <div key={o.id} className="bg-card border rounded-lg p-4 space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <p className="font-bold text-primary">#{o.order_code}</p>
                <p className="text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString("vi-VN")}</p>
              </div>
              <span className="text-sm font-medium">{STATUS_MAP[o.status] ?? o.status}</span>
            </div>
            <div className="text-sm space-y-1">
              <p><span className="text-muted-foreground">Khách:</span> {o.customer_name} - {o.phone}</p>
              <p><span className="text-muted-foreground">Địa chỉ:</span> {o.address}</p>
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
                  <span>Giảm giá{o.voucher_code ? ` (${o.voucher_code})` : ""}:</span>
                  <span>-{formatPrice(Number(o.discount))}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base">
                <span>Thành tiền:</span>
                <span className="text-primary">{formatPrice(Number(o.total))}</span>
              </div>
            </div>
            {(o as any).note && (
              <div className="bg-muted text-xs p-2 rounded">
                <span className="font-medium">📝 Ghi chú từ shop:</span> {(o as any).note}
              </div>
            )}
          </div>
        ))}
      </main>
    </div>
  );
}
