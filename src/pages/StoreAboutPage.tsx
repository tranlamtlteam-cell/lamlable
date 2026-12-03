import { useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Phone, MessageCircle, Store as StoreIcon, MapPin, ExternalLink, ListOrdered } from "lucide-react";
import { MapPreview } from "@/components/MapPreview";

/**
 * Public "About / contact" page for a single store, reachable via a SHORT URL: /s/:slug
 *
 * Shows: cover image, name, long description, gallery, address, contact buttons
 * (phone / Zalo / Messenger), plus link to start ordering and to view "my orders at this store".
 *
 * If the slug doesn't match, we try resolving the param as a UUID (id) for backwards compat
 * with old long links and redirect to the slug url.
 */
export default function StoreAboutPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const { data: store, isLoading } = useQuery({
    queryKey: ["store-by-slug", slug],
    queryFn: async () => {
      if (!slug) return null;
      // Try slug first
      let { data } = await api.from("stores").select("*").eq("slug", slug).maybeSingle();
      if (data) return data;
      // Fallback: maybe an id was passed (old links)
      const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);
      if (looksLikeUuid) {
        const { data: byId } = await api.from("stores").select("*").eq("id", slug).maybeSingle();
        return byId;
      }
      return null;
    },
    enabled: !!slug,
  });

  // If we found by id, redirect to the proper slug URL
  useEffect(() => {
    if (store && store.slug && store.slug !== slug) {
      navigate(`/s/${store.slug}`, { replace: true });
    }
  }, [store, slug, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-muted-foreground">Đang tải...</div>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <p className="text-lg font-medium text-foreground">Không tìm thấy cửa hàng</p>
          <Link to="/" className="text-primary text-sm underline">← Về trang chủ</Link>
        </div>
      </div>
    );
  }

  const gallery: string[] = Array.isArray((store as any).gallery) ? (store as any).gallery : [];
  const cover: string | null = (store as any).cover_image || null;
  const longDesc: string | null = (store as any).long_description || store.description || null;
  const orderHref = store.slug ? `/s/${store.slug}` : `/cua-hang/${store.id}`;
  const myOrdersHref = `/s/${store.slug}/don-cua-toi`;

  return (
    <div className="min-h-screen bg-background pb-12">
      {/* Cover */}
      <div className="relative w-full h-48 sm:h-72 bg-muted">
        {cover ? (
          <img src={cover} alt={store.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-primary/30 to-primary/10 flex items-center justify-center">
            <StoreIcon className="w-16 h-16 text-primary/50" />
          </div>
        )}
        <Link
          to="/"
          className="absolute top-3 left-3 bg-background/80 backdrop-blur rounded-full p-2 hover:bg-background"
          aria-label="Về trang chủ"
        >
          <ArrowLeft className="w-5 h-5 text-foreground" />
        </Link>
      </div>

      <main className="container mx-auto px-4 -mt-10 relative">
        <div className="bg-card border rounded-xl shadow-sm p-5 space-y-4">
          {/* Header */}
          <div className="flex items-start gap-3">
            <div className="w-16 h-16 rounded-full bg-muted overflow-hidden flex-shrink-0 border-2 border-background -mt-12 shadow">
              {store.logo ? (
                <img src={store.logo} alt={store.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-primary/10">
                  <StoreIcon className="w-7 h-7 text-primary" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold text-foreground leading-tight">{store.name}</h1>
              {store.address && (
                <p className="text-xs text-muted-foreground flex items-start gap-1 mt-1">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {store.address}
                </p>
              )}
              {!store.is_open && (
                <span className="inline-block mt-1 text-[10px] bg-destructive/10 text-destructive px-2 py-0.5 rounded-full font-medium">
                  Đang tạm đóng
                </span>
              )}
            </div>
          </div>

          {/* CTA buttons */}
          <div className="grid grid-cols-2 gap-2">
            <Link to={orderHref}>
              <Button className="w-full" size="lg">🛒 Đặt món / Mua hàng</Button>
            </Link>
            <Link to={myOrdersHref}>
              <Button variant="outline" className="w-full" size="lg">
                <ListOrdered className="w-4 h-4 mr-1" /> Đơn của tôi
              </Button>
            </Link>
          </div>

          {/* Contact buttons */}
          {(store.contact_phone || store.zalo_link || store.messenger_link) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {store.contact_phone && (
                <a href={`tel:${store.contact_phone}`}>
                  <Button variant="outline" size="sm">
                    <Phone className="w-3.5 h-3.5 mr-1" /> {store.contact_phone}
                  </Button>
                </a>
              )}
              {store.zalo_link && (
                <a href={store.zalo_link} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm">
                    <MessageCircle className="w-3.5 h-3.5 mr-1" /> Zalo <ExternalLink className="w-3 h-3 ml-1" />
                  </Button>
                </a>
              )}
              {store.messenger_link && (
                <a href={store.messenger_link} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm">
                    <MessageCircle className="w-3.5 h-3.5 mr-1" /> Messenger <ExternalLink className="w-3 h-3 ml-1" />
                  </Button>
                </a>
              )}
            </div>
          )}

          {/* Description */}
          {longDesc && (
            <div className="border-t pt-4">
              <h2 className="font-semibold text-foreground mb-2">Giới thiệu</h2>
              <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{longDesc}</p>
            </div>
          )}

          {/* Gallery */}
          {gallery.length > 0 && (
            <div className="border-t pt-4">
              <h2 className="font-semibold text-foreground mb-2">Hình ảnh</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {gallery.map((url, i) => (
                  <a
                    key={i}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="aspect-square rounded-lg overflow-hidden bg-muted border hover:opacity-90 transition-opacity"
                  >
                    <img src={url} alt={`${store.name} ${i + 1}`} className="w-full h-full object-cover" loading="lazy" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Map */}
          {store.latitude != null && store.longitude != null && (
            <div className="border-t pt-4">
              <h2 className="font-semibold text-foreground mb-2">Vị trí</h2>
              <MapPreview lat={Number(store.latitude)} lng={Number(store.longitude)} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
