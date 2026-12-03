import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Layers,
  MessageSquarePlus,
  Phone,
  Printer,
  ShieldCheck,
  Sparkles,
  Star,
  UploadCloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PublicLayout } from "@/components/public/PublicLayout";
import { HeroShowcase } from "@/components/public/HeroShowcase";
import { ProductCard } from "@/components/public/ProductCard";
import { GalleryMediaItem, ProductGalleryStrip } from "@/components/public/ProductGalleryStrip";
import { useSiteData } from "@/components/public/SiteContext";
import { useSeo } from "@/hooks/use-seo";
import { apiRequest, uploadPublicFiles } from "@/lib/lamlable-api";
import { toast } from "sonner";

function parseJsonArray<T>(raw: string | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export default function HomePage() {
  const { settings, banners, categories, featured_products, new_products, gallery_products, loading } = useSiteData();
  const [reviews, setReviews] = useState<any[]>([]);
  const [ratingSummary, setRatingSummary] = useState<{ average: number; count: number }>({ average: 5, count: 0 });
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [revName, setRevName] = useState("");
  const [revProductSlug, setRevProductSlug] = useState("");
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState("");
  const [revImages, setRevImages] = useState<string[]>([]);
  const [uploadingRevImg, setUploadingRevImg] = useState(false);
  const [submittingRev, setSubmittingRev] = useState(false);

  const loadReviews = () => {
    apiRequest<{ reviews: any[]; rating_summary: { average: number; count: number } }>("/api/v1/public/reviews")
      .then((res) => {
        setReviews(res.reviews || []);
        if (res.rating_summary) setRatingSummary(res.rating_summary);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadReviews();
  }, []);

  const allReviewProducts = [...featured_products, ...new_products, ...gallery_products].filter(
    (p, idx, arr) => arr.findIndex((x) => x.id === p.id) === idx,
  );
  const visibleFeatured = featured_products.slice(0, 8);
  const featuredIdSet = new Set(visibleFeatured.map((p) => p.id));
  const distinctNewProducts = new_products.filter((p) => !featuredIdSet.has(p.id)).slice(0, 8);
  const customGalleryItems = parseJsonArray<GalleryMediaItem>(settings.gallery_items_json, []).filter(
    (g) => g.is_active !== false && Boolean(g.media_url),
  );

  const submitHomeReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSlug = revProductSlug || allReviewProducts[0]?.slug || allReviewProducts[0]?.id;
    if (!targetSlug) {
      toast.error("Hiện chưa có sản phẩm để gắn đánh giá");
      return;
    }
    if (revComment.trim().length < 3) {
      toast.error("Vui lòng nhập nội dung đánh giá (tối thiểu 3 ký tự)");
      return;
    }
    setSubmittingRev(true);
    try {
      await apiRequest(`/api/v1/public/products/${targetSlug}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          customer_name: revName.trim() || "Khách hàng",
          rating: revRating,
          comment: revComment.trim(),
          image_urls: revImages,
        }),
      });
      toast.success("Cảm ơn bạn đã gửi đánh giá cho Lamlable!");
      setRevName("");
      setRevComment("");
      setRevImages([]);
      setRevRating(5);
      setShowReviewForm(false);
      loadReviews();
    } catch (err: any) {
      toast.error(err.message || "Không thể gửi đánh giá");
    } finally {
      setSubmittingRev(false);
    }
  };

  useSeo({
    title: `${settings.brand_name || "Lamlable"} — ${settings.brand_tagline || "In Tem Mác, Tem Nhãn Decal Chuyên Nghiệp"}`,
    description:
      settings.hero_subtitle ||
      "Lamlable chuyên thiết kế và in tem nhãn sản phẩm, tem decal nhựa PVC chống nước, tem bảo hành, tem chống giả, tem QR Code, nhãn mác quần áo toàn quốc.",
    keywords:
      "Lamlable, in tem mác, in tem nhãn, in decal, tem bảo hành, tem chống giả, tem QR code, tem mã vạch, nhãn mác quần áo, thẻ treo sản phẩm",
    canonicalPath: "/",
  });

  const capabilities = parseJsonArray<{ title: string; desc: string }>(settings.capabilities_json, [
    { title: "In sắc nét chuẩn màu", desc: "Công nghệ Offset, Flexo & Digital độ phân giải cao." },
    { title: "Đa dạng chất liệu", desc: "Decal giấy, PVC chống nước, xi bạc, tem vỡ, kraft." },
    { title: "Gia công hoàn thiện", desc: "Cán màng, ép kim, phủ UV, bế demi mọi hình dáng." },
    { title: "Hỗ trợ thiết kế", desc: "Kiểm tra file miễn phí, tư vấn chất liệu tối ưu." },
  ]);

  const services = parseJsonArray<{ title: string; desc: string }>(settings.services_json, []);
  const processSteps = parseJsonArray<{ step: string; title: string; desc: string }>(
    settings.process_steps_json,
    [],
  );

  const hotline = settings.hotline || "0901 234 567";

  return (
    <PublicLayout>
      {/* 1. Hero Banner (Multi-slide Image + Video, Fade) */}
      <HeroShowcase banners={banners} settings={settings} />

      {/* 2. Khám phá sản phẩm theo danh mục */}
      <section className="bg-white border-b border-slate-200 py-5 sm:py-10">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
          <div className="mb-5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-primary">Khám phá theo danh mục</h2>
              <p className="text-xs sm:text-sm text-slate-600">Chọn nhanh dòng tem phù hợp ngành hàng của bạn</p>
            </div>
            <Link to="/san-pham" className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0">
              Xem tất cả <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/san-pham?category=${encodeURIComponent(cat.slug)}`}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-primary/40 hover:bg-white hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  {cat.image_url ? (
                    <img
                      src={cat.image_url}
                      alt={cat.name}
                      loading="lazy"
                      className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <Layers className="h-5 w-5 text-accent shrink-0" />
                  )}
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
                    {cat.product_count ?? 0}
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="text-sm font-bold text-slate-900 line-clamp-2 group-hover:text-primary">{cat.name}</h3>
                  {cat.description && (
                    <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-2">{cat.description}</p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Sản phẩm tiêu biểu (Admin chọn & sắp xếp, chống trùng lặp) */}
      <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-5 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-primary">Sản phẩm tiêu biểu</h2>
            <p className="text-xs sm:text-sm text-slate-600">Các dòng tem nhãn được đặt in nhiều nhất</p>
          </div>
          <Link to="/san-pham?featured=1" className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0">
            Tất cả <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-64 animate-pulse rounded-xl bg-slate-200" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {visibleFeatured.map((p, idx) => (
              <ProductCard key={p.id} product={p} index={idx} />
            ))}
          </div>
        )}
      </section>

      {/* 4. Sản phẩm mới cập nhật (tự động trong 30 ngày, loại trừ sản phẩm đã ở Tiêu biểu) */}
      {distinctNewProducts.length > 0 && (
        <section className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-6 sm:pb-12">
          <div className="mb-5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-primary">Sản phẩm mới cập nhật</h2>
              <p className="text-xs sm:text-sm text-slate-600">Mẫu mã và chất liệu mới ra mắt trong 30 ngày</p>
            </div>
            <Link to="/san-pham?sort=newest" className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0">
              Xem thêm <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {distinctNewProducts.map((p, idx) => (
              <ProductCard key={p.id} product={p} index={idx} />
            ))}
          </div>
        </section>
      )}

      {/* 5. Thư viện hình ảnh & video sản phẩm (chỉ lấy từ mục Admin cấu hình riêng) */}
      {customGalleryItems.length > 0 && <ProductGalleryStrip items={customGalleryItems} />}

      {/* 6. Giới thiệu năng lực sản xuất */}
      <section className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 sm:py-10">
        <div className="mb-4 max-w-2xl">
          <h2 className="text-lg sm:text-2xl font-bold text-primary">
            {settings.about_title || "Năng lực sản xuất & Công nghệ in hiện đại"}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 line-clamp-2 sm:line-clamp-none">
            {settings.about_description}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {capabilities.map((cap, i) => (
            <div key={i} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm">
              <div className="mb-2 inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                {i % 2 === 0 ? <Printer className="h-4 w-4 sm:h-5 sm:w-5" /> : <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5" />}
              </div>
              <h3 className="text-xs sm:text-base font-bold text-slate-900">{cap.title}</h3>
              <p className="mt-1 text-[11px] sm:text-sm text-slate-600 leading-relaxed">{cap.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Dịch vụ in ấn & Quy trình đặt hàng */}
      <section className="bg-white border-t border-slate-200 py-8 sm:py-12">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 grid gap-10 lg:grid-cols-2">
          {services.length > 0 && (
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-primary mb-4">Dịch vụ in ấn theo yêu cầu</h2>
              <div className="space-y-3">
                {services.map((srv, idx) => (
                  <div key={idx} className="flex gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <CheckCircle2 className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">{srv.title}</h3>
                      <p className="mt-0.5 text-xs sm:text-sm text-slate-600">{srv.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {processSteps.length > 0 && (
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-primary mb-4">Quy trình đặt in đơn giản</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {processSteps.map((st, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <span className="inline-block rounded-md bg-primary px-2.5 py-0.5 text-xs font-bold text-accent">
                      Bước {st.step}
                    </span>
                    <h3 className="mt-2 text-sm sm:text-base font-bold text-slate-900">{st.title}</h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600">{st.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6.5. Khách hàng đánh giá */}
      <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-primary">Đánh giá từ khách hàng</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 flex items-center gap-2">
              {ratingSummary.count > 0 ? (
                <>
                  <span className="inline-flex items-center gap-1 font-bold text-amber-500">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> {ratingSummary.average}/5
                  </span>
                  <span>· {ratingSummary.count} đánh giá thực tế từ khách hàng đã đặt in</span>
                </>
              ) : (
                "Chia sẻ trải nghiệm của bạn khi sử dụng dịch vụ in tem mác tại Lamlable."
              )}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 self-start sm:self-auto"
            onClick={() => setShowReviewForm((v) => !v)}
          >
            <MessageSquarePlus className="h-4 w-4" />
            {showReviewForm ? "Đóng form đánh giá" : "Viết đánh giá"}
          </Button>
        </div>

        {showReviewForm && (
          <form onSubmit={submitHomeReview} className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="text-xs font-medium text-slate-600">Tên của bạn</label>
                <Input
                  value={revName}
                  onChange={(e) => setRevName(e.target.value)}
                  placeholder="VD: Anh Minh / Shop Hoa..."
                  className="mt-1 h-9 text-sm"
                />
              </div>
              {allReviewProducts.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-slate-600">Sản phẩm đã in</label>
                  <select
                    value={revProductSlug || allReviewProducts[0]?.slug || ""}
                    onChange={(e) => setRevProductSlug(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                  >
                    {allReviewProducts.map((p) => (
                      <option key={p.id} value={p.slug || p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="text-xs font-medium text-slate-600">Đánh giá sao</label>
                <div className="mt-1.5 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRevRating(n)}
                      className="p-0.5"
                      aria-label={`${n} sao`}
                    >
                      <Star
                        className={`h-6 w-6 ${
                          n <= revRating ? "fill-amber-400 text-amber-400" : "text-slate-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <Textarea
                rows={2}
                value={revComment}
                onChange={(e) => setRevComment(e.target.value)}
                placeholder="Chia sẻ cảm nhận về chất lượng tem, màu sắc, tốc độ giao hàng..."
                className="text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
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
        )}

        {reviews.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reviews.map((rv) => (
              <div key={rv.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">{rv.customer_name}</span>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= Number(rv.rating || 5) ? "fill-amber-400 text-amber-400" : "text-slate-200"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">“{rv.comment}”</p>
                  {(() => {
                    try {
                      const imgs = rv.image_urls_json ? JSON.parse(rv.image_urls_json) : [];
                      if (!Array.isArray(imgs) || imgs.length === 0) return null;
                      return (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {imgs.map((u: string, i: number) => (
                            <a key={i} href={u} target="_blank" rel="noreferrer">
                              <img src={u} alt="Ảnh đánh giá" className="h-14 w-14 rounded-lg object-cover border border-slate-200 hover:opacity-90" />
                            </a>
                          ))}
                        </div>
                      );
                    } catch {
                      return null;
                    }
                  })()}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100 pt-2">
                  {rv.product_name ? (
                    <Link
                      to={`/san-pham/${rv.product_slug || rv.product_id}`}
                      className="text-primary hover:underline font-medium truncate max-w-[70%]"
                    >
                      {rv.product_name}
                    </Link>
                  ) : (
                    <span>Khách hàng Lamlable</span>
                  )}
                  <span>{new Date(rv.created_at).toLocaleDateString("vi-VN")}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Chưa có đánh giá nào được hiển thị. Hãy là người đầu tiên chia sẻ trải nghiệm in tem tại Lamlable!
          </div>
        )}
      </section>

      {/* 7. Quick Contact CTA */}
      <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-12">
        <div className="rounded-2xl bg-primary p-6 sm:p-8 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-xl sm:text-2xl font-bold">Cần báo giá nhanh hoặc kiểm tra file thiết kế?</h2>
            <p className="text-sm text-slate-200">
              Gửi file AI, PDF, PSD, PNG hoặc mô tả kích thước &amp; số lượng — đội ngũ kỹ thuật sẽ tư vấn chất liệu tối ưu nhất.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row w-full md:w-auto gap-3">
            <a href={`tel:${hotline.replace(/\s+/g, "")}`} className="w-full sm:w-auto">
              <Button variant="outline" size="lg" className="w-full h-12 border-white/30 bg-white/10 text-white hover:bg-white/20 gap-2">
                <Phone className="h-4 w-4 text-accent" /> {hotline}
              </Button>
            </a>
            <Link to="/dat-hang" className="w-full sm:w-auto">
              <Button size="lg" className="w-full h-12 bg-accent text-primary font-bold hover:bg-accent/90">
                Gửi yêu cầu đặt in
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
