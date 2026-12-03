import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  FileText,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { PublicLayout } from "@/components/public/PublicLayout";
import { useCart } from "@/components/public/CartContext";
import { MapPickerDialog } from "@/components/MapPickerDialog";
import { nominatimSearchSmart, type NominatimSearchResult } from "@/lib/osm-nominatim";
import {
  apiRequest,
  extractNumericPrice,
  formatPriceDisplay,
  parseNumericQty,
  Product,
  UploadedFileMeta,
  uploadPublicFiles,
} from "@/lib/lamlable-api";
import { toast } from "sonner";

interface OrderLineItem {
  product_id: string;
  product_name: string;
  quantity: string;
  size: string;
  material: string;
  custom_specs: string;
}

export default function OrderFormPage({ mode = "order" }: { mode?: "order" | "consultation" }) {
  const [searchParams] = useSearchParams();
  const preselectedProductId = searchParams.get("product") || "";
  const isConsult = mode === "consultation";
  const { items: cartItems, replaceCart, clearCart } = useCart();

  const [products, setProducts] = useState<Product[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number; label?: string } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [addressSuggestions, setAddressSuggestions] = useState<NominatimSearchResult[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [skipAddressLookup, setSkipAddressLookup] = useState(false);
  const [savedContact, setSavedContact] = useState<{ name: string; phone: string; email?: string; address?: string } | null>(() => {
    try {
      const raw = localStorage.getItem("lamlable_last_contact");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [savedAddresses, setSavedAddresses] = useState<Array<{ address: string; lat?: number | null; lng?: number | null }>>(() => {
    try {
      const raw = localStorage.getItem("lamlable_saved_addresses");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [requirementNote, setRequirementNote] = useState("");
  const [consultTopic, setConsultTopic] = useState("Tư vấn chất liệu tem");

  const persistSavedAddress = (addrText: string, lat?: number | null, lng?: number | null) => {
    const clean = addrText.trim();
    if (!clean) return;
    setSavedAddresses((prev) => {
      const filtered = prev.filter((item) => item.address.toLowerCase() !== clean.toLowerCase());
      const next = [{ address: clean, lat: lat ?? null, lng: lng ?? null }, ...filtered].slice(0, 5);
      try {
        localStorage.setItem("lamlable_saved_addresses", JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (skipAddressLookup) {
      setSkipAddressLookup(false);
      return;
    }
    const q = address.trim();
    if (q.length < 4) {
      setAddressSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingAddress(true);
      try {
        const { results } = await nominatimSearchSmart(q, 5);
        setAddressSuggestions(results);
      } catch {
        setAddressSuggestions([]);
      } finally {
        setSearchingAddress(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [address, skipAddressLookup]);

  const [items, setItems] = useState<OrderLineItem[]>(() => {
    if (!isConsult && !preselectedProductId && cartItems.length > 0) {
      return cartItems.map((c) => ({
        product_id: c.product_id,
        product_name: c.name,
        quantity: String(c.quantity || 1),
        size: c.size || "",
        material: c.material || "",
        custom_specs: c.custom_specs || "",
      }));
    }
    return [
      { product_id: preselectedProductId, product_name: "", quantity: "", size: "", material: "", custom_specs: "" },
    ];
  });

  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<{ id: string; order_code: string } | null>(null);

  useEffect(() => {
    apiRequest<{ products: Product[] }>("/api/v1/public/products")
      .then((res) => {
        const list = res.products || [];
        setProducts(list);
        if (preselectedProductId) {
          const found = list.find((p) => p.id === preselectedProductId);
          if (found) {
            setItems([
              {
                product_id: found.id,
                product_name: found.name,
                quantity: "",
                size: found.dimensions || "",
                material: found.material || "",
                custom_specs: "",
              },
            ]);
          }
        }
      })
      .catch(() => { });
  }, [preselectedProductId]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    try {
      const res = await uploadPublicFiles(files);
      setUploadedFiles((prev) => [...prev, ...res]);
      toast.success(`Đã tải lên ${res.length} file thiết kế`);
    } catch (err: any) {
      toast.error(err.message || "Tải file thất bại");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  useEffect(() => {
    if (isConsult || products.length === 0) return;
    const synced = items
      .filter((it) => it.product_id || it.product_name.trim())
      .map((it) => {
        const matched = products.find((p) => p.id === it.product_id);
        const qty = Math.max(1, Math.floor(parseNumericQty(it.quantity) || 1));
        const unitPrice = matched ? extractNumericPrice(matched.price_display, matched.base_price) : null;
        return {
          key: `${it.product_id || it.product_name}__${it.size.trim().toLowerCase()}__${it.material.trim().toLowerCase()}`,
          product_id: it.product_id || "",
          slug: matched?.slug,
          name: it.product_name.trim() || matched?.name || "Sản phẩm đặt in",
          thumbnail_url: matched?.thumbnail_url,
          unit_price: unitPrice,
          original_price: matched?.original_price ?? null,
          price_display: matched?.price_display || "Liên hệ báo giá",
          quantity: qty,
          size: it.size,
          material: it.material,
          custom_specs: it.custom_specs,
        };
      });
    if (JSON.stringify(synced) !== JSON.stringify(cartItems)) {
      replaceCart(synced);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, products, isConsult]);

  const addLineItem = () => {
    setItems((prev) => [
      ...prev,
      { product_id: "", product_name: "", quantity: "", size: "", material: "", custom_specs: "" },
    ]);
  };

  const updateLineItem = (idx: number, patch: Partial<OrderLineItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const removeLineItem = (idx: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerPhone.trim()) {
      toast.error("Vui lòng nhập họ tên và số điện thoại");
      return;
    }

    const cleanItems = items
      .filter((it) => it.product_id || it.product_name.trim() || it.custom_specs.trim())
      .map((it) => ({
        product_id: it.product_id || null,
        product_name: it.product_name.trim() || "Sản phẩm đặt in theo yêu cầu",
        quantity: it.quantity.trim() || null,
        size: it.size.trim() || null,
        material: it.material.trim() || null,
        custom_specs: it.custom_specs.trim() || null,
      }));

    if (!isConsult && preselectedProductId && cleanItems.length === 0) {
      toast.error("Vui lòng chọn hoặc mô tả sản phẩm cần đặt");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isConsult ? "/api/v1/public/consultations" : "/api/v1/public/orders";
      const res = await apiRequest<{ order: { id: string; order_code: string } }>(endpoint, {
        method: "POST",
        body: JSON.stringify({
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          customer_email: customerEmail.trim() || null,
          address: isConsult ? null : address.trim() || null,
          latitude: isConsult ? null : coords?.lat ?? null,
          longitude: isConsult ? null : coords?.lng ?? null,
          location_label: isConsult ? null : coords?.label ?? null,
          requirement_note: isConsult
            ? `[${consultTopic}] ${requirementNote.trim()}`.trim()
            : requirementNote.trim() || null,
          items: cleanItems,
          file_ids: uploadedFiles.map((f) => f.id),
        }),
      });
      setCreatedOrder(res.order);
      if (!isConsult) clearCart();
      try {
        const contactPayload = {
          name: customerName.trim(),
          phone: customerPhone.trim(),
          email: customerEmail.trim() || "",
          address: address.trim() || "",
        };
        localStorage.setItem("lamlable_last_contact", JSON.stringify(contactPayload));
        setSavedContact(contactPayload);
        if (address.trim()) {
          persistSavedAddress(address.trim(), coords?.lat ?? null, coords?.lng ?? null);
        }
        const prev = JSON.parse(localStorage.getItem("lamlable_recent_orders") || "[]");
        const next = [
          {
            id: res.order.id,
            order_code: res.order.order_code,
            customer_phone: customerPhone.trim(),
            customer_name: customerName.trim(),
            created_at: new Date().toISOString(),
          },
          ...(Array.isArray(prev) ? prev.filter((x: any) => x.order_code !== res.order.order_code) : []),
        ].slice(0, 10);
        localStorage.setItem("lamlable_recent_orders", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      toast.success(isConsult ? "Đã gửi yêu cầu tư vấn thành công!" : "Đặt hàng thành công!");
    } catch (err: any) {
      toast.error(err.message || "Không thể gửi yêu cầu");
    } finally {
      setSubmitting(false);
    }
  };

  if (createdOrder) {
    return (
      <PublicLayout>
        <div className="mx-auto max-w-xl px-4 py-12">
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 sm:p-8 text-center shadow-sm space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="text-2xl font-extrabold text-primary">
              {isConsult ? "Đã tiếp nhận yêu cầu tư vấn!" : "Đã tiếp nhận đơn đặt in!"}
            </h1>
            <p className="text-sm text-slate-600">
              Mã đơn của bạn là{" "}
              <strong className="text-primary text-base">{createdOrder.order_code}</strong>. Chuyên
              viên Lamlable sẽ liên hệ qua số điện thoại <strong>{customerPhone}</strong> trong thời
              gian sớm nhất.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
              <Link to={`/tra-cuu?code=${encodeURIComponent(createdOrder.order_code)}&phone=${encodeURIComponent(customerPhone)}`}>
                <Button className="w-full sm:w-auto">Theo dõi đơn hàng</Button>
              </Link>
              <Link to="/san-pham">
                <Button variant="outline" className="w-full sm:w-auto">Xem thêm sản phẩm</Button>
              </Link>
            </div>
          </div>
        </div>
      </PublicLayout>
    );
  }

  const totalEstimated = items.reduce((sum, item) => {
    const matchedProd = products.find((p) => p.id === item.product_id);
    const unitPrice = matchedProd
      ? extractNumericPrice(matchedProd.price_display, matchedProd.base_price)
      : null;
    const qtyNum = parseNumericQty(item.quantity);
    return unitPrice && qtyNum ? sum + unitPrice * qtyNum : sum;
  }, 0);

  const totalSavings = items.reduce((sum, item) => {
    const matchedProd = products.find((p) => p.id === item.product_id);
    const unitPrice = matchedProd
      ? extractNumericPrice(matchedProd.price_display, matchedProd.base_price)
      : null;
    const origPrice = Number(matchedProd?.original_price || 0);
    const qtyNum = parseNumericQty(item.quantity);
    if (origPrice > 0 && unitPrice && origPrice > unitPrice && qtyNum) {
      return sum + (origPrice - unitPrice) * qtyNum;
    }
    return sum;
  }, 0);

  const totalQtyCount = items.reduce((sum, item) => {
    const hasContent = item.product_id || item.product_name.trim();
    if (!hasContent) return sum;
    return sum + (parseNumericQty(item.quantity) || 1);
  }, 0);

  return (
    <PublicLayout>
      <div className={`mx-auto px-4 py-6 sm:px-6 sm:py-8 ${isConsult ? "max-w-3xl" : "max-w-6xl"}`}>
        {/* Breadcrumb */}
        <div className="mb-4 flex items-center gap-2 text-xs text-slate-500">
          <Link to="/" className="hover:text-primary">Trang chủ</Link>
          <span>/</span>
          <span className="font-medium text-slate-800">
            {isConsult ? "Yêu cầu tư vấn" : "Giỏ hàng & Thanh toán"}
          </span>
        </div>

        {!isConsult ? (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Cart Items + Shipping Info */}
            <div className="lg:col-span-7 space-y-5">
              {/* Card 1: Các mục trong giỏ */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-primary">Các mục trong giỏ</h2>
                  <div className="flex items-center gap-2">
                    {cartItems.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          clearCart();
                          setItems([
                            { product_id: "", product_name: "", quantity: "", size: "", material: "", custom_specs: "" },
                          ]);
                        }}
                        className="h-8 text-xs text-slate-500 hover:text-red-600"
                      >
                        Xóa giỏ
                      </Button>
                    )}
                    <Button type="button" variant="outline" size="sm" onClick={addLineItem} className="h-8 gap-1 text-xs">
                      <Plus className="h-3.5 w-3.5" /> Thêm sản phẩm
                    </Button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {items.map((item, idx) => {
                    const matchedProd = products.find((p) => p.id === item.product_id);
                    const unitPrice = matchedProd
                      ? extractNumericPrice(matchedProd.price_display, matchedProd.base_price)
                      : null;
                    const origPrice = Number(matchedProd?.original_price || 0);
                    const qtyNum = parseNumericQty(item.quantity);
                    const estLine = unitPrice && qtyNum ? unitPrice * qtyNum : null;
                    const thumb = matchedProd?.thumbnail_url || "/lamlable-cover.jpg";

                    return (
                      <div key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-3">
                        <div className="flex items-start gap-3">
                          <img
                            src={thumb}
                            alt={item.product_name || "Sản phẩm"}
                            className="h-14 w-14 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <select
                                value={item.product_id}
                                onChange={(e) => {
                                  const pid = e.target.value;
                                  const found = products.find((p) => p.id === pid);
                                  updateLineItem(idx, {
                                    product_id: pid,
                                    product_name: found ? found.name : item.product_name,
                                    size: found?.dimensions || item.size,
                                    material: found?.material || item.material,
                                    quantity: item.quantity || "1",
                                  });
                                }}
                                className="h-10 sm:h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-base sm:text-sm font-semibold text-slate-900"
                              >
                                <option value="">-- Chọn sản phẩm hoặc nhập tự do --</option>
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                              {items.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeLineItem(idx)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 shrink-0"
                                  title="Xóa dòng"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>

                            {!item.product_id && (
                              <Input
                                value={item.product_name}
                                onChange={(e) => updateLineItem(idx, { product_name: e.target.value })}
                                placeholder="Tên tem nhãn cần in (VD: Tem decal chống nước)"
                                className="h-9 text-sm"
                              />
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                              <div className="flex flex-wrap items-center gap-2">
                                {origPrice > 0 && unitPrice && origPrice > unitPrice && (
                                  <span className="text-slate-400 line-through">
                                    {origPrice.toLocaleString("vi-VN")} đ
                                  </span>
                                )}
                                <span className="font-semibold text-slate-700">
                                  {unitPrice
                                    ? formatPriceDisplay(matchedProd?.price_display, matchedProd?.base_price)
                                    : "Liên hệ báo giá"}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const cur = Math.max(1, Math.floor(parseNumericQty(item.quantity) || 1));
                                      updateLineItem(idx, { quantity: String(Math.max(1, cur - 1)) });
                                    }}
                                    className="p-1.5 text-slate-600 hover:text-primary"
                                    aria-label="Giảm số lượng"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    value={item.quantity}
                                    onChange={(e) => updateLineItem(idx, { quantity: e.target.value })}
                                    placeholder="1"
                                    className="h-8 w-12 bg-transparent text-center text-base sm:text-xs font-semibold outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const cur = Math.max(0, Math.floor(parseNumericQty(item.quantity) || 0));
                                      updateLineItem(idx, { quantity: String(cur + 1) });
                                    }}
                                    className="p-1.5 text-slate-600 hover:text-primary"
                                    aria-label="Tăng số lượng"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                {estLine && (
                                  <span className="font-bold text-primary whitespace-nowrap">
                                    {estLine.toLocaleString("vi-VN")} đ
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2 pl-0 sm:pl-[68px]">
                          <Input
                            value={item.size}
                            onChange={(e) => updateLineItem(idx, { size: e.target.value })}
                            placeholder="Kích thước (VD: 40x60mm / tròn Ø50)"
                            className="h-8 bg-slate-50 text-xs"
                          />
                          <Input
                            value={item.material}
                            onChange={(e) => updateLineItem(idx, { material: e.target.value })}
                            placeholder="Chất liệu (VD: Decal nhựa PVC)"
                            className="h-8 bg-slate-50 text-xs"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Card 2: Thông tin giao hàng */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-primary">Thông tin giao hàng</h2>
                  {savedContact && (!customerName.trim() || !customerPhone.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerName(savedContact.name || "");
                        setCustomerPhone(savedContact.phone || "");
                        if (savedContact.email) setCustomerEmail(savedContact.email);
                        if (savedContact.address) {
                          setSkipAddressLookup(true);
                          setAddress(savedContact.address);
                          const matched = savedAddresses.find((a) => a.address === savedContact.address);
                          if (matched?.lat != null && matched?.lng != null) {
                            setCoords({ lat: matched.lat, lng: matched.lng, label: matched.address });
                          }
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/15 transition"
                    >
                      Điền nhanh ({savedContact.name} · {savedContact.phone})
                    </button>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="name" className="text-xs text-slate-600">Tên người nhận *</Label>
                    <Input
                      id="name"
                      name="name"
                      autoComplete="name"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      className="mt-1 h-11 text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="email" className="text-xs text-slate-600">Địa chỉ email (không bắt buộc)</Label>
                    <Input
                      id="email"
                      name="email"
                      autoComplete="email"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="email@congty.vn"
                      className="mt-1 h-11 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="phone" className="text-xs text-slate-600">Số điện thoại *</Label>
                  <Input
                    id="phone"
                    name="tel"
                    autoComplete="tel"
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="mt-1 h-11 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="address" className="text-xs text-slate-600">
                    Địa chỉ nhận hàng &amp; Ghim bản đồ (không bắt buộc)
                  </Label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Input
                        id="address"
                        name="street-address"
                        autoComplete="street-address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Số nhà, ngõ, đường, phường/xã... (tự gợi ý bản đồ)"
                        className="h-11 text-sm pr-8"
                      />
                      {searchingAddress && (
                        <Loader2 className="h-4 w-4 animate-spin text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 gap-1.5 shrink-0"
                      onClick={() => setMapOpen(true)}
                    >
                      <MapPin className="h-4 w-4 text-primary" /> Chọn trên bản đồ
                    </Button>
                  </div>
                  {savedAddresses.length > 0 && addressSuggestions.length === 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] text-slate-500">Địa chỉ đã dùng:</span>
                      {savedAddresses.map((sa, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setSkipAddressLookup(true);
                            setAddress(sa.address);
                            if (sa.lat != null && sa.lng != null) {
                              setCoords({ lat: sa.lat, lng: sa.lng, label: sa.address });
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:border-primary/40 hover:bg-primary/5 max-w-full truncate transition"
                          title={sa.address}
                        >
                          <MapPin className="h-3 w-3 text-primary shrink-0" />
                          <span className="truncate max-w-[240px]">{sa.address}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {addressSuggestions.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden divide-y divide-slate-100">
                      <p className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50">
                        Địa điểm gợi ý từ bản đồ (bấm để chọn &amp; ghim tự động):
                      </p>
                      {addressSuggestions.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setSkipAddressLookup(true);
                            setAddress(s.display_name);
                            const lat = Number(s.lat);
                            const lng = Number(s.lon);
                            setCoords({ lat, lng, label: s.display_name });
                            persistSavedAddress(s.display_name, lat, lng);
                            setAddressSuggestions([]);
                          }}
                          className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-primary/5 flex items-start gap-2 transition"
                        >
                          <MapPin className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                          <span>{s.display_name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {coords && (
                    <p className="text-xs text-emerald-700 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      Đã ghim vị trí bản đồ: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                    </p>
                  )}
                </div>

                {/* File thiết kế */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <Label className="text-xs text-slate-600">File thiết kế / Ảnh mẫu (tùy chọn, hỗ trợ nhiều file)</Label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-center transition hover:border-primary/50 hover:bg-slate-100/70">
                    {uploading ? (
                      <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    ) : (
                      <UploadCloud className="h-5 w-5 text-primary shrink-0" />
                    )}
                    <span className="text-xs sm:text-sm font-medium text-slate-700">
                      {uploading ? "Đang tải file lên..." : "Chọn file thiết kế (AI, PDF, PSD, SVG, PNG, JPG...)"}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept=".jpg,.jpeg,.png,.webp,.pdf,.svg,.ai,.psd,.eps,.cdr"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                  </label>
                  {uploadedFiles.length > 0 && (
                    <div className="space-y-1.5">
                      {uploadedFiles.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                        >
                          <span className="inline-flex items-center gap-2 truncate">
                            <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span className="truncate font-medium">{f.original_name}</span>
                            <span className="text-slate-400 shrink-0">({Math.round(f.size_bytes / 1024)} KB)</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setUploadedFiles((prev) => prev.filter((x) => x.id !== f.id))}
                            className="text-red-600 hover:underline ml-2 shrink-0"
                          >
                            Xóa
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Notes + Payment Summary */}
            <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-20">
              {/* Card 3: Ghi chú & Phương thức thanh toán */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
                <h2 className="text-base font-bold text-primary">Ghi chú</h2>
                <Textarea
                  id="note"
                  rows={3}
                  value={requirementNote}
                  onChange={(e) => setRequirementNote(e.target.value)}
                  placeholder="Ghi chú đơn hàng (cán màng, bế cuộn/tờ, thời gian cần hàng...)"
                  className="text-sm"
                />
                <div className="space-y-1.5 pt-1">
                  <p className="text-sm font-bold text-slate-800">Phương thức thanh toán</p>
                  <p className="text-xs text-slate-500">- Thanh toán khi nhận hàng (COD) hoặc chuyển khoản theo báo giá</p>
                  <p className="text-xs text-slate-500">- Chưa bao gồm phí vận chuyển (báo giá chính thức sau khi duyệt file)</p>
                </div>
              </div>

              {/* Card 4: Thanh toán */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
                <h2 className="text-base font-bold text-primary border-b border-slate-100 pb-2">Thanh toán</h2>
                <div className="space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Tổng số lượng:</span>
                    <span className="font-semibold text-slate-900">{totalQtyCount}</span>
                  </div>
                  {totalSavings > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Tiết kiệm từ ưu đãi:</span>
                      <span className="font-semibold">-{totalSavings.toLocaleString("vi-VN")} đ</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between border-t border-slate-100 pt-2.5">
                    <span className="text-slate-700 font-medium">Tổng số tiền dự kiến:</span>
                    <span className="text-xl font-extrabold text-primary">
                      {totalEstimated > 0 ? `${totalEstimated.toLocaleString("vi-VN")} đ` : "Liên hệ báo giá"}
                    </span>
                  </div>
                </div>
                <Button
                  type="submit"
                  size="lg"
                  className="w-full h-12 text-base font-bold uppercase tracking-wide"
                  disabled={submitting || uploading}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Đang gửi...
                    </>
                  ) : (
                    "ĐẶT HÀNG"
                  )}
                </Button>
              </div>
            </div>
          </form>
        ) : (
        <>
        <div className="mb-6 space-y-3">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-primary">
            Yêu cầu tư vấn in tem mác
          </h1>
          <p className="text-sm text-slate-600">
            Chưa rõ chất liệu, kích thước hay số lượng? Chỉ cần để lại SĐT và nhu cầu — kỹ thuật viên Lamlable sẽ gọi tư vấn miễn phí trong 15 phút.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
          {/* Contact Info */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h2 className="text-base font-bold text-primary">
                1. Thông tin liên hệ
              </h2>
              {savedContact && (!customerName.trim() || !customerPhone.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomerName(savedContact.name || "");
                    setCustomerPhone(savedContact.phone || "");
                    if (savedContact.email) setCustomerEmail(savedContact.email);
                    if (savedContact.address) {
                      setSkipAddressLookup(true);
                      setAddress(savedContact.address);
                      const matched = savedAddresses.find((a) => a.address === savedContact.address);
                      if (matched?.lat != null && matched?.lng != null) {
                        setCoords({ lat: matched.lat, lng: matched.lng, label: matched.address });
                      }
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/15 transition"
                >
                  Điền nhanh thông tin lần trước ({savedContact.name} · {savedContact.phone})
                </button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="name">Họ và tên *</Label>
                <Input
                  id="name"
                  name="name"
                  autoComplete="name"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="mt-1 h-11 text-base sm:text-sm"
                />
              </div>
              <div>
                <Label htmlFor="phone">Số điện thoại *</Label>
                <Input
                  id="phone"
                  name="tel"
                  autoComplete="tel"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="09xx xxx xxx"
                  className="mt-1 h-11 text-base sm:text-sm"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="email">Email (không bắt buộc)</Label>
              <Input
                id="email"
                name="email"
                autoComplete="email"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="email@congty.vn"
                className="mt-1 h-11 text-base sm:text-sm"
              />
            </div>

            {/* Address & Map (only on Order mode, moved up into Contact section with auto-suggest) */}
            {!isConsult && (
            <div className="space-y-2 pt-1">
              <Label htmlFor="address">Địa chỉ nhận hàng &amp; Ghim bản đồ (không bắt buộc)</Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Input
                    id="address"
                    name="street-address"
                    autoComplete="street-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Nhập số nhà, tên đường, phường/xã... (tự gợi ý bản đồ)"
                    className="h-11 text-base sm:text-sm pr-8"
                  />
                  {searchingAddress && (
                    <Loader2 className="h-4 w-4 animate-spin text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5 shrink-0"
                  onClick={() => setMapOpen(true)}
                >
                  <MapPin className="h-4 w-4 text-primary" /> Chọn trên bản đồ
                </Button>
              </div>
              {savedAddresses.length > 0 && addressSuggestions.length === 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-slate-500">Địa chỉ đã dùng:</span>
                  {savedAddresses.map((sa, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSkipAddressLookup(true);
                        setAddress(sa.address);
                        if (sa.lat != null && sa.lng != null) {
                          setCoords({ lat: sa.lat, lng: sa.lng, label: sa.address });
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:border-primary/40 hover:bg-primary/5 max-w-full truncate transition"
                      title={sa.address}
                    >
                      <MapPin className="h-3 w-3 text-primary shrink-0" />
                      <span className="truncate max-w-[240px]">{sa.address}</span>
                    </button>
                  ))}
                </div>
              )}
              {addressSuggestions.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden divide-y divide-slate-100">
                  <p className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50">
                    Địa điểm gợi ý từ bản đồ (bấm để chọn &amp; ghim tự động):
                  </p>
                  {addressSuggestions.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSkipAddressLookup(true);
                        setAddress(s.display_name);
                        const lat = Number(s.lat);
                        const lng = Number(s.lon);
                        setCoords({ lat, lng, label: s.display_name });
                        persistSavedAddress(s.display_name, lat, lng);
                        setAddressSuggestions([]);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-primary/5 flex items-start gap-2 transition"
                    >
                      <MapPin className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      <span>{s.display_name}</span>
                    </button>
                  ))}
                </div>
              )}
              {coords && (
                <p className="text-xs text-emerald-700 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  Đã ghim vị trí bản đồ: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                </p>
              )}
            </div>
            )}
          </div>

          {/* Consultation Quick Form vs Full Order Product Lines */}
          {isConsult ? (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-primary border-b border-slate-100 pb-2">
                2. Nhu cầu cần tư vấn
              </h2>
              <div className="space-y-1.5">
                <Label>Bạn cần hỗ trợ vấn đề gì?</Label>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Tư vấn chất liệu tem",
                    "Báo giá theo số lượng",
                    "Thiết kế / Kiểm tra file",
                    "In gấp lấy nhanh",
                  ].map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setConsultTopic(topic)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition ${
                        consultTopic === topic
                          ? "bg-primary text-white border-primary"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:border-primary/40"
                      }`}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label>Sản phẩm bạn đang quan tâm (không bắt buộc)</Label>
                <select
                  value={items[0]?.product_id || ""}
                  onChange={(e) => {
                    const pid = e.target.value;
                    const found = products.find((p) => p.id === pid);
                    updateLineItem(0, {
                      product_id: pid,
                      product_name: found ? found.name : "",
                    });
                  }}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="">-- Chưa chọn / Cần nhân viên gợi ý --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="note">Mô tả ngắn nhu cầu của bạn *</Label>
                <Textarea
                  id="note"
                  required
                  rows={3}
                  value={requirementNote}
                  onChange={(e) => setRequirementNote(e.target.value)}
                  placeholder="VD: Mình cần in tem dán chai nước ép để tủ lạnh, số lượng khoảng 1.000 cái..."
                  className="mt-1 text-base sm:text-sm"
                />
              </div>
            </div>
          ) : null}

          {/* Multi-file Design Upload */}
          <div className="space-y-3">
            <h2 className="text-base font-bold text-primary border-b border-slate-100 pb-2">
              {isConsult
                ? "3. Ảnh mẫu / File tham khảo (tùy chọn)"
                : "3. File thiết kế / Ảnh mẫu (tùy chọn, hỗ trợ nhiều file)"}
            </h2>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center transition hover:border-primary/50 hover:bg-slate-100/70">
              {uploading ? (
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
              ) : (
                <UploadCloud className="h-7 w-7 text-primary" />
              )}
              <span className="mt-2 text-sm font-semibold text-slate-800">
                {uploading ? "Đang tải file lên..." : "Chọn file thiết kế (AI, PDF, PSD, SVG, PNG, JPG, WEBP)"}
              </span>
              <span className="mt-0.5 text-xs text-slate-500">Tối đa 15MB/file, chọn được nhiều file cùng lúc</span>
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.pdf,.svg,.ai,.psd,.eps,.cdr"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>

            {uploadedFiles.length > 0 && (
              <div className="space-y-2">
                {uploadedFiles.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <FileText className="h-4 w-4 text-primary shrink-0" />
                      <span className="truncate font-medium">{f.original_name}</span>
                      <span className="text-slate-400 shrink-0">
                        ({Math.round(f.size_bytes / 1024)} KB)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setUploadedFiles((prev) => prev.filter((x) => x.id !== f.id))}
                      className="text-red-600 hover:underline ml-2 shrink-0"
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Button type="submit" size="lg" className="w-full h-12 text-base font-bold" disabled={submitting || uploading}>
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Đang gửi...
              </>
            ) : (
              "Gửi yêu cầu tư vấn"
            )}
          </Button>
        </form>
        </>
        )}
      </div>

      <MapPickerDialog
        open={mapOpen}
        onOpenChange={setMapOpen}
        initialLat={coords?.lat ?? null}
        initialLng={coords?.lng ?? null}
        initialAddress={address}
        onConfirm={(pos) => {
          setSkipAddressLookup(true);
          setCoords({ lat: pos.lat, lng: pos.lng, label: pos.address });
          if (pos.address) {
            setAddress(pos.address);
            persistSavedAddress(pos.address, pos.lat, pos.lng);
          }
          setAddressSuggestions([]);
        }}
      />
    </PublicLayout>
  );
}
