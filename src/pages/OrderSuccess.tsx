import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useCart, formatPrice } from "@/lib/cart-store";
import { Button } from "@/components/ui/button";
import { CheckCircle, Home, MessageCircle, Copy, Check, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import logo from "@/assets/logo.png";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RouteMap } from "@/components/RouteMap";
import { getStoredOrderCodes } from "@/lib/shipping";
import { lookupOrderByCodeAndPhone, lookupOrderByIdAndCode } from "@/lib/customer-orders";

const STATUS_MAP: Record<string, string> = {
  pending: "⏳ Chưa xử lý",
  processing: "🔄 Đang chuẩn bị",
  shipping: "🚚 Đang giao",
  processed: "✅ Đã giao",
  cancelled: "❌ Đã hủy",
};

export default function OrderSuccess() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { clearCart } = useCart();
  const orderId = params.get("id");
  const orderCode = params.get("code");

  const [order, setOrder] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [storeCoords, setStoreCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [storeContact, setStoreContact] = useState<{ contact_phone?: string | null; zalo_link?: string | null; messenger_link?: string | null; slug?: string | null; name?: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [productDetail, setProductDetail] = useState<any>(null);

  // Order history
  const [history, setHistory] = useState<any[]>([]);
  const [historyItems, setHistoryItems] = useState<Record<string, any[]>>({});
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!orderId || !orderCode) return;
    (async () => {
      const receipt = await lookupOrderByIdAndCode(orderId, orderCode);
      const o = receipt?.order ?? null;
      setOrder(o);
      setItems(receipt?.items ?? []);
      if (!o) return;

      // Save phone to localStorage for auto history
      if (o?.phone) {
        localStorage.setItem("shophome_phone", o.phone);
      }

      // Load store coords + contact info for route map and per-store contact buttons
      if (o?.store_id) {
        const { data: s } = await api
          .from("stores")
          .select("latitude, longitude, contact_phone, zalo_link, messenger_link, slug, name")
          .eq("id", o.store_id)
          .maybeSingle();
        if (s?.latitude != null && s?.longitude != null) {
          setStoreCoords({ lat: Number(s.latitude), lng: Number(s.longitude) });
        }
        if (s) setStoreContact(s);
      }
    })();
  }, [orderId, orderCode]);

  // Load order history by phone
  useEffect(() => {
    const phone = localStorage.getItem("shophome_phone");
    const codes = getStoredOrderCodes().filter((code) => code !== orderCode);
    if (!phone || codes.length === 0) return;
    (async () => {
      const results = await Promise.all(codes.map((code) => lookupOrderByCodeAndPhone(code, phone)));
      const matches = results.filter((result): result is NonNullable<typeof result> => result !== null && result.order.id !== orderId);
      const oldOrders = matches.map((result) => result.order);
      oldOrders.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setHistory(oldOrders);
      setHistoryItems(Object.fromEntries(matches.map((result) => [result.order.id, result.items])));
    })();
  }, [orderId, orderCode]);

  const loadHistoryItems = async (oid: string) => {
    if (historyItems[oid]) {
      setExpandedOrder(expandedOrder === oid ? null : oid);
      return;
    }
    setExpandedOrder(oid);
  };

  const handleDone = () => {
    clearCart();
    // If this was a food-store order, send the customer back to that store's
    // menu so they can keep ordering from the same place instead of being
    // dumped on the homepage.
    if (order?.store_id) {
      navigate(storeContact?.slug ? `/s/${storeContact.slug}` : `/cua-hang/${order.store_id}`);
    } else {
      navigate("/");
    }
  };

  const handleContact = () => {
    clearCart();
    const target = storeContact?.zalo_link || storeContact?.messenger_link || "https://zalo.me/0836565629";
    window.open(target, "_blank");
  };

  const copyOrderCode = async () => {
    try {
      await navigator.clipboard.writeText(orderCode || "");
      setCopied(true);
      toast.success("Đã sao chép mã đơn hàng!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Không thể sao chép");
    }
  };

  const viewProduct = async (productName: string) => {
    const { data } = await api
      .from("products")
      .select("*")
      .eq("name", productName)
      .maybeSingle();
    if (data) {
      setProductDetail(data);
      setSelectedProduct(productName);
    } else {
      toast.info("Không tìm thấy sản phẩm này");
    }
  };

  if (!order) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-muted-foreground">Đang tải...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <img src={logo} alt="ShopHome" className="w-8 h-8 rounded-full" />
          <h1 className="font-bold">ShopHome</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-lg space-y-6">
        <div className="text-center space-y-2">
          <CheckCircle className="w-16 h-16 text-primary mx-auto" />
          <h2 className="text-2xl font-bold text-foreground">Đặt hàng thành công!</h2>
          <p className="text-muted-foreground">Cảm ơn bạn đã mua sắm tại ShopHome</p>
        </div>

        <div className="bg-card border rounded-lg p-4 space-y-3">
          <div className="flex justify-between items-center text-sm">
            <span className="text-muted-foreground">Mã đơn hàng:</span>
            <div className="flex items-center gap-2">
              <span className="font-bold text-primary">#{orderCode}</span>
              <button onClick={copyOrderCode} className="text-muted-foreground hover:text-primary transition-colors p-1 rounded hover:bg-muted" title="Sao chép mã đơn">
                {copied ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Thời gian:</span>
            <span>{new Date(order.created_at).toLocaleString("vi-VN")}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Khách hàng:</span>
            <span>{order.customer_name}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">SĐT:</span>
            <span>{order.phone}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Địa chỉ:</span>
            <span className="text-right max-w-[60%]">{order.address}</span>
          </div>
          {order.note && (
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Ghi chú:</span>
              <span className="text-right max-w-[60%]">{order.note}</span>
            </div>
          )}
        </div>

        {/* Route map: store -> customer */}
        {storeCoords && order.customer_lat != null && order.customer_lng != null && order.order_type === "takeaway" && (
          <div className="bg-card border rounded-lg p-4 space-y-2">
            <h3 className="font-semibold text-foreground text-sm">🗺️ Tuyến đường giao hàng</h3>
            <RouteMap
              start={storeCoords}
              end={{ lat: Number(order.customer_lat), lng: Number(order.customer_lng) }}
              height={240}
            />
            {order.distance_km != null && (
              <p className="text-xs text-muted-foreground">
                📏 Khoảng cách: <strong>{Number(order.distance_km).toFixed(1)} km</strong>
                {Number(order.shipping_fee) > 0 && <> · Phí ship: <strong>{formatPrice(Number(order.shipping_fee))}</strong></>}
              </p>
            )}
          </div>
        )}

        <div className="bg-card border rounded-lg p-4 space-y-2">
          <h3 className="font-semibold text-foreground text-sm">Chi tiết đơn hàng</h3>
          {items.map((item) => (
            <button key={item.id} onClick={() => viewProduct(item.product_name)} className="flex justify-between text-sm w-full text-left hover:bg-muted/50 rounded px-2 py-1 -mx-2 transition-colors">
              <span className="text-primary underline-offset-2 hover:underline">{item.product_name} × {item.quantity}{item.unit}</span>
              <span>{formatPrice(item.price * item.quantity)}</span>
            </button>
          ))}
          <div className="border-t pt-2 space-y-1">
            <div className="flex justify-between text-sm"><span>Tạm tính:</span><span>{formatPrice(Number(order.subtotal))}</span></div>
            {Number(order.discount) > 0 && (
              <div className="flex justify-between text-sm text-primary">
                <span>Giảm giá{order.voucher_code && ` (${order.voucher_code})`}:</span>
                <span>-{formatPrice(Number(order.discount))}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-base">
              <span>Thành tiền:</span><span className="text-primary">{formatPrice(Number(order.total))}</span>
            </div>
          </div>
        </div>

        {/* Order history */}
        {history.length > 0 && (
          <div className="bg-card border rounded-lg p-4 space-y-3">
            <button onClick={() => setShowHistory(!showHistory)} className="flex items-center justify-between w-full">
              <h3 className="font-semibold text-foreground text-sm">📋 Đơn hàng trước đây ({history.length})</h3>
              {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showHistory && history.map((o) => (
              <div key={o.id} className="border rounded p-3 space-y-2">
                <button onClick={() => loadHistoryItems(o.id)} className="flex justify-between items-start w-full text-left">
                  <div>
                    <p className="font-bold text-primary text-sm">#{o.order_code}</p>
                    <p className="text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString("vi-VN")}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs">{STATUS_MAP[o.status] ?? o.status}</span>
                    <p className="font-bold text-sm text-primary">{formatPrice(Number(o.total))}</p>
                  </div>
                </button>
                {expandedOrder === o.id && historyItems[o.id] && (
                  <div className="border-t pt-2 space-y-1">
                    {historyItems[o.id].map((item: any) => (
                      <div key={item.id} className="flex justify-between text-xs">
                        <span>{item.product_name} × {item.quantity}{item.unit}</span>
                        <span>{formatPrice(item.price * item.quantity)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Per-store contact buttons */}
        {storeContact && (storeContact.contact_phone || storeContact.zalo_link || storeContact.messenger_link) && (
          <div className="bg-card border rounded-lg p-4 space-y-2">
            <h3 className="font-semibold text-foreground text-sm">📞 Liên hệ {storeContact.name || "cửa hàng"}</h3>
            <div className="flex flex-wrap gap-2">
              {storeContact.contact_phone && (
                <a href={`tel:${storeContact.contact_phone}`}>
                  <Button variant="outline" size="sm"><MessageCircle className="w-3.5 h-3.5 mr-1" /> {storeContact.contact_phone}</Button>
                </a>
              )}
              {storeContact.zalo_link && (
                <a href={storeContact.zalo_link} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm"><MessageCircle className="w-3.5 h-3.5 mr-1" /> Zalo</Button>
                </a>
              )}
              {storeContact.messenger_link && (
                <a href={storeContact.messenger_link} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm"><MessageCircle className="w-3.5 h-3.5 mr-1" /> Messenger</Button>
                </a>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3">
          <Button onClick={handleDone} className="w-full" size="lg">
            <Home className="w-4 h-4 mr-2" /> Hoàn thành
          </Button>
          <Button onClick={handleContact} variant="outline" className="w-full" size="lg">
            <MessageCircle className="w-4 h-4 mr-2" /> Liên hệ {storeContact?.name ? `với ${storeContact.name}` : "hỗ trợ"} ngay
          </Button>
        </div>
      </main>

      {/* Product detail dialog */}
      <Dialog open={!!selectedProduct} onOpenChange={(v) => { if (!v) { setSelectedProduct(null); setProductDetail(null); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{productDetail?.name}</DialogTitle>
          </DialogHeader>
          {productDetail && (
            <div className="space-y-3">
              {(productDetail.images?.[0] || productDetail.image_url) && (
                <img src={productDetail.images?.[0] || productDetail.image_url} alt={productDetail.name} className="w-full aspect-square object-cover rounded-lg" />
              )}
              <div className="text-primary font-bold text-lg">
                {formatPrice(productDetail.price)}<span className="text-sm font-normal text-muted-foreground">{productDetail.unit}</span>
              </div>
              {productDetail.description && <p className="text-sm text-muted-foreground">{productDetail.description}</p>}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
