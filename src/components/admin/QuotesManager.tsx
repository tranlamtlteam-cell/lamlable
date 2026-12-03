import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  FileText,
  History,
  Mail,
  Plus,
  Printer,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, extractNumericPrice, LamlableUser } from "@/lib/lamlable-api";
import { formatVnd, numberToVietnameseWords } from "@/lib/vn-money";
import { CommercialDocData, CommercialDocPrintModal } from "./CommercialDocPrintModal";
import { toast } from "sonner";

const QUOTE_STATUSES = ["DRAFT", "ISSUED", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CONVERTED", "CANCELLED"];

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Bản nháp",
  ISSUED: "Đã phát hành",
  SENT: "Đã gửi khách",
  ACCEPTED: "Khách đã chốt",
  REJECTED: "Khách từ chối",
  EXPIRED: "Hết hạn",
  CONVERTED: "Đã thành đơn hàng",
  CANCELLED: "Đã hủy",
};

interface QuoteLineForm {
  product_id: string;
  product_name: string;
  material: string;
  dimensions: string;
  unit: string;
  custom_specs: string;
  quantity_value: string;
  original_unit_price_vnd: string;
  unit_price_vnd: string;
}

const emptyLine = (): QuoteLineForm => ({
  product_id: "",
  product_name: "",
  material: "",
  dimensions: "",
  unit: "cái",
  custom_specs: "",
  quantity_value: "1",
  original_unit_price_vnd: "",
  unit_price_vnd: "",
});

export function QuotesManager({ currentUser }: { currentUser: LamlableUser }) {
  const [quotes, setQuotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [staffFilter, setStaffFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [staffList, setStaffList] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);

  const [detail, setDetail] = useState<any>(null);
  const [printDoc, setPrintDoc] = useState<CommercialDocData | null>(null);

  // Create / Edit modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersionNote, setEditingVersionNote] = useState("");
  const [form, setForm] = useState({
    order_id: "",
    customer_id: "",
    customer_name: "",
    customer_company: "",
    customer_contact: "",
    customer_phone: "",
    customer_email: "",
    customer_address: "",
    customer_tax_code: "",
    discount_vnd: "",
    shipping_fee_vnd: "",
    vat_enabled: false,
    vat_percent: "10",
    deposit_vnd: "",
    valid_until: "",
    production_time: "3 - 5 ngày làm việc sau khi duyệt file",
    payment_terms: "Đặt cọc 50% khi xác nhận đơn, thanh toán 50% khi nhận hàng",
    delivery_terms: "Giao hàng tận nơi toàn quốc",
    notes: "",
    other_terms: "",
    items: [emptyLine()],
  });

  // Payment Request / Receipt modal
  const [payOpen, setPayOpen] = useState(false);
  const [payType, setPayType] = useState<"PAYMENT_REQUEST" | "PAYMENT_RECEIPT">("PAYMENT_REQUEST");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Chuyển khoản");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const can = (perm: string) => currentUser.is_super_admin || currentUser.permissions.includes(perm);

  const loadQuotes = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (staffFilter) params.set("assigned_staff_id", staffFilter);
      if (dateFrom) params.set("date_from", dateFrom);
      const res = await apiRequest<{ quotations: any[] }>(`/api/v1/admin/quotations?${params.toString()}`, {
        auth: true,
      });
      setQuotes(res.quotations || []);
    } catch (err: any) {
      toast.error(err.message || "Không tải được danh sách báo giá");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuotes();
    if (can("orders.assign") || can("employees.view")) {
      apiRequest<{ users: any[] }>("/api/v1/admin/users", { auth: true })
        .then((r) => setStaffList(r.users || []))
        .catch(() => {});
    }
    apiRequest<{ products: any[] }>("/api/v1/admin/products", { auth: true })
      .then((r) => setProducts(r.products || []))
      .catch(() => {});
    apiRequest<{ customers: any[] }>("/api/v1/admin/customers", { auth: true })
      .then((r) => setCustomers(r.customers || []))
      .catch(() => {});
    apiRequest<{ orders: any[] }>("/api/v1/admin/orders", { auth: true })
      .then((r) => setOrders(r.orders || []))
      .catch(() => {});
  }, [statusFilter, staffFilter, dateFrom]);

  const openDetail = async (id: string) => {
    try {
      const res = await apiRequest<any>(`/api/v1/admin/quotations/${id}`, { auth: true });
      setDetail(res);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openNewEditor = () => {
    setEditingId(null);
    setEditingVersionNote("");
    const nextWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
    setForm({
      order_id: "",
      customer_id: "",
      customer_name: "",
      customer_company: "",
      customer_contact: "",
      customer_phone: "",
      customer_email: "",
      customer_address: "",
      customer_tax_code: "",
      discount_vnd: "",
      shipping_fee_vnd: "",
      vat_enabled: false,
      vat_percent: "10",
      deposit_vnd: "",
      valid_until: nextWeek,
      production_time: "3 - 5 ngày làm việc sau khi duyệt file",
      payment_terms: "Đặt cọc 50% khi xác nhận đơn, thanh toán 50% khi nhận hàng",
      delivery_terms: "Giao hàng tận nơi toàn quốc",
      notes: "",
      other_terms: "",
      items: [emptyLine()],
    });
    setEditorOpen(true);
  };

  const openEditFromDetail = () => {
    if (!detail?.quotation) return;
    const qt = detail.quotation;
    setEditingId(qt.id);
    setEditingVersionNote(
      qt.status === "DRAFT"
        ? "Đang sửa bản nháp hiện tại"
        : `Báo giá ${qt.quote_code} đã phát hành — lưu sẽ tạo phiên bản V${Number(qt.version || 1) + 1} để giữ nguyên bản cũ`,
    );
    setForm({
      order_id: qt.order_id || "",
      customer_id: qt.customer_id || "",
      customer_name: qt.customer_name || "",
      customer_company: qt.customer_company || "",
      customer_contact: qt.customer_contact || "",
      customer_phone: qt.customer_phone || "",
      customer_email: qt.customer_email || "",
      customer_address: qt.customer_address || "",
      customer_tax_code: qt.customer_tax_code || "",
      discount_vnd: qt.discount_vnd ? String(qt.discount_vnd) : "",
      shipping_fee_vnd: qt.shipping_fee_vnd ? String(qt.shipping_fee_vnd) : "",
      vat_enabled: Number(qt.vat_percent_bps || 0) > 0,
      vat_percent: qt.vat_percent_bps ? String(Number(qt.vat_percent_bps) / 100) : "10",
      deposit_vnd: qt.deposit_vnd ? String(qt.deposit_vnd) : "",
      valid_until: qt.valid_until || "",
      production_time: qt.production_time || "",
      payment_terms: qt.payment_terms || "",
      delivery_terms: qt.delivery_terms || "",
      notes: qt.notes || "",
      other_terms: qt.other_terms || "",
      items:
        (detail.items || []).length > 0
          ? detail.items.map((it: any) => ({
              product_id: it.product_id || "",
              product_name: it.product_name || "",
              material: it.material || "",
              dimensions: it.dimensions || "",
              unit: it.unit || "cái",
              custom_specs: it.custom_specs || "",
              quantity_value: String(it.quantity_value || 1),
              original_unit_price_vnd: it.original_unit_price_vnd ? String(it.original_unit_price_vnd) : "",
              unit_price_vnd: it.unit_price_vnd ? String(it.unit_price_vnd) : "",
            }))
          : [emptyLine()],
    });
    setEditorOpen(true);
  };

  const loadFromOrder = async (orderId: string) => {
    if (!orderId) return;
    try {
      const res = await apiRequest<{ order: any; items: any[] }>(`/api/v1/admin/orders/${orderId}`, { auth: true });
      const o = res.order;
      setForm((prev) => ({
        ...prev,
        order_id: o.id,
        customer_id: o.customer_id || "",
        customer_name: o.customer_name || "",
        customer_phone: o.customer_phone || "",
        customer_email: o.customer_email || "",
        customer_address: o.address || "",
        notes: o.requirement_note || prev.notes,
        items:
          (res.items || []).length > 0
            ? res.items.map((it) => ({
                product_id: it.product_id || "",
                product_name: it.product_name_snapshot || "",
                material: it.material_snapshot || "",
                dimensions: it.size_snapshot || "",
                unit: "cái",
                custom_specs: it.custom_specs || "",
                quantity_value: String(Math.max(1, Math.round(parseFloat(String(it.quantity || "1").replace(/[^\d.]/g, "")) || 1))),
                original_unit_price_vnd: it.original_unit_price ? String(it.original_unit_price) : "",
                unit_price_vnd: it.unit_price ? String(it.unit_price) : "",
              }))
            : prev.items,
      }));
      toast.success(`Đã nạp dữ liệu từ đơn ${o.order_code}`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const parseNum = (v: string) => Math.max(0, Math.round(Number(String(v || "").replace(/[^\d]/g, "")) || 0));
  const previewSubtotal = form.items.reduce((sum, it) => {
    if (!it.product_name.trim()) return sum;
    const qty = Math.max(1, parseNum(it.quantity_value));
    const up = parseNum(it.unit_price_vnd);
    return sum + qty * up;
  }, 0);
  const previewDiscount = Math.min(previewSubtotal, parseNum(form.discount_vnd));
  const previewShipping = parseNum(form.shipping_fee_vnd);
  const previewVatPct = form.vat_enabled ? Math.max(0, Number(String(form.vat_percent).replace(",", ".")) || 0) : 0;
  const previewVat = Math.round(((Math.max(0, previewSubtotal - previewDiscount)) * previewVatPct) / 100);
  const previewTotal = Math.max(0, previewSubtotal - previewDiscount + previewShipping + previewVat);

  const saveQuote = async (targetStatus: "DRAFT" | "ISSUED") => {
    if (!form.customer_name.trim() || !form.customer_phone.trim()) {
      toast.error("Vui lòng nhập Tên khách hàng và Số điện thoại");
      return;
    }
    const cleanItems = form.items.filter((it) => it.product_name.trim());
    if (cleanItems.length === 0) {
      toast.error("Vui lòng nhập ít nhất 1 sản phẩm");
      return;
    }
    const payload = {
      order_id: form.order_id || null,
      customer_id: form.customer_id || null,
      customer_name: form.customer_name.trim(),
      customer_company: form.customer_company.trim() || null,
      customer_contact: form.customer_contact.trim() || null,
      customer_phone: form.customer_phone.trim(),
      customer_email: form.customer_email.trim() || null,
      customer_address: form.customer_address.trim() || null,
      customer_tax_code: form.customer_tax_code.trim() || null,
      status: targetStatus,
      discount_vnd: parseNum(form.discount_vnd),
      shipping_fee_vnd: parseNum(form.shipping_fee_vnd),
      vat_percent: previewVatPct,
      deposit_vnd: parseNum(form.deposit_vnd),
      valid_until: form.valid_until || null,
      production_time: form.production_time || null,
      payment_terms: form.payment_terms || null,
      delivery_terms: form.delivery_terms || null,
      notes: form.notes || null,
      other_terms: form.other_terms || null,
      items: cleanItems.map((it) => ({
        product_id: it.product_id || null,
        product_name: it.product_name.trim(),
        material: it.material.trim() || null,
        dimensions: it.dimensions.trim() || null,
        unit: it.unit.trim() || "cái",
        custom_specs: it.custom_specs.trim() || null,
        quantity_value: Math.max(1, parseNum(it.quantity_value)),
        original_unit_price_vnd: parseNum(it.original_unit_price_vnd),
        unit_price_vnd: parseNum(it.unit_price_vnd),
      })),
    };

    try {
      const res = editingId
        ? await apiRequest<any>(`/api/v1/admin/quotations/${editingId}`, {
            method: "PUT",
            auth: true,
            body: JSON.stringify(payload),
          })
        : await apiRequest<any>("/api/v1/admin/quotations", {
            method: "POST",
            auth: true,
            body: JSON.stringify(payload),
          });
      toast.success(
        targetStatus === "DRAFT"
          ? `Đã lưu nháp ${res.quotation.quote_code}`
          : `Đã phát hành ${res.quotation.quote_code}`,
      );
      setEditorOpen(false);
      setDetail(res);
      loadQuotes();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openDocumentPrint = (
    docType: "QUOTE" | "ORDER_CONFIRMATION" | "PAYMENT_REQUEST" | "PAYMENT_RECEIPT",
    paymentRow?: any,
  ) => {
    if (!detail?.quotation) return;
    const qRow = detail.quotation;
    setPrintDoc({
      docType,
      docCode: paymentRow?.doc_code || qRow.quote_code,
      version: qRow.version,
      status: qRow.status,
      issuedAt: paymentRow?.created_at || qRow.created_at,
      validUntil: qRow.valid_until,
      customerName: qRow.customer_name,
      customerCompany: qRow.customer_company,
      customerContact: qRow.customer_contact,
      customerPhone: qRow.customer_phone,
      customerEmail: qRow.customer_email,
      customerAddress: qRow.customer_address,
      customerTaxCode: qRow.customer_tax_code,
      items: detail.items || [],
      subtotalVnd: Number(qRow.subtotal_vnd || 0),
      discountVnd: Number(qRow.discount_vnd || 0),
      shippingFeeVnd: Number(qRow.shipping_fee_vnd || 0),
      vatPercentBps: Number(qRow.vat_percent_bps || 0),
      vatVnd: Number(qRow.vat_vnd || 0),
      totalVnd: Number(qRow.total_vnd || 0),
      depositVnd: Number(qRow.deposit_vnd || 0),
      paidVnd: Number(qRow.paid_vnd || 0),
      paymentAmountVnd: paymentRow ? Number(paymentRow.amount_vnd) : undefined,
      paymentMethod: paymentRow?.payment_method,
      paymentReference: paymentRow?.reference_no,
      productionTime: qRow.production_time,
      paymentTerms: qRow.payment_terms,
      deliveryTerms: qRow.delivery_terms,
      notes: paymentRow?.notes || qRow.notes,
      otherTerms: qRow.other_terms,
      staffName: qRow.assigned_staff_name || qRow.created_by_name,
    });
  };

  const updateQuoteStatus = async (status: string) => {
    if (!detail?.quotation) return;
    try {
      const res = await apiRequest<any>(`/api/v1/admin/quotations/${detail.quotation.id}/status`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ status }),
      });
      setDetail(res);
      toast.success(`Đã chuyển trạng thái sang ${STATUS_LABEL[status] || status}`);
      loadQuotes();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const convertToOrder = async () => {
    if (!detail?.quotation) return;
    try {
      const res = await apiRequest<any>(`/api/v1/admin/quotations/${detail.quotation.id}/convert-to-order`, {
        method: "POST",
        auth: true,
      });
      setDetail(res);
      toast.success(
        res.already_converted
          ? "Báo giá này đã được chuyển thành đơn hàng trước đó"
          : `Đã chuyển thành đơn hàng ${res.order_code || ""}`,
      );
      loadQuotes();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const duplicateQuote = async (id: string) => {
    try {
      const res = await apiRequest<any>(`/api/v1/admin/quotations/${id}/duplicate`, {
        method: "POST",
        auth: true,
      });
      toast.success(`Đã sao chép sang bản nháp ${res.quotation.quote_code}`);
      setDetail(res);
      loadQuotes();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.quotation) return;
    const amt = parseNum(payAmount);
    if (!amt || amt <= 0) {
      toast.error("Vui lòng nhập số tiền hợp lệ");
      return;
    }
    try {
      const res = await apiRequest<any>(`/api/v1/admin/quotations/${detail.quotation.id}/payments`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          doc_type: payType,
          amount_vnd: amt,
          payment_method: payMethod,
          reference_no: payRef.trim() || null,
          notes: payNotes.trim() || null,
        }),
      });
      setDetail(res);
      setPayOpen(false);
      setPayAmount("");
      setPayRef("");
      setPayNotes("");
      toast.success(payType === "PAYMENT_RECEIPT" ? "Đã lập Phiếu thu thực tế" : "Đã tạo Đề nghị thanh toán");
      loadQuotes();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-primary">Quản lý Báo giá &amp; Thu tiền</h3>
            <p className="text-xs text-slate-500">
              Lập báo giá thương mại A4, theo dõi phiên bản, chuyển đơn hàng, đề nghị thanh toán &amp; phiếu thu.
            </p>
          </div>
          {can("orders.update") && (
            <Button size="sm" onClick={openNewEditor} className="gap-1.5">
              <Plus className="h-4 w-4" /> Tạo báo giá mới
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="relative sm:col-span-5">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadQuotes()}
              placeholder="Tìm mã BG, tên khách, công ty, SĐT..."
              className="pl-8 h-9 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs sm:col-span-2"
          >
            <option value="">Tất cả trạng thái</option>
            {QUOTE_STATUSES.map((st) => (
              <option key={st} value={st}>{STATUS_LABEL[st]}</option>
            ))}
          </select>
          <select
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs sm:col-span-2"
          >
            <option value="">Tất cả nhân viên</option>
            {staffList.map((s) => (
              <option key={s.id} value={s.id}>{s.full_name}</option>
            ))}
          </select>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 text-xs sm:col-span-2"
            title="Từ ngày"
          />
          <Button size="sm" variant="outline" onClick={loadQuotes} className="h-9 sm:col-span-1">
            Lọc
          </Button>
        </div>
      </div>

      {/* Responsive List */}
      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-white border border-slate-200" />
      ) : quotes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có báo giá nào. Bấm <strong>Tạo báo giá mới</strong> để bắt đầu.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="grid gap-3 md:hidden">
            {quotes.map((qt) => {
              const remaining = Math.max(0, Number(qt.total_vnd) - Number(qt.paid_vnd || 0));
              return (
                <div
                  key={qt.id}
                  onClick={() => openDetail(qt.id)}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 shadow-sm active:bg-slate-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-primary">
                      {qt.quote_code} {qt.version > 1 ? `(V${qt.version})` : ""}
                    </span>
                    <Badge variant="outline" className="text-[11px]">
                      {STATUS_LABEL[qt.status] || qt.status}
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {qt.customer_company || qt.customer_name} · {qt.customer_phone}
                  </p>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                    <span className="font-bold text-primary">{formatVnd(qt.total_vnd)}</span>
                    <span className="text-slate-500">
                      Đã thu: {formatVnd(qt.paid_vnd || 0)} · Còn: {formatVnd(remaining)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="p-3">Mã BG</th>
                  <th className="p-3">Khách hàng</th>
                  <th className="p-3">Trạng thái</th>
                  <th className="p-3 text-right">Tổng tiền</th>
                  <th className="p-3 text-right">Đã thu / Còn</th>
                  <th className="p-3">Phụ trách</th>
                  <th className="p-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quotes.map((qt) => {
                  const remaining = Math.max(0, Number(qt.total_vnd) - Number(qt.paid_vnd || 0));
                  return (
                    <tr key={qt.id} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-primary whitespace-nowrap">
                        {qt.quote_code}
                        {qt.version > 1 && <Badge variant="secondary" className="ml-1.5 text-[10px]">V{qt.version}</Badge>}
                      </td>
                      <td className="p-3">
                        <p className="font-semibold text-slate-900">{qt.customer_company || qt.customer_name}</p>
                        <p className="text-xs text-slate-500">{qt.customer_phone}</p>
                      </td>
                      <td className="p-3">
                        <Badge variant="outline" className="text-xs">{STATUS_LABEL[qt.status] || qt.status}</Badge>
                      </td>
                      <td className="p-3 text-right font-bold text-primary whitespace-nowrap">
                        {formatVnd(qt.total_vnd)}
                      </td>
                      <td className="p-3 text-right text-xs whitespace-nowrap">
                        <span className="text-emerald-700 font-semibold">{formatVnd(qt.paid_vnd || 0)}</span>
                        <span className="block text-slate-400">Còn: {formatVnd(remaining)}</span>
                      </td>
                      <td className="p-3 text-xs text-slate-600">{qt.assigned_staff_name || qt.created_by_name}</td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <Button size="sm" variant="outline" onClick={() => openDetail(qt.id)}>
                          Chi tiết
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Detail Modal */}
      <Dialog open={Boolean(detail?.quotation)} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          {detail?.quotation && (() => {
            const qt = detail.quotation;
            const remaining = Math.max(0, Number(qt.total_vnd) - Number(qt.paid_vnd || 0));
            return (
              <div className="space-y-4 text-sm">
                <DialogHeader>
                  <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6">
                    <span>
                      Báo giá {qt.quote_code} (V{qt.version}) — {STATUS_LABEL[qt.status] || qt.status}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => openDocumentPrint("QUOTE")} className="gap-1 text-xs h-8">
                        <Printer className="h-3.5 w-3.5" /> PDF Báo giá
                      </Button>
                      {(qt.status === "ACCEPTED" || qt.status === "CONVERTED" || qt.converted_order_id) && (
                        <Button size="sm" variant="outline" onClick={() => openDocumentPrint("ORDER_CONFIRMATION")} className="gap-1 text-xs h-8">
                          <CheckCircle2 className="h-3.5 w-3.5" /> PDF Xác nhận ĐH
                        </Button>
                      )}
                      {can("orders.update") && (
                        <Button size="sm" variant="outline" onClick={openEditFromDetail} className="text-xs h-8">
                          {qt.status === "DRAFT" ? "Sửa nháp" : "Sửa (Tạo phiên bản mới)"}
                        </Button>
                      )}
                      {can("orders.update") && (
                        <Button size="sm" variant="outline" onClick={() => duplicateQuote(qt.id)} className="gap-1 text-xs h-8">
                          <Copy className="h-3.5 w-3.5" /> Sao chép
                        </Button>
                      )}
                    </div>
                  </DialogTitle>
                </DialogHeader>

                {/* Status & Actions Bar */}
                {can("orders.update") && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <select
                      value={qt.status}
                      onChange={(e) => updateQuoteStatus(e.target.value)}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                    >
                      {QUOTE_STATUSES.map((st) => (
                        <option key={st} value={st}>{STATUS_LABEL[st]}</option>
                      ))}
                    </select>
                    {qt.customer_email && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1"
                        onClick={async () => {
                          try {
                            const res = await apiRequest<any>(`/api/v1/admin/quotations/${qt.id}/send-email`, {
                              method: "POST",
                              auth: true,
                            });
                            setDetail(res);
                            if (res.email_sent) toast.success("Đã gửi báo giá qua Email");
                            else toast.warning(res.email_error || "Chưa gửi được email");
                            loadQuotes();
                          } catch (err: any) {
                            toast.error(err.message);
                          }
                        }}
                      >
                        <Mail className="h-3.5 w-3.5" /> Gửi Email
                      </Button>
                    )}
                    {!qt.converted_order_id && (
                      <Button size="sm" onClick={convertToOrder} className="h-8 text-xs gap-1">
                        <ShoppingBag className="h-3.5 w-3.5" /> Chuyển thành đơn hàng
                      </Button>
                    )}
                    {qt.converted_order_id && (
                      <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                        Đã liên kết đơn hàng
                      </Badge>
                    )}
                  </div>
                )}

                {/* Customer + Financial Summary */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-3 space-y-1 text-xs">
                    <p className="font-bold text-primary uppercase">Khách hàng</p>
                    <p><strong>Tên:</strong> {qt.customer_company || qt.customer_name}</p>
                    <p><strong>SĐT:</strong> {qt.customer_phone}</p>
                    {qt.customer_email && <p><strong>Email:</strong> {qt.customer_email}</p>}
                    {qt.customer_tax_code && <p><strong>MST:</strong> {qt.customer_tax_code}</p>}
                    {qt.customer_address && <p><strong>Địa chỉ:</strong> {qt.customer_address}</p>}
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3 space-y-1 text-xs">
                    <p className="font-bold text-primary uppercase">Tổng hợp thanh toán</p>
                    <div className="flex justify-between"><span>Tổng tiền hàng:</span><span>{formatVnd(qt.subtotal_vnd)}</span></div>
                    {qt.discount_vnd > 0 && <div className="flex justify-between text-emerald-700"><span>Chiết khấu:</span><span>-{formatVnd(qt.discount_vnd)}</span></div>}
                    {qt.shipping_fee_vnd > 0 && <div className="flex justify-between"><span>Phí vận chuyển:</span><span>+{formatVnd(qt.shipping_fee_vnd)}</span></div>}
                    {qt.vat_percent_bps > 0 && <div className="flex justify-between"><span>VAT ({qt.vat_percent_bps / 100}%):</span><span>+{formatVnd(qt.vat_vnd)}</span></div>}
                    <div className="flex justify-between font-bold text-sm text-primary border-t pt-1">
                      <span>Tổng thanh toán:</span><span>{formatVnd(qt.total_vnd)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Đã thực thu (Phiếu thu):</span><span>{formatVnd(qt.paid_vnd || 0)}</span>
                    </div>
                    <div className="flex justify-between text-amber-700 font-bold">
                      <span>Còn phải thu:</span><span>{formatVnd(remaining)}</span>
                    </div>
                  </div>
                </div>

                {/* Payments & Receipts */}
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-primary flex items-center gap-1.5 text-sm">
                      <Receipt className="h-4 w-4" /> Đề nghị thanh toán &amp; Phiếu thu
                    </h4>
                    {can("orders.update") && (
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => {
                            setPayType("PAYMENT_REQUEST");
                            setPayAmount(String(qt.deposit_vnd || remaining || qt.total_vnd));
                            setPayOpen(true);
                          }}
                        >
                          + Đề nghị thanh toán
                        </Button>
                        {remaining > 0 && (
                          <Button
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => {
                              setPayType("PAYMENT_RECEIPT");
                              setPayAmount(String(remaining));
                              setPayOpen(true);
                            }}
                          >
                            + Lập Phiếu thu
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  {(detail.payments || []).length === 0 ? (
                    <p className="text-xs text-slate-400">Chưa có đề nghị thanh toán hoặc phiếu thu nào.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.payments.map((p: any) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-bold text-primary">{p.doc_code}</span>{" "}
                            <Badge variant={p.doc_type === "PAYMENT_RECEIPT" ? "default" : "outline"} className="text-[10px]">
                              {p.doc_type === "PAYMENT_RECEIPT" ? "PHIẾU THU" : "ĐỀ NGHỊ TT"}
                            </Badge>{" "}
                            <span className="font-bold">{formatVnd(p.amount_vnd)}</span> · {p.payment_method}
                            {p.notes ? ` — ${p.notes}` : ""}
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1"
                            onClick={() => openDocumentPrint(p.doc_type, p)}
                          >
                            <Printer className="h-3 w-3" /> In chứng từ
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Versions & History */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                    <p className="font-bold text-primary text-xs flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" /> Các phiên bản ({(detail.versions || []).length})
                    </p>
                    <div className="space-y-1 max-h-36 overflow-y-auto text-xs">
                      {(detail.versions || []).map((v: any) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => openDetail(v.id)}
                          className={`w-full text-left rounded-lg px-2.5 py-1.5 flex justify-between border ${
                            v.id === qt.id ? "border-primary bg-primary/5 font-semibold" : "border-slate-100 hover:bg-slate-50"
                          }`}
                        >
                          <span>V{v.version} · {v.quote_code}</span>
                          <span>{formatVnd(v.total_vnd)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                    <p className="font-bold text-primary text-xs flex items-center gap-1">
                      <History className="h-3.5 w-3.5" /> Lịch sử thay đổi
                    </p>
                    <div className="space-y-1 max-h-36 overflow-y-auto text-xs">
                      {(detail.history || []).map((h: any) => (
                        <div key={h.id} className="border-l-2 border-slate-200 pl-2">
                          <span className="font-semibold">{h.actor_name}:</span> {h.summary}
                          <span className="block text-[10px] text-slate-400">
                            {new Date(h.created_at).toLocaleString("vi-VN")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Create / Edit Quotation Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Cập nhật Báo giá" : "Tạo Báo giá thương mại mới"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            {editingVersionNote && (
              <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                {editingVersionNote}
              </p>
            )}

            {!editingId && (
              <div className="grid gap-3 sm:grid-cols-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div>
                  <Label className="text-xs">Lấy nhanh từ Đơn hàng có sẵn</Label>
                  <select
                    value={form.order_id}
                    onChange={(e) => loadFromOrder(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">-- Tạo báo giá độc lập (không gắn đơn) --</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>{o.order_code} · {o.customer_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs">Hoặc chọn Khách hàng đã lưu</Label>
                  <select
                    value={form.customer_id}
                    onChange={(e) => {
                      const c = customers.find((x) => x.id === e.target.value);
                      if (c) {
                        setForm((prev) => ({
                          ...prev,
                          customer_id: c.id,
                          customer_name: c.full_name || "",
                          customer_phone: c.phone || "",
                          customer_email: c.email || "",
                          customer_address: c.address || "",
                        }));
                      }
                    }}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">-- Nhập khách hàng mới --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.full_name} · {c.phone}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Customer Fields */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label className="text-xs">Tên khách hàng *</Label>
                <Input value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Tên công ty (nếu có)</Label>
                <Input value={form.customer_company} onChange={(e) => setForm({ ...form, customer_company: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Số điện thoại *</Label>
                <Input value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Email</Label>
                <Input value={form.customer_email} onChange={(e) => setForm({ ...form, customer_email: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Mã số thuế (nếu có)</Label>
                <Input value={form.customer_tax_code} onChange={(e) => setForm({ ...form, customer_tax_code: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Địa chỉ giao hàng</Label>
                <Input value={form.customer_address} onChange={(e) => setForm({ ...form, customer_address: e.target.value })} className="mt-1 h-9" />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="font-bold text-primary">Danh sách sản phẩm báo giá</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setForm({ ...form, items: [...form.items, emptyLine()] })}
                >
                  + Thêm dòng
                </Button>
              </div>
              {form.items.map((it, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="flex gap-2">
                    <select
                      value={it.product_id}
                      onChange={(e) => {
                        const p = products.find((x) => x.id === e.target.value);
                        const up = p ? extractNumericPrice(p.price_display, p.base_price) : null;
                        setForm({
                          ...form,
                          items: form.items.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  product_id: e.target.value,
                                  product_name: p ? p.name : row.product_name,
                                  material: p?.material || row.material,
                                  dimensions: p?.dimensions || row.dimensions,
                                  original_unit_price_vnd: p?.original_price ? String(p.original_price) : row.original_unit_price_vnd,
                                  unit_price_vnd: up ? String(up) : row.unit_price_vnd,
                                }
                              : row,
                          ),
                        });
                      }}
                      className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      <option value="">-- Chọn từ danh mục hoặc nhập tùy chỉnh --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    {form.items.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-red-600 h-9 w-9 p-0"
                        onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-6">
                    <Input
                      placeholder="Tên sản phẩm *"
                      value={it.product_name}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          items: form.items.map((r, i) => (i === idx ? { ...r, product_name: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs sm:col-span-2"
                    />
                    <Input
                      placeholder="Chất liệu"
                      value={it.material}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          items: form.items.map((r, i) => (i === idx ? { ...r, material: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                    <Input
                      placeholder="Kích thước"
                      value={it.dimensions}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          items: form.items.map((r, i) => (i === idx ? { ...r, dimensions: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                    <Input
                      placeholder="ĐVT (cái/cuộn)"
                      value={it.unit}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          items: form.items.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                    <Input
                      type="number"
                      min={1}
                      placeholder="SL"
                      value={it.quantity_value}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          items: form.items.map((r, i) => (i === idx ? { ...r, quantity_value: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div>
                      <Input
                        type="number"
                        placeholder="Giá gốc (tùy chọn)"
                        value={it.original_unit_price_vnd}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            items: form.items.map((r, i) => (i === idx ? { ...r, original_unit_price_vnd: e.target.value } : r)),
                          })
                        }
                        className="h-9 bg-white text-xs"
                      />
                      {parseNum(it.original_unit_price_vnd) > 0 && (
                        <p className="text-[11px] text-slate-400 line-through mt-0.5">{formatVnd(parseNum(it.original_unit_price_vnd))}</p>
                      )}
                    </div>
                    <div>
                      <Input
                        type="number"
                        placeholder="Đơn giá (VNĐ) *"
                        value={it.unit_price_vnd}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            items: form.items.map((r, i) => (i === idx ? { ...r, unit_price_vnd: e.target.value } : r)),
                          })
                        }
                        className="h-9 bg-white text-xs"
                      />
                      {parseNum(it.unit_price_vnd) > 0 && (
                        <p className="text-[11px] font-semibold text-primary mt-0.5">
                          = {formatVnd(parseNum(it.unit_price_vnd))} · Thành tiền: {formatVnd(Math.max(1, parseNum(it.quantity_value)) * parseNum(it.unit_price_vnd))}
                        </p>
                      )}
                    </div>
                    <Input
                      placeholder="Quy cách thêm (cán màng, bế...)"
                      value={it.custom_specs}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          items: form.items.map((r, i) => (i === idx ? { ...r, custom_specs: e.target.value } : r)),
                        })
                      }
                      className="h-9 bg-white text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Discount / Shipping / VAT / Deposit */}
            <div className="grid gap-3 sm:grid-cols-4 rounded-xl border border-slate-200 p-3">
              <div>
                <Label className="text-xs">Chiết khấu (VNĐ)</Label>
                <Input type="number" value={form.discount_vnd} onChange={(e) => setForm({ ...form, discount_vnd: e.target.value })} className="mt-1 h-9" />
                {previewDiscount > 0 && <p className="text-[11px] text-emerald-700 mt-0.5">-{formatVnd(previewDiscount)}</p>}
              </div>
              <div>
                <Label className="text-xs">Phí vận chuyển (VNĐ)</Label>
                <Input type="number" value={form.shipping_fee_vnd} onChange={(e) => setForm({ ...form, shipping_fee_vnd: e.target.value })} className="mt-1 h-9" />
                {previewShipping > 0 && <p className="text-[11px] text-slate-600 mt-0.5">+{formatVnd(previewShipping)}</p>}
              </div>
              <div>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input type="checkbox" checked={form.vat_enabled} onChange={(e) => setForm({ ...form, vat_enabled: e.target.checked })} />
                  Thuế VAT (%)
                </label>
                <Input
                  type="number"
                  step="0.5"
                  disabled={!form.vat_enabled}
                  value={form.vat_percent}
                  onChange={(e) => setForm({ ...form, vat_percent: e.target.value })}
                  className="mt-1 h-9 disabled:opacity-50"
                />
                {form.vat_enabled && <p className="text-[11px] text-primary mt-0.5">+{formatVnd(previewVat)}</p>}
              </div>
              <div>
                <Label className="text-xs">Đặt cọc dự kiến (VNĐ)</Label>
                <Input type="number" value={form.deposit_vnd} onChange={(e) => setForm({ ...form, deposit_vnd: e.target.value })} className="mt-1 h-9" />
              </div>
            </div>

            <div className="rounded-xl bg-primary/5 border border-primary/20 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-primary text-base">Tổng thanh toán dự kiến: {formatVnd(previewTotal)}</p>
                <p className="italic text-slate-600">Bằng chữ: {numberToVietnameseWords(previewTotal)}</p>
              </div>
              <span className="text-[11px] text-slate-500">Tổng chính thức sẽ được Backend tính lại &amp; khóa chính xác.</span>
            </div>

            {/* Terms */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">Hiệu lực đến ngày</Label>
                <Input type="date" value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Thời gian sản xuất dự kiến</Label>
                <Input value={form.production_time} onChange={(e) => setForm({ ...form, production_time: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Điều kiện thanh toán</Label>
                <Input value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <Label className="text-xs">Điều kiện giao hàng</Label>
                <Input value={form.delivery_terms} onChange={(e) => setForm({ ...form, delivery_terms: e.target.value })} className="mt-1 h-9" />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-xs">Ghi chú &amp; Điều khoản khác</Label>
                <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 text-xs" />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>Hủy</Button>
              <Button type="button" variant="outline" onClick={() => saveQuote("DRAFT")}>Lưu bản nháp</Button>
              <Button type="button" onClick={() => saveQuote("ISSUED")}>Phát hành báo giá</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Payment Request / Receipt Modal */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={submitPayment} className="space-y-3 text-sm">
            <DialogHeader>
              <DialogTitle>
                {payType === "PAYMENT_RECEIPT" ? "Lập Phiếu Thu Thực Tế" : "Tạo Đề Nghị Thanh Toán"}
              </DialogTitle>
            </DialogHeader>
            <div>
              <Label className="text-xs">Số tiền (VNĐ) *</Label>
              <Input type="number" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="mt-1" />
              {parseNum(payAmount) > 0 && (
                <p className="text-xs font-semibold text-primary mt-1">
                  {formatVnd(parseNum(payAmount))} — {numberToVietnameseWords(parseNum(payAmount))}
                </p>
              )}
            </div>
            <div>
              <Label className="text-xs">Phương thức thanh toán</Label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm">
                <option value="Chuyển khoản">Chuyển khoản ngân hàng</option>
                <option value="Tiền mặt">Tiền mặt</option>
                <option value="COD">Thu hộ COD</option>
              </select>
            </div>
            <div>
              <Label className="text-xs">Mã giao dịch / Tham chiếu</Label>
              <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="VD: FT26330..." className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Nội dung / Ghi chú</Label>
              <Input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder="VD: Đặt cọc đợt 1" className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>Hủy</Button>
              <Button type="submit">{payType === "PAYMENT_RECEIPT" ? "Xác nhận đã thu tiền" : "Tạo đề nghị thanh toán"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Commercial A4 PDF Print Modal */}
      <CommercialDocPrintModal
        open={Boolean(printDoc)}
        onOpenChange={(v) => !v && setPrintDoc(null)}
        doc={printDoc}
      />
    </div>
  );
}
