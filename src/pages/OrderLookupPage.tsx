import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileText, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PublicLayout } from "@/components/public/PublicLayout";
import { apiRequest } from "@/lib/lamlable-api";

const STATUS_LABELS: Record<string, string> = {
  NEW: "Mới tiếp nhận",
  CONSULTING: "Đang tư vấn",
  QUOTED: "Đã báo giá",
  CONFIRMED: "Đã xác nhận",
  PRODUCING: "Đang sản xuất",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

interface SavedOrderRef {
  id: string;
  order_code: string;
  customer_phone: string;
  customer_name?: string;
  created_at?: string;
}

export default function OrderLookupPage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("code") || searchParams.get("phone") || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ordersList, setOrdersList] = useState<any[]>([]);
  const [recentOrders] = useState<SavedOrderRef[]>(() => {
    try {
      const raw = localStorage.getItem("lamlable_recent_orders");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const performLookup = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) {
      setError("Vui lòng nhập Mã đơn hàng hoặc Số điện thoại.");
      return;
    }
    const isOrderCode = /[a-zA-Z]/.test(q) || q.includes("-");
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest<{ orders?: any[]; order?: any; items?: any[]; history?: any[]; quotes?: any[]; files?: any[] }>(
        "/api/v1/public/orders/lookup",
        {
          method: "POST",
          body: JSON.stringify(
            isOrderCode ? { order_code: q } : { phone: q },
          ),
        },
      );
      if (Array.isArray(res.orders) && res.orders.length > 0) {
        setOrdersList(res.orders);
      } else if (res.order) {
        setOrdersList([
          {
            order: res.order,
            items: res.items || [],
            history: res.history || [],
            quotes: res.quotes || [],
            files: res.files || [],
          },
        ]);
      } else {
        setOrdersList([]);
      }
    } catch (err: any) {
      setOrdersList([]);
      setError(err.message || "Không tìm thấy đơn hàng");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const c = searchParams.get("code") || searchParams.get("phone") || "";
    if (c) {
      performLookup(c);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(query);
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <div className="mb-6 text-center">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-primary">Tra cứu đơn hàng</h1>
          <p className="mt-1 text-sm text-slate-600">
            Nhập <strong>Mã đơn hàng</strong> hoặc <strong>Số điện thoại</strong> để xem tiến độ và báo giá
          </p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nhập Mã đơn (LL-...) hoặc Số điện thoại..."
              className="h-11 flex-1 text-base sm:text-sm"
            />
            <Button type="submit" className="h-11 px-6 gap-2 font-semibold shrink-0" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Tra cứu
            </Button>
          </div>
          {error && <p className="text-sm text-red-600 text-center">{error}</p>}
        </form>

        {recentOrders.length > 0 && (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Đơn đã đặt trên thiết bị này
            </p>
            <div className="flex flex-wrap gap-2">
              {recentOrders.map((item) => (
                <button
                  key={item.order_code}
                  type="button"
                  onClick={() => {
                    setQuery(item.order_code);
                    performLookup(item.order_code);
                  }}
                  className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-left text-xs hover:bg-primary/10 transition"
                >
                  <span className="font-bold text-primary block">{item.order_code}</span>
                  <span className="text-slate-600">{item.customer_phone}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {ordersList.length > 0 && (
          <div className="mt-6 space-y-5">
            {ordersList.length > 1 && (
              <p className="text-sm font-semibold text-primary">
                Tìm thấy {ordersList.length} đơn hàng khớp với thông tin của bạn:
              </p>
            )}
            {ordersList.map((entry) => (
              <div key={entry.order.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      Mã đơn hàng · {new Date(entry.order.created_at).toLocaleString("vi-VN")}
                    </p>
                    <p className="text-lg font-extrabold text-primary">{entry.order.order_code}</p>
                  </div>
                  <Badge className="bg-primary text-white">
                    {STATUS_LABELS[entry.order.status] || entry.order.status}
                  </Badge>
                </div>

                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <p>
                    <strong>Khách hàng:</strong> {entry.order.customer_name}
                  </p>
                  <p>
                    <strong>SĐT:</strong> {entry.order.customer_phone}
                  </p>
                  {entry.order.address && (
                    <p className="sm:col-span-2">
                      <strong>Địa chỉ:</strong> {entry.order.address}
                    </p>
                  )}
                </div>

                {(entry.order.quoted_total || (entry.quotes && entry.quotes.length > 0)) && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 space-y-1.5">
                    <p className="text-xs font-bold uppercase text-emerald-800">Báo giá từ Lamlable</p>
                    {entry.quotes?.[0] && (Number(entry.quotes[0].discount_amount) > 0 || Number(entry.quotes[0].vat_percent) > 0) && (
                      <div className="text-xs text-emerald-800 space-y-0.5 pb-1 border-b border-emerald-200/70">
                        {Number(entry.quotes[0].subtotal) > 0 && (
                          <div className="flex justify-between">
                            <span>Tạm tính:</span>
                            <span className="font-medium whitespace-nowrap">{Number(entry.quotes[0].subtotal).toLocaleString("vi-VN")} đ</span>
                          </div>
                        )}
                        {Number(entry.quotes[0].discount_amount) > 0 && (
                          <div className="flex justify-between">
                            <span>Ưu đãi / Giảm giá:</span>
                            <span className="font-medium whitespace-nowrap">- {Number(entry.quotes[0].discount_amount).toLocaleString("vi-VN")} đ</span>
                          </div>
                        )}
                        {Number(entry.quotes[0].vat_percent) > 0 && (
                          <div className="flex justify-between">
                            <span>Thuế VAT ({entry.quotes[0].vat_percent}%):</span>
                            <span className="font-medium whitespace-nowrap">+ {Number(entry.quotes[0].vat_amount || 0).toLocaleString("vi-VN")} đ</span>
                          </div>
                        )}
                      </div>
                    )}
                    {entry.order.quoted_total && (
                      <p className="text-lg font-extrabold text-emerald-900 whitespace-nowrap">
                        {Number(entry.order.quoted_total).toLocaleString("vi-VN")} đ
                      </p>
                    )}
                    {entry.quotes?.[0]?.notes && (
                      <p className="text-xs text-emerald-800">Ghi chú: {entry.quotes[0].notes}</p>
                    )}
                  </div>
                )}

                {entry.items?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 mb-2">Sản phẩm</h3>
                    <div className="space-y-2">
                      {entry.items.map((it: any) => {
                        const orig = Number(it.original_unit_price || 0);
                        const up = Number(it.unit_price || 0);
                        const lt = Number(it.line_total || 0);
                        const pct = orig > up && up > 0 ? Math.round(((orig - up) / orig) * 100) : 0;
                        return (
                          <div key={it.id} className="rounded-lg bg-slate-50 p-3 text-xs sm:text-sm">
                            <p className="font-semibold text-slate-900">{it.product_name_snapshot}</p>
                            <p className="text-slate-600">
                              SL: {it.quantity || "-"} | Kích thước: {it.size_snapshot || "-"} | Chất liệu:{" "}
                              {it.material_snapshot || "-"}
                            </p>
                            {(up > 0 || lt > 0) && (
                              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-primary">
                                {orig > up && up > 0 && (
                                  <span className="text-slate-400 line-through font-normal whitespace-nowrap">
                                    {orig.toLocaleString("vi-VN")} đ
                                  </span>
                                )}
                                {up > 0 && (
                                  <span className={orig > up ? "text-emerald-700 font-bold whitespace-nowrap" : "whitespace-nowrap"}>
                                    Đơn giá: {up.toLocaleString("vi-VN")} đ
                                  </span>
                                )}
                                {pct > 0 && (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                    Ưu đãi -{pct}%
                                  </span>
                                )}
                                {lt > 0 && (
                                  <span className="text-slate-700 whitespace-nowrap">
                                    · Thành tiền: {lt.toLocaleString("vi-VN")} đ
                                  </span>
                                )}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {entry.files?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 mb-2">File thiết kế đã gửi</h3>
                    <div className="flex flex-wrap gap-2">
                      {entry.files.map((f: any) => (
                        <a
                          key={f.id}
                          href={f.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-primary hover:bg-slate-50"
                        >
                          <FileText className="h-3.5 w-3.5" /> {f.original_name}
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {entry.history?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 mb-2">Lịch sử xử lý</h3>
                    <div className="space-y-2 border-l-2 border-primary/20 pl-3">
                      {entry.history.map((h: any, idx: number) => (
                        <div key={idx} className="text-xs">
                          <span className="font-semibold text-primary">
                            {STATUS_LABELS[h.to_status] || h.to_status}
                          </span>{" "}
                          — {h.comment}
                          <p className="text-slate-400">{new Date(h.created_at).toLocaleString("vi-VN")}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
