import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Trash2, Pencil, LogOut, Plus, Image as ImageIcon, Package, ShoppingBag, Tag, Layers, Settings, Store, UtensilsCrossed, Warehouse, Truck, ExternalLink, QrCode, Home, UserCog } from "lucide-react";
import { Link } from "react-router-dom";
import imageCompression from "browser-image-compression";
import { formatPrice } from "@/lib/cart-store";
import logo from "@/assets/kiot-food-logo.webp";
import { ShippingPromosAdmin } from "@/components/admin/ShippingPromosAdmin";
import { MapPickerDialog } from "@/components/MapPickerDialog";
import { TableQRDialog } from "@/components/admin/TableQRDialog";
import { AccountsAdmin } from "@/components/admin/AccountsAdmin";
import { StorageOptimizer } from "@/components/admin/StorageOptimizer";
import AdminLogin from "@/components/admin/AdminLogin";
import { useAuthSession, usePermissions, type AdminModule } from "@/lib/auth";

type AdminTab = "products" | "orders_food" | "vouchers" | "categories" | "settings" | "stores" | "addons" | "shipping_promos" | "accounts";

// (Sound/notification logic moved to OrdersMonitorPage — admin no longer plays bells.)

export default function AdminPage() {
  const { user, loading: authLoading } = useAuthSession();
  const { isSuperAdmin, can, loading: permLoading } = usePermissions(user?.id);
  const [activeTab, setActiveTab] = useState<AdminTab>("orders_food");
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user) return;
    const channel = api
      .channel("admin-orders-refresh")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      })
      .subscribe();
    return () => { api.removeChannel(channel); };
  }, [user, queryClient]);

  const handleLogout = async () => {
    await api.auth.signOut();
  };

  if (authLoading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Đang tải...</div>;
  if (!user) return <AdminLogin />;
  if (permLoading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Đang tải quyền...</div>;

  const allTabs: { key: AdminTab; label: string; icon: any; module: AdminModule }[] = [
    { key: "orders_food", label: "Đơn cửa hàng", icon: UtensilsCrossed, module: "orders" },
    { key: "products", label: "Món ăn", icon: Package, module: "products" },
    { key: "stores", label: "Cửa hàng", icon: Store, module: "stores" },
    { key: "shipping_promos", label: "KM phí ship", icon: Truck, module: "shipping_promos" },
    { key: "addons", label: "Món thêm", icon: UtensilsCrossed, module: "addons" },
    { key: "vouchers", label: "Voucher", icon: Tag, module: "vouchers" },
    { key: "categories", label: "Danh mục", icon: Layers, module: "categories" },
    { key: "settings", label: "Cài đặt", icon: Settings, module: "settings" },
    { key: "accounts", label: "Tài khoản", icon: UserCog, module: "accounts" },
  ];
  const tabs = allTabs.filter((t) => can(t.module, "view"));

  // Auto-pick first allowed tab if active is not allowed
  if (tabs.length > 0 && !tabs.find((t) => t.key === activeTab)) {
    setTimeout(() => setActiveTab(tabs[0].key), 0);
  }

  if (tabs.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 text-center">
        <div className="space-y-3">
          <h2 className="text-lg font-bold">Tài khoản chưa được cấp quyền</h2>
          <p className="text-sm text-muted-foreground">Vui lòng liên hệ Super Admin để được phân quyền truy cập.</p>
          <Button variant="outline" onClick={handleLogout}><LogOut className="w-4 h-4 mr-1" /> Đăng xuất</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-gradient-to-r from-primary to-primary/80 text-primary-foreground shadow-lg">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={logo} alt="KIOT Food" className="w-10 h-10 rounded-lg bg-white/95 p-1" />
            <div>
              <h1 className="font-bold leading-tight">KIOT Food</h1>
              <p className="text-[11px] opacity-80">Trang quản trị</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-primary-foreground/15 hover:bg-primary-foreground/25 px-3 py-2 rounded-full transition-colors"
            >
              <Home className="w-4 h-4" /> <span className="hidden sm:inline">Trang chủ</span>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="text-primary-foreground hover:bg-primary-foreground/20">
              <LogOut className="w-4 h-4 mr-1" /> Thoát
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-2 flex gap-1 border-b overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-md transition-colors whitespace-nowrap ${
              activeTab === t.key ? "bg-card border border-b-0 text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>

      <main className="container mx-auto px-4 py-6 max-w-3xl">
        {activeTab === "orders_food" && <OrdersMonitorEntry mode="food" />}
        {activeTab === "products" && <ProductsAdmin />}
        {activeTab === "stores" && <StoresAdmin />}
        {activeTab === "shipping_promos" && <ShippingPromosAdmin />}
        {activeTab === "addons" && <AddonsAdmin />}
        {activeTab === "vouchers" && <VouchersAdmin />}
        {activeTab === "categories" && <CategoriesAdmin />}
        {activeTab === "settings" && <><SiteSettingsAdmin /><div className="mt-4"><StorageOptimizer /></div></>}
        {activeTab === "accounts" && <AccountsAdmin />}
      </main>
    </div>
  );
}

// ========== STORES ADMIN (Food only — retail warehouses are in WarehousesAdmin) ==========
function StoresAdmin() {
  return <StoresAdminInner mode="food" />;
}

function OrdersMonitorEntry({ mode }: { mode: "food" | "retail" }) {
  const basePath = "/admin/don-cua-hang";
  const label = "Đơn Cửa hàng ăn";
  const Icon = UtensilsCrossed;
  const paramKey = "store";
  const [filterId, setFilterId] = useState<string>("all");

  const { data: locations = [] } = useQuery({
    queryKey: ["monitor-entry-locations", mode],
    queryFn: async () => {
      const { data } = await api
        .from("stores")
        .select("id, name")
        .eq("store_type", "food")
        .order("created_at");
      return data ?? [];
    },
  });

  const path = filterId === "all" ? basePath : `${basePath}?${paramKey}=${filterId}`;
  const selectedName = locations.find((l: any) => l.id === filterId)?.name;

  return (
    <div className="bg-card border rounded-lg p-6 text-center space-y-4">
      <Icon className="w-12 h-12 mx-auto text-primary" />
      <div>
        <h2 className="text-lg font-bold text-foreground">Trang theo dõi {label} riêng</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Chọn {mode === "food" ? "cửa hàng" : "kho bán lẻ"} muốn theo dõi rồi mở trang riêng — quản lý chi nhánh nào chỉ thấy đơn của chi nhánh đó.
        </p>
      </div>

      <div className="max-w-md mx-auto flex flex-col sm:flex-row gap-2">
        <Select value={filterId} onValueChange={setFilterId}>
          <SelectTrigger className="flex-1">
            <SelectValue placeholder={mode === "food" ? "Chọn cửa hàng" : "Chọn kho"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">📋 Tất cả {mode === "food" ? "cửa hàng" : "kho"}</SelectItem>
            {locations.map((l: any) => (
              <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <a href={path} target="_blank" rel="noopener noreferrer">
          <Button className="gap-2 w-full sm:w-auto">
            <ExternalLink className="w-4 h-4" /> Mở trang theo dõi (tab mới)
          </Button>
        </a>
        <a href={path}>
          <Button variant="outline" className="gap-2 w-full sm:w-auto">
            Mở trong tab này
          </Button>
        </a>
      </div>
      <p className="text-xs text-muted-foreground border-t pt-3">
        {selectedName ? <>Sẽ mở: <span className="text-foreground font-medium">{selectedName}</span> · </> : null}
        URL: <code className="text-foreground">{path}</code>
      </p>
    </div>
  );
}

function StoresAdminInner({ mode }: { mode: "food" | "retail" }) {
  const queryClient = useQueryClient();
  const emptyForm = {
    name: "", slug: "", description: "", long_description: "", address: "", contact_phone: "", zalo_link: "", messenger_link: "", logo: "",
    cover_image: "", gallery: [] as string[],
    latitude: "", longitude: "",
    base_shipping_fee: "10000", base_distance_km: "2", per_km_fee: "5000", max_distance_km: "15",
    freeship_radius_km: "0", freeship_min_order: "0",
    table_count: "12",
  };
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [qrStore, setQrStore] = useState<{ id: string; name: string } | null>(null);
  const [storeAddress, setStoreAddress] = useState<string>("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const logoFileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);

  const { data: allStores = [], isLoading } = useQuery({
    queryKey: ["admin-stores"],
    queryFn: async () => {
      const { data, error } = await api.from("stores").select("*").order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });

  const stores = allStores.filter((s: any) => (s.store_type ?? "food") === mode);

  const slugify = (s: string) =>
    s.toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);

  const uploadStoreImage = async (file: File): Promise<string> => {
    const compressed = await imageCompression(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1600, fileType: "image/webp" });
    const fileName = `store-${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
    const { error } = await api.storage.from("stores").upload(fileName, compressed, { contentType: "image/webp", cacheControl: "31536000" });
    if (error) throw error;
    const { data } = api.storage.from("stores").getPublicUrl(fileName);
    return data.publicUrl;
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const finalSlug = (form.slug.trim() || slugify(form.name) || `cua-hang`).toLowerCase();
      const payload: any = {
        name: form.name,
        slug: finalSlug,
        description: form.description,
        long_description: form.long_description || null,
        cover_image: form.cover_image || null,
        gallery: form.gallery,
        address: form.address || null,
        contact_phone: form.contact_phone,
        zalo_link: form.zalo_link,
        messenger_link: form.messenger_link,
        logo: form.logo,
        store_type: mode,
        latitude: form.latitude ? parseFloat(form.latitude) : null,
        longitude: form.longitude ? parseFloat(form.longitude) : null,
        base_shipping_fee: parseFloat(form.base_shipping_fee) || 0,
        base_distance_km: parseFloat(form.base_distance_km) || 0,
        per_km_fee: parseFloat(form.per_km_fee) || 0,
        max_distance_km: parseFloat(form.max_distance_km) || 0,
        freeship_radius_km: parseFloat(form.freeship_radius_km) || 0,
        freeship_min_order: parseFloat(form.freeship_min_order) || 0,
        table_count: Math.max(0, parseInt(form.table_count) || 0),
      };
      if (editingId) {
        const { error } = await api.from("stores").update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await api.from("stores").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Đã cập nhật!" : (mode === "retail" ? "Đã thêm kho!" : "Đã thêm cửa hàng!"));
      queryClient.invalidateQueries({ queryKey: ["admin-stores"] });
      resetForm();
    },
    onError: (e: any) => toast.error(e?.message || "Có lỗi! (slug có thể trùng)"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from("stores").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Đã xóa!"); queryClient.invalidateQueries({ queryKey: ["admin-stores"] }); },
  });

  const toggleOpen = useMutation({
    mutationFn: async ({ id, isOpen }: { id: string; isOpen: boolean }) => {
      const { error } = await api.from("stores").update({ is_open: isOpen }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-stores"] }),
  });

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const startEdit = (s: any) => {
    setForm({
      name: s.name || "",
      slug: s.slug || "",
      description: s.description || "",
      long_description: s.long_description || "",
      cover_image: s.cover_image || "",
      gallery: Array.isArray(s.gallery) ? s.gallery : [],
      address: s.address || "",
      contact_phone: s.contact_phone || "",
      zalo_link: s.zalo_link || "",
      messenger_link: s.messenger_link || "",
      logo: s.logo || "",
      latitude: s.latitude != null ? String(s.latitude) : "",
      longitude: s.longitude != null ? String(s.longitude) : "",
      base_shipping_fee: s.base_shipping_fee != null ? String(s.base_shipping_fee) : "10000",
      base_distance_km: s.base_distance_km != null ? String(s.base_distance_km) : "2",
      per_km_fee: s.per_km_fee != null ? String(s.per_km_fee) : "5000",
      max_distance_km: s.max_distance_km != null ? String(s.max_distance_km) : "15",
      freeship_radius_km: s.freeship_radius_km != null ? String(s.freeship_radius_km) : "0",
      freeship_min_order: s.freeship_min_order != null ? String(s.freeship_min_order) : "0",
      table_count: s.table_count != null ? String(s.table_count) : "12",
    });
    setEditingId(s.id);
  };

  const handlePickStoreLocation = (r: { lat: number; lng: number; address: string }) => {
    setForm((f) => ({
      ...f,
      latitude: String(r.lat),
      longitude: String(r.lng),
      address: r.address,
    }));
    setStoreAddress(r.address);
    toast.success("Đã chọn vị trí kho!");
  };

  const label = mode === "retail" ? "kho bán lẻ" : "cửa hàng";
  const previewSlug = (form.slug.trim() || slugify(form.name) || "ten-cua-hang");
  const shortUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/s/${previewSlug}`;

  return (
    <div className="space-y-6">
      <div className="bg-card border rounded-lg p-4 space-y-3">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Plus className="w-4 h-4" /> {editingId ? `Sửa ${label}` : `Thêm ${label}`}
        </h2>
        <Input placeholder={`Tên ${label} *`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />

        {/* SLUG */}
        <div className="space-y-1">
          <label className="text-xs font-medium text-foreground">🔗 Mã URL rút gọn (slug)</label>
          <div className="flex gap-2">
            <span className="inline-flex items-center px-2 text-xs text-muted-foreground bg-muted rounded border">/s/</span>
            <Input
              placeholder="vd: banh-mi-abc"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
              className="flex-1"
            />
            <Button type="button" variant="outline" size="sm" onClick={() => setForm({ ...form, slug: slugify(form.name) })} disabled={!form.name}>
              Tự sinh
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground">Link share: <code className="text-foreground">{shortUrl}</code></p>
        </div>

        <Textarea placeholder="Mô tả ngắn (1 dòng)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
        <Textarea placeholder="Mô tả dài (giới thiệu chi tiết, xuống dòng được)" value={form.long_description} onChange={(e) => setForm({ ...form, long_description: e.target.value })} rows={4} />
        <Input placeholder="Địa chỉ (văn bản)" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />

        {/* LOGO upload */}
        <div className="space-y-1">
          <label className="text-xs font-medium text-foreground">🖼️ Logo (upload từ máy)</label>
          <div className="flex items-center gap-2">
            {form.logo && <img src={form.logo} alt="logo" className="w-12 h-12 rounded-full object-cover border" />}
            <input
              ref={logoFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploadingLogo(true);
                try {
                  const url = await uploadStoreImage(file);
                  setForm((f) => ({ ...f, logo: url }));
                  toast.success("Đã tải logo!");
                } catch { toast.error("Lỗi tải ảnh!"); }
                setUploadingLogo(false);
                if (logoFileRef.current) logoFileRef.current.value = "";
              }}
            />
            <Button type="button" size="sm" variant="outline" onClick={() => logoFileRef.current?.click()} disabled={uploadingLogo}>
              <ImageIcon className="w-3 h-3 mr-1" /> {uploadingLogo ? "Đang tải..." : (form.logo ? "Đổi logo" : "Tải logo")}
            </Button>
            {form.logo && (
              <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setForm({ ...form, logo: "" })}>
                Xóa
              </Button>
            )}
          </div>
        </div>

        {/* COVER upload */}
        <div className="space-y-1">
          <label className="text-xs font-medium text-foreground">🌄 Ảnh bìa trang giới thiệu</label>
          {form.cover_image && (
            <div className="relative">
              <img src={form.cover_image} alt="cover" className="w-full h-32 object-cover rounded border" />
              <Button type="button" size="sm" variant="destructive" className="absolute top-1 right-1 h-7" onClick={() => setForm({ ...form, cover_image: "" })}>
                Xóa
              </Button>
            </div>
          )}
          <input
            ref={coverFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setUploadingCover(true);
              try {
                const url = await uploadStoreImage(file);
                setForm((f) => ({ ...f, cover_image: url }));
                toast.success("Đã tải ảnh bìa!");
              } catch { toast.error("Lỗi tải ảnh!"); }
              setUploadingCover(false);
              if (coverFileRef.current) coverFileRef.current.value = "";
            }}
          />
          <Button type="button" size="sm" variant="outline" onClick={() => coverFileRef.current?.click()} disabled={uploadingCover}>
            <ImageIcon className="w-3 h-3 mr-1" /> {uploadingCover ? "Đang tải..." : (form.cover_image ? "Đổi ảnh bìa" : "Tải ảnh bìa")}
          </Button>
        </div>

        {/* GALLERY upload */}
        <div className="space-y-1">
          <label className="text-xs font-medium text-foreground">🖼️ Thư viện ảnh giới thiệu</label>
          {form.gallery.length > 0 && (
            <div className="grid grid-cols-4 gap-1">
              {form.gallery.map((url, i) => (
                <div key={i} className="relative aspect-square">
                  <img src={url} alt="" className="w-full h-full object-cover rounded border" />
                  <button
                    type="button"
                    className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground rounded-full w-5 h-5 text-xs flex items-center justify-center"
                    onClick={() => setForm({ ...form, gallery: form.gallery.filter((_, idx) => idx !== i) })}
                  >×</button>
                </div>
              ))}
            </div>
          )}
          <input
            ref={galleryFileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length === 0) return;
              setUploadingGallery(true);
              try {
                const newUrls: string[] = [];
                for (const file of files) {
                  newUrls.push(await uploadStoreImage(file));
                }
                setForm((f) => ({ ...f, gallery: [...f.gallery, ...newUrls] }));
                toast.success(`Đã tải ${newUrls.length} ảnh!`);
              } catch { toast.error("Lỗi tải ảnh!"); }
              setUploadingGallery(false);
              if (galleryFileRef.current) galleryFileRef.current.value = "";
            }}
          />
          <Button type="button" size="sm" variant="outline" onClick={() => galleryFileRef.current?.click()} disabled={uploadingGallery}>
            <Plus className="w-3 h-3 mr-1" /> {uploadingGallery ? "Đang tải..." : "Thêm ảnh vào thư viện"}
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Input placeholder="SĐT liên hệ" value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} />
          <Input placeholder="Link Zalo" value={form.zalo_link} onChange={(e) => setForm({ ...form, zalo_link: e.target.value })} />
          <Input placeholder="Link Messenger" value={form.messenger_link} onChange={(e) => setForm({ ...form, messenger_link: e.target.value })} />
        </div>

        <div className="border-t pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">📍 Vị trí & Phí giao hàng</h3>
            <Button type="button" size="sm" variant="outline" onClick={() => setMapOpen(true)}>
              📌 Chọn trên bản đồ
            </Button>
          </div>
          {form.latitude && form.longitude ? (
            <div className="bg-muted/50 border rounded p-2 text-xs space-y-0.5">
              <p className="font-medium text-foreground">📌 {form.address || "Đã chọn vị trí"}</p>
              <p className="text-muted-foreground text-[10px]">{form.latitude}, {form.longitude}</p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic">Chưa chọn vị trí. Bấm "Chọn trên bản đồ" để xác định.</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground">Phí cơ bản (đ)</label>
              <Input type="number" placeholder="10000" value={form.base_shipping_fee} onChange={(e) => setForm({ ...form, base_shipping_fee: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Cho km đầu</label>
              <Input type="number" step="any" placeholder="2" value={form.base_distance_km} onChange={(e) => setForm({ ...form, base_distance_km: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Phí mỗi km tiếp (đ)</label>
              <Input type="number" placeholder="5000" value={form.per_km_fee} onChange={(e) => setForm({ ...form, per_km_fee: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Khoảng cách tối đa (km)</label>
              <Input type="number" step="any" placeholder="15" value={form.max_distance_km} onChange={(e) => setForm({ ...form, max_distance_km: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">🎁 Bán kính freeship (km)</label>
              <Input type="number" step="any" placeholder="0" value={form.freeship_radius_km} onChange={(e) => setForm({ ...form, freeship_radius_km: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">🎁 Đơn tối thiểu freeship (đ)</label>
              <Input type="number" placeholder="0" value={form.freeship_min_order} onChange={(e) => setForm({ ...form, freeship_min_order: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground italic">Để 0 = không áp dụng. Nếu cả hai cùng đặt thì khách chỉ cần thỏa 1 điều kiện là được freeship.</p>
          {mode === "food" && (
            <div className="border-t pt-2">
              <label className="text-xs text-muted-foreground">🍽️ Số bàn của quán (hiển thị ô bàn ở Theo dõi đơn)</label>
              <Input type="number" min={0} max={200} placeholder="12" value={form.table_count} onChange={(e) => setForm({ ...form, table_count: e.target.value })} />
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <Button onClick={() => saveMutation.mutate()} disabled={!form.name} className="flex-1">
            {editingId ? "Cập nhật" : "Thêm"}
          </Button>
          {editingId && <Button variant="outline" onClick={resetForm}>Hủy</Button>}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold text-foreground">Danh sách {label} ({stores.length})</h2>
        {isLoading ? <p className="text-muted-foreground text-sm">Đang tải...</p> : stores.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground text-sm">Chưa có {label}</p>
        ) : stores.map((s: any) => (
          <div key={s.id} className="flex items-center gap-3 p-3 bg-card border rounded-lg">
            <div className="w-12 h-12 rounded-full bg-muted flex-shrink-0 overflow-hidden flex items-center justify-center">
              {s.logo ? <img src={s.logo} alt="" className="w-full h-full object-cover" /> : <Store className="w-5 h-5 text-muted-foreground" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm text-foreground">{s.name}</p>
              <p className="text-xs text-muted-foreground truncate">
                {s.slug ? <><code className="text-foreground">/s/{s.slug}</code> · </> : null}
                {s.address || s.contact_phone || ""}
                {s.freeship_radius_km > 0 && ` · 🎁 Freeship ${s.freeship_radius_km}km`}
              </p>
            </div>
            <Switch checked={s.is_open} onCheckedChange={(v) => toggleOpen.mutate({ id: s.id, isOpen: v })} title={s.is_open ? "Đang mở" : "Đã đóng"} />
            {s.slug && (
              <a href={`/s/${s.slug}`} target="_blank" rel="noopener noreferrer" title="Xem trang giới thiệu">
                <Button size="icon" variant="ghost" className="h-8 w-8"><ExternalLink className="w-3.5 h-3.5" /></Button>
              </a>
            )}
            {mode === "food" && (
              <Button size="icon" variant="ghost" onClick={() => setQrStore({ id: s.id, name: s.name })} className="h-8 w-8" title="QR gọi món tại bàn">
                <QrCode className="w-3.5 h-3.5" />
              </Button>
            )}
            <Button size="icon" variant="ghost" onClick={() => startEdit(s)} className="h-8 w-8"><Pencil className="w-3.5 h-3.5" /></Button>
            <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(s.id)} className="h-8 w-8 text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button>
          </div>
        ))}
      </div>

      <MapPickerDialog
        open={mapOpen}
        onOpenChange={setMapOpen}
        initialLat={form.latitude ? parseFloat(form.latitude) : undefined}
        initialLng={form.longitude ? parseFloat(form.longitude) : undefined}
        onConfirm={handlePickStoreLocation}
        title={`Chọn vị trí ${label}`}
        description="Kéo pin tới đúng vị trí. Khoảng cách giao hàng sẽ tính từ điểm này."
      />

      {qrStore && (
        <TableQRDialog
          open={!!qrStore}
          onOpenChange={(v) => !v && setQrStore(null)}
          storeId={qrStore.id}
          storeName={qrStore.name}
        />
      )}
    </div>
  );
}

// ========== ADDONS ADMIN ==========
function AddonsAdmin() {
  const queryClient = useQueryClient();
  const [selectedStoreId, setSelectedStoreId] = useState<string>("");
  const [form, setForm] = useState({ name: "", price: "", image_url: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploadingAddon, setUploadingAddon] = useState(false);
  const addonFileRef = useRef<HTMLInputElement>(null);

  const { data: stores = [] } = useQuery({
    queryKey: ["admin-stores-for-addons"],
    queryFn: async () => {
      const { data } = await api.from("stores").select("id, name").order("created_at");
      return data ?? [];
    },
  });

  const { data: addons = [], isLoading } = useQuery({
    queryKey: ["admin-addons", selectedStoreId],
    queryFn: async () => {
      if (!selectedStoreId) return [];
      const { data, error } = await api
        .from("addons")
        .select("*")
        .eq("store_id", selectedStoreId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
    enabled: !!selectedStoreId,
  });

  const handleAddonImage = async (file: File) => {
    if (!file) return;
    setUploadingAddon(true);
    try {
      const compressed = await imageCompression(file, { maxSizeMB: 0.4, maxWidthOrHeight: 600, useWebWorker: true });
      const ext = file.name.split(".").pop() || "jpg";
      const path = `addons/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await api.storage.from("products").upload(path, compressed, { upsert: false, cacheControl: "31536000" });
      if (error) throw error;
      const { data } = api.storage.from("products").getPublicUrl(path);
      setForm((f) => ({ ...f, image_url: data.publicUrl }));
      toast.success("Đã tải ảnh!");
    } catch (e: any) {
      toast.error("Lỗi tải ảnh: " + e.message);
    } finally {
      setUploadingAddon(false);
      if (addonFileRef.current) addonFileRef.current.value = "";
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedStoreId) throw new Error("Chưa chọn cửa hàng");
      const payload = {
        name: form.name,
        price: parseFloat(form.price),
        store_id: selectedStoreId,
        image_url: form.image_url || null,
      };
      if (editingId) {
        const { error } = await api.from("addons").update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await api.from("addons").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Đã cập nhật!" : "Đã thêm món thêm!");
      queryClient.invalidateQueries({ queryKey: ["admin-addons"] });
      setForm({ name: "", price: "", image_url: "" });
      setEditingId(null);
    },
    onError: (e: any) => toast.error("Có lỗi! " + (e?.message || "")),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from("addons").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Đã xóa!"); queryClient.invalidateQueries({ queryKey: ["admin-addons"] }); },
  });

  return (
    <div className="space-y-6">
      {/* Step 1: pick store */}
      <div className="bg-card border rounded-lg p-4 space-y-2">
        <h2 className="font-semibold text-foreground flex items-center gap-2 text-sm">
          <Store className="w-4 h-4" /> Bước 1: Chọn cửa hàng để quản lý món thêm
        </h2>
        <Select value={selectedStoreId} onValueChange={(v) => { setSelectedStoreId(v); setEditingId(null); setForm({ name: "", price: "", image_url: "" }); }}>
          <SelectTrigger><SelectValue placeholder="-- Chọn cửa hàng --" /></SelectTrigger>
          <SelectContent>
            {stores.map((s: any) => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!selectedStoreId && (
          <p className="text-xs text-muted-foreground">Hãy chọn cửa hàng trước để xem & thiết lập món thêm riêng cho cửa hàng đó.</p>
        )}
      </div>

      {selectedStoreId && (
        <>
          <div className="bg-card border rounded-lg p-4 space-y-3">
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <Plus className="w-4 h-4" /> {editingId ? "Sửa món thêm" : "Thêm món thêm"}
            </h2>
            <Input placeholder="Tên (VD: Thêm trứng, Thêm cơm...)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input type="number" placeholder="Giá tiền" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />

            {/* Image upload */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">Ảnh món thêm (không bắt buộc)</label>
              <div className="flex items-center gap-3">
                {form.image_url ? (
                  <div className="relative w-16 h-16 rounded border overflow-hidden flex-shrink-0">
                    <img src={form.image_url} alt="addon" className="w-full h-full object-cover" />
                    <button
                      onClick={() => setForm({ ...form, image_url: "" })}
                      className="absolute -top-1 -right-1 w-5 h-5 bg-destructive text-destructive-foreground rounded-full text-xs flex items-center justify-center"
                    >×</button>
                  </div>
                ) : (
                  <div className="w-16 h-16 rounded border border-dashed flex items-center justify-center text-muted-foreground bg-muted/40">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}
                <input
                  ref={addonFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleAddonImage(e.target.files[0])}
                />
                <Button variant="outline" size="sm" onClick={() => addonFileRef.current?.click()} disabled={uploadingAddon}>
                  {uploadingAddon ? "Đang tải..." : form.image_url ? "Đổi ảnh" : "Tải ảnh"}
                </Button>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={() => saveMutation.mutate()} disabled={!form.name || !form.price || uploadingAddon} className="flex-1">
                {editingId ? "Cập nhật" : "Thêm"}
              </Button>
              {editingId && <Button variant="outline" onClick={() => { setEditingId(null); setForm({ name: "", price: "", image_url: "" }); }}>Hủy</Button>}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-semibold text-foreground">Món thêm của cửa hàng ({addons.length})</h2>
            {isLoading ? <p className="text-muted-foreground text-sm">Đang tải...</p> : addons.length === 0 ? (
              <p className="text-center py-8 text-muted-foreground text-sm">Cửa hàng này chưa có món thêm</p>
            ) : addons.map((a: any) => (
              <div key={a.id} className="flex items-center gap-3 p-3 bg-card border rounded-lg">
                {a.image_url ? (
                  <img src={a.image_url} alt={a.name} className="w-12 h-12 rounded object-cover flex-shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded bg-muted flex items-center justify-center text-lg flex-shrink-0">🍳</div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm text-foreground truncate">{a.name}</p>
                  <p className="text-xs text-primary font-semibold">{formatPrice(a.price)}</p>
                </div>
                <Button size="icon" variant="ghost" onClick={() => { setEditingId(a.id); setForm({ name: a.name, price: String(a.price), image_url: a.image_url || "" }); }} className="h-8 w-8"><Pencil className="w-3.5 h-3.5" /></Button>
                <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(a.id)} className="h-8 w-8 text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ========== SITE SETTINGS ADMIN ==========
function SiteSettingsAdmin() {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const { data: settings = {}, isLoading } = useQuery({
    queryKey: ["admin-site-settings"],
    queryFn: async () => {
      const { data } = await api.from("site_settings").select("*");
      const map: Record<string, string> = {};
      data?.forEach((s: any) => { map[s.key] = s.value; });
      return map;
    },
  });

  const [form, setForm] = useState<Record<string, string>>({});
  const getValue = (key: string) => form[key] ?? settings[key] ?? "";

  const saveSetting = async (key: string, valueOverride?: string) => {
    setSaving(true);
    const val = valueOverride ?? getValue(key);
    const { data: existing } = await api.from("site_settings").select("id").eq("key", key).maybeSingle();
    if (existing) {
      await api.from("site_settings").update({ value: val, updated_at: new Date().toISOString() }).eq("key", key);
    } else {
      await api.from("site_settings").insert({ key, value: val });
    }
    toast.success("Đã lưu!");
    queryClient.invalidateQueries({ queryKey: ["admin-site-settings"] });
    queryClient.invalidateQueries({ queryKey: ["site-settings"] });
    setSaving(false);
  };

  const parseJsonArray = (key: string): any[] => {
    try { return JSON.parse(getValue(key) || "[]"); } catch { return []; }
  };

  const introImages = parseJsonArray("intro_images");
  const introVideos = parseJsonArray("intro_videos");
  const supportLinks = parseJsonArray("support_links");

  const [newImageUrl, setNewImageUrl] = useState("");
  const [newVideoUrl, setNewVideoUrl] = useState("");
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [uploadingIntroImg, setUploadingIntroImg] = useState(false);
  const introFileRef = useRef<HTMLInputElement>(null);

  const addToArray = (key: string, arr: any[], item: any) => {
    const updated = [...arr, item];
    const val = JSON.stringify(updated);
    setForm({ ...form, [key]: val });
    saveSetting(key, val);
  };

  const removeFromArray = (key: string, arr: any[], index: number) => {
    const updated = arr.filter((_, i) => i !== index);
    const val = JSON.stringify(updated);
    setForm({ ...form, [key]: val });
    saveSetting(key, val);
  };

  if (isLoading) return <div className="text-muted-foreground text-sm">Đang tải...</div>;

  return (
    <div className="space-y-6">
      <div className="bg-card border rounded-lg p-4 space-y-4">
        <h2 className="font-semibold text-foreground">🏠 Phần giới thiệu trang chủ</h2>
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">Tiêu đề</label>
          <Input value={getValue("intro_title")} onChange={(e) => setForm({ ...form, intro_title: e.target.value })} />
          <Button size="sm" variant="outline" onClick={() => saveSetting("intro_title")} disabled={saving}>Lưu</Button>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">Nội dung giới thiệu</label>
          <Textarea value={getValue("intro_text")} onChange={(e) => setForm({ ...form, intro_text: e.target.value })} rows={4} />
          <Button size="sm" variant="outline" onClick={() => saveSetting("intro_text")} disabled={saving}>Lưu</Button>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">Link hình ảnh (cũ - 1 ảnh)</label>
          <Input placeholder="https://..." value={getValue("intro_image")} onChange={(e) => setForm({ ...form, intro_image: e.target.value })} />
          <Button size="sm" variant="outline" onClick={() => saveSetting("intro_image")} disabled={saving}>Lưu</Button>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">Link video (cũ - 1 video)</label>
          <Input placeholder="https://youtube.com/watch?v=..." value={getValue("intro_video")} onChange={(e) => setForm({ ...form, intro_video: e.target.value })} />
          <Button size="sm" variant="outline" onClick={() => saveSetting("intro_video")} disabled={saving}>Lưu</Button>
        </div>

        {/* Multiple images */}
        <div className="space-y-2 border-t pt-3">
          <label className="text-sm font-medium text-foreground">🖼️ Nhiều hình ảnh giới thiệu</label>
          <p className="text-xs text-muted-foreground">⚠️ Link từ Google Drive/Photos không hoạt động. Hãy tải ảnh trực tiếp từ máy.</p>
          {introImages.map((url: string, i: number) => (
            <div key={i} className="flex items-center gap-2">
              <img src={url} alt="" className="w-12 h-12 rounded object-cover border" />
              <span className="flex-1 text-xs text-muted-foreground truncate">{url}</span>
              <Button size="sm" variant="ghost" className="text-destructive h-7" onClick={() => removeFromArray("intro_images", introImages, i)}><Trash2 className="w-3 h-3" /></Button>
            </div>
          ))}
          <input ref={introFileRef} type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length === 0) return;
            setUploadingIntroImg(true);
            try {
              const newUrls: string[] = [];
              for (const file of files) {
                const compressed = await imageCompression(file, { maxSizeMB: 0.3, maxWidthOrHeight: 1200, fileType: "image/webp" });
                const fileName = `intro-${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
                const { error } = await api.storage.from("products").upload(fileName, compressed, { contentType: "image/webp", cacheControl: "31536000" });
                if (error) throw error;
                const { data } = api.storage.from("products").getPublicUrl(fileName);
                newUrls.push(data.publicUrl);
              }
              const updated = [...introImages, ...newUrls];
              const val = JSON.stringify(updated);
              setForm({ ...form, intro_images: val });
              saveSetting("intro_images", val);
              toast.success(`Đã tải lên ${newUrls.length} ảnh!`);
            } catch { toast.error("Lỗi tải ảnh lên!"); }
            setUploadingIntroImg(false);
            if (introFileRef.current) introFileRef.current.value = "";
          }} />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => introFileRef.current?.click()} disabled={uploadingIntroImg}>
              <ImageIcon className="w-3 h-3 mr-1" /> {uploadingIntroImg ? "Đang tải..." : "Tải ảnh từ máy"}
            </Button>
          </div>
          <div className="flex gap-2">
            <Input placeholder="Hoặc dán link ảnh trực tiếp..." value={newImageUrl} onChange={(e) => setNewImageUrl(e.target.value)} className="flex-1" />
            <Button size="sm" variant="outline" disabled={!newImageUrl.trim()} onClick={() => { addToArray("intro_images", introImages, newImageUrl.trim()); setNewImageUrl(""); }}>
              <Plus className="w-3 h-3 mr-1" /> Thêm
            </Button>
          </div>
        </div>

        {/* Multiple videos */}
        <div className="space-y-2 border-t pt-3">
          <label className="text-sm font-medium text-foreground">🎥 Nhiều video giới thiệu</label>
          {introVideos.map((url: string, i: number) => (
            <div key={i} className="flex items-center gap-2">
              <span className="flex-1 text-xs text-muted-foreground truncate">{url}</span>
              <Button size="sm" variant="ghost" className="text-destructive h-7" onClick={() => removeFromArray("intro_videos", introVideos, i)}><Trash2 className="w-3 h-3" /></Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Input placeholder="Dán link video..." value={newVideoUrl} onChange={(e) => setNewVideoUrl(e.target.value)} className="flex-1" />
            <Button size="sm" variant="outline" disabled={!newVideoUrl.trim()} onClick={() => { addToArray("intro_videos", introVideos, newVideoUrl.trim()); setNewVideoUrl(""); }}>
              <Plus className="w-3 h-3 mr-1" /> Thêm
            </Button>
          </div>
        </div>
      </div>

      {/* Footer info */}
      <div className="bg-card border rounded-lg p-4 space-y-4">
        <h2 className="font-semibold text-foreground">📍 Thông tin liên hệ (Footer)</h2>
        <Textarea value={getValue("footer_info")} onChange={(e) => setForm({ ...form, footer_info: e.target.value })} rows={6} placeholder="📍 Chi nhánh: ...\n📞 Liên hệ: ..." />
        <Button size="sm" variant="outline" onClick={() => saveSetting("footer_info")} disabled={saving}>Lưu</Button>
      </div>

      {/* Support links */}
      <div className="bg-card border rounded-lg p-4 space-y-4">
        <h2 className="font-semibold text-foreground">🔗 Hỗ trợ nhanh (Footer)</h2>
        {supportLinks.map((link: { label: string; url: string }, i: number) => (
          <div key={i} className="flex items-center gap-2 p-2 border rounded">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{link.label}</p>
              <p className="text-xs text-muted-foreground truncate">{link.url}</p>
            </div>
            <Button size="sm" variant="ghost" className="text-destructive h-7" onClick={() => removeFromArray("support_links", supportLinks, i)}><Trash2 className="w-3 h-3" /></Button>
          </div>
        ))}
        <div className="space-y-2 border-t pt-2">
          <Input placeholder="Tên hiển thị" value={newLinkLabel} onChange={(e) => setNewLinkLabel(e.target.value)} />
          <Input placeholder="Link (tel:..., https://zalo.me/...)" value={newLinkUrl} onChange={(e) => setNewLinkUrl(e.target.value)} />
          <Button size="sm" variant="outline" disabled={!newLinkLabel.trim() || !newLinkUrl.trim()} onClick={() => {
            addToArray("support_links", supportLinks, { label: newLinkLabel.trim(), url: newLinkUrl.trim() });
            setNewLinkLabel("");
            setNewLinkUrl("");
          }}>
            <Plus className="w-3 h-3 mr-1" /> Thêm link hỗ trợ
          </Button>
        </div>
      </div>
    </div>
  );
}

// ========== PRODUCTS ADMIN ==========
function ProductsAdmin() {
  const [productTab, setProductTab] = useState<"retail" | "food">("retail");
  const [selectedFoodStoreId, setSelectedFoodStoreId] = useState<string | null>(null);

  const { data: foodStores = [] } = useQuery({
    queryKey: ["admin-stores-food-picker"],
    queryFn: async () => {
      const { data } = await api.from("stores").select("*").order("created_at");
      return (data ?? []).filter((s: any) => (s.store_type ?? "food") === "food");
    },
    enabled: productTab === "food",
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button variant={productTab === "retail" ? "default" : "outline"} onClick={() => { setProductTab("retail"); setSelectedFoodStoreId(null); }} size="sm">🛒 Bán lẻ</Button>
        <Button variant={productTab === "food" ? "default" : "outline"} onClick={() => setProductTab("food")} size="sm">🍜 Thực phẩm/Food</Button>
      </div>

      {productTab === "retail" ? (
        <ProductsAdminInner mode="retail" lockedStoreId={null} />
      ) : !selectedFoodStoreId ? (
        // Step 1: pick a food store
        <div className="space-y-3">
          <h2 className="font-semibold text-foreground text-sm">Chọn cửa hàng để quản lý món:</h2>
          {foodStores.length === 0 ? (
            <div className="bg-card border rounded-lg p-6 text-center text-muted-foreground text-sm">
              Chưa có cửa hàng ăn nào. Hãy tạo cửa hàng trong tab <strong>Cửa hàng ăn</strong> trước.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {foodStores.map((s: any) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedFoodStoreId(s.id)}
                  className="flex items-center gap-3 p-4 bg-card border rounded-lg hover:border-primary hover:shadow-md transition-all text-left group"
                >
                  <div className="w-12 h-12 rounded-full bg-muted overflow-hidden flex items-center justify-center flex-shrink-0">
                    {s.logo ? <img src={s.logo} alt={s.name} className="w-full h-full object-cover" /> : <Store className="w-6 h-6 text-muted-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground group-hover:text-primary truncate">{s.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{s.is_open ? "🟢 Đang mở" : "🔴 Đóng"}</p>
                  </div>
                  <Pencil className="w-4 h-4 text-muted-foreground group-hover:text-primary" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        // Step 2: manage products of the picked store
        <div className="space-y-3">
          <div className="flex items-center justify-between bg-primary/10 border border-primary/30 rounded-lg p-3">
            <div className="flex items-center gap-2 text-sm">
              <Store className="w-4 h-4 text-primary" />
              <span>Đang quản lý món của:</span>
              <strong className="text-primary">{foodStores.find((s: any) => s.id === selectedFoodStoreId)?.name}</strong>
            </div>
            <Button size="sm" variant="outline" onClick={() => setSelectedFoodStoreId(null)}>← Đổi cửa hàng</Button>
          </div>
          <ProductsAdminInner mode="food" lockedStoreId={selectedFoodStoreId} />
        </div>
      )}
    </div>
  );
}

function ProductsAdminInner({ mode, lockedStoreId = null }: { mode: "retail" | "food"; lockedStoreId?: string | null }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: "", category: "hai_san", price: "", unit: mode === "food" ? "/phần" : "/kg", description: "", store_id: lockedStoreId ?? "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const { data } = await api.from("categories").select("*").order("created_at");
      return data ?? [];
    },
  });

  const { data: stores = [] } = useQuery({
    queryKey: ["admin-stores"],
    queryFn: async () => {
      const { data } = await api.from("stores").select("*").order("created_at");
      return data ?? [];
    },
  });

  const { data: addons = [] } = useQuery({
    queryKey: ["admin-addons"],
    queryFn: async () => {
      const { data } = await api.from("addons").select("*").order("created_at");
      return data ?? [];
    },
  });

  const { data: allProducts = [], isLoading } = useQuery({
    queryKey: ["admin-products"],
    queryFn: async () => {
      const { data, error } = await api.from("products").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const [storeFilterProduct, setStoreFilterProduct] = useState("all");
  const products = allProducts.filter(p => {
    if (mode === "retail") return !p.store_id;
    // food mode
    if (!p.store_id) return false;
    if (lockedStoreId) return p.store_id === lockedStoreId;
    if (storeFilterProduct !== "all") return p.store_id === storeFilterProduct;
    return true;
  });

  const { data: allProductAddons = [] } = useQuery({
    queryKey: ["admin-product-addons"],
    queryFn: async () => {
      const { data } = await api.from("product_addons").select("*");
      return data ?? [];
    },
  });

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    const compressed: File[] = [];
    const previews: string[] = [];
    for (const file of files) {
      try {
        const c = await imageCompression(file, { maxSizeMB: 0.2, maxWidthOrHeight: 1000, fileType: "image/webp" });
        compressed.push(c);
        previews.push(URL.createObjectURL(c));
      } catch { toast.error("Lỗi nén ảnh"); }
    }
    setImageFiles((prev) => [...prev, ...compressed]);
    setImagePreviews((prev) => [...prev, ...previews]);
  };

  const uploadImages = async (): Promise<string[]> => {
    const urls: string[] = [];
    for (const file of imageFiles) {
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
      const { error } = await api.storage.from("products").upload(fileName, file, { contentType: "image/webp", cacheControl: "31536000" });
      if (error) throw error;
      const { data } = api.storage.from("products").getPublicUrl(fileName);
      urls.push(data.publicUrl);
    }
    return urls;
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      setUploading(true);
      let newImageUrls: string[] = [];
      if (imageFiles.length > 0) newImageUrls = await uploadImages();

      const payload: any = {
        name: form.name,
        category: form.category,
        price: parseFloat(form.price),
        unit: form.unit,
        description: form.description || null,
        store_id: mode === "food" ? (lockedStoreId || form.store_id || null) : null,
      };

      let productId = editingId;
      if (editingId) {
        const existing = products.find((p) => p.id === editingId);
        const existingImages = existing?.images?.filter(Boolean) ?? [];
        payload.images = [...existingImages, ...newImageUrls];
        payload.image_url = payload.images[0] ?? null;
        const { error } = await api.from("products").update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        payload.images = newImageUrls;
        payload.image_url = newImageUrls[0] ?? null;
        const { data, error } = await api.from("products").insert(payload).select().single();
        if (error) throw error;
        productId = data.id;
      }

      // Save product addons
      if (productId) {
        await api.from("product_addons").delete().eq("product_id", productId);
        if (selectedAddonIds.length > 0) {
          const links = selectedAddonIds.map(aid => ({ product_id: productId!, addon_id: aid }));
          await api.from("product_addons").insert(links);
        }
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Đã cập nhật!" : "Đã thêm sản phẩm!");
      queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      queryClient.invalidateQueries({ queryKey: ["admin-product-addons"] });
      resetForm();
      setUploading(false);
    },
    onError: () => { toast.error("Có lỗi xảy ra!"); setUploading(false); },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Đã xóa!"); queryClient.invalidateQueries({ queryKey: ["admin-products"] }); },
  });

  const toggleVisibility = useMutation({
    mutationFn: async ({ id, visible }: { id: string; visible: boolean }) => {
      const { error } = await api.from("products").update({ is_visible: visible }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-products"] }),
  });

  const resetForm = () => {
    setForm({ name: "", category: "hai_san", price: "", unit: mode === "food" ? "/phần" : "/kg", description: "", store_id: lockedStoreId ?? "" });
    setEditingId(null);
    setImageFiles([]);
    setImagePreviews([]);
    setSelectedAddonIds([]);
    if (fileRef.current) fileRef.current.value = "";
  };

  const startEdit = (p: any) => {
    setForm({
      name: p.name,
      category: p.category,
      price: String(p.price),
      unit: p.unit,
      description: p.description || "",
      store_id: p.store_id || "",
    });
    setEditingId(p.id);
    setImagePreviews(p.images?.filter(Boolean) ?? []);
    setImageFiles([]);
    // Load product addons
    const pAddons = allProductAddons.filter((pa: any) => pa.product_id === p.id).map((pa: any) => pa.addon_id);
    setSelectedAddonIds(pAddons);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Filter addons by store
  const storeAddons = form.store_id ? addons.filter((a: any) => a.store_id === form.store_id) : addons;

  // Categories visible in the dropdown:
  //  - Food product: ONLY categories that belong to the chosen store (no global mixing)
  //  - Retail product: ONLY global categories (store_id is null) — retail is separate from food stores
  const visibleCategories = mode === "food"
    ? categories.filter((c: any) => c.store_id && c.store_id === form.store_id)
    : categories.filter((c: any) => !c.store_id);

  return (
    <div className="space-y-6">
      <div className="bg-card border rounded-lg p-4 space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Plus className="w-4 h-4" /> {editingId ? "Sửa sản phẩm" : "Thêm sản phẩm"}
        </h2>
        <Input placeholder="Tên sản phẩm" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
            <SelectTrigger><SelectValue placeholder={mode === "food" && !form.store_id ? "Chọn cửa hàng trước" : "Chọn danh mục"} /></SelectTrigger>
            <SelectContent>
              {visibleCategories.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">
                  {mode === "food"
                    ? (form.store_id ? "Cửa hàng này chưa có danh mục — thêm trong tab 'Danh mục'" : "Chọn cửa hàng trước")
                    : "Chưa có danh mục chung"}
                </div>
              ) : visibleCategories.map((c: any) => (
                <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {mode === "food" && !lockedStoreId ? (
            <Select value={form.store_id} onValueChange={(v) => setForm({ ...form, store_id: v })}>
              <SelectTrigger><SelectValue placeholder="Chọn cửa hàng *" /></SelectTrigger>
              <SelectContent>
                {stores.map((s: any) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input placeholder="Đơn vị (VD: /kg, /con)" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input type="number" placeholder="Giá tiền" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <Input placeholder="Đơn vị (VD: /kg, /con)" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
        </div>
        <Textarea placeholder="Mô tả sản phẩm..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
        
        {/* Addon selection */}
        {storeAddons.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <label className="text-sm font-medium text-foreground">🍳 Món thêm áp dụng</label>
            <div className="space-y-1">
              {storeAddons.map((a: any) => (
                <label key={a.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={selectedAddonIds.includes(a.id)}
                    onCheckedChange={(checked) => {
                      if (checked) setSelectedAddonIds([...selectedAddonIds, a.id]);
                      else setSelectedAddonIds(selectedAddonIds.filter(id => id !== a.id));
                    }}
                  />
                  {a.name} (+{formatPrice(a.price)})
                </label>
              ))}
            </div>
          </div>
        )}

        <div>
          <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleImageChange} className="hidden" />
          <Button variant="outline" onClick={() => fileRef.current?.click()} className="gap-2">
            <ImageIcon className="w-4 h-4" /> Chọn ảnh (nhiều ảnh)
          </Button>
          {imagePreviews.length > 0 && (
            <div className="flex gap-2 mt-2 flex-wrap">
              {imagePreviews.map((src, i) => (
                <img key={i} src={src} alt="" className="w-16 h-16 rounded object-cover border" />
              ))}
            </div>
          )}
        </div>
        <div className="border-t pt-3 text-xs text-muted-foreground">
          <UtensilsCrossed className="w-3.5 h-3.5 inline mr-1" />
          Món ăn không cần kho — xuất trực tiếp từ cửa hàng đã chọn.
        </div>
        <div className="flex gap-2">
          <Button onClick={() => saveMutation.mutate()} disabled={!form.name || !form.price || uploading} className="flex-1">
            {uploading ? "Đang tải..." : editingId ? "Cập nhật" : "Thêm"}
          </Button>
          {editingId && <Button variant="outline" onClick={resetForm}>Hủy</Button>}
        </div>
      </div>

      <div className="space-y-3">
        {mode === "food" && !lockedStoreId && stores.length > 0 && (
          <Select value={storeFilterProduct} onValueChange={setStoreFilterProduct}>
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue placeholder="Lọc theo cửa hàng" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả cửa hàng</SelectItem>
              {stores.map((s: any) => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <h2 className="font-semibold text-foreground">Danh sách sản phẩm ({products.length})</h2>
        {isLoading ? (
          <div className="text-muted-foreground text-sm">Đang tải...</div>
        ) : products.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">Chưa có sản phẩm</div>
        ) : (
          products.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-3 bg-card border rounded-lg">
              <div className="w-14 h-14 rounded overflow-hidden bg-muted flex-shrink-0">
                {p.image_url ? (
                  <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">N/A</div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate text-foreground">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {categories.find((c: any) => c.slug === p.category)?.name ?? p.category} · {formatPrice(p.price)}{p.unit}
                  {p.store_id && ` · ${stores.find((s: any) => s.id === p.store_id)?.name || ""}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={p.is_visible}
                  onCheckedChange={(v) => toggleVisibility.mutate({ id: p.id, visible: v })}
                  title={p.is_visible ? "Còn hàng" : "Hết hàng"}
                />
                <Button size="icon" variant="ghost" onClick={() => startEdit(p)} className="h-8 w-8">
                  <Pencil className="w-3.5 h-3.5" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(p.id)} className="h-8 w-8 text-destructive hover:text-destructive">
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// (OrdersAdminInner removed — admin now redirects to OrdersMonitorPage instead.)


// ========== VOUCHERS ADMIN ==========
function VouchersAdmin() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [percent, setPercent] = useState("");
  const [maxDiscount, setMaxDiscount] = useState("");

  const { data: vouchers = [], isLoading } = useQuery({
    queryKey: ["admin-vouchers"],
    queryFn: async () => {
      const { data, error } = await api.from("vouchers").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const createVoucher = useMutation({
    mutationFn: async () => {
      const { error } = await api.from("vouchers").insert({
        code: code.trim().toUpperCase(),
        discount_percent: parseFloat(percent),
        max_discount: parseFloat(maxDiscount) || 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Đã tạo voucher!");
      queryClient.invalidateQueries({ queryKey: ["admin-vouchers"] });
      setCode(""); setPercent(""); setMaxDiscount("");
    },
    onError: () => toast.error("Lỗi tạo voucher!"),
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await api.from("vouchers").update({ is_active: active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-vouchers"] }),
  });

  const deleteVoucher = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from("vouchers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Đã xóa voucher!"); queryClient.invalidateQueries({ queryKey: ["admin-vouchers"] }); },
  });

  return (
    <div className="space-y-6">
      <div className="bg-card border rounded-lg p-4 space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2"><Plus className="w-4 h-4" /> Tạo Voucher</h2>
        <Input placeholder="Mã voucher" value={code} onChange={(e) => setCode(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <Input type="number" placeholder="% giảm giá" value={percent} onChange={(e) => setPercent(e.target.value)} />
          <Input type="number" placeholder="Giảm tối đa (VNĐ)" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
        </div>
        <Button onClick={() => createVoucher.mutate()} disabled={!code || !percent} className="w-full">Tạo Voucher</Button>
      </div>
      <div className="space-y-3">
        <h2 className="font-semibold text-foreground">Danh sách Voucher ({vouchers.length})</h2>
        {isLoading ? <p className="text-muted-foreground text-sm">Đang tải...</p> : vouchers.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground text-sm">Chưa có voucher</p>
        ) : vouchers.map((v) => (
          <div key={v.id} className="flex items-center gap-3 p-3 bg-card border rounded-lg">
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm text-foreground">{v.code}</p>
              <p className="text-xs text-muted-foreground">Giảm {v.discount_percent}%{Number(v.max_discount) > 0 && ` (tối đa ${formatPrice(Number(v.max_discount))})`}</p>
            </div>
            <Switch checked={v.is_active} onCheckedChange={(val) => toggleActive.mutate({ id: v.id, active: val })} />
            <Button size="icon" variant="ghost" onClick={() => deleteVoucher.mutate(v.id)} className="h-8 w-8 text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ========== CATEGORIES ADMIN ==========
// Each food store can have its own categories (Phở, Bún, Cơm…).
// Pick a store first → manage categories for that store.
// Or pick "Chung (Bán lẻ / cũ)" to manage global categories (store_id = null).
function CategoriesAdmin() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [scope, setScope] = useState<string>(""); // "" = chưa chọn, "global" = null, hoặc storeId

  const { data: stores = [] } = useQuery({
    queryKey: ["admin-food-stores-for-cats"],
    queryFn: async () => {
      const { data } = await api.from("stores").select("id,name,store_type").order("created_at");
      return (data ?? []).filter((s: any) => (s.store_type ?? "food") === "food");
    },
  });

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ["admin-categories", scope],
    queryFn: async () => {
      if (!scope) return [];
      let q = api.from("categories").select("*").order("created_at");
      if (scope === "global") q = q.is("store_id", null);
      else q = q.eq("store_id", scope);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!scope,
  });

  const generateSlug = (text: string) => {
    return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  };

  const handleNameChange = (value: string) => {
    setName(value);
    if (!editingId) setSlug(generateSlug(value));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const storeId = scope === "global" ? null : scope;
      if (editingId) {
        const { error } = await api.from("categories").update({ name, slug, store_id: storeId }).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await api.from("categories").insert({ name, slug, store_id: storeId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Đã cập nhật!" : "Đã thêm danh mục!");
      queryClient.invalidateQueries({ queryKey: ["admin-categories"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      queryClient.invalidateQueries({ queryKey: ["store-categories"] });
      setName(""); setSlug(""); setEditingId(null);
    },
    onError: (e: any) => toast.error(e?.message || "Có lỗi xảy ra!"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from("categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Đã xóa danh mục!");
      queryClient.invalidateQueries({ queryKey: ["admin-categories"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      queryClient.invalidateQueries({ queryKey: ["store-categories"] });
    },
  });

  const scopeLabel =
    scope === "global"
      ? "Chung / Bán lẻ"
      : stores.find((s: any) => s.id === scope)?.name ?? "";

  // Step 1: pick scope
  if (!scope) {
    return (
      <div className="space-y-4">
        <div className="bg-card border rounded-lg p-4 space-y-3">
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <Layers className="w-4 h-4" /> Chọn phạm vi danh mục
          </h2>
          <p className="text-sm text-muted-foreground">
            Mỗi cửa hàng ăn có danh mục riêng (vd: Phở, Bún, Cơm…). Chọn một cửa hàng để quản lý danh mục riêng của nó, hoặc chọn "Chung" cho danh mục dùng cho bán lẻ / dữ liệu cũ.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={() => setScope("global")}
            className="flex items-center gap-3 p-4 bg-card border rounded-lg hover:border-primary hover:shadow-md transition-all text-left"
          >
            <Layers className="w-6 h-6 text-muted-foreground flex-shrink-0" />
            <div>
              <p className="font-medium text-foreground">Chung / Bán lẻ</p>
              <p className="text-xs text-muted-foreground">Danh mục không gắn cửa hàng (dùng cho bán lẻ &amp; dữ liệu cũ)</p>
            </div>
          </button>
          {stores.map((s: any) => (
            <button
              key={s.id}
              onClick={() => setScope(s.id)}
              className="flex items-center gap-3 p-4 bg-card border rounded-lg hover:border-primary hover:shadow-md transition-all text-left"
            >
              <Store className="w-6 h-6 text-primary flex-shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-foreground truncate">{s.name}</p>
                <p className="text-xs text-muted-foreground">Quản lý danh mục riêng của cửa hàng này</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Step 2: manage categories for selected scope
  return (
    <div className="space-y-4">
      <div className="bg-primary/10 border border-primary/30 rounded-lg p-3 flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2 text-sm">
          <Layers className="w-4 h-4 text-primary" />
          Đang quản lý danh mục cho: <strong className="text-foreground">{scopeLabel}</strong>
        </div>
        <Button size="sm" variant="outline" onClick={() => { setScope(""); setName(""); setSlug(""); setEditingId(null); }}>
          ← Đổi cửa hàng
        </Button>
      </div>

      <div className="bg-card border rounded-lg p-4 space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Plus className="w-4 h-4" /> {editingId ? "Sửa danh mục" : "Thêm danh mục"}
        </h2>
        <Input placeholder="Tên danh mục (vd: Phở)" value={name} onChange={(e) => handleNameChange(e.target.value)} />
        <Input placeholder="Slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
        <div className="flex gap-2">
          <Button onClick={() => saveMutation.mutate()} disabled={!name || !slug || saveMutation.isPending} className="flex-1">
            {editingId ? "Cập nhật" : "Thêm"}
          </Button>
          {editingId && <Button variant="outline" onClick={() => { setName(""); setSlug(""); setEditingId(null); }}>Hủy</Button>}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold text-foreground">Danh sách danh mục ({categories.length})</h2>
        {isLoading ? <p className="text-muted-foreground text-sm">Đang tải...</p> : categories.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground text-sm">Chưa có danh mục nào cho {scopeLabel}</p>
        ) : categories.map((c: any) => (
          <div key={c.id} className="flex items-center gap-3 p-3 bg-card border rounded-lg">
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm text-foreground">{c.name}</p>
              <p className="text-xs text-muted-foreground">slug: {c.slug}</p>
            </div>
            <Button size="icon" variant="ghost" onClick={() => { setName(c.name); setSlug(c.slug); setEditingId(c.id); }} className="h-8 w-8"><Pencil className="w-3.5 h-3.5" /></Button>
            <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(c.id)} className="h-8 w-8 text-destructive hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}
