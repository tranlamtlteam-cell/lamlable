import { useState, useEffect } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { ProductDetailModal } from "@/components/ProductDetailModal";
import { CartSheet } from "@/components/CartSheet";
import { useCart, type CartProduct } from "@/lib/cart-store";
import { Input } from "@/components/ui/input";
import { Search, ShoppingCart, ArrowLeft, Phone, MessageCircle, Store, ChevronDown, ChevronUp, MapPin, ListOrdered, ExternalLink } from "lucide-react";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function StoreMenuPage() {
  const params = useParams<{ storeId?: string; slug?: string }>();
  const [searchParams] = useSearchParams();
  const tableParam = searchParams.get("table");
  const [tab, setTab] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<(CartProduct & { description?: string | null }) | null>(null);
  const { addToCartSimple, totalItems, getCartStore, getCartMode, setCartMode, clearCart, setCartStoreInfo, setCartTableNumber } = useCart();
  const [storeConflict, setStoreConflict] = useState<{ newStoreName: string; newStoreId: string } | null>(null);
  const [crossModeConflict, setCrossModeConflict] = useState(false);

  // If user scanned a table QR (?table=N), persist that table to the cart store
  // so CartSheet can auto-fill "Ăn tại quán" with the right table number.
  useEffect(() => {
    if (tableParam && tableParam.trim()) {
      setCartTableNumber(tableParam.trim());
    }
  }, [tableParam, setCartTableNumber]);

  // Resolve store either by id (/cua-hang/:storeId) or slug (/s/:slug)
  const { data: store } = useQuery({
    queryKey: ["store", params.storeId ?? params.slug],
    queryFn: async () => {
      if (params.storeId) {
        const { data, error } = await api.from("stores").select("*").eq("id", params.storeId).single();
        if (error) throw error;
        return data;
      }
      if (params.slug) {
        const { data } = await api.from("stores").select("*").eq("slug", params.slug).maybeSingle();
        return data;
      }
      return null;
    },
    enabled: !!(params.storeId || params.slug),
  });

  const storeId = store?.id;

  // Each food store has its OWN categories — do not mix in global/retail categories.
  const { data: categories = [] } = useQuery({
    queryKey: ["store-categories", storeId],
    queryFn: async () => {
      const { data } = await api
        .from("categories")
        .select("*")
        .eq("store_id", storeId)
        .order("created_at");
      return data ?? [];
    },
    enabled: !!storeId,
  });

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["store-products", storeId],
    queryFn: async () => {
      const { data, error } = await api
        .from("products")
        .select("*")
        .eq("store_id", storeId!)
        .eq("is_visible", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!storeId,
  });

  const { data: storeAddons = [] } = useQuery({
    queryKey: ["store-addons", storeId],
    queryFn: async () => {
      const { data } = await api.from("addons").select("*").eq("store_id", storeId!);
      return data ?? [];
    },
    enabled: !!storeId,
  });

  const { data: productAddonLinks = [] } = useQuery({
    queryKey: ["product-addon-links", storeId],
    queryFn: async () => {
      const productIds = products.map(p => p.id);
      if (productIds.length === 0) return [];
      const { data } = await api.from("product_addons").select("*").in("product_id", productIds);
      return data ?? [];
    },
    enabled: products.length > 0,
  });

  // Only show products whose category slug actually belongs to THIS store's categories.
  // Older products may still reference retail/global category slugs — hide those here.
  const storeCategorySlugs = new Set(categories.map((c: any) => c.slug));
  const storeProducts = products.filter((p) => storeCategorySlugs.has(p.category));

  const filtered = storeProducts.filter((p) => {
    const matchTab = tab === "all" || p.category === tab;
    const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase());
    return matchTab && matchSearch;
  });

  // Group by category
  const usedCategories = categories.filter(c => storeProducts.some(p => p.category === c.slug));

  const toCartProduct = (p: typeof products[0]): CartProduct & { description?: string | null } => ({
    id: p.id,
    name: p.name,
    price: p.price,
    unit: p.unit,
    image_url: p.image_url,
    images: p.images,
    description: p.description,
    store_id: p.store_id,
  });

  const handleAddToCart = (product: CartProduct) => {
    const mode = getCartMode();
    // Cross-mode check: retail vs food
    if ((mode as any) === "retail") {
      setCrossModeConflict(true);
      return;
    }
    const cs = getCartStore();
    if (cs.storeId && cs.storeId !== storeId && totalItems > 0) {
      setStoreConflict({ newStoreName: store?.name ?? "Cửa hàng mới", newStoreId: storeId! });
      return;
    }
    if (!cs.storeId && store) {
      setCartStoreInfo(storeId!, store.name);
    }
    if (!mode) setCartMode("food");
    addToCartSimple(product);
  };

  const handleSwitchStore = () => {
    clearCart();
    if (store) setCartStoreInfo(storeId!, store.name);
    setStoreConflict(null);
  };

  const getProductAddons = (productId: string) => {
    const addonIds = productAddonLinks.filter(l => l.product_id === productId).map(l => l.addon_id);
    return storeAddons.filter(a => addonIds.includes(a.id));
  };

  if (!store) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-muted-foreground">Đang tải...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-kraft">
      {/* Hero cover with overlay */}
      <section className="relative">
        <div className="relative h-56 sm:h-72 md:h-80 w-full overflow-hidden bg-gradient-warm">
          {store.cover_image ? (
            <img src={store.cover_image} alt={store.name} className="w-full h-full object-cover scale-105" />
          ) : (
            <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, white 1px, transparent 1px), radial-gradient(circle at 80% 70%, white 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-black/30" />
          {/* Back button */}
          <Link
            to="/"
            className="absolute top-3 left-3 bg-background/85 backdrop-blur hover:bg-background rounded-full p-2 shadow-md transition-colors"
            aria-label="Về trang chủ"
          >
            <ArrowLeft className="w-5 h-5 text-foreground" />
          </Link>
          {/* Status badge */}
          <span className={`absolute top-3 right-3 text-xs px-3 py-1.5 rounded-full font-bold backdrop-blur shadow-md ${
            store.is_open ? "bg-green-500/95 text-white" : "bg-red-500/95 text-white"
          }`}>
            {store.is_open ? "● Đang mở cửa" : "● Đã đóng cửa"}
          </span>
        </div>

        {/* Store info card overlapping cover */}
        <div className="container mx-auto px-4 -mt-16 sm:-mt-20 relative">
          <div className="bg-card border border-border rounded-3xl shadow-card-warm p-4 sm:p-5">
            <div className="flex items-start gap-4">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-card border-4 border-card shadow-warm overflow-hidden flex-shrink-0 -mt-12 sm:-mt-14 flex items-center justify-center">
                {store.logo ? (
                  <img src={store.logo} alt={store.name} className="w-full h-full object-cover" />
                ) : (
                  <Store className="w-9 h-9 text-primary" />
                )}
              </div>
              <div className="flex-1 min-w-0 pt-1">
                <h1 className="text-xl sm:text-2xl font-extrabold text-foreground leading-tight">{store.name}</h1>
                {store.description && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{store.description}</p>
                )}
                {store.address && (
                  <p className="text-xs text-muted-foreground flex items-start gap-1 mt-2">
                    <MapPin className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-primary" /> {store.address}
                  </p>
                )}
              </div>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-dashed border-border">
              <div className="text-center">
                <div className="text-base font-extrabold text-primary">{storeProducts.length}</div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Món ăn</div>
              </div>
              <div className="text-center border-x border-dashed border-border">
                <div className="text-base font-extrabold text-primary">⭐ 4.9</div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Đánh giá</div>
              </div>
              <div className="text-center">
                <div className="text-base font-extrabold text-primary">30'</div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Giao hàng</div>
              </div>
            </div>

            {/* Contact buttons */}
            {(store.contact_phone || store.zalo_link || store.messenger_link || params.slug) && (
              <div className="flex flex-wrap gap-2 mt-4">
                {store.contact_phone && (
                  <a href={`tel:${store.contact_phone}`} className="flex-1 min-w-[120px]">
                    <Button variant="outline" size="sm" className="w-full rounded-full border-primary/30 hover:bg-primary hover:text-primary-foreground">
                      <Phone className="w-3.5 h-3.5 mr-1" /> Gọi
                    </Button>
                  </a>
                )}
                {store.zalo_link && (
                  <a href={store.zalo_link} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-[120px]">
                    <Button variant="outline" size="sm" className="w-full rounded-full border-primary/30 hover:bg-primary hover:text-primary-foreground">
                      <MessageCircle className="w-3.5 h-3.5 mr-1" /> Zalo
                    </Button>
                  </a>
                )}
                {store.messenger_link && (
                  <a href={store.messenger_link} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-[120px]">
                    <Button variant="outline" size="sm" className="w-full rounded-full border-primary/30 hover:bg-primary hover:text-primary-foreground">
                      <MessageCircle className="w-3.5 h-3.5 mr-1" /> Messenger
                    </Button>
                  </a>
                )}
                {params.slug && (
                  <Link to={`/s/${store.slug}/don-cua-toi`} className="flex-1 min-w-[120px]">
                    <Button variant="outline" size="sm" className="w-full rounded-full border-primary/30 hover:bg-primary hover:text-primary-foreground">
                      <ListOrdered className="w-3.5 h-3.5 mr-1" /> Đơn của tôi
                    </Button>
                  </Link>
                )}
              </div>
            )}

            {/* Intro toggle */}
            {(store.long_description || store.description) && (
              <div className="mt-3">
                <button
                  onClick={() => setIntroOpen((v) => !v)}
                  className="text-xs text-primary font-bold flex items-center gap-1 hover:underline"
                >
                  {introOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {introOpen ? "Ẩn giới thiệu" : "Xem giới thiệu cửa hàng"}
                </button>
                {introOpen && (
                  <div className="mt-2 p-3 bg-secondary/40 rounded-xl">
                    <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                      {store.long_description || store.description}
                    </p>
                    {Array.isArray(store.gallery) && store.gallery.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-3">
                        {store.gallery.map((url: string, i: number) => (
                          <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="aspect-square rounded-lg overflow-hidden bg-muted hover:opacity-90 transition-opacity">
                            <img src={url} alt="" className="w-full h-full object-cover" loading="lazy" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Search & Categories — sticky */}
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur-md border-b-2 border-primary/10 shadow-sm mt-6">
        <div className="container mx-auto px-4 py-3">
          <div className="flex gap-2 mb-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-primary" />
              <Input
                placeholder="Tìm món yêu thích..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-11 rounded-full border-2 border-primary/20 focus-visible:border-primary bg-card"
              />
            </div>
            <Sheet open={cartOpen} onOpenChange={setCartOpen}>
              <SheetTrigger asChild>
                <button
                  className={`relative bg-gradient-warm text-primary-foreground rounded-full flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-warm ${
                    totalItems > 0 ? "h-11 px-4 animate-cart-wiggle" : "h-11 w-11"
                  }`}
                  aria-label="Mở giỏ hàng"
                >
                  <ShoppingCart className="w-5 h-5" />
                  {totalItems > 0 && (
                    <>
                      <span className="font-bold text-sm">{totalItems}</span>
                      <span className="absolute -top-1 -right-1 bg-foreground text-background rounded-full w-5 h-5 text-[10px] flex items-center justify-center font-bold animate-badge-pop" key={totalItems}>{totalItems}</span>
                    </>
                  )}
                </button>
              </SheetTrigger>
              <CartSheet open={cartOpen} onOpenChange={setCartOpen} />
            </Sheet>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button onClick={() => setTab("all")} className={`px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-all ${tab === "all" ? "bg-gradient-warm text-primary-foreground shadow-warm scale-105" : "bg-secondary text-secondary-foreground hover:bg-secondary/70"}`}>
              🍽️ Tất cả
            </button>
            {usedCategories.map((c) => (
              <button key={c.id} onClick={() => setTab(c.slug)} className={`px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-all ${tab === c.slug ? "bg-gradient-warm text-primary-foreground shadow-warm scale-105" : "bg-secondary text-secondary-foreground hover:bg-secondary/70"}`}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Products section title + grid */}
      <main className="container mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4 max-w-6xl mx-auto">
          <h2 className="text-xl sm:text-2xl font-extrabold text-foreground flex items-center gap-2">
            <span className="font-display text-primary">Thực đơn</span>
            {tab !== "all" && (
              <span className="text-sm font-medium text-muted-foreground">
                · {usedCategories.find(c => c.slug === tab)?.name}
              </span>
            )}
          </h2>
          <span className="bg-primary/10 text-primary px-3 py-1 rounded-full text-xs font-bold">
            {filtered.length} món
          </span>
        </div>
        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 max-w-6xl mx-auto">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="bg-muted animate-pulse rounded-2xl h-72" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 text-muted-foreground bg-card rounded-3xl border-2 border-dashed border-border max-w-2xl mx-auto">
            <Store className="w-16 h-16 mx-auto mb-4 opacity-40" />
            <p className="text-lg font-semibold">Không tìm thấy món ăn</p>
            <p className="text-sm mt-1">Thử từ khoá hoặc danh mục khác nhé</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 max-w-6xl mx-auto">
            {filtered.map((product, idx) => (
              <div key={product.id} style={{ animationDelay: `${idx * 50}ms` }} className="animate-pop-in">
                <ProductCard
                  product={toCartProduct(product)}
                  onAdd={handleAddToCart}
                  onClick={() => setSelectedProduct(toCartProduct(product))}
                  hot={idx < 3 && tab === "all"}
                />
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Product Detail Modal with addons */}
      <ProductDetailModal
        product={selectedProduct}
        open={!!selectedProduct}
        onOpenChange={(v) => { if (!v) setSelectedProduct(null); }}
        addons={selectedProduct ? getProductAddons(selectedProduct.id) : []}
        storeId={storeId}
        storeName={store.name}
        onAddToCart={handleAddToCart}
      />

      {/* Store conflict dialog */}
      <AlertDialog open={!!storeConflict} onOpenChange={(v) => { if (!v) setStoreConflict(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Đổi cửa hàng?</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn đang đặt món tại <strong>{getCartStore().storeName}</strong>. Vui lòng thanh toán đơn hiện tại hoặc xóa giỏ hàng để bắt đầu đặt tại <strong>{storeConflict?.newStoreName}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Giữ giỏ hàng</AlertDialogCancel>
            <AlertDialogAction onClick={handleSwitchStore}>Xóa để đặt quán mới</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Cross-mode conflict */}
      <AlertDialog open={crossModeConflict} onOpenChange={setCrossModeConflict}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Không thể mua chung</AlertDialogTitle>
            <AlertDialogDescription>
              Giỏ hàng của bạn đang có sản phẩm thuộc mảng khác (Bán lẻ hoặc Nhà hàng). Hệ thống không hỗ trợ giao chung. Vui lòng thanh toán đơn hiện tại hoặc xóa giỏ hàng để bắt đầu đặt mới!
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Giữ giỏ hàng</AlertDialogCancel>
            <AlertDialogAction onClick={() => { clearCart(); setCartMode("food"); if (store) setCartStoreInfo(storeId!, store.name); setCrossModeConflict(false); }}>Xóa để đặt mới</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
