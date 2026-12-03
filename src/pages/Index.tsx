import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { CartSheet } from "@/components/CartSheet";
import { useCart } from "@/lib/cart-store";
import { ShoppingCart, Store as StoreIcon, Search, Flame, Clock, MapPin, Phone, Sparkles, ChefHat, Truck, LogIn } from "lucide-react";
import { Input } from "@/components/ui/input";
const logo = "/kiot-food-logo.webp";
import { Link } from "react-router-dom";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";

export default function Index() {
  const [cartOpen, setCartOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { totalItems } = useCart();

  const { data: foodStores = [], isLoading: loadingStores } = useQuery({
    queryKey: ["food-stores"],
    queryFn: async () => {
      const { data, error } = await api.from("stores").select("*").order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: settings = {} } = useQuery({
    queryKey: ["site-settings"],
    queryFn: async () => {
      const { data } = await api.from("site_settings").select("*");
      const map: Record<string, string> = {};
      data?.forEach((s: any) => { map[s.key] = s.value; });
      return map;
    },
  });

  const introImages: string[] = (() => { try { return JSON.parse(settings.intro_images || "[]"); } catch { return []; } })();
  const introVideos: string[] = (() => { try { return JSON.parse(settings.intro_videos || "[]"); } catch { return []; } })();
  const supportLinks: { label: string; url: string }[] = (() => { try { return JSON.parse(settings.support_links || "[]"); } catch { return []; } })();

  const filteredStores = foodStores.filter((s: any) =>
    !search || s.name?.toLowerCase().includes(search.toLowerCase())
  );

  const openCount = foodStores.filter((s: any) => s.is_open).length;

  return (
    <div className="min-h-screen bg-kraft">
      {/* Top marquee */}
      <div className="bg-foreground text-background overflow-hidden text-xs py-1.5">
        <div className="flex whitespace-nowrap animate-marquee">
          {[...Array(2)].map((_, k) => (
            <div key={k} className="flex items-center gap-8 px-4 shrink-0">
              <span className="flex items-center gap-1.5"><Flame className="w-3 h-3 text-accent" /> Đặt ngay – Bếp đỏ lửa mỗi ngày</span>
              <span className="flex items-center gap-1.5"><Truck className="w-3 h-3 text-accent" /> Giao hàng nhanh trong 30 phút</span>
              <span className="flex items-center gap-1.5"><Sparkles className="w-3 h-3 text-accent" /> Miễn phí ship đơn từ 100k</span>
              <span className="flex items-center gap-1.5"><ChefHat className="w-3 h-3 text-accent" /> Đầu bếp chuẩn vị Việt</span>
            </div>
          ))}
        </div>
      </div>

      {/* Header */}
      <header className="bg-background/95 backdrop-blur-md border-b-2 border-primary/10 sticky top-0 z-50 shadow-sm">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 group">
            <div className="relative">
              <img src={logo} alt="KIOT Food" className="w-14 h-14 object-contain drop-shadow-md group-hover:scale-110 group-hover:-rotate-6 transition-transform duration-300" />
              <span className="absolute top-0 right-0 w-2.5 h-2.5 bg-green-500 rounded-full ring-2 ring-background animate-pulse" />
            </div>
            <div className="hidden xs:block">
              <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-[0.2em]">Bếp ngon mỗi ngày</p>
              <p className="text-xs text-primary font-extrabold">🔥 {openCount} quán đang mở</p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/don-hang-cua-toi" className="hidden sm:flex items-center gap-1.5 text-xs bg-secondary hover:bg-secondary/70 text-secondary-foreground px-3 py-2 rounded-full transition-colors font-semibold">
              📦 Đơn của tôi
            </Link>
            <Link to="/tra-cuu" className="hidden sm:flex items-center gap-1.5 text-xs bg-secondary hover:bg-secondary/70 text-secondary-foreground px-3 py-2 rounded-full transition-colors font-semibold">
              🔍 Tra cứu
            </Link>
            <Link
              to="/admin"
              className="flex items-center gap-1.5 text-xs bg-foreground text-background hover:bg-foreground/85 px-3 py-2 rounded-full transition-colors font-bold shadow-sm"
              aria-label="Đăng nhập quản trị"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Đăng nhập</span>
            </Link>
            <Sheet open={cartOpen} onOpenChange={setCartOpen}>
              <SheetTrigger asChild>
                <button
                  className={`relative bg-gradient-warm text-primary-foreground rounded-full flex items-center justify-center gap-1.5 hover:opacity-90 transition-all shadow-warm ${
                    totalItems > 0 ? "h-11 px-4 animate-cart-wiggle" : "h-10 w-10"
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
        </div>
      </header>

      {/* Hero – warm restaurant vibe */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-warm opacity-[0.97]" />
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, white 1px, transparent 1px), radial-gradient(circle at 80% 70%, white 1px, transparent 1px)", backgroundSize: "40px 40px" }} />

        <div className="relative container mx-auto px-4 py-12 md:py-16 grid md:grid-cols-2 gap-8 items-center">
          <div className="text-primary-foreground space-y-5 text-center md:text-left">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest bg-white/20 backdrop-blur px-4 py-1.5 rounded-full border border-white/30">
              <Flame className="w-3.5 h-3.5" /> Hot · Mới · Ngon
            </span>
            <h2 className="text-4xl md:text-6xl font-black leading-[1.05] drop-shadow-md">
              Đói rồi?<br />
              <span className="font-display text-accent text-5xl md:text-7xl block mt-2">Ăn liền!</span>
            </h2>
            <p className="text-base md:text-lg opacity-95 max-w-md mx-auto md:mx-0 leading-relaxed">
              Hàng trăm món ngon từ <b>{foodStores.length}</b> quán địa phương — đặt 1 chạm, giao tận tay, ấm bụng tức thì 🔥
            </p>
            <div className="flex flex-wrap gap-3 justify-center md:justify-start pt-2">
              <a href="#stores" className="relative overflow-hidden bg-foreground text-background px-6 py-3 rounded-full font-bold shadow-lg hover:scale-105 transition-transform inline-flex items-center gap-2">
                <span className="absolute inset-0 animate-shimmer pointer-events-none" />
                <ChefHat className="w-4 h-4 relative" /> <span className="relative">Khám phá quán</span>
              </a>
              <Link to="/don-hang-cua-toi" className="bg-white/15 backdrop-blur border-2 border-white/40 text-primary-foreground px-6 py-3 rounded-full font-bold hover:bg-white/25 transition-colors inline-flex items-center gap-2">
                <Clock className="w-4 h-4" /> Đơn của tôi
              </Link>
            </div>

            {/* trust badges */}
            <div className="flex flex-wrap gap-4 pt-4 justify-center md:justify-start text-xs">
              <div className="flex items-center gap-1.5 opacity-90"><div className="w-1.5 h-1.5 bg-accent rounded-full animate-pulse" /> {openCount} quán đang mở</div>
              <div className="flex items-center gap-1.5 opacity-90"><Truck className="w-3.5 h-3.5" /> Giao 30 phút</div>
              <div className="flex items-center gap-1.5 opacity-90"><Sparkles className="w-3.5 h-3.5" /> Tươi mỗi ngày</div>
            </div>
          </div>

          {/* Hero visual: glowing logo with halo + steam */}
          <div className="relative flex items-center justify-center">
            <div className="relative w-72 h-72 md:w-96 md:h-96">
              {/* glowing halo */}
              <div className="absolute inset-6 rounded-full bg-accent/40 blur-3xl animate-pulse" />
              <div className="absolute inset-12 rounded-full bg-white/30 blur-2xl" />
              {/* rotating decorative rings */}
              <div className="absolute -inset-2 rounded-full border-2 border-dashed border-white/50 animate-spin-slow" />
              <div className="absolute -inset-8 rounded-full border-2 border-white/20 animate-spin-slow" style={{ animationDirection: "reverse", animationDuration: "30s" }} />
              {/* steam puffs */}
              <div className="absolute -top-2 left-1/2 -translate-x-1/2 flex gap-3 z-10">
                <span className="w-3 h-10 bg-white/60 rounded-full blur-md animate-steam" style={{ animationDelay: "0s" }} />
                <span className="w-3 h-12 bg-white/70 rounded-full blur-md animate-steam" style={{ animationDelay: "0.6s" }} />
                <span className="w-3 h-10 bg-white/60 rounded-full blur-md animate-steam" style={{ animationDelay: "1.2s" }} />
              </div>
              {/* floating logo (no white circle — let the artwork breathe) */}
              <div className="absolute inset-0 flex items-center justify-center animate-float-slow">
                <img src={logo} alt="KIOT Food" width={512} height={512} fetchPriority="high" decoding="async" className="w-full h-full object-contain drop-shadow-[0_20px_30px_rgba(0,0,0,0.35)]" />
              </div>
              {/* floating chips */}
              <div className="absolute bottom-2 -left-2 bg-background text-foreground px-3 py-2 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-1.5 rotate-[-8deg] animate-float z-20" style={{ animationDelay: "0.4s" }}>
                <Flame className="w-3.5 h-3.5 text-primary" /> Nóng hổi
              </div>
              <div className="absolute top-4 -right-2 bg-accent text-accent-foreground px-3 py-2 rounded-2xl shadow-xl text-xs font-black rotate-[6deg] animate-float z-20" style={{ animationDelay: "1s" }}>
                ⭐ 4.9
              </div>
              <div className="absolute bottom-8 -right-4 bg-primary text-primary-foreground px-3 py-2 rounded-2xl shadow-xl text-xs font-black rotate-[8deg] animate-float z-20" style={{ animationDelay: "1.6s" }}>
                🚚 30'
              </div>
            </div>
          </div>
        </div>

        {/* wavy divider */}
        <svg className="block w-full h-8 md:h-12 -mb-1" viewBox="0 0 1440 80" preserveAspectRatio="none">
          <path d="M0,40 C360,90 720,0 1080,40 C1260,60 1380,30 1440,40 L1440,80 L0,80 Z" fill="hsl(35 50% 97%)" />
        </svg>
      </section>

      {/* Feature pills */}
      <section className="container mx-auto px-4 -mt-2 mb-2">
        <div className="grid grid-cols-3 gap-3 max-w-3xl mx-auto">
          {[
            { icon: Truck, label: "Giao siêu tốc", sub: "30 phút" },
            { icon: ChefHat, label: "Bếp chuẩn", sub: "Tươi mỗi ngày" },
            { icon: Sparkles, label: "Ưu đãi", sub: "Mỗi ngày" },
          ].map((f) => (
            <div key={f.label} className="bg-card border border-border rounded-2xl p-3 md:p-4 text-center shadow-card-warm hover:shadow-hover-warm hover:-translate-y-0.5 transition-all">
              <f.icon className="w-5 h-5 md:w-6 md:h-6 mx-auto text-primary mb-1" />
              <div className="text-xs md:text-sm font-bold text-foreground">{f.label}</div>
              <div className="text-[10px] md:text-xs text-muted-foreground">{f.sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Search bar */}
      <section className="container mx-auto px-4 py-5">
        <div className="relative max-w-2xl mx-auto">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-primary" />
          <Input
            placeholder="Tìm quán ăn yêu thích của bạn..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-12 pr-4 h-14 rounded-2xl text-base bg-card border-2 border-primary/20 focus-visible:border-primary shadow-card-warm"
          />
        </div>
      </section>

      {/* Intro Section */}
      {(settings.intro_title || settings.intro_text || settings.intro_image || settings.intro_video || introImages.length > 0 || introVideos.length > 0) && (
        <section className="container mx-auto px-4 py-4">
          <div className="bg-card border-2 border-accent/20 rounded-3xl p-6 space-y-4 shadow-card-warm">
            {settings.intro_title && <h2 className="text-2xl font-extrabold text-foreground text-center"><span className="text-primary">●</span> {settings.intro_title}</h2>}
            {settings.intro_text && <p className="text-sm text-muted-foreground text-center whitespace-pre-line max-w-2xl mx-auto leading-relaxed">{settings.intro_text}</p>}
            <div className="flex flex-col gap-4 items-center justify-center">
              {settings.intro_image && <img src={settings.intro_image} alt="Giới thiệu" className="rounded-2xl max-h-64 object-cover" />}
              {introImages.length > 0 && (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 w-full">
                  {introImages.map((url: string, i: number) => (
                    <img key={i} src={url} alt={`Ảnh giới thiệu ${i + 1}`} className="rounded-2xl w-full h-48 object-cover" />
                  ))}
                </div>
              )}
              {settings.intro_video && (
                <div className="w-full max-w-md aspect-video rounded-2xl overflow-hidden">
                  {settings.intro_video.includes("youtube.com") || settings.intro_video.includes("youtu.be") ? (
                    <iframe src={settings.intro_video.replace("watch?v=", "embed/").replace("youtu.be/", "youtube.com/embed/")} className="w-full h-full" allowFullScreen title="Video giới thiệu" />
                  ) : (
                    <video src={settings.intro_video} controls className="w-full h-full object-cover" />
                  )}
                </div>
              )}
              {introVideos.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full">
                  {introVideos.map((url: string, i: number) => (
                    <div key={i} className="w-full aspect-video rounded-2xl overflow-hidden">
                      {url.includes("youtube.com") || url.includes("youtu.be") ? (
                        <iframe src={url.replace("watch?v=", "embed/").replace("youtu.be/", "youtube.com/embed/")} className="w-full h-full" allowFullScreen title={`Video ${i + 1}`} />
                      ) : (
                        <video src={url} controls className="w-full h-full object-cover" />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Stores */}
      <main id="stores" className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6 max-w-5xl mx-auto">
          <div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground flex items-center gap-2">
              <span className="font-display text-primary">Quán</span> ngon hôm nay
            </h2>
            <p className="text-sm text-muted-foreground mt-1">Tuyển chọn từ những bếp được yêu thích nhất 🍜</p>
          </div>
          <span className="hidden sm:inline-flex bg-primary/10 text-primary px-3 py-1.5 rounded-full text-xs font-bold">
            {filteredStores.length} quán
          </span>
        </div>

        {loadingStores ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-w-5xl mx-auto">
            {[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="bg-muted animate-pulse rounded-3xl h-48" />)}
          </div>
        ) : filteredStores.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground bg-card rounded-3xl border-2 border-dashed border-border max-w-2xl mx-auto">
            <StoreIcon className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-semibold">Chưa tìm thấy quán nào</p>
            <p className="text-sm mt-1">Thử từ khoá khác nhé</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-w-5xl mx-auto">
            {filteredStores.map((store: any, idx: number) => (
              <Link
                key={store.id}
                to={store.slug ? `/s/${store.slug}` : `/cua-hang/${store.id}`}
                style={{ animationDelay: `${idx * 70}ms` }}
                className="group relative bg-card border border-border rounded-3xl overflow-hidden shadow-card-warm hover:shadow-hover-warm hover:-translate-y-1 hover:rotate-[0.4deg] transition-all duration-300 animate-pop-in"
              >
                {/* cover */}
                <div className="relative h-32 bg-gradient-warm overflow-hidden">
                  {store.cover ? (
                    <img src={store.cover} alt={store.name} loading="lazy" decoding="async" width={400} height={128} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center text-primary-foreground/30">
                      <ChefHat className="w-16 h-16" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
                  {/* status badge */}
                  <span className={`absolute top-3 right-3 text-[10px] px-2.5 py-1 rounded-full font-bold backdrop-blur ${
                    store.is_open
                      ? "bg-green-500/90 text-white"
                      : "bg-red-500/90 text-white"
                  }`}>
                    {store.is_open ? "● Đang mở" : "● Đóng cửa"}
                  </span>
                  {idx < 3 && (
                    <span className="absolute top-3 left-3 bg-accent text-accent-foreground text-[10px] px-2.5 py-1 rounded-full font-black flex items-center gap-1 animate-bounce-soft">
                      <Flame className="w-3 h-3" /> HOT
                    </span>
                  )}
                </div>

                {/* logo + info */}
                <div className="px-4 pb-4 pt-3 relative">
                  <div className="absolute -top-8 left-4 w-16 h-16 rounded-2xl bg-card border-4 border-card shadow-warm overflow-hidden flex items-center justify-center">
                    {store.logo ? (
                      <img src={store.logo} alt={store.name} loading="lazy" decoding="async" width={64} height={64} className="w-full h-full object-cover" />
                    ) : (
                      <StoreIcon className="w-7 h-7 text-primary" />
                    )}
                  </div>
                  <div className="pl-20 min-h-[3.5rem]">
                    <h3 className="font-extrabold text-foreground group-hover:text-primary transition-colors line-clamp-1">{store.name}</h3>
                    {store.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-1">{store.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-3 pt-3 border-t border-dashed border-border text-[11px] text-muted-foreground">
                    {store.contact_phone && (
                      <span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {store.contact_phone}</span>
                    )}
                    <span className="flex items-center gap-1 ml-auto text-primary font-bold">
                      Xem menu →
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-foreground text-background mt-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-5" style={{ backgroundImage: "radial-gradient(white 1px, transparent 1px)", backgroundSize: "24px 24px" }} />
        <div className="relative container mx-auto px-4 py-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <img src={logo} alt="KIOT Food" className="w-14 h-14 object-contain drop-shadow-lg" loading="lazy" width={1024} height={1024} />
                <div>
                  <h3 className="font-extrabold text-xl">KIOT <span className="text-accent">Food</span></h3>
                  <p className="text-[10px] opacity-70 uppercase tracking-widest">Bếp ngon mỗi ngày</p>
                </div>
              </div>
              <p className="text-sm opacity-80 leading-relaxed">Nền tảng đặt món ăn trực tuyến — kết nối quán ăn địa phương với thực khách bằng tốc độ và sự tận tâm 🔥</p>
            </div>
            <div>
              <h3 className="font-extrabold mb-3 text-accent">📍 Liên hệ</h3>
              <div className="text-sm space-y-2 opacity-80 whitespace-pre-line">
                {settings.footer_info || "📍 Chi nhánh: Đang cập nhật\n📞 Liên hệ: 0836565629\n📧 Email: ntk14112002@gmail.com"}
              </div>
            </div>
            <div>
              <h3 className="font-extrabold mb-3 text-accent">⚡ Hỗ trợ nhanh</h3>
              <div className="flex flex-col gap-2 text-sm">
                {supportLinks.length > 0 ? supportLinks.map((link, i) => (
                  <a key={i} href={link.url} target={link.url.startsWith("tel:") || link.url.startsWith("mailto:") ? undefined : "_blank"} rel="noopener noreferrer" className="hover:text-accent transition-colors">{link.label}</a>
                )) : (
                  <>
                    <a href="tel:0836565629" className="hover:text-accent transition-colors">📞 Gọi ngay: 0836565629</a>
                    <a href="https://zalo.me/0836565629" target="_blank" rel="noopener noreferrer" className="hover:text-accent transition-colors">💬 Zalo: 0836565629</a>
                    <a href="mailto:ntk14112002@gmail.com" className="hover:text-accent transition-colors">📧 ntk14112002@gmail.com</a>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="border-t border-background/15 mt-8 pt-4 text-center text-xs opacity-60">
            © 2026 KIOT Food · Made with 🔥 for food lovers
          </div>
        </div>
      </footer>
    </div>
  );
}
