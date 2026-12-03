import { useEffect, useState } from "react";
import { Download, Eye, FileText, MapPin, Plus, Printer, Search, Trash2, Edit } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, extractNumericPrice, getStoredToken, LamlableUser, parseNumericQty } from "@/lib/lamlable-api";
import { QuotationSheetModal } from "./QuotationSheetModal";
import { toast } from "sonner";

const STATUSES = ["NEW", "CONSULTING", "QUOTED", "CONFIRMED", "PRODUCING", "COMPLETED", "CANCELLED"];

const STATUS_LABEL: Record<string, string> = {
  NEW: "Mới",
  CONSULTING: "Đang tư vấn",
  QUOTED: "Đã báo giá",
  CONFIRMED: "Đã xác nhận",
  PRODUCING: "Đang sản xuất",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

export function OrdersManager({ currentUser }: { currentUser: LamlableUser }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState<any>(null);
  const [noteInput, setNoteInput] = useState("");
  const [quoteAmount, setQuoteAmount] = useState("");
  const [quoteNotes, setQuoteNotes] = useState("");
  const [quoteDiscount, setQuoteDiscount] = useState("");
  const [vatEnabled, setVatEnabled] = useState(false);
  const [vatPercent, setVatPercent] = useState("10");
  const [manualTotalOverride, setManualTotalOverride] = useState(false);
  const [newItemProductId, setNewItemProductId] = useState("");
  const [newItemName, setNewItemName] = useState("");
  const [newItemQty, setNewItemQty] = useState("");
  const [newItemOriginalUnitPrice, setNewItemOriginalUnitPrice] = useState("");
  const [newItemUnitPrice, setNewItemUnitPrice] = useState("");
  const [productList, setProductList] = useState<any[]>([]);
  const [quoteSheetOpen, setQuoteSheetOpen] = useState(false);
  const [selectedQuote, setSelectedQuote] = useState<any | null>(null);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newOrder, setNewOrder] = useState({
    source: "zalo",
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    address: "",
    requirement_note: "",
    quote_notes: "",
    items: [{ product_id: "", product_name: "", material: "", size: "", quantity: "", original_unit_price: "", unit_price: "" }],
  });

  const can = (perm: string) => currentUser.is_super_admin || currentUser.permissions.includes(perm);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter) params.set("status", statusFilter);
      const res = await apiRequest<{ orders: any[] }>(`/api/v1/admin/orders?${params.toString()}`, { auth: true });
      setOrders(res.orders || []);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const openDetail = async (id: string) => {
    try {
      const res = await apiRequest(`/api/v1/admin/orders/${id}`, { auth: true });
      setDetail(res);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadOrders();
    if (can("orders.assign") || can("employees.view")) {
      apiRequest<{ users: any[] }>("/api/v1/admin/users", { auth: true })
        .then((r) => setStaffList(r.users || []))
        .catch(() => {});
    }
    if (can("orders.update")) {
      apiRequest<{ products: any[] }>("/api/v1/admin/products", { auth: true })
        .then((r) => setProductList(r.products || []))
        .catch(() => {});
    }
  }, [statusFilter]);

  const updateStatus = async (status: string) => {
    if (!detail?.order) return;
    try {
      await apiRequest(`/api/v1/admin/orders/${detail.order.id}/status`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ status }),
      });
      toast.success(`Đã chuyển trạng thái sang ${STATUS_LABEL[status] || status}`);
      await openDetail(detail.order.id);
      loadOrders();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const assignStaff = async (staffId: string) => {
    if (!detail?.order) return;
    try {
      await apiRequest(`/api/v1/admin/orders/${detail.order.id}/assign`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ staff_id: staffId || null }),
      });
      toast.success("Đã cập nhật nhân viên phụ trách");
      await openDetail(detail.order.id);
      loadOrders();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const addNote = async () => {
    if (!noteInput.trim() || !detail?.order) return;
    try {
      await apiRequest(`/api/v1/admin/orders/${detail.order.id}/notes`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({ note: noteInput.trim() }),
      });
      setNoteInput("");
      toast.success("Đã lưu ghi chú nội bộ");
      await openDetail(detail.order.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const parseMoney = (raw: string | number | null | undefined) => {
    const num = Number(String(raw ?? "").replace(/[^\d]/g, ""));
    return Number.isFinite(num) && num > 0 ? num : 0;
  };

  const itemsSubtotal = (detail?.items || []).reduce((sum: number, it: any) => {
    if (it.line_total && Number(it.line_total) > 0) return sum + Number(it.line_total);
    const up = Number(it.unit_price || 0);
    const qty = parseNumericQty(it.quantity) || 0;
    return sum + up * qty;
  }, 0);
  const discountNum = parseMoney(quoteDiscount);
  const vatRateNum = vatEnabled ? Math.max(0, Number(String(vatPercent).replace(",", ".")) || 0) : 0;
  const afterDiscount = Math.max(0, itemsSubtotal - discountNum);
  const vatAmount = vatEnabled ? Math.round((afterDiscount * vatRateNum) / 100) : 0;
  const autoCalculatedTotal = Math.max(0, afterDiscount + vatAmount);
  const manualQuoteNum = parseMoney(quoteAmount);
  const effectiveQuoteTotal = manualTotalOverride
    ? manualQuoteNum
    : autoCalculatedTotal > 0
      ? autoCalculatedTotal
      : manualQuoteNum;

  const createQuote = async (overrideAmount?: number, openPdfAfter = false) => {
    const cleanNum = overrideAmount && overrideAmount > 0 ? overrideAmount : effectiveQuoteTotal;
    if (!cleanNum || cleanNum <= 0 || !detail?.order) {
      toast.error("Vui lòng nhập số lượng & đơn giá sản phẩm trước khi xuất báo giá");
      return;
    }
    try {
      const res = await apiRequest<{ email_sent?: boolean; email_error?: string }>(
        `/api/v1/admin/orders/${detail.order.id}/quotes`,
        {
          method: "POST",
          auth: true,
          body: JSON.stringify({
            amount: cleanNum,
            subtotal: itemsSubtotal || cleanNum,
            discount_amount: discountNum,
            vat_percent: vatRateNum,
            vat_amount: vatAmount,
            notes: quoteNotes,
          }),
        },
      );
      setQuoteAmount("");
      setQuoteNotes("");
      setQuoteDiscount("");
      setManualTotalOverride(false);
      if (res.email_sent) {
        toast.success("Đã chốt phiên bản báo giá mới & gửi Email cho khách!");
      } else if (res.email_error) {
        toast.warning(`Đã lưu phiên bản báo giá mới (Email chưa gửi được: ${res.email_error})`);
      } else {
        toast.success("Đã chốt phiên bản báo giá mới!");
      }
      await openDetail(detail.order.id);
      loadOrders();
      if (openPdfAfter) {
        setSelectedQuote(null);
        setQuoteSheetOpen(true);
      }
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const addItemToOrder = async () => {
    if ((!newItemName.trim() && !newItemProductId) || !detail?.order) {
      toast.error("Vui lòng chọn hoặc nhập tên sản phẩm cần thêm");
      return;
    }
    try {
      const origP = newItemOriginalUnitPrice ? Number(String(newItemOriginalUnitPrice).replace(/[^\d]/g, "")) : null;
      const unitP = newItemUnitPrice ? Number(String(newItemUnitPrice).replace(/[^\d]/g, "")) : null;
      const qtyN = parseNumericQty(newItemQty);
      await apiRequest(`/api/v1/admin/orders/${detail.order.id}/items`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          product_id: newItemProductId || null,
          product_name: newItemName.trim(),
          quantity: newItemQty.trim(),
          original_unit_price: origP,
          unit_price: unitP,
          line_total: unitP && qtyN ? unitP * qtyN : null,
        }),
      });
      setNewItemProductId("");
      setNewItemName("");
      setNewItemQty("");
      setNewItemOriginalUnitPrice("");
      setNewItemUnitPrice("");
      toast.success("Đã thêm sản phẩm vào đơn");
      await openDetail(detail.order.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const saveEditedItem = async () => {
    if (!editingItem || !detail?.order) return;
    try {
      const origP = editingItem.original_unit_price ? Number(String(editingItem.original_unit_price).replace(/[^\d]/g, "")) : null;
      const unitP = editingItem.unit_price ? Number(String(editingItem.unit_price).replace(/[^\d]/g, "")) : null;
      const qtyN = parseNumericQty(editingItem.quantity);
      await apiRequest(`/api/v1/admin/orders/${detail.order.id}/items/${editingItem.id}`, {
        method: "PUT",
        auth: true,
        body: JSON.stringify({
          product_name: editingItem.product_name_snapshot,
          material: editingItem.material_snapshot,
          size: editingItem.size_snapshot,
          quantity: editingItem.quantity,
          original_unit_price: origP,
          unit_price: unitP,
          line_total: unitP && qtyN ? unitP * qtyN : null,
        }),
      });
      setEditingItem(null);
      toast.success("Đã cập nhật dòng sản phẩm");
      await openDetail(detail.order.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const deleteOrderItem = async (itemId: string) => {
    if (!detail?.order || !confirm("Xóa sản phẩm này khỏi đơn?")) return;
    try {
      await apiRequest(`/api/v1/admin/orders/${detail.order.id}/items/${itemId}`, {
        method: "DELETE",
        auth: true,
      });
      toast.success("Đã xóa sản phẩm khỏi đơn");
      await openDetail(detail.order.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const submitCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrder.customer_name.trim() || !newOrder.customer_phone.trim()) {
      toast.error("Vui lòng nhập tên và SĐT khách hàng");
      return;
    }
    const itemsPayload = newOrder.items
      .filter((it) => it.product_name.trim())
      .map((it) => {
        const origP = it.original_unit_price ? Number(String(it.original_unit_price).replace(/[^\d]/g, "")) : 0;
        const up = it.unit_price ? Number(String(it.unit_price).replace(/[^\d]/g, "")) : 0;
        const qn = parseNumericQty(it.quantity) || 0;
        return {
          ...it,
          original_unit_price: origP || null,
          unit_price: up || null,
          line_total: up && qn ? up * qn : null,
        };
      });
    const autoTotal = itemsPayload.reduce((s, it) => s + (it.line_total || 0), 0);
    try {
      const res = await apiRequest<{ id: string; order_code: string }>("/api/v1/admin/orders", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          ...newOrder,
          items: itemsPayload,
          quoted_total: autoTotal > 0 ? autoTotal : null,
        }),
      });
      toast.success(`Đã tạo đơn ${res.order_code}`);
      setCreateOpen(false);
      setNewOrder({
        customer_name: "",
        customer_phone: "",
        customer_email: "",
        address: "",
        requirement_note: "",
        quote_notes: "",
        items: [{ product_id: "", product_name: "", material: "", size: "", quantity: "", unit_price: "" }],
      });
      loadOrders();
      openDetail(res.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const exportCsv = async () => {
    const token = getStoredToken();
    const res = await fetch("/api/v1/admin/orders/export", {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      toast.error("Không có quyền xuất dữ liệu");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lamlable-orders.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex flex-1 gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadOrders()}
              placeholder="Tìm mã đơn, tên, SĐT..."
              className="pl-9 bg-white"
            />
          </div>
          <Button variant="outline" onClick={loadOrders}>Tìm</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="">Tất cả trạng thái</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
          {can("orders.create") && (
            <Button onClick={() => setCreateOpen(true)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Tạo đơn &amp; Báo giá
            </Button>
          )}
          {can("orders.export") && (
            <Button variant="outline" onClick={exportCsv} className="gap-1.5">
              <Download className="h-4 w-4" /> Xuất CSV
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Đang tải danh sách đơn...</div>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có đơn hàng nào phù hợp.
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {orders.map((o) => (
              <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-primary">{o.order_code}</span>
                  <Badge variant="secondary">{STATUS_LABEL[o.status] || o.status}</Badge>
                </div>
                <p className="text-sm font-semibold">{o.customer_name} — {o.customer_phone}</p>
                {o.items_summary && <p className="text-xs text-slate-600 line-clamp-1">{o.items_summary}</p>}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
                  <span>{o.assigned_staff_name || "Chưa phân công"}</span>
                  <Button size="sm" variant="outline" onClick={() => openDetail(o.id)}>
                    Chi tiết
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Mã đơn</th>
                  <th className="px-4 py-3">Khách hàng</th>
                  <th className="px-4 py-3">Sản phẩm</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Phụ trách</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-primary">
                      {o.order_code}
                      <span className="block text-[11px] font-normal text-slate-400">
                        {o.order_type === "consultation" ? "Tư vấn" : "Đặt hàng"} · {o.source}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{o.customer_name}</p>
                      <p className="text-xs text-slate-500">{o.customer_phone}</p>
                    </td>
                    <td className="px-4 py-3 max-w-[220px] truncate text-slate-600">
                      {o.items_summary || o.requirement_note || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary">{STATUS_LABEL[o.status] || o.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {o.assigned_staff_name || "Chưa phân công"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(o.created_at).toLocaleDateString("vi-VN")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => openDetail(o.id)} className="gap-1">
                        <Eye className="h-4 w-4" /> Xem
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Order Detail Modal */}
      <Dialog open={Boolean(detail)} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {detail?.order && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between gap-2 pr-6">
                  <span>Đơn {detail.order.order_code}</span>
                  <Badge>{STATUS_LABEL[detail.order.status] || detail.order.status}</Badge>
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-5 text-sm">
                <div className="grid gap-3 sm:grid-cols-2 rounded-xl bg-slate-50 p-4 border border-slate-200">
                  <div>
                    <p><strong>Khách hàng:</strong> {detail.order.customer_name}</p>
                    <p><strong>SĐT:</strong> {detail.order.customer_phone}</p>
                    {detail.order.customer_email && <p><strong>Email:</strong> {detail.order.customer_email}</p>}
                  </div>
                  <div>
                    {detail.order.address && (
                      <p className="flex items-start gap-1">
                        <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <span>{detail.order.address}</span>
                      </p>
                    )}
                    {detail.order.latitude && detail.order.longitude && (
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${detail.order.latitude}&mlon=${detail.order.longitude}#map=16/${detail.order.latitude}/${detail.order.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        Xem tọa độ bản đồ ({detail.order.latitude}, {detail.order.longitude})
                      </a>
                    )}
                    {detail.order.requirement_note && (
                      <p className="mt-1 text-slate-700"><strong>Yêu cầu:</strong> {detail.order.requirement_note}</p>
                    )}
                  </div>
                </div>

                {/* Status & Staff Assignment */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {can("orders.update") && (
                    <div>
                      <label className="text-xs font-semibold text-slate-500">Chuyển trạng thái</label>
                      <select
                        value={detail.order.status}
                        onChange={(e) => updateStatus(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {can("orders.assign") && (
                    <div>
                      <label className="text-xs font-semibold text-slate-500">Phân công nhân viên</label>
                      <select
                        value={detail.order.assigned_staff_id || ""}
                        onChange={(e) => assignStaff(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="">-- Chưa phân công --</option>
                        {staffList.map((st) => (
                          <option key={st.id} value={st.id}>{st.full_name} ({st.username})</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Items */}
                <div className="space-y-2">
                  <h4 className="font-bold text-primary">Sản phẩm trong đơn</h4>
                  {(detail.items || []).map((it: any) => (
                    <div key={it.id} className="rounded-lg border border-slate-200 p-3 text-xs sm:text-sm space-y-2">
                      {editingItem?.id === it.id ? (
                        <div className="space-y-2">
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Input
                              value={editingItem.product_name_snapshot || ""}
                              onChange={(e) => setEditingItem({ ...editingItem, product_name_snapshot: e.target.value })}
                              placeholder="Tên sản phẩm"
                              className="h-8 text-xs"
                            />
                            <Input
                              value={editingItem.quantity || ""}
                              onChange={(e) => setEditingItem({ ...editingItem, quantity: e.target.value })}
                              placeholder="Số lượng"
                              className="h-8 text-xs"
                            />
                            <Input
                              value={editingItem.material_snapshot || ""}
                              onChange={(e) => setEditingItem({ ...editingItem, material_snapshot: e.target.value })}
                              placeholder="Chất liệu"
                              className="h-8 text-xs"
                            />
                            <Input
                              value={editingItem.size_snapshot || ""}
                              onChange={(e) => setEditingItem({ ...editingItem, size_snapshot: e.target.value })}
                              placeholder="Kích thước"
                              className="h-8 text-xs"
                            />
                            <div>
                              <Label className="text-[10px] text-slate-500">Giá gốc (tùy chọn)</Label>
                              <Input
                                type="number"
                                value={editingItem.original_unit_price ?? ""}
                                onChange={(e) => setEditingItem({ ...editingItem, original_unit_price: e.target.value })}
                                placeholder="VD: 50000"
                                className="h-8 text-xs mt-0.5"
                              />
                              {parseMoney(editingItem.original_unit_price) > 0 && (
                                <p className="text-[11px] text-slate-400 line-through mt-0.5">
                                  {parseMoney(editingItem.original_unit_price).toLocaleString("vi-VN")} đ
                                </p>
                              )}
                            </div>
                            <div>
                              <Label className="text-[10px] text-emerald-700 font-semibold">Giá ưu đãi (VNĐ)</Label>
                              <Input
                                type="number"
                                value={editingItem.unit_price ?? ""}
                                onChange={(e) => setEditingItem({ ...editingItem, unit_price: e.target.value })}
                                placeholder="VD: 45000"
                                className="h-8 text-xs mt-0.5"
                              />
                              {parseMoney(editingItem.unit_price) > 0 && (
                                <p className="text-[11px] font-semibold text-primary mt-0.5">
                                  = {parseMoney(editingItem.unit_price).toLocaleString("vi-VN")} đ
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="ghost" onClick={() => setEditingItem(null)} className="h-7 text-xs">
                              Hủy
                            </Button>
                            <Button size="sm" onClick={saveEditedItem} className="h-7 text-xs">
                              Lưu dòng
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold">{it.product_name_snapshot}</p>
                            <p className="text-slate-600">
                              SL: {it.quantity || "-"} | Kích thước: {it.size_snapshot || "-"} | Chất liệu: {it.material_snapshot || "-"}
                            </p>
                            {(it.unit_price || it.line_total) && (
                              <p className="text-xs font-semibold text-primary mt-0.5 flex flex-wrap items-center gap-1.5">
                                {Number(it.original_unit_price) > Number(it.unit_price || 0) && Number(it.unit_price) > 0 && (
                                  <span className="text-slate-400 line-through font-normal">
                                    {Number(it.original_unit_price).toLocaleString("vi-VN")} đ
                                  </span>
                                )}
                                {it.unit_price ? (
                                  <span className={Number(it.original_unit_price) > Number(it.unit_price) ? "text-emerald-700" : ""}>
                                    Đơn giá: {Number(it.unit_price).toLocaleString("vi-VN")} đ
                                  </span>
                                ) : null}
                                {Number(it.original_unit_price) > Number(it.unit_price || 0) && Number(it.unit_price) > 0 && (
                                  <span className="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-bold text-emerald-700">
                                    -{Math.round(((Number(it.original_unit_price) - Number(it.unit_price)) / Number(it.original_unit_price)) * 100)}%
                                  </span>
                                )}
                                {it.line_total ? `· Thành tiền: ${Number(it.line_total).toLocaleString("vi-VN")} đ` : ""}
                              </p>
                            )}
                          </div>
                          {can("orders.update") && (
                            <div className="flex gap-1 shrink-0">
                              <Button size="sm" variant="ghost" onClick={() => setEditingItem({ ...it })} className="h-7 w-7 p-0">
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => deleteOrderItem(it.id)} className="h-7 w-7 p-0 text-red-600">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {can("orders.update") && (
                    <div className="space-y-2 rounded-lg bg-slate-50 p-2.5 border border-slate-200">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={newItemProductId}
                          onChange={(e) => {
                            const pid = e.target.value;
                            const found = productList.find((p) => p.id === pid);
                            setNewItemProductId(pid);
                            if (found) {
                              setNewItemName(found.name);
                              const up = extractNumericPrice(found.price_display, found.base_price);
                              if (up) setNewItemUnitPrice(String(up));
                            }
                          }}
                          className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          <option value="">-- Chọn sản phẩm có sẵn (hoặc nhập tay) --</option>
                          {productList.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-5">
                          <Label className="text-[10px] text-slate-500">Tên sản phẩm</Label>
                          <Input
                            placeholder="Tên sản phẩm..."
                            value={newItemName}
                            onChange={(e) => setNewItemName(e.target.value)}
                            className="h-9 bg-white text-xs mt-0.5"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-[10px] text-slate-500">Số lượng</Label>
                          <Input
                            placeholder="VD: 1000"
                            value={newItemQty}
                            onChange={(e) => setNewItemQty(e.target.value)}
                            className="h-9 bg-white text-xs mt-0.5"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <Label className="text-[10px] text-slate-600 font-semibold">Đơn giá (VNĐ)</Label>
                          <Input
                            type="number"
                            placeholder="VD: 250000"
                            value={newItemUnitPrice}
                            onChange={(e) => setNewItemUnitPrice(e.target.value)}
                            className="h-9 bg-white text-xs mt-0.5"
                          />
                        </div>
                        <Button size="sm" onClick={addItemToOrder} className="shrink-0 gap-1 sm:col-span-2 h-9">
                          <Plus className="h-4 w-4" /> Thêm
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Files */}
                {detail.files?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-bold text-primary">File thiết kế đính kèm</h4>
                    <div className="flex flex-wrap gap-2">
                      {detail.files.map((f: any) => (
                        <a
                          key={f.id}
                          href={f.download_url || f.url}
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

                {/* Quote */}
                {can("orders.update") && (
                  <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-primary">Xuất Báo Giá PDF (từ đơn hàng)</h4>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedQuote(null);
                          setQuoteSheetOpen(true);
                        }}
                        className="gap-1.5 h-8 text-xs"
                      >
                        <Printer className="h-3.5 w-3.5" /> Xem &amp; Xuất PDF (A4)
                      </Button>
                    </div>

                    {detail.quotes?.[0] &&
                      effectiveQuoteTotal > 0 &&
                      Math.round(Number(detail.quotes[0].amount || 0)) !== Math.round(effectiveQuoteTotal) && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          Giá đơn hàng hiện tại (<strong>{effectiveQuoteTotal.toLocaleString("vi-VN")} đ</strong>) khác với bản báo giá cũ (
                          <strong>{Number(detail.quotes[0].amount).toLocaleString("vi-VN")} đ</strong>). Bấm{" "}
                          <strong>"Chốt &amp; Xuất Báo Giá PDF"</strong> để phát hành phiên bản mới nhất.
                        </div>
                      )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <Label className="text-[11px] text-slate-500">Giảm giá thêm (VNĐ - tùy chọn)</Label>
                        <Input
                          type="number"
                          placeholder="VD: 50000"
                          value={quoteDiscount}
                          onChange={(e) => setQuoteDiscount(e.target.value)}
                          className="h-9 mt-1"
                        />
                      </div>

                      <div>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={vatEnabled}
                            onChange={(e) => setVatEnabled(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Thêm thuế VAT (%)
                        </label>
                        <Input
                          type="number"
                          step="0.5"
                          min="0"
                          disabled={!vatEnabled}
                          placeholder="% VAT (VD: 8, 10)"
                          value={vatPercent}
                          onChange={(e) => setVatPercent(e.target.value)}
                          className="h-9 mt-1 disabled:opacity-50"
                        />
                      </div>
                    </div>

                    {itemsSubtotal === 0 && (
                      <div>
                        <Label className="text-[11px] text-slate-500">Tổng tiền trọn gói (khi chưa nhập đơn giá từng SP)</Label>
                        <Input
                          type="number"
                          placeholder="Nhập tổng tiền VNĐ..."
                          value={quoteAmount}
                          onChange={(e) => {
                            setManualTotalOverride(true);
                            setQuoteAmount(e.target.value);
                          }}
                          className="h-9 mt-1 font-semibold"
                        />
                      </div>
                    )}

                    {effectiveQuoteTotal > 0 && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                        <span>Tạm tính SP: <strong className="text-slate-900">{(itemsSubtotal || effectiveQuoteTotal).toLocaleString("vi-VN")} đ</strong></span>
                        {discountNum > 0 && (
                          <span>Giảm giá: <strong className="text-emerald-700">-{discountNum.toLocaleString("vi-VN")} đ</strong></span>
                        )}
                        {vatEnabled && vatAmount > 0 && (
                          <span>VAT ({vatRateNum}%): <strong className="text-slate-900">+{vatAmount.toLocaleString("vi-VN")} đ</strong></span>
                        )}
                        <span>Tổng báo giá: <strong className="text-primary">{effectiveQuoteTotal.toLocaleString("vi-VN")} đ</strong></span>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        placeholder="Ghi chú báo giá (thời hạn, giao hàng, thanh toán)..."
                        value={quoteNotes}
                        onChange={(e) => setQuoteNotes(e.target.value)}
                        className="h-9 flex-1"
                      />
                      <Button size="sm" onClick={() => createQuote(undefined, true)} className="gap-1.5 shrink-0">
                        <Printer className="h-3.5 w-3.5" /> Chốt &amp; Xuất Báo Giá PDF
                      </Button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Báo giá sẽ hiển thị trên trang Tra cứu đơn (/tra-cuu) của khách và tự động gửi email nếu đơn có email khách hàng.
                    </p>
                    {(detail.quotes || []).length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] font-semibold text-slate-600">Lịch sử phiên bản báo giá đã phát hành:</p>
                        {detail.quotes.map((qt: any, qIdx: number) => (
                          <div key={qt.id} className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="inline-block rounded bg-amber-100 text-amber-900 font-bold px-1.5 py-0.5 text-[10px] mr-1.5">
                                V{qt.version || detail.quotes.length - qIdx}
                              </span>
                              <span className="font-bold text-emerald-900">
                                {Number(qt.amount).toLocaleString("vi-VN")} đ
                                {Number(qt.vat_percent) > 0 ? ` (gồm VAT ${qt.vat_percent}%)` : ""}
                                {Number(qt.discount_amount) > 0 ? ` · Đã giảm ${Number(qt.discount_amount).toLocaleString("vi-VN")} đ` : ""}
                                {qt.notes ? ` — ${qt.notes}` : ""}
                              </span>
                              <span className="block text-[10px] text-emerald-700 mt-0.5">
                                {qt.created_by_name} · {new Date(qt.created_at).toLocaleString("vi-VN")}
                              </span>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] bg-white gap-1"
                              onClick={() => {
                                setSelectedQuote(qt);
                                setQuoteSheetOpen(true);
                              }}
                            >
                              <Eye className="h-3 w-3" /> Xem / In PDF
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Internal Notes */}
                <div className="space-y-2">
                  <h4 className="font-bold text-primary">Ghi chú nội bộ</h4>
                  {can("orders.update") && (
                    <div className="flex gap-2">
                      <Textarea
                        rows={2}
                        placeholder="Nhập ghi chú xử lý cho nhân viên khác..."
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        className="text-xs"
                      />
                      <Button size="sm" onClick={addNote} className="shrink-0">Lưu</Button>
                    </div>
                  )}
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {(detail.notes || []).map((n: any) => (
                      <div key={n.id} className="rounded-lg bg-amber-50/70 border border-amber-200 p-2.5 text-xs">
                        <span className="font-semibold">{n.author_name}:</span> {n.note}
                        <span className="block text-[10px] text-slate-400">
                          {new Date(n.created_at).toLocaleString("vi-VN")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* History */}
                <div className="space-y-2">
                  <h4 className="font-bold text-primary">Lịch sử xử lý</h4>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto border-l-2 border-slate-200 pl-3">
                    {(detail.history || []).map((h: any) => (
                      <div key={h.id} className="text-xs">
                        <span className="font-semibold">{h.actor_name}</span> →{" "}
                        <Badge variant="outline" className="text-[10px]">{h.to_status}</Badge>{" "}
                        {h.comment}
                        <span className="block text-[10px] text-slate-400">
                          {new Date(h.created_at).toLocaleString("vi-VN")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Printable Professional Quotation Sheet */}
      {detail?.order && (
        <QuotationSheetModal
          open={quoteSheetOpen}
          onOpenChange={(v) => {
            setQuoteSheetOpen(v);
            if (!v) setSelectedQuote(null);
          }}
          order={detail.order}
          items={detail.items || []}
          quotes={detail.quotes || []}
          selectedQuote={selectedQuote}
          previewBreakdown={
            selectedQuote
              ? null
              : effectiveQuoteTotal > 0 || itemsSubtotal > 0 || vatEnabled || discountNum > 0
                ? {
                    subtotal: itemsSubtotal || effectiveQuoteTotal,
                    discount: discountNum,
                    vatPercent: vatRateNum,
                    vatAmount,
                    total: effectiveQuoteTotal,
                    notes: quoteNotes || undefined,
                  }
                : null
          }
          onSendEmail={() => {
            const amt = effectiveQuoteTotal || detail.order.quoted_total || detail.quotes?.[0]?.amount;
            if (!amt) {
              toast.error("Vui lòng nhập tổng tiền báo giá trước khi gửi email");
              return;
            }
            createQuote(Number(amt));
          }}
        />
      )}

      {/* Admin Create Order & Quote Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <form onSubmit={submitCreateOrder} className="space-y-4 text-sm">
            <DialogHeader>
              <DialogTitle>Tạo đơn hàng &amp; Báo giá cho khách</DialogTitle>
            </DialogHeader>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Nguồn đơn hàng</Label>
                <select
                  value={newOrder.source}
                  onChange={(e) => setNewOrder({ ...newOrder, source: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="zalo">Khách đặt qua Zalo</option>
                  <option value="phone">Khách gọi điện thoại</option>
                  <option value="direct">Khách đến trực tiếp</option>
                  <option value="website">Đặt trên Website</option>
                  <option value="admin">Nhân viên tạo từ tư vấn</option>
                </select>
              </div>
              <div>
                <Label>Họ tên khách hàng *</Label>
                <Input
                  required
                  value={newOrder.customer_name}
                  onChange={(e) => setNewOrder({ ...newOrder, customer_name: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Số điện thoại *</Label>
                <Input
                  required
                  type="tel"
                  value={newOrder.customer_phone}
                  onChange={(e) => setNewOrder({ ...newOrder, customer_phone: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Email khách (để gửi báo giá)</Label>
                <Input
                  type="email"
                  value={newOrder.customer_email}
                  onChange={(e) => setNewOrder({ ...newOrder, customer_email: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Địa chỉ giao hàng</Label>
                <Input
                  value={newOrder.address}
                  onChange={(e) => setNewOrder({ ...newOrder, address: e.target.value })}
                  className="mt-1"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="font-bold text-primary">Danh sách sản phẩm</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setNewOrder({
                      ...newOrder,
                      items: [
                        ...newOrder.items,
                        { product_id: "", product_name: "", material: "", size: "", quantity: "", original_unit_price: "", unit_price: "" },
                      ],
                    })
                  }
                >
                  + Thêm dòng
                </Button>
              </div>
              {newOrder.items.map((it, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <select
                    value={it.product_id}
                    onChange={(e) => {
                      const found = productList.find((p) => p.id === e.target.value);
                      const up = found ? extractNumericPrice(found.price_display, found.base_price) : null;
                      setNewOrder({
                        ...newOrder,
                        items: newOrder.items.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                product_id: e.target.value,
                                product_name: found ? found.name : row.product_name,
                                material: found?.material || row.material,
                                size: found?.dimensions || row.size,
                                unit_price: up ? String(up) : row.unit_price,
                              }
                            : row,
                        ),
                      });
                    }}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">-- Chọn sản phẩm hoặc nhập tay --</option>
                    {productList.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      placeholder="Chất liệu (VD: Decal nhựa PVC)"
                      value={it.material}
                      onChange={(e) =>
                        setNewOrder({
                          ...newOrder,
                          items: newOrder.items.map((r, i) => (i === idx ? { ...r, material: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                    <Input
                      placeholder="Kích thước / Quy cách (VD: 5x3cm)"
                      value={it.size}
                      onChange={(e) =>
                        setNewOrder({
                          ...newOrder,
                          items: newOrder.items.map((r, i) => (i === idx ? { ...r, size: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      placeholder="Tên sản phẩm *"
                      value={it.product_name}
                      onChange={(e) =>
                        setNewOrder({
                          ...newOrder,
                          items: newOrder.items.map((r, i) => (i === idx ? { ...r, product_name: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                    <Input
                      placeholder="Số lượng (VD: 1000)"
                      value={it.quantity}
                      onChange={(e) =>
                        setNewOrder({
                          ...newOrder,
                          items: newOrder.items.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                    <div>
                      <Input
                        type="number"
                        placeholder="Đơn giá (VNĐ)"
                        value={it.unit_price}
                        onChange={(e) =>
                          setNewOrder({
                            ...newOrder,
                            items: newOrder.items.map((r, i) => (i === idx ? { ...r, unit_price: e.target.value } : r)),
                          })
                        }
                        className="h-9 bg-white text-xs"
                      />
                      {parseMoney(it.unit_price) > 0 && parseNumericQty(it.quantity) ? (
                        <p className="text-[11px] font-semibold text-primary mt-0.5 whitespace-nowrap">
                          Thành tiền: {(parseMoney(it.unit_price) * (parseNumericQty(it.quantity) || 0)).toLocaleString("vi-VN")} đ
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <Label>Ghi chú báo giá / Yêu cầu</Label>
              <Textarea
                rows={2}
                value={newOrder.quote_notes}
                onChange={(e) => setNewOrder({ ...newOrder, quote_notes: e.target.value })}
                className="mt-1"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Hủy</Button>
              <Button type="submit">Tạo đơn &amp; Xem báo giá</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
