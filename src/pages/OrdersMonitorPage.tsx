import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  ArrowLeft,
  ShoppingBag,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  MapPin,
  CheckCircle2,
  Bell,
  BellOff,
  MoreVertical,
} from "lucide-react";
import { formatPrice } from "@/lib/cart-store";
import {
  isPushSupported,
  subscribeToPush,
  unsubscribeFromPush,
  getCurrentPushEndpoint,
} from "@/lib/push-client";

const ORDER_STATUSES = [
  { value: "pending", label: "⏳ Chưa xử lý" },
  { value: "processing", label: "🔄 Đang chuẩn bị" },
  { value: "shipping", label: "🚚 Đang giao" },
  { value: "processed", label: "✅ Đã giao" },
  { value: "cancelled", label: "❌ Đã hủy" },
];

const SOUND_KEY = "shophome_monitor_sound";
const SOUND_VARIANT_KEY = "shophome_monitor_sound_variant";

// Sound variants — admin can pick the bell tone they like.
type SoundVariant = "classic" | "chime" | "alarm" | "ding";
const SOUND_VARIANTS: { value: SoundVariant; label: string; tones: { freq: number; start: number; dur: number }[] }[] = [
  {
    value: "classic",
    label: "🔔 Cổ điển",
    tones: [
      { freq: 800, start: 0, dur: 0.4 },
      { freq: 1000, start: 0.25, dur: 0.4 },
      { freq: 1200, start: 0.5, dur: 0.5 },
    ],
  },
  {
    value: "chime",
    label: "🎵 Chuông gió",
    tones: [
      { freq: 1318, start: 0, dur: 0.5 },
      { freq: 1567, start: 0.2, dur: 0.5 },
      { freq: 2093, start: 0.5, dur: 0.7 },
    ],
  },
  {
    value: "alarm",
    label: "🚨 Báo động",
    tones: [
      { freq: 1500, start: 0, dur: 0.15 },
      { freq: 1500, start: 0.2, dur: 0.15 },
      { freq: 1500, start: 0.4, dur: 0.15 },
      { freq: 1500, start: 0.6, dur: 0.15 },
      { freq: 1500, start: 0.8, dur: 0.15 },
    ],
  },
  {
    value: "ding",
    label: "🛎️ Ding-dong",
    tones: [
      { freq: 988, start: 0, dur: 0.6 },
      { freq: 784, start: 0.4, dur: 0.7 },
    ],
  },
];

export default function OrdersMonitorPage() {
  const { mode: paramMode } = useParams<{ mode: "food" | "retail" }>();
  const location = useLocation();
  const inferredMode: "food" | "retail" =
    paramMode === "retail" || location.pathname.includes("ban-le") ? "retail" : "food";
  const orderMode = inferredMode;
  const isFood = orderMode === "food";

  const queryClient = useQueryClient();
  const [orderTab, setOrderTab] = useState("pending");
  const [storeFilter, setStoreFilter] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.get("store") || params.get("warehouse") || "all";
  });
  // Type filter: "all" / "takeaway" / specific table number (e.g. "5")
  const [typeFilter, setTypeFilter] = useState<"all" | "takeaway" | string>("all");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem(SOUND_KEY) !== "false");
  const [soundVariant, setSoundVariant] = useState<SoundVariant>(() => {
    const v = localStorage.getItem(SOUND_VARIANT_KEY) as SoundVariant | null;
    return v && SOUND_VARIANTS.some((s) => s.value === v) ? v : "classic";
  });
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [ringing, setRinging] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const soundVariantRef = useRef(soundVariant);
  const ringingRef = useRef(false);
  const ringTimerRef = useRef<number | null>(null);

  // Push subscription state
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    localStorage.setItem(SOUND_KEY, String(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    soundVariantRef.current = soundVariant;
    localStorage.setItem(SOUND_VARIANT_KEY, soundVariant);
  }, [soundVariant]);

  const playPing = useCallback(() => {
    try {
      let ctx = audioCtxRef.current;
      if (!ctx) {
        ctx = new AudioContext();
        audioCtxRef.current = ctx;
      }
      if (ctx.state === "suspended") ctx.resume();
      const variant = SOUND_VARIANTS.find((s) => s.value === soundVariantRef.current) ?? SOUND_VARIANTS[0];
      for (const t of variant.tones) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = t.freq;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.6, ctx.currentTime + t.start);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + t.start + t.dur);
        osc.start(ctx.currentTime + t.start);
        osc.stop(ctx.currentTime + t.start + t.dur);
      }
    } catch (e) {
      console.error("Sound error:", e);
    }
  }, []);

  const stopRinging = useCallback(() => {
    ringingRef.current = false;
    if (ringTimerRef.current !== null) {
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    setRinging(false);
  }, []);

  const startRinging = useCallback(() => {
    if (!soundEnabledRef.current) return;
    if (ringingRef.current) return;
    ringingRef.current = true;
    setRinging(true);
    const loop = () => {
      if (!ringingRef.current) return;
      playPing();
      ringTimerRef.current = window.setTimeout(loop, 2000);
    };
    loop();
  }, [playPing]);

  useEffect(() => {
    const handler = () => {
      if (ringingRef.current) {
        stopRinging();
        toast.info("🔕 Đã tắt chuông — sẽ kêu lại khi có đơn mới");
      }
    };
    const opts = { capture: true } as AddEventListenerOptions;
    window.addEventListener("pointerdown", handler, opts);
    window.addEventListener("keydown", handler, opts);
    window.addEventListener("touchstart", handler, opts);
    return () => {
      window.removeEventListener("pointerdown", handler, opts);
      window.removeEventListener("keydown", handler, opts);
      window.removeEventListener("touchstart", handler, opts);
    };
  }, [stopRinging]);

  useEffect(() => () => stopRinging(), [stopRinging]);

  const unlockAudio = () => {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    if (audioCtxRef.current.state === "suspended") audioCtxRef.current.resume();
    playPing();
    setAudioUnlocked(true);
    toast.success("🔔 Đã bật chuông báo đơn!");
  };

  // --- Stores / warehouses ---
  const { data: stores = [] } = useQuery({
    queryKey: ["monitor-stores"],
    queryFn: async () => {
      const { data } = await api.from("stores").select("*").order("created_at");
      return data ?? [];
    },
  });

  const warehouses: any[] = [];

  // --- Orders ---
  // When user picks a specific tile (table or "takeaway"), show all ACTIVE statuses
  // (pending/processing/shipping) so they don't think the table is empty just because
  // the order moved off "pending". The "Xem lại đơn" dropdown only applies to the
  // overall "Tất cả" view.
  const useActiveBundle = storeFilter !== "all" && typeFilter !== "all";
  const ACTIVE_STATUSES = ["pending", "processing", "shipping"];

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["monitor-orders", orderTab, orderMode, useActiveBundle],
    queryFn: async () => {
      let q = api.from("orders").select("*").order("created_at", { ascending: false });
      if (useActiveBundle) {
        q = q.in("status", ACTIVE_STATUSES);
      } else {
        q = q.eq("status", orderTab);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const modeOrders = orders.filter((o: any) => {
    if (orderMode === "retail") return !o.store_id;
    return !!o.store_id;
  });

  const filteredByStore =
    storeFilter === "all"
      ? modeOrders
      : orderMode === "retail"
      ? modeOrders.filter((o: any) => o.warehouse_id === storeFilter)
      : modeOrders.filter((o: any) => o.store_id === storeFilter);

  // FIX: food orders have order_type "food" or "takeaway" (legacy/new) for delivery,
  // and "dine_in" for ăn tại quán. Treat anything that's not dine_in as takeaway.
  const filteredOrders =
    storeFilter !== "all" && typeFilter !== "all"
      ? filteredByStore.filter((o: any) => {
          const t = o.order_type ?? "takeaway";
          if (typeFilter === "takeaway") return t !== "dine_in";
          // typeFilter is a table number string
          return t === "dine_in" && String(o.table_number ?? "") === typeFilter;
        })
      : filteredByStore;

  // Stable cache key: join sorted order IDs into a string so React Query
  // doesn't refetch on every render (array reference would change otherwise).
  const orderIdsKey = (orders as any[]).map((o) => o.id).sort().join(",");
  const { data: allItems = [] } = useQuery({
    queryKey: ["monitor-order-items", orderIdsKey],
    queryFn: async () => {
      if (orders.length === 0) return [];
      const { data } = await api
        .from("order_items")
        .select("*")
        .in("order_id", (orders as any[]).map((o) => o.id));
      return data ?? [];
    },
    enabled: orders.length > 0,
  });

  // Pending orders for the current store — used to show badges on the table tiles
  // (so admin sees which table just placed a new order without switching tabs).
  const { data: pendingForStore = [] } = useQuery({
    queryKey: ["monitor-pending-by-store", orderMode, storeFilter],
    queryFn: async () => {
      if (storeFilter === "all") return [];
      const col: "store_id" = "store_id";
      const { data } = await api
        .from("orders")
        .select("id, order_type, table_number, status")
        .eq(col, storeFilter)
        .eq("status", "pending");
      return data ?? [];
    },
    enabled: storeFilter !== "all",
    refetchInterval: 5000,
  });

  // Build the table tiles based on the store's configured `table_count`
  // (set in Admin → Cửa hàng). Falls back to highest known table number if
  // some orders reference a higher table than configured.
  const knownTables = new Set<string>();
  for (const o of filteredByStore as any[]) {
    if (o.order_type === "dine_in" && o.table_number) {
      knownTables.add(String(o.table_number));
    }
  }
  for (const o of pendingForStore as any[]) {
    if (o.order_type === "dine_in" && o.table_number) {
      knownTables.add(String(o.table_number));
    }
  }
  const currentStore = isFood ? (stores as any[]).find((s) => s.id === storeFilter) : null;
  const configuredTables = currentStore?.table_count != null ? Number(currentStore.table_count) : 12;
  const maxTableNum = Math.max(
    configuredTables || 0,
    ...[...knownTables].map((t) => parseInt(t, 10)).filter((n) => !isNaN(n)),
  );
  const tableTiles = Array.from({ length: maxTableNum }, (_, i) => String(i + 1));
  // Pending counts per tile
  const shipPendingCount = (pendingForStore as any[]).filter(
    (o) => (o.order_type ?? "takeaway") !== "dine_in",
  ).length;
  const tablePendingCount = (tableNum: string) =>
    (pendingForStore as any[]).filter(
      (o) => o.order_type === "dine_in" && String(o.table_number ?? "") === tableNum,
    ).length;

  const updateOrder = useMutation({
    mutationFn: async ({ id, status, note }: { id: string; status?: string; note?: string }) => {
      const updates: { status?: string; note?: string } = {};
      if (status !== undefined) updates.status = status;
      if (note !== undefined) updates.note = note;
      const { error } = await api.from("orders").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Đã cập nhật!");
      queryClient.invalidateQueries({ queryKey: ["monitor-orders"] });
    },
  });

  // Realtime: only ring for orders that match this monitor + the current store filter
  useEffect(() => {
    const channel = api
      .channel(`monitor-${orderMode}-${storeFilter}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "orders" },
        (payload) => {
          const order = payload.new as any;
          const isOrderForThisMode =
            orderMode === "food" ? !!order.store_id : !order.store_id;
          if (!isOrderForThisMode) return;
          // Only ring when the new order belongs to the store/warehouse we're watching
          if (storeFilter !== "all") {
            const matches =
              orderMode === "retail"
                ? order.warehouse_id === storeFilter
                : order.store_id === storeFilter;
            if (!matches) {
              // refresh list silently — but don't ring/toast
              queryClient.invalidateQueries({ queryKey: ["monitor-orders"] });
              return;
            }
          }
          toast.success(`🔔 Đơn mới #${order.order_code}`, {
            description: `${order.customer_name} - ${formatPrice(Number(order.total))} — chạm màn hình để tắt chuông`,
            duration: 10000,
          });
          if (soundEnabledRef.current) startRinging();
          queryClient.invalidateQueries({ queryKey: ["monitor-orders"] });
        },
      )
      .subscribe();
    return () => {
      api.removeChannel(channel);
    };
  }, [orderMode, storeFilter, startRinging, queryClient]);

  // --- Push subscription state ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ep = await getCurrentPushEndpoint();
      if (!cancelled) setPushOn(!!ep);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const togglePush = async () => {
    if (!isPushSupported()) {
      toast.error("Trình duyệt không hỗ trợ thông báo đẩy.");
      return;
    }
    setPushBusy(true);
    try {
      if (pushOn) {
        await unsubscribeFromPush();
        setPushOn(false);
        toast.success("Đã tắt thông báo đẩy.");
      } else {
        const targetStoreId = storeFilter !== "all" ? storeFilter : null;
        const result = await subscribeToPush({
          storeId: targetStoreId,
          mode: orderMode,
        });
        if (result.ok === true) {
          setPushOn(true);
          toast.success(
            targetStoreId
              ? "✅ Đã bật thông báo cho cửa hàng này. Bạn sẽ nhận được báo đơn ngay cả khi tắt tab!"
              : "✅ Đã bật thông báo. Hãy chọn 1 cửa hàng cụ thể để chỉ nhận đơn của shop đó.",
          );
        } else {
          toast.error((result as { ok: false; reason: string }).reason);
        }
      }
    } finally {
      setPushBusy(false);
    }
  };

  const saveNote = (id: string) => {
    const note = noteInputs[id];
    if (note === undefined) return;
    updateOrder.mutate({ id, note: note.trim() });
  };

  const Icon = isFood ? UtensilsCrossed : ShoppingBag;

  // Title now includes the store name when watching a single store
  const currentStoreName =
    storeFilter !== "all"
      ? (isFood
          ? stores.find((s: any) => s.id === storeFilter)?.name
          : warehouses.find((w: any) => w.id === storeFilter)?.name) ?? null
      : null;
  const title = isFood
    ? currentStoreName
      ? `Theo dõi đơn cửa hàng (${currentStoreName})`
      : "Theo dõi đơn cửa hàng ăn"
    : currentStoreName
      ? `Theo dõi đơn bán lẻ (${currentStoreName})`
      : "Theo dõi đơn bán lẻ";

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground sticky top-0 z-10">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/admin">
              <Button size="sm" variant="ghost" className="text-primary-foreground hover:bg-primary-foreground/20">
                <ArrowLeft className="w-4 h-4 mr-1" /> Admin
              </Button>
            </Link>
            <Icon className="w-5 h-5 flex-shrink-0" />
            <h1 className="font-bold text-sm sm:text-base truncate">{title}</h1>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {ringing && (
              <span className="text-xs bg-destructive text-destructive-foreground px-2 py-1 rounded animate-pulse font-medium hidden sm:inline">
                🔔 Đang kêu
              </span>
            )}
            <Select value={soundVariant} onValueChange={(v) => setSoundVariant(v as SoundVariant)}>
              <SelectTrigger className="h-8 w-[110px] text-xs bg-primary-foreground/10 border-primary-foreground/30 text-primary-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SOUND_VARIANTS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <button
              onClick={togglePush}
              disabled={pushBusy}
              className="text-primary-foreground hover:bg-primary-foreground/20 rounded p-1.5 transition-colors disabled:opacity-50"
              title={pushOn ? "Tắt thông báo đẩy" : "Bật thông báo đẩy (báo cả khi tắt tab)"}
            >
              {pushOn ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
            </button>
            <button
              onClick={() => {
                setSoundEnabled((v) => {
                  if (v) stopRinging();
                  return !v;
                });
              }}
              className="text-primary-foreground hover:bg-primary-foreground/20 rounded p-1.5 transition-colors"
              title={soundEnabled ? "Tắt âm" : "Bật âm"}
            >
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {!audioUnlocked && (
        <div className="bg-accent/10 border-b">
          <div className="container mx-auto px-4 py-3 flex items-center justify-center">
            <Button onClick={unlockAudio} size="lg" className="gap-2 animate-pulse">
              <Volume2 className="w-5 h-5" /> Nhấn để Bật chuông báo đơn
            </Button>
          </div>
        </div>
      )}

      <main className="container mx-auto px-4 py-6 max-w-3xl space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">
              {typeFilter === "all"
                ? "📋 Tất cả đơn"
                : typeFilter === "takeaway"
                  ? "🛵 Đơn Ship"
                  : `🍽️ Bàn ${typeFilter}`}
            </p>
            <p className="text-xs text-muted-foreground">{filteredOrders.length} đơn</p>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="h-9 w-9 shrink-0">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Xem lại đơn</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {ORDER_STATUSES.map((s) => (
                <DropdownMenuItem key={s.value} onClick={() => { setOrderTab(s.value); setTypeFilter("all"); setExpandedOrderId(null); }}>
                  {s.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* When watching a single store: grid of tiles (Đơn Ship + each table).
            Click a tile to filter; pending count shows as a red badge. */}
        {storeFilter !== "all" ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
            <TileButton
              label="📋 Tất cả"
              active={typeFilter === "all"}
              count={pendingForStore.length}
              onClick={() => { setTypeFilter("all"); setExpandedOrderId(null); }}
            />
            <TileButton
              label="🛵 Đơn Ship"
              active={typeFilter === "takeaway"}
              count={shipPendingCount}
              onClick={() => { setTypeFilter("takeaway"); setExpandedOrderId(null); }}
            />
            {tableTiles.map((t) => (
              <TileButton
                key={t}
                label={`🍽️ Bàn ${t}`}
                active={typeFilter === t}
                count={tablePendingCount(t)}
                onClick={() => { setTypeFilter(t); setExpandedOrderId(null); }}
              />
            ))}
          </div>
        ) : (
          (isFood ? stores.length > 0 : warehouses.length > 0) && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-muted-foreground">
                {isFood ? "Lọc cửa hàng:" : "Lọc kho bán lẻ:"}
              </span>
              <Select value={storeFilter} onValueChange={setStoreFilter}>
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder={isFood ? "Chọn cửa hàng" : "Chọn kho"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{isFood ? "🏪 Tất cả cửa hàng" : "📦 Tất cả kho"}</SelectItem>
                  {(isFood ? stores : warehouses).map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )
        )}

        {isLoading ? (
          <div className="text-muted-foreground text-sm">Đang tải...</div>
        ) : filteredOrders.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground text-sm border-2 border-dashed rounded-xl">
            {useActiveBundle
              ? typeFilter === "takeaway"
                ? "Hiện chưa có đơn ship đang xử lý."
                : `Bàn ${typeFilter} hiện chưa có đơn nào đang xử lý.`
              : "Không có đơn hàng"}
          </div>
        ) : (
          filteredOrders.map((o: any) => {
            const oItems = allItems.filter((i: any) => i.order_id === o.id);
            const storeName = stores.find((s: any) => s.id === o.store_id)?.name;
            const warehouseName =
              o.warehouse_name ?? warehouses.find((w: any) => w.id === o.warehouse_id)?.name;
            const isDineIn = o.order_type === "dine_in";
            const subtotal = Number(o.subtotal ?? 0);
            const discount = Number(o.discount ?? 0);
            const shipFee = Number(o.shipping_fee ?? 0);
            const shipOrig = Number(o.shipping_fee_original ?? 0);
            const shipDiscount = Number(o.shipping_discount ?? Math.max(0, shipOrig - shipFee));
            const total = Number(o.total ?? 0);
            

            return (
              <div key={o.id} className="bg-card border rounded-xl shadow-sm overflow-hidden">
                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-primary text-base">#{o.order_code}</p>
                      <span className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded-full font-semibold ${
                        o.status === "pending" ? "bg-destructive/15 text-destructive" :
                        o.status === "processing" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
                        o.status === "shipping" ? "bg-blue-500/15 text-blue-700 dark:text-blue-400" :
                        o.status === "processed" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" :
                        "bg-muted text-muted-foreground"
                      }`}>
                        {ORDER_STATUSES.find((s) => s.value === o.status)?.label ?? o.status}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      {isDineIn ? `Bàn ${o.table_number}` : o.customer_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(o.created_at).toLocaleString("vi-VN")}
                      {storeName && <> · 🏪 {storeName}</>}
                      {warehouseName && !isFood && <> · 📦 {warehouseName}</>}
                    </p>
                  </div>

                  {isDineIn && o.status !== "processed" && o.status !== "cancelled" ? (
                    <Button
                      size="sm"
                      onClick={() => updateOrder.mutate({ id: o.id, status: "processed" })}
                      className="gap-1.5 bg-green-600 hover:bg-green-700 text-white shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Hoàn thành
                    </Button>
                  ) : (
                    <Select
                      value={o.status}
                      onValueChange={(status) => updateOrder.mutate({ id: o.id, status })}
                    >
                      <SelectTrigger className="w-32 h-8 text-xs shrink-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ORDER_STATUSES.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="border-t px-4 py-3 space-y-3">
                  <div className="space-y-1.5">
                    <p className="text-sm font-bold text-foreground uppercase tracking-wide">
                      🧾 Chi tiết món ({oItems.length})
                    </p>
                    {oItems.map((it: any) => {
                      let addons: { name: string; price: number }[] = [];
                      try {
                        if (it.addons_json) {
                          addons = typeof it.addons_json === "string"
                            ? JSON.parse(it.addons_json)
                            : it.addons_json;
                        }
                      } catch {}
                      return (
                        <div key={it.id} className="bg-muted/40 rounded-md p-2.5 space-y-0.5">
                          <div className="flex justify-between gap-2 items-baseline">
                            <span className="font-semibold text-base leading-tight">
                              <span className="text-primary text-lg font-bold mr-1">×{it.quantity}</span>
                              {it.product_name}
                            </span>
                            <span className="text-foreground font-medium whitespace-nowrap text-sm">
                              {formatPrice(Number(it.price) * Number(it.quantity))}
                            </span>
                          </div>
                          {addons.length > 0 && (
                            <p className="text-sm text-muted-foreground pl-7">
                              + {addons.map((a) => a.name).join(", ")}
                            </p>
                          )}
                          {it.item_note && (
                            <p className="text-sm text-orange-700 dark:text-orange-300 pl-7 font-medium">
                              📝 {it.item_note}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-xs space-y-0.5">
                    <p>
                      <strong>Khách:</strong> {o.customer_name}
                      {o.phone && o.phone !== "tai-quan" && <> · {o.phone}</>}
                    </p>
                    {!isDineIn && (
                      <>
                        <p className="text-muted-foreground">📍 {o.address}</p>
                        {o.address_note && (
                          <p className="bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-900 text-yellow-900 dark:text-yellow-100 rounded px-2 py-1">
                            📝 <strong>{o.address_note}</strong>
                          </p>
                        )}
                        {(() => {
                          const hasCoords = o.customer_lat != null && o.customer_lng != null;
                          const href = hasCoords
                            ? `https://www.google.com/maps?q=${o.customer_lat},${o.customer_lng}`
                            : o.address
                              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`
                              : null;
                          if (!href) return null;
                          return (
                            <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-accent hover:underline mt-1">
                              <MapPin className="w-3 h-3" />
                              {hasCoords ? "Mở Maps (toạ độ)" : "Mở Maps"}
                            </a>
                          );
                        })()}
                      </>
                    )}
                  </div>

                  <div className="border-t pt-2 space-y-0.5 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Tạm tính</span>
                      <span>{formatPrice(subtotal)}</span>
                    </div>
                    {discount > 0 && (
                      <div className="flex justify-between text-primary">
                        <span>Giảm{o.voucher_code ? ` (${o.voucher_code})` : ""}</span>
                        <span>-{formatPrice(discount)}</span>
                      </div>
                    )}
                    {!isDineIn && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>
                          Phí ship
                          {o.distance_km != null && (
                            <span> ({Number(o.distance_km).toFixed(1)} km)</span>
                          )}
                        </span>
                        <span>
                          {shipDiscount > 0 && shipOrig > shipFee && (
                            <span className="line-through mr-1">{formatPrice(shipOrig)}</span>
                          )}
                          {shipFee === 0 ? (
                            <span className="text-green-600 dark:text-green-400 font-medium">Miễn phí</span>
                          ) : (
                            formatPrice(shipFee)
                          )}
                        </span>
                      </div>
                    )}
                    {shipDiscount > 0 && !isDineIn && (
                      <div className="flex justify-between text-green-600 dark:text-green-400">
                        <span>Tiết kiệm ship{o.shipping_promo_code ? ` (${o.shipping_promo_code})` : ""}</span>
                        <span>-{formatPrice(shipDiscount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center pt-1 border-t">
                      <span className="font-semibold text-sm">Tổng thu</span>
                      <span className="font-bold text-primary text-base">{formatPrice(total)}</span>
                    </div>
                  </div>

                  <div className="flex gap-2 items-center">
                    <Input
                      placeholder="Ghi chú nội bộ..."
                      value={noteInputs[o.id] ?? o.note ?? ""}
                      onChange={(e) => setNoteInputs((p) => ({ ...p, [o.id]: e.target.value }))}
                      className="text-xs h-8"
                    />
                    <Button size="sm" variant="outline" onClick={() => saveNote(o.id)}>
                      Lưu
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </main>
    </div>
  );
}

// ===== Tile button used by the store/table grid =====
function TileButton({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`relative h-16 rounded-lg border-2 text-sm font-medium transition-all flex items-center justify-center text-center px-1 ${
        active
          ? "border-primary bg-primary text-primary-foreground shadow-md scale-[1.02]"
          : count > 0
            ? "border-destructive bg-destructive/10 text-foreground hover:bg-destructive/20 animate-pulse"
            : "border-border bg-card text-muted-foreground hover:bg-muted"
      }`}
    >
      <span className="leading-tight">{label}</span>
      {count > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] px-1 rounded-full bg-destructive text-destructive-foreground text-xs font-bold flex items-center justify-center shadow">
          {count}
        </span>
      )}
    </button>
  );
}
