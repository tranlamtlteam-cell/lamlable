import { SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Minus, Plus, Trash2, Tag, ShoppingCart, Store, MapPin, Gift, AlertTriangle, Phone, MessageCircle, Pencil } from "lucide-react";
import { MapPickerDialog } from "@/components/MapPickerDialog";
import { ProductDetailModal, type AddonOption } from "@/components/ProductDetailModal";
import { Textarea } from "@/components/ui/textarea";
import { useCart, formatPrice, getItemTotal, type CartItem, type CartAddon } from "@/lib/cart-store";
import { api } from "@/lib/api";
import { lookupOrderAfterSubmit } from "@/lib/customer-orders";
import { toast } from "sonner";
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  computeShipping,
  saveOrderCodes,
  type RetailStore,
} from "@/lib/shipping";
import { MapPreview } from "@/components/MapPreview";
import { RouteMap } from "@/components/RouteMap";
import { getOrsRoute } from "@/lib/ors-directions";
import { AddressBookPicker } from "@/components/AddressBookPicker";
import { saveAddress, type SavedAddress } from "@/lib/address-book";

interface CartSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CartSheet({ open, onOpenChange }: CartSheetProps) {
  const { items, totalItems, updateQuantity, removeFromCart, updateItemAt, clearCart, getCartStore, getCartMode, getCartTableNumber } = useCart();
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [voucherCode, setVoucherCode] = useState("");
  const [discount, setDiscount] = useState(0);
  const [appliedVoucher, setAppliedVoucher] = useState<string | null>(null);

  const [shipPromoCode, setShipPromoCode] = useState("");
  const [shipPromo, setShipPromo] = useState<{ code: string | null; percent: number; max: number } | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("shophome_name") || "" : ""));
  const [phone, setPhone] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("shophome_phone") || "" : ""));
  const [address, setAddress] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("shophome_address") || "" : ""));
  const [addressNote, setAddressNote] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("shophome_address_note") || "" : ""));
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [orderType, setOrderType] = useState<"takeaway" | "dine_in">("takeaway");
  const [tableNumber, setTableNumber] = useState("");

  const [customerCoords, setCustomerCoords] = useState<{ lat: number; lng: number } | null>(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("shophome_coords") : null;
      if (!raw) return null;
      const p = JSON.parse(raw);
      return typeof p?.lat === "number" && typeof p?.lng === "number" ? { lat: p.lat, lng: p.lng } : null;
    } catch { return null; }
  });
  const [confirmedAddress, setConfirmedAddress] = useState<string>(() => (typeof window !== "undefined" ? localStorage.getItem("shophome_address") || "" : ""));
  const [mapPickerOpen, setMapPickerOpen] = useState(false);

  const navigate = useNavigate();

  const cartStore = getCartStore();
  const cartMode = getCartMode();
  const isFoodOrder = !!cartStore.storeId;
  const isRetail = false;
  const qrTableNumber = getCartTableNumber();
  const lockedFromQR = !!qrTableNumber && isFoodOrder;

  // Food store info
  const { data: foodStoreInfo } = useQuery({
    queryKey: ["cart-store-info", cartStore.storeId],
    queryFn: async () => {
      if (!cartStore.storeId) return null;
      const { data } = await api.from("stores").select("*").eq("id", cartStore.storeId).single();
      return data;
    },
    enabled: !!cartStore.storeId,
  });

  // Addons available for the current food store — used by the in-cart "edit món" modal
  const { data: storeAddons = [] } = useQuery<AddonOption[]>({
    queryKey: ["cart-store-addons", cartStore.storeId],
    queryFn: async () => {
      if (!cartStore.storeId) return [];
      const { data } = await api
        .from("addons")
        .select("id, name, price, image_url")
        .eq("store_id", cartStore.storeId)
        .order("created_at");
      return (data ?? []) as AddonOption[];
    },
    enabled: !!cartStore.storeId,
  });

  const subtotal = items.reduce((s, i) => s + getItemTotal(i), 0);

  // Retail removed — keep stubs so JSX further down still compiles
  const retailSplit = { unavailable: [] as any[], alternativesByItem: {} as Record<string, any[]> };
  const retailSubOrders: any[] = [];
  const retailTotalShip = 0;
  const retailTotalShipOriginal = 0;
  const setAcceptedFarItems = (_: any) => {};

  // ORS driving distance for food store
  const [orsDistances, setOrsDistances] = useState<Record<string, number>>({});

  const coordsKey = customerCoords
    ? `${customerCoords.lat.toFixed(6)},${customerCoords.lng.toFixed(6)}`
    : "";

  useEffect(() => {
    setOrsDistances({});
  }, [coordsKey]);

  useEffect(() => {
    if (!customerCoords) return;
    if (!isFoodOrder || foodStoreInfo?.latitude == null || foodStoreInfo?.longitude == null) return;
    const sid = foodStoreInfo.id;
    const slat = Number(foodStoreInfo.latitude);
    const slng = Number(foodStoreInfo.longitude);
    let cancelled = false;
    (async () => {
      try {
        const r = await getOrsRoute({ lat: slat, lng: slng }, { lat: customerCoords.lat, lng: customerCoords.lng });
        if (!cancelled) setOrsDistances({ [sid]: r.distanceKm });
      } catch (e) {
        console.warn("ORS distance failed", e);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordsKey, isFoodOrder, foodStoreInfo?.id]);

  // -------- Food: single shipping --------
  const foodShipping = useMemo(() => {
    if (!isFoodOrder || orderType !== "takeaway" || !customerCoords || !foodStoreInfo) return null;
    if (foodStoreInfo.latitude == null || foodStoreInfo.longitude == null) return null;
    return computeShipping(
      foodStoreInfo as RetailStore,
      customerCoords.lat,
      customerCoords.lng,
      subtotal,
      shipPromo?.percent ?? 0,
      shipPromo?.max ?? 0,
      orsDistances[foodStoreInfo.id]
    );
  }, [isFoodOrder, orderType, customerCoords, foodStoreInfo, subtotal, shipPromo, orsDistances]);

  const totalAfterAll = (() => {
    if (isFoodOrder) return Math.max(0, subtotal - discount) + (foodShipping?.feeFinal ?? 0);
    return Math.max(0, subtotal - discount);
  })();

  // -------- Map picker callback --------
  const handlePickLocation = (r: { lat: number; lng: number; address: string }) => {
    setCustomerCoords({ lat: r.lat, lng: r.lng });
    setConfirmedAddress(r.address);
    setAddress(r.address);
    try {
      localStorage.setItem("shophome_coords", JSON.stringify({ lat: r.lat, lng: r.lng }));
      localStorage.setItem("shophome_address", r.address);
    } catch {}
    toast.success("Đã chọn vị trí giao hàng!");
  };

  // Pick a previously saved address — auto-fills form + coords + note.
  const handlePickSavedAddress = (a: SavedAddress) => {
    if (a.name) setName(a.name);
    if (a.phone) setPhone(a.phone);
    setAddress(a.address);
    setConfirmedAddress(a.address);
    setAddressNote(a.addressNote || "");
    setCustomerCoords({ lat: a.lat, lng: a.lng });
    try {
      localStorage.setItem("shophome_name", a.name || "");
      localStorage.setItem("shophome_phone", a.phone || "");
      localStorage.setItem("shophome_address", a.address);
      localStorage.setItem("shophome_address_note", a.addressNote || "");
      localStorage.setItem("shophome_coords", JSON.stringify({ lat: a.lat, lng: a.lng }));
    } catch {}
    toast.success(`Đã chọn: ${a.label || a.name}`);
  };

  // -------- Vouchers --------
  const applyVoucher = async () => {
    if (!voucherCode.trim()) return;
    const { data } = await api
      .from("vouchers")
      .select("*")
      .eq("code", voucherCode.trim().toUpperCase())
      .eq("is_active", true)
      .maybeSingle();
    if (!data) {
      toast.error("Mã giảm giá không hợp lệ!");
      return;
    }
    let disc = (subtotal * Number(data.discount_percent)) / 100;
    if (Number(data.max_discount) > 0) disc = Math.min(disc, Number(data.max_discount));
    setDiscount(disc);
    setAppliedVoucher(data.code);
    toast.success(`Áp dụng mã ${data.code} thành công!`);
  };

  const applyShipPromo = async () => {
    if (!shipPromoCode.trim()) return;
    const { data } = await api
      .from("shipping_promotions")
      .select("*")
      .eq("code", shipPromoCode.trim().toUpperCase())
      .eq("is_active", true)
      .maybeSingle();
    if (!data) {
      toast.error("Mã KM ship không hợp lệ!");
      return;
    }
    setShipPromo({
      code: data.code,
      percent: Number(data.discount_percent),
      max: Number(data.max_discount),
    });
    toast.success(`Áp dụng KM ship ${data.code}!`);
  };

  // Auto load global ship promo when entering form
  useEffect(() => {
    if (!showForm) return;
    (async () => {
      const { data } = await api
        .from("shipping_promotions")
        .select("*")
        .eq("is_active", true)
        .eq("applies_globally", true)
        .order("discount_percent", { ascending: false })
        .limit(1);
      if (data && data[0] && !shipPromo) {
        setShipPromo({
          code: null,
          percent: Number(data[0].discount_percent),
          max: Number(data[0].max_discount),
        });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm]);

  // -------- Submit --------
  const submitOrder = async () => {
    if (orderType === "dine_in") {
      if (!tableNumber.trim()) return toast.error("Vui lòng nhập số bàn!");
    } else {
      if (!name.trim() || !phone.trim() || !address.trim()) {
        return toast.error("Vui lòng nhập đầy đủ thông tin!");
      }
      if (!customerCoords) {
        return toast.error("Vui lòng xác nhận vị trí (GPS hoặc tra địa chỉ)!");
      }
    }

    setSubmitting(true);
    try {
      const createdCodes: string[] = [];
      let firstOrder: any = null;

      // Retail flow removed
      if (false) {
      } else {
        // ===== FOOD or DINE_IN: single order =====
        const shipFee = foodShipping?.feeFinal ?? 0;
        const shipOrig = foodShipping?.feeOriginal ?? 0;

        // VALIDATE store_id exists in DB to prevent FK violation
        let validStoreId: string | null = null;
        let validStoreName: string | null = null;
        if (cartStore.storeId) {
          const { data: storeCheck } = await api
            .from("stores")
            .select("id, name")
            .eq("id", cartStore.storeId)
            .maybeSingle();
          if (storeCheck) {
            validStoreId = storeCheck.id;
            validStoreName = storeCheck.name;
          } else {
            throw new Error("Cửa hàng không còn tồn tại. Vui lòng xóa giỏ và đặt lại.");
          }
        }

        const orderPayload: any = {
          id: crypto.randomUUID(),
          customer_name: orderType === "dine_in" ? `Bàn ${tableNumber}` : name.trim(),
          phone: orderType === "dine_in" ? "tai-quan" : phone.trim(),
          address: orderType === "dine_in"
            ? `Ăn tại quán - Bàn ${tableNumber}`
            : (confirmedAddress || address.trim()),
          address_note: orderType === "dine_in" ? null : (addressNote.trim() || null),
          subtotal,
          discount,
          total: Math.max(0, subtotal - discount) + shipFee,
          voucher_code: appliedVoucher,
          note: note.trim() || null,
          order_code: "TEMP",
          order_type: orderType === "dine_in" ? "dine_in" : "food",
          table_number: orderType === "dine_in" ? tableNumber.trim() : null,
          store_id: validStoreId,
          store_name: validStoreName,
          warehouse_id: null,
          warehouse_name: null,
          shipping_fee: shipFee,
          shipping_fee_original: shipOrig,
          shipping_discount: shipOrig - shipFee,
          shipping_promo_code: shipPromo?.code ?? null,
          distance_km: foodShipping?.distanceKm ?? null,
          customer_lat: customerCoords?.lat ?? null,
          customer_lng: customerCoords?.lng ?? null,
        };

        const { error: orderError } = await api.from("orders").insert(orderPayload);
        if (orderError) throw orderError;

        const orderItems = items.map((i) => ({
          order_id: orderPayload.id,
          product_name: i.product.name,
          price: i.product.price + i.addons.reduce((s, a) => s + a.price, 0),
          quantity: i.quantity,
          unit: i.product.unit,
          item_note: i.itemNote || null,
          addons_json: i.addons.length > 0 ? JSON.stringify(i.addons) : null,
        }));
        const { error: itemsError } = await api.from("order_items").insert(orderItems);
        if (itemsError) throw itemsError;

        const receipt = await lookupOrderAfterSubmit(orderPayload.id, orderPayload.phone);
        const order = receipt?.order;
        if (!order) throw new Error("Không thể tải thông tin đơn hàng vừa tạo.");

        createdCodes.push(order.order_code);
        firstOrder = order;
      }

      // Save phone + name + codes to localStorage for next visit
      if (orderType !== "dine_in") {
        try {
          localStorage.setItem("shophome_phone", phone.trim());
          localStorage.setItem("shophome_name", name.trim());
        } catch {}
        // Save the full delivery address into the address book so the customer
        // can pick it again next time without re-entering anything.
        if (customerCoords) {
          saveAddress({
            label: name.trim(),
            name: name.trim(),
            phone: phone.trim(),
            address: confirmedAddress || address.trim(),
            addressNote: addressNote.trim(),
            lat: customerCoords.lat,
            lng: customerCoords.lng,
          });
        }
      }
      saveOrderCodes(createdCodes);

      // Clear the cart immediately so it doesn't reappear if the user goes back
      clearCart();
      onOpenChange(false);
      // If multiple orders created, go to MyOrders. Otherwise, success page for the one.
      if (createdCodes.length > 1) {
        toast.success(`Đã tạo ${createdCodes.length} đơn hàng!`);
        navigate(`/don-hang-cua-toi`);
      } else {
        navigate(`/dat-hang-thanh-cong?code=${firstOrder.order_code}&id=${firstOrder.id}`);
      }
    } catch (e: any) {
      toast.error(e?.message || "Có lỗi khi đặt hàng!");
    } finally {
      setSubmitting(false);
    }
  };

  const resetState = () => {
    setShowForm(false);
    setName(""); setPhone(""); setAddress(""); setNote("");
    setVoucherCode(""); setDiscount(0); setAppliedVoucher(null);
    setShipPromoCode(""); setShipPromo(null);
    setOrderType("takeaway"); setTableNumber("");
    setCustomerCoords(null); setConfirmedAddress("");
  };

  useEffect(() => {
    if (orderType === "dine_in") setCustomerCoords(null);
  }, [orderType]);

  // Auto-fill table from QR scan: force "Ăn tại quán" + lock the table input
  useEffect(() => {
    if (open && lockedFromQR && qrTableNumber) {
      setOrderType("dine_in");
      setTableNumber(qrTableNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lockedFromQR, qrTableNumber]);

  // --- Renderers ---
  const renderShipBadge = (orig: number, final: number, freeReason: string | null) => {
    if (final === 0) {
      return (
        <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400 font-semibold">
          <Gift className="w-3.5 h-3.5" />
          {orig > 0 ? <><span className="line-through text-muted-foreground font-normal">{formatPrice(orig)}</span> Miễn phí</> : "Miễn phí"}
          {freeReason === "radius" && <span className="text-[10px] text-muted-foreground">(gần)</span>}
          {freeReason === "min_order" && <span className="text-[10px] text-muted-foreground">(đủ điều kiện)</span>}
          {freeReason === "promo" && <span className="text-[10px] text-muted-foreground">(KM)</span>}
        </span>
      );
    }
    if (orig > final) {
      return (
        <span>
          <span className="line-through text-muted-foreground mr-1">{formatPrice(orig)}</span>
          <span className="font-semibold">{formatPrice(final)}</span>
        </span>
      );
    }
    return <span>{formatPrice(final)}</span>;
  };

  return (
    <SheetContent className="w-full sm:max-w-md flex flex-col p-0 [&>button:last-child]:hidden" onCloseAutoFocus={() => resetState()}>
      {/* Custom close button — large, prominent, always visible */}
      <button
        type="button"
        onClick={() => onOpenChange(false)}
        aria-label="Đóng giỏ hàng"
        className="absolute right-3 top-3 z-50 flex items-center gap-1.5 px-4 h-10 rounded-full bg-destructive text-destructive-foreground shadow-lg hover:opacity-90 transition-opacity text-sm font-semibold"
      >
        <span>Đóng</span>
        <span className="text-lg leading-none">✕</span>
      </button>

      <div className="px-6 pt-6 pb-2">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ShoppingCart className="w-5 h-5" /> Giỏ hàng ({totalItems})
          </SheetTitle>
          {cartStore.storeName && (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Store className="w-3 h-3" /> Đang đặt tại: <strong className="text-primary">{cartStore.storeName}</strong>
            </p>
          )}
          {isRetail && (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              🛒 Đặt hàng <strong className="text-primary">Bán lẻ</strong> – tự động chọn kho gần nhất
            </p>
          )}
        </SheetHeader>
      </div>

      <div className="flex-1 flex flex-col min-h-0 px-6 pb-6">

      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 text-muted-foreground">
          <ShoppingCart className="w-16 h-16 opacity-30" />
          <p>Giỏ hàng trống</p>
          <Button onClick={() => onOpenChange(false)} size="lg" className="gap-2">
            ← Tiếp tục mua hàng
          </Button>
        </div>
      ) : showForm ? (
        <div className="flex-1 overflow-auto space-y-4 py-4">
          {/* Order type toggle for food */}
          {isFoodOrder && !lockedFromQR && (
            <div className="space-y-2">
              <h3 className="font-semibold text-foreground text-sm">Hình thức đặt hàng</h3>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setOrderType("dine_in")} className={`p-3 rounded-lg border text-sm font-medium transition-colors ${orderType === "dine_in" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>🍽️ Ăn tại quán</button>
                <button onClick={() => setOrderType("takeaway")} className={`p-3 rounded-lg border text-sm font-medium transition-colors ${orderType === "takeaway" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>🛵 Giao tới</button>
              </div>
            </div>
          )}

          {orderType === "dine_in" ? (
            <div className="space-y-3">
              <h3 className="font-semibold text-foreground">Số bàn</h3>
              {lockedFromQR && (
                <div className="bg-primary/10 border border-primary/30 rounded p-2 text-xs text-foreground flex items-center gap-2">
                  <span className="text-base">🔒</span>
                  <span>Bạn đã quét QR <strong>Bàn {qrTableNumber}</strong> — số bàn đã được khóa để tránh nhầm lẫn.</span>
                </div>
              )}
              <Input
                placeholder="Nhập số bàn *"
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                readOnly={lockedFromQR}
                disabled={lockedFromQR}
              />
              <Textarea placeholder="Ghi chú (không bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[60px]" />
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="font-semibold text-foreground">Thông tin nhận hàng</h3>
              {/* Saved address quick-pick — only renders if there are saved entries */}
              <AddressBookPicker onPick={handlePickSavedAddress} />
              <Input placeholder="Họ và tên *" value={name} onChange={(e) => setName(e.target.value)} />
              <Input placeholder="Số điện thoại *" value={phone} onChange={(e) => setPhone(e.target.value)} />

              <div className="space-y-2">
                <Input
                  placeholder="Địa chỉ nhận hàng *"
                  value={address}
                  readOnly
                  onClick={() => setMapPickerOpen(true)}
                  className="cursor-pointer"
                />
                <Button
                  type="button"
                  variant={customerCoords ? "outline" : "default"}
                  size="sm"
                  onClick={() => setMapPickerOpen(true)}
                  className="w-full"
                >
                  <MapPin className="w-4 h-4 mr-1" />
                  {customerCoords ? "📍 Đổi vị trí trên bản đồ" : "Chọn vị trí trên bản đồ"}
                </Button>

              {customerCoords && (
                <CollapsibleMap
                  showRoute={!!(isFoodOrder && foodStoreInfo?.latitude != null && foodStoreInfo?.longitude != null)}
                  start={
                    isFoodOrder && foodStoreInfo?.latitude != null && foodStoreInfo?.longitude != null
                      ? { lat: Number(foodStoreInfo.latitude), lng: Number(foodStoreInfo.longitude) }
                      : null
                  }
                  end={{ lat: customerCoords.lat, lng: customerCoords.lng }}
                  confirmedAddress={confirmedAddress}
                />
              )}
              </div>

              <Textarea
                placeholder="📝 Ghi chú địa chỉ cho shipper (vd: cổng xanh, hẻm cụt, tầng 3...)"
                value={addressNote}
                onChange={(e) => {
                  setAddressNote(e.target.value);
                  try { localStorage.setItem("shophome_address_note", e.target.value); } catch {}
                }}
                className="min-h-[50px]"
              />
              <Textarea placeholder="Ghi chú đơn hàng (không bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[60px]" />
            </div>
          )}

          {/* Shipping promo (only for delivery) */}
          {orderType === "takeaway" && (
            <div className="space-y-2 border-t pt-3">
              <h3 className="font-semibold text-foreground text-sm">Mã giảm giá phí ship</h3>
              <div className="flex gap-2">
                <Input placeholder="Mã KM ship" value={shipPromoCode} onChange={(e) => setShipPromoCode(e.target.value)} className="flex-1" />
                <Button variant="outline" size="sm" onClick={applyShipPromo}>
                  <Tag className="w-4 h-4 mr-1" /> Áp dụng
                </Button>
              </div>
              {shipPromo && (
                <p className="text-xs text-green-600 dark:text-green-400">
                  ✓ Giảm {shipPromo.percent}% phí ship{shipPromo.max > 0 ? ` (tối đa ${formatPrice(shipPromo.max)})` : ""}
                  {shipPromo.code && ` – mã ${shipPromo.code}`}
                </p>
              )}
            </div>
          )}

          {/* RETAIL: no available store at all */}
          {isRetail && orderType === "takeaway" && customerCoords && retailSubOrders.length === 0 && (
            <div className="border-t pt-3">
              <div className="bg-destructive/10 border border-destructive/30 rounded p-3 text-xs space-y-2">
                <p className="font-semibold text-destructive">⚠️ Không thể đặt hàng tại vị trí này</p>
                {retailSplit?.unavailable.length ? (
                  retailSplit.unavailable.map((it) => (
                    <UnavailableItemBlock
                      key={it.product.id}
                      item={it}
                      alternatives={retailSplit.alternativesByItem[it.product.id] || []}
                      onAccept={(whId) => setAcceptedFarItems(prev => ({ ...prev, [it.product.id]: whId }))}
                    />
                  ))
                ) : (
                  <p className="text-destructive">Chưa có kho bán lẻ nào trong phạm vi giao đến vị trí này.</p>
                )}
              </div>
            </div>
          )}

          {/* RETAIL multi-store summary */}
          {isRetail && orderType === "takeaway" && customerCoords && retailSubOrders.length > 0 && (
            <div className="border-t pt-3 space-y-3">
              <h3 className="font-semibold text-foreground text-sm">📦 Đơn hàng tách theo kho ({retailSubOrders.length})</h3>
              {retailSubOrders.map((sub, idx) => (
                <div key={idx} className="border rounded-lg p-3 space-y-2 bg-muted/30">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-sm text-primary flex items-center gap-1">
                        <Store className="w-3.5 h-3.5" /> {sub.store.name}
                      </p>
                      <p className="text-xs text-muted-foreground">📏 {sub.shipping.distanceKm.toFixed(2)} km (đường thực tế)</p>
                    </div>
                  </div>
                  {sub.store.latitude != null && sub.store.longitude != null && (
                    <RouteMap
                      start={{ lat: Number(sub.store.latitude), lng: Number(sub.store.longitude) }}
                      end={{ lat: customerCoords.lat, lng: customerCoords.lng }}
                      height={160}
                    />
                  )}
                  {sub.items.map((it, i) => (
                    <div key={i} className="flex justify-between text-xs">
                      <span>{it.product.name} × {it.quantity}</span>
                      <span>{formatPrice(getItemTotal(it))}</span>
                    </div>
                  ))}
                  <div className="border-t pt-1.5 space-y-0.5 text-xs">
                    <div className="flex justify-between"><span>Tạm tính:</span><span>{formatPrice(sub.subtotal)}</span></div>
                    {!sub.shipping.outOfRange && (
                      <div className="flex justify-between items-center">
                        <span>Phí ship:</span>
                        {renderShipBadge(sub.shipping.feeOriginal, sub.shipping.feeFinal, sub.shipping.freeReason)}
                      </div>
                    )}
                    {sub.shipping.outOfRange && (
                      <FarAwayContactBlock
                        distanceKm={sub.shipping.distanceKm}
                        contact_phone={sub.store.contact_phone}
                        zalo_link={sub.store.zalo_link}
                        messenger_link={sub.store.messenger_link}
                      />
                    )}
                  </div>
                </div>
              ))}
              {retailSplit?.unavailable && retailSplit.unavailable.length > 0 && (
                <div className="bg-destructive/10 border border-destructive/30 rounded p-3 text-xs space-y-2">
                  <p className="font-semibold text-destructive">⚠️ Các sản phẩm sau cần xử lý:</p>
                  {retailSplit.unavailable.map((it) => (
                    <UnavailableItemBlock
                      key={it.product.id}
                      item={it}
                      alternatives={retailSplit.alternativesByItem[it.product.id] || []}
                      onAccept={(whId) => setAcceptedFarItems(prev => ({ ...prev, [it.product.id]: whId }))}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* FOOD or DINE_IN summary */}
          {!isRetail && (
            <div className="border-t pt-3 space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="text-sm space-y-0.5">
                  <div className="flex justify-between">
                    <span>{item.product.name} × {item.quantity}</span>
                    <span>{formatPrice(getItemTotal(item))}</span>
                  </div>
                  {item.addons.length > 0 && <p className="text-xs text-muted-foreground pl-2">+ {item.addons.map(a => a.name).join(", ")}</p>}
                  {item.itemNote && <p className="text-xs text-muted-foreground pl-2">📝 {item.itemNote}</p>}
                </div>
              ))}
              <div className="border-t pt-2 space-y-1 text-sm">
                <div className="flex justify-between"><span>Tạm tính:</span><span>{formatPrice(subtotal)}</span></div>
                {discount > 0 && <div className="flex justify-between text-primary"><span>Giảm:</span><span>-{formatPrice(discount)}</span></div>}
                {foodShipping && orderType === "takeaway" && !foodShipping.outOfRange && (
                  <div className="flex justify-between items-center">
                    <span>Phí ship ({foodShipping.distanceKm.toFixed(2)} km):</span>
                    {renderShipBadge(foodShipping.feeOriginal, foodShipping.feeFinal, foodShipping.freeReason)}
                  </div>
                )}
                {foodShipping?.outOfRange && (
                  <FarAwayContactBlock
                    distanceKm={foodShipping.distanceKm}
                    contact_phone={foodStoreInfo?.contact_phone}
                    zalo_link={foodStoreInfo?.zalo_link}
                    messenger_link={foodStoreInfo?.messenger_link}
                  />
                )}
              </div>
            </div>
          )}

          {/* Grand total */}
          <div className="border-t pt-3 space-y-1 text-sm">
            {discount > 0 && (
              <div className="flex justify-between text-primary"><span>Giảm giá ({appliedVoucher}):</span><span>-{formatPrice(discount)}</span></div>
            )}
            {isRetail && retailTotalShipOriginal > retailTotalShip && (
              <div className="flex justify-between text-green-600 dark:text-green-400">
                <span>Tiết kiệm ship:</span>
                <span>-{formatPrice(retailTotalShipOriginal - retailTotalShip)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-base">
              <span>Tổng cộng:</span>
              <span className="text-primary">{formatPrice(totalAfterAll)}</span>
            </div>
          </div>

          <Button
            onClick={submitOrder}
            disabled={
              submitting ||
              (isRetail && orderType === "takeaway" && (!customerCoords || retailSubOrders.length === 0 || retailSubOrders.some(o => o.shipping.outOfRange) || !!retailSplit?.unavailable.length)) ||
              (isFoodOrder && orderType === "takeaway" && (foodShipping?.outOfRange ?? false))
            }
            className="w-full"
            size="lg"
          >
            {submitting ? "Đang xử lý..." : isRetail && retailSubOrders.length > 1 ? `Đặt ${retailSubOrders.length} đơn hàng` : "Xác nhận đặt hàng"}
          </Button>
          <Button variant="ghost" onClick={() => setShowForm(false)} className="w-full">← Quay lại</Button>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-auto space-y-3 py-4">
            {items.map((item, idx) => {
              const canEdit = isFoodOrder && !!item.product.store_id;
              return (
                <div key={idx} className="flex items-center gap-3 p-2 rounded-md border">
                  <button
                    type="button"
                    onClick={() => canEdit && setEditIndex(idx)}
                    disabled={!canEdit}
                    className="w-12 h-12 rounded overflow-hidden bg-muted flex-shrink-0 disabled:cursor-default"
                    title={canEdit ? "Sửa món thêm / ghi chú" : undefined}
                  >
                    {(item.product.images?.[0] || item.product.image_url) ? (
                      <img src={item.product.images?.[0] || item.product.image_url!} alt={item.product.name} className="w-full h-full object-cover" />
                    ) : <div className="w-full h-full" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => canEdit && setEditIndex(idx)}
                      disabled={!canEdit}
                      className="text-left w-full disabled:cursor-default"
                    >
                      <p className="text-sm font-medium truncate">{item.product.name}</p>
                      {item.addons.length > 0 && <p className="text-xs text-muted-foreground truncate">+ {item.addons.map(a => a.name).join(", ")}</p>}
                      <p className="text-xs text-primary font-semibold">{formatPrice(item.product.price + item.addons.reduce((s, a) => s + a.price, 0))}{item.product.unit}</p>
                      {item.itemNote && <p className="text-xs text-muted-foreground truncate">📝 {item.itemNote}</p>}
                    </button>
                  </div>
                  {canEdit && (
                    <button
                      onClick={() => setEditIndex(idx)}
                      className="text-primary hover:bg-primary/10 rounded p-1"
                      title="Sửa món thêm / ghi chú"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  <div className="flex items-center gap-1">
                    <button onClick={() => updateQuantity(item.product.id, item.quantity - 1, item.addons)} className="w-7 h-7 rounded border flex items-center justify-center hover:bg-muted"><Minus className="w-3 h-3" /></button>
                    <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                    <button onClick={() => updateQuantity(item.product.id, item.quantity + 1, item.addons)} className="w-7 h-7 rounded border flex items-center justify-center hover:bg-muted"><Plus className="w-3 h-3" /></button>
                  </div>
                  <button onClick={() => removeFromCart(item.product.id, item.addons)} className="text-destructive hover:bg-destructive/10 rounded p-1"><Trash2 className="w-4 h-4" /></button>
                </div>
              );
            })}
          </div>
          <div className="border-t pt-4 space-y-3">
            <div className="flex gap-2">
              <Input placeholder="Mã giảm giá" value={voucherCode} onChange={(e) => setVoucherCode(e.target.value)} className="flex-1" />
              <Button variant="outline" onClick={applyVoucher} size="sm"><Tag className="w-4 h-4 mr-1" /> Áp dụng</Button>
            </div>
            {appliedVoucher && <p className="text-xs text-primary">✓ Đã áp dụng: {appliedVoucher} (-{formatPrice(discount)})</p>}
            <div className="flex justify-between text-base font-bold">
              <span>Tạm tính:</span>
              <span className="text-primary">{formatPrice(subtotal - discount)}</span>
            </div>
            <Button onClick={() => setShowForm(true)} className="w-full" size="lg">Đặt hàng</Button>
          </div>
        </>
      )}
      <MapPickerDialog
        open={mapPickerOpen}
        onOpenChange={setMapPickerOpen}
        initialLat={customerCoords?.lat}
        initialLng={customerCoords?.lng}
        onConfirm={handlePickLocation}
        title="Chọn vị trí giao hàng"
        description="Kéo pin hoặc tìm địa chỉ trên OpenStreetMap. Vị trí dùng để tính phí ship và chỉ đường cho shipper."
      />

      {/* Edit món in cart — only for food orders that have a store */}
      {editIndex !== null && items[editIndex] && (
        <ProductDetailModal
          open={editIndex !== null}
          onOpenChange={(v) => { if (!v) setEditIndex(null); }}
          product={items[editIndex].product}
          addons={storeAddons}
          editMode
          initialAddons={items[editIndex].addons}
          initialNote={items[editIndex].itemNote}
          onSaveEdit={({ addons, note }) => {
            updateItemAt(editIndex, addons, note);
            toast.success("Đã cập nhật món!");
            setEditIndex(null);
          }}
        />
      )}
      </div>
    </SheetContent>
  );
}

// ===== Sub-component: unavailable item with farther-warehouse alternatives =====
function UnavailableItemBlock({
  item,
  alternatives,
  onAccept,
}: {
  item: CartItem;
  alternatives: { warehouse: { id: string; name: string; zalo_link?: string | null; messenger_link?: string | null; contact_phone?: string | null }; distanceKm: number }[];
  onAccept: (warehouseId: string) => void;
}) {
  const nearestAlt = alternatives[0];
  return (
    <div className="border border-destructive/30 rounded p-2 bg-background/50 space-y-1.5">
      <p className="font-medium text-foreground">📦 {item.product.name} × {item.quantity}</p>
      {nearestAlt ? (
        <>
          <p className="text-muted-foreground">
            Còn hàng ở kho <strong className="text-foreground">{nearestAlt.warehouse.name}</strong>{" "}
            (xa hơn ~{nearestAlt.distanceKm.toFixed(1)} km, có thể vượt phạm vi giao thường)
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="default" className="h-7 text-xs" onClick={() => onAccept(nearestAlt.warehouse.id)}>
              ✓ Đồng ý đặt từ kho này
            </Button>
            {nearestAlt.warehouse.zalo_link && (
              <a href={nearestAlt.warehouse.zalo_link} target="_blank" rel="noopener noreferrer">
                <Button size="sm" variant="outline" className="h-7 text-xs">💬 Zalo</Button>
              </a>
            )}
            {nearestAlt.warehouse.messenger_link && (
              <a href={nearestAlt.warehouse.messenger_link} target="_blank" rel="noopener noreferrer">
                <Button size="sm" variant="outline" className="h-7 text-xs">💬 Messenger</Button>
              </a>
            )}
            {nearestAlt.warehouse.contact_phone && (
              <a href={`tel:${nearestAlt.warehouse.contact_phone}`}>
                <Button size="sm" variant="outline" className="h-7 text-xs">📞 Gọi</Button>
              </a>
            )}
          </div>
        </>
      ) : (
        <p className="text-destructive">Hết hàng tại tất cả kho. Vui lòng liên hệ cửa hàng để được hỗ trợ.</p>
      )}
    </div>
  );
}

// ===== Sub-component: distance > max_distance — hide ship fee, show contact buttons =====
function FarAwayContactBlock({
  distanceKm,
  contact_phone,
  zalo_link,
  messenger_link,
}: {
  distanceKm: number;
  contact_phone?: string | null;
  zalo_link?: string | null;
  messenger_link?: string | null;
}) {
  const hasAnyContact = !!(contact_phone || zalo_link || messenger_link);
  return (
    <div className="border border-destructive/40 bg-destructive/10 rounded p-2 space-y-2 text-xs">
      <div className="flex items-start gap-1.5">
        <AlertTriangle className="w-4 h-4 text-destructive flex-shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-semibold text-destructive">
            Vị trí của bạn quá xa phạm vi giao hàng hỏa tốc.
          </p>
          <p className="text-muted-foreground">
            Khoảng cách ~{distanceKm.toFixed(1)} km. Vui lòng liên hệ trực tiếp với shop để được giao chành xe.
          </p>
        </div>
      </div>
      {hasAnyContact ? (
        <div className="flex flex-wrap gap-1.5">
          {zalo_link && (
            <a href={zalo_link} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="default" className="h-7 text-xs gap-1">
                <MessageCircle className="w-3 h-3" /> Zalo giao chành xe
              </Button>
            </a>
          )}
          {messenger_link && (
            <a href={messenger_link} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
                <MessageCircle className="w-3 h-3" /> Messenger
              </Button>
            </a>
          )}
          {contact_phone && (
            <a href={`tel:${contact_phone}`}>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Phone className="w-3 h-3" /> Gọi shop
              </Button>
            </a>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground italic">Shop chưa cập nhật thông tin liên hệ.</p>
      )}
    </div>
  );
}

// ===== Sub-component: collapsible map preview — hidden by default after picking
// (shows confirmed address + a "Xem bản đồ" toggle so it doesn't crowd the cart) =====
function CollapsibleMap({
  showRoute,
  start,
  end,
  confirmedAddress,
}: {
  showRoute: boolean;
  start: { lat: number; lng: number } | null;
  end: { lat: number; lng: number };
  confirmedAddress: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="flex items-start justify-between gap-2 bg-muted/40 border rounded-md p-2">
        <p className="text-xs flex-1">
          📌 <strong className="text-foreground">{confirmedAddress || "Đã chọn vị trí"}</strong>
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 text-xs px-2 flex-shrink-0"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Ẩn bản đồ" : "Xem bản đồ"}
        </Button>
      </div>
      {open && (
        <>
          {showRoute && start ? (
            <RouteMap start={start} end={end} height={180} />
          ) : (
            <MapPreview lat={end.lat} lng={end.lng} />
          )}
        </>
      )}
    </div>
  );
}
