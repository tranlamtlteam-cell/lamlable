import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Maximize2, MessageSquare, Play, ShoppingBag, ShoppingCart, Star, UploadCloud, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useCart } from "@/components/public/CartContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { PublicLayout } from "@/components/public/PublicLayout";
import { ProductCard } from "@/components/public/ProductCard";
import { apiRequest, extractNumericPrice, formatPriceDisplay, Product, ProductMediaItem, uploadPublicFiles } from "@/lib/lamlable-api";
import { useSeo } from "@/hooks/use-seo";
import { toast } from "sonner";

interface ProductReview {
  id: string;
  customer_name: string;
  rating: number;
  comment: string;
  image_urls_json?: string | null;
  created_at: string;
}

interface ProductDetailResponse {
  product: Product;
  images: { id: string; image_url: string; alt_text?: string }[];
  media?: ProductMediaItem[];
  attributes: { id: string; attr_key: string; attr_value: string }[];
  related: Product[];
  reviews?: ProductReview[];
  rating_summary?: { average: number; count: number };
}

export default function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { addProduct } = useCart();
  const [buyQty, setBuyQty] = useState(1);
  const [data, setData] = useState<ProductDetailResponse | null>(null);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revName, setRevName] = useState("");
  const [revPhone, setRevPhone] = useState("");
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState("");
  const [revImages, setRevImages] = useState<string[]>([]);
  const [uploadingRevImg, setUploadingRevImg] = useState(false);
  const [submittingRev, setSubmittingRev] = useState(false);

  const loadProduct = () => {
    setLoading(true);
    return apiRequest<ProductDetailResponse>(`/api/v1/public/products/${slug}`)
      .then((res) => {
        setData(res);
        setActiveMediaIdx(0);
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProduct();
  }, [slug]);

  useSeo({
    title: data?.product ? `${data.product.name} — Lamlable` : "Chi tiết sản phẩm — Lamlable",
    description:
      data?.product?.short_description ||
      data?.product?.description?.slice(0, 160) ||
      "In tem nhãn, tem mác theo yêu cầu tại Lamlable.",
    keywords: [data?.product?.name, data?.product?.material, data?.product?.category_name, "in tem mác", "Lamlable"]
      .filter(Boolean)
      .join(", "),
    canonicalPath: slug ? `/san-pham/${slug}` : undefined,
    image: data?.product?.thumbnail_url?.startsWith("http")
      ? data.product.thumbnail_url
      : "https://lamlable.com/lamlable-cover.jpg",
    jsonLd: data?.product
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: data.product.name,
          description: data.product.short_description || data.product.description || data.product.name,
          category: data.product.category_name || "In tem mác",
          brand: { "@type": "Brand", name: "Lamlable" },
          ...(data.rating_summary?.count
            ? {
                aggregateRating: {
                  "@type": "AggregateRating",
                  ratingValue: data.rating_summary.average,
                  reviewCount: data.rating_summary.count,
                },
              }
            : {}),
        }
      : null,
  });

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revName.trim() || !revComment.trim()) return;
    setSubmittingRev(true);
    try {
      await apiRequest(`/api/v1/public/products/${slug}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          customer_name: revName.trim(),
          customer_phone: revPhone.trim() || null,
          rating: revRating,
          comment: revComment.trim(),
          image_urls: revImages,
        }),
      });
      setRevName("");
      setRevPhone("");
      setRevRating(5);
      setRevComment("");
      setRevImages([]);
      toast.success("Cảm ơn bạn đã gửi đánh giá sản phẩm!");
      loadProduct();
    } catch (err: any) {
      toast.error(err.message || "Không gửi được đánh giá");
    } finally {
      setSubmittingRev(false);
    }
  };

  if (loading) {
    return (
      <PublicLayout>
        <div className="mx-auto max-w-6xl px-4 py-8 space-y-4">
          <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      </PublicLayout>
    );
  }

  if (!data?.product) {
    return (
      <PublicLayout>
        <div className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-xl font-bold text-slate-900">Không tìm thấy sản phẩm</h1>
          <Link to="/san-pham" className="mt-4 inline-block">
            <Button>Quay lại danh sách sản phẩm</Button>
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const { product, images, media: rawMedia, attributes, related } = data;
  const allMedia: ProductMediaItem[] = (() => {
    const list: ProductMediaItem[] = [];
    if (product.thumbnail_url) {
      list.push({
        id: "thumb",
        image_url: product.thumbnail_url,
        media_type: "image",
        alt_text: product.name,
      });
    }
    const sourceMedia = rawMedia && rawMedia.length > 0
      ? rawMedia
      : images.map((im) => ({ ...im, media_type: "image" as const }));
    for (const m of sourceMedia) {
      if (m.image_url !== product.thumbnail_url) list.push(m);
    }
    if (product.video_url && !list.some((m) => m.image_url === product.video_url)) {
      list.push({
        id: "legacy-vid",
        image_url: product.video_url,
        media_type: "video",
        media_role: "intro_video",
        poster_url: product.thumbnail_url || null,
      });
    }
    if (list.length === 0) {
      list.push({ id: "fallback", image_url: "/lamlable-cover.jpg", media_type: "image", alt_text: product.name });
    }
    return list;
  })();
  const currentMedia = allMedia[activeMediaIdx % allMedia.length] || allMedia[0];

  const specs = [
    { label: "Chất liệu", value: product.material },
    { label: "Kích thước", value: product.dimensions },
    { label: "Công nghệ in", value: product.print_technology },
    { label: "Đặc tính sản phẩm", value: product.features },
    { label: "Ứng dụng thực tế", value: product.applications },
    ...attributes.map((a) => ({ label: a.attr_key, value: a.attr_value })),
  ].filter((s) => s.value);

  return (
    <PublicLayout hasStickyMobileBar>
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
        <Link
          to="/san-pham"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" /> Danh sách sản phẩm
        </Link>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Gallery + Multi-Video Showcase */}
          <div className="lg:col-span-6 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white group">
              {currentMedia.media_type === "video" ? (
                /youtube\.com|youtu\.be/i.test(currentMedia.image_url) ? (
                  <iframe
                    src={currentMedia.image_url
                      .replace("watch?v=", "embed/")
                      .replace("youtu.be/", "www.youtube.com/embed/")}
                    title={product.name}
                    className="aspect-[4/3] w-full"
                    allowFullScreen
                  />
                ) : (
                  <video
                    key={currentMedia.image_url}
                    src={currentMedia.image_url}
                    poster={currentMedia.poster_url || product.thumbnail_url || "/lamlable-cover.jpg"}
                    controls
                    autoPlay
                    muted
                    playsInline
                    preload="metadata"
                    className="aspect-[4/3] w-full bg-black object-contain"
                  />
                )
              ) : (
                <img
                  src={currentMedia.image_url}
                  alt={currentMedia.alt_text || product.name}
                  onClick={() => setLightboxOpen(true)}
                  className="aspect-[4/3] w-full object-cover cursor-zoom-in transition duration-300 group-hover:scale-[1.02]"
                />
              )}

              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Xem toàn màn hình"
                className="absolute right-3 top-3 rounded-full bg-slate-900/70 p-2 text-white hover:bg-slate-900 transition shadow"
                title="Xem toàn màn hình"
              >
                <Maximize2 className="h-4 w-4" />
              </button>

              {allMedia.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveMediaIdx((i) => (i - 1 + allMedia.length) % allMedia.length)}
                    aria-label="Media trước"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-slate-800 shadow hover:bg-white transition"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMediaIdx((i) => (i + 1) % allMedia.length)}
                    aria-label="Media tiếp theo"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-slate-800 shadow hover:bg-white transition"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>

            {allMedia.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {allMedia.map((m, idx) => {
                  const isVid = m.media_type === "video";
                  const thumbSrc = isVid ? m.poster_url || product.thumbnail_url || "/lamlable-cover.jpg" : m.image_url;
                  const active = idx === activeMediaIdx;
                  return (
                    <button
                      key={m.id || idx}
                      type="button"
                      onClick={() => setActiveMediaIdx(idx)}
                      className={`relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                        active ? "border-primary ring-2 ring-primary/20" : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <img src={thumbSrc} alt="" loading="lazy" className="h-full w-full object-cover" />
                      {isVid && (
                        <div className="absolute inset-0 bg-slate-900/45 flex flex-col items-center justify-center text-white">
                          <Play className="h-4 w-4 fill-white" />
                          <span className="text-[9px] font-semibold mt-0.5">
                            {m.media_role === "operation_video" ? "Vận hành" : "Video"}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
              <DialogContent className="max-w-5xl bg-slate-950 border-slate-800 p-2 sm:p-4 text-white">
                <DialogTitle className="sr-only">{product.name}</DialogTitle>
                <div className="relative flex items-center justify-center min-h-[55vh] max-h-[82vh]">
                  {currentMedia.media_type === "video" ? (
                    <video
                      src={currentMedia.image_url}
                      poster={currentMedia.poster_url || product.thumbnail_url || undefined}
                      controls
                      autoPlay
                      playsInline
                      className="max-h-[78vh] w-full rounded-lg object-contain"
                    />
                  ) : (
                    <img
                      src={currentMedia.image_url}
                      alt={product.name}
                      className="max-h-[78vh] w-auto max-w-full rounded-lg object-contain"
                    />
                  )}
                  {allMedia.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveMediaIdx((i) => (i - 1 + allMedia.length) % allMedia.length)}
                        className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/30"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveMediaIdx((i) => (i + 1) % allMedia.length)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/30"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </>
                  )}
                </div>
              </DialogContent>
            </Dialog>
          </div>

          {/* Info & Actions */}
          <div className="lg:col-span-6 space-y-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                {product.category_name && (
                  <Badge variant="secondary">{product.category_name}</Badge>
                )}
                {Boolean(product.is_featured) && <Badge>Nổi bật</Badge>}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-primary leading-tight">
                {product.name}
              </h1>
              {(() => {
                const salePrice = extractNumericPrice(product.price_display, product.base_price);
                const origPrice = Number(product.original_price || 0);
                const hasDiscount = origPrice > 0 && salePrice && origPrice > salePrice;
                const discountPct = hasDiscount ? Math.round(((origPrice - salePrice!) / origPrice) * 100) : 0;
                return (
                  <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
                    {hasDiscount && (
                      <span className="text-base text-slate-400 line-through">
                        {origPrice.toLocaleString("vi-VN")} đ
                      </span>
                    )}
                    <span className={`text-lg font-bold ${hasDiscount ? "text-emerald-700" : "text-accent"}`}>
                      {formatPriceDisplay(product.price_display, product.base_price)}
                    </span>
                    {hasDiscount && (
                      <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                        Ưu đãi -{discountPct}%
                      </Badge>
                    )}
                  </div>
                );
              })()}
              {product.short_description && (
                <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                  {product.short_description}
                </p>
              )}
            </div>

            {/* Desktop CTAs */}
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-slate-600">Số lượng đặt:</span>
                <input
                  type="number"
                  min={1}
                  value={buyQty}
                  onChange={(e) => setBuyQty(Math.max(1, Number(e.target.value) || 1))}
                  className="h-9 w-24 rounded-lg border border-slate-200 px-3 text-sm font-semibold"
                />
              </div>
              <div className="hidden md:flex gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-1 h-12 gap-2 border-primary text-primary font-semibold"
                  onClick={() => {
                    addProduct(product, buyQty);
                    toast.success(`Đã thêm ${buyQty} "${product.name}" vào giỏ hàng`);
                  }}
                >
                  <ShoppingCart className="h-4 w-4" /> Thêm vào giỏ
                </Button>
                <Button
                  type="button"
                  size="lg"
                  className="flex-1 h-12 gap-2 font-bold"
                  onClick={() => {
                    addProduct(product, buyQty);
                    navigate("/dat-hang");
                  }}
                >
                  <ShoppingBag className="h-4 w-4" /> Đặt hàng ngay
                </Button>
                <Link to={`/tu-van?product=${encodeURIComponent(product.id)}`}>
                  <Button variant="ghost" size="lg" className="h-12 px-3 text-slate-600" title="Yêu cầu tư vấn">
                    <MessageSquare className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>

            {/* Specifications */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
              <h2 className="text-base font-bold text-primary">Thông số kỹ thuật</h2>
              <div className="divide-y divide-slate-100 text-sm">
                {specs.map((s, idx) => (
                  <div key={idx} className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                    <span className="font-medium text-slate-500 shrink-0">{s.label}</span>
                    <span className="text-slate-900 sm:text-right">{s.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Detailed Description */}
        {product.description && (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-primary mb-3">Mô tả chi tiết sản phẩm</h2>
            <p className="whitespace-pre-line text-sm sm:text-base text-slate-700 leading-relaxed">
              {product.description}
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs sm:text-sm text-emerald-700 bg-emerald-50 rounded-xl p-3">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Hỗ trợ kiểm tra file thiết kế miễn phí &amp; tư vấn chọn chất liệu phù hợp trước khi in.
            </div>
          </div>
        )}

        {/* Product Reviews & Ratings */}
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-lg font-bold text-primary">Đánh giá sản phẩm</h2>
              <p className="text-xs text-slate-500">
                {data.rating_summary?.count
                  ? `${data.rating_summary.average}/5 sao (${data.rating_summary.count} đánh giá)`
                  : "Chưa có đánh giá nào — hãy là người đầu tiên đánh giá"}
              </p>
            </div>
            {Boolean(data.rating_summary?.count) && (
              <div className="flex items-center gap-1 text-amber-500 font-bold text-sm">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {data.rating_summary?.average}
              </div>
            )}
          </div>

          <form onSubmit={submitReview} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <p className="text-sm font-semibold text-slate-800">Gửi đánh giá của bạn</p>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRevRating(star)}
                  className="p-0.5"
                  aria-label={`Chọn ${star} sao`}
                >
                  <Star
                    className={`h-6 w-6 ${
                      star <= revRating ? "fill-amber-400 text-amber-400" : "text-slate-300"
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                required
                placeholder="Họ tên của bạn *"
                value={revName}
                onChange={(e) => setRevName(e.target.value)}
                className="bg-white h-10"
              />
              <Input
                type="tel"
                placeholder="Số điện thoại (không hiển thị công khai)"
                value={revPhone}
                onChange={(e) => setRevPhone(e.target.value)}
                className="bg-white h-10"
              />
            </div>
            <Textarea
              required
              rows={2}
              placeholder="Nhận xét về chất lượng in, độ bám keo, màu sắc..."
              value={revComment}
              onChange={(e) => setRevComment(e.target.value)}
              className="bg-white"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                  <UploadCloud className="h-3.5 w-3.5 text-primary" />
                  {uploadingRevImg ? "Đang tải ảnh..." : "Thêm ảnh thực tế (tối đa 3 ảnh)"}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingRevImg || revImages.length >= 3}
                    onChange={async (e) => {
                      const files = Array.from(e.target.files || []).slice(0, 3 - revImages.length);
                      if (files.length === 0) return;
                      setUploadingRevImg(true);
                      try {
                        const uploaded = await uploadPublicFiles(files);
                        setRevImages((prev) => [...prev, ...uploaded.map((u) => u.url)].slice(0, 3));
                      } catch (err: any) {
                        toast.error(err.message || "Không tải được ảnh");
                      } finally {
                        setUploadingRevImg(false);
                        e.target.value = "";
                      }
                    }}
                    className="hidden"
                  />
                </label>
                {revImages.map((u, i) => (
                  <div key={i} className="relative h-10 w-10 rounded border border-slate-200 overflow-hidden">
                    <img src={u} alt="" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setRevImages((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute inset-0 bg-black/40 text-white text-[10px] opacity-0 hover:opacity-100 flex items-center justify-center"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <Button type="submit" size="sm" disabled={submittingRev || uploadingRevImg}>
                {submittingRev ? "Đang gửi..." : "Gửi đánh giá"}
              </Button>
            </div>
          </form>

          {(data.reviews || []).length > 0 && (
            <div className="space-y-3 divide-y divide-slate-100">
              {(data.reviews || []).map((r) => (
                <div key={r.id} className="pt-3 first:pt-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{r.customer_name}</span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(r.created_at).toLocaleDateString("vi-VN")}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          s <= r.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-sm text-slate-700">{r.comment}</p>
                  {(() => {
                    try {
                      const imgs = r.image_urls_json ? JSON.parse(r.image_urls_json) : [];
                      if (!Array.isArray(imgs) || imgs.length === 0) return null;
                      return (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {imgs.map((u: string, i: number) => (
                            <a key={i} href={u} target="_blank" rel="noreferrer">
                              <img src={u} alt="Ảnh đánh giá" className="h-16 w-16 rounded-lg object-cover border border-slate-200 hover:opacity-90" />
                            </a>
                          ))}
                        </div>
                      );
                    } catch {
                      return null;
                    }
                  })()}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Related Products */}
        {related.length > 0 && (
          <div className="mt-10">
            <h2 className="text-xl font-bold text-primary mb-4">Sản phẩm liên quan</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {related.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Sticky Bottom Action Bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur px-3 py-2.5 safe-bottom-bar md:hidden">
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1 h-11 gap-1.5 border-primary text-primary font-semibold"
            onClick={() => {
              addProduct(product, buyQty);
              toast.success(`Đã thêm ${buyQty} "${product.name}" vào giỏ hàng`);
            }}
          >
            <ShoppingCart className="h-4 w-4" /> Thêm giỏ
          </Button>
          <Button
            type="button"
            className="flex-1 h-11 gap-1.5 font-bold"
            onClick={() => {
              addProduct(product, buyQty);
              navigate("/dat-hang");
            }}
          >
            <ShoppingBag className="h-4 w-4" /> Đặt hàng
          </Button>
        </div>
      </div>
    </PublicLayout>
  );
}
