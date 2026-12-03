import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Play, ShoppingCart, Volume2, VolumeX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { extractNumericPrice, formatPriceDisplay, Product } from "@/lib/lamlable-api";
import {
  getProductImages,
  getProductVideos,
  prefersReducedMotion,
  videoCoordinator,
} from "@/lib/media-coordinator";
import { useCart } from "./CartContext";
import { toast } from "sonner";

export function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const { addProduct } = useCart();
  const cardRef = useRef<HTMLAnchorElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const images = getProductImages(product);
  const videos = getProductVideos(product);
  const primaryVideo = videos[0] || null;
  const hasMultipleImages = images.length > 1;
  const allowAutoSlide = (product.auto_slide_images ?? 1) === 1 && hasMultipleImages && index < 6;
  const allowAutoplayVideo = (product.autoplay_video ?? 1) === 1 && Boolean(primaryVideo);

  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [isActiveVideo, setIsActiveVideo] = useState(false);
  const [muted, setMuted] = useState(true);
  const [videoBlocked, setVideoBlocked] = useState(false);

  // Track viewport visibility for lazy auto-slide & single-active video
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.45;
        setInView(visible);
        if (allowAutoplayVideo && primaryVideo) {
          if (visible) videoCoordinator.requestPlay(product.id);
          else videoCoordinator.release(product.id);
        }
      },
      { threshold: [0, 0.45, 0.8] },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      videoCoordinator.release(product.id);
    };
  }, [product.id, allowAutoplayVideo, primaryVideo]);

  // Subscribe to single-active-video coordinator
  useEffect(() => {
    if (!allowAutoplayVideo) return;
    return videoCoordinator.subscribe((activeId) => {
      setIsActiveVideo(activeId === product.id);
    });
  }, [product.id, allowAutoplayVideo]);

  // Play/pause video safely when active state changes
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isActiveVideo && inView && !videoBlocked) {
      v.play().catch(() => setVideoBlocked(true));
    } else {
      v.pause();
    }
  }, [isActiveVideo, inView, videoBlocked]);

  // Effect 1: Staggered auto-cycling images when visible and not hovered
  useEffect(() => {
    if (!allowAutoSlide || !inView || hovered || isActiveVideo || prefersReducedMotion()) return;
    const delay = 3600 + (index % 4) * 550;
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % images.length);
    }, delay);
    return () => clearInterval(timer);
  }, [allowAutoSlide, inView, hovered, isActiveVideo, images.length, index]);

  const salePrice = extractNumericPrice(product.price_display, product.base_price);
  const origPrice = Number(product.original_price || 0);
  const hasDiscount = origPrice > 0 && salePrice && origPrice > salePrice;
  const discountPct = hasDiscount ? Math.round(((origPrice - salePrice!) / origPrice) * 100) : 0;

  // Effect 2: Hover swaps to 2nd image immediately if available
  const displayIdx = hovered && hasMultipleImages ? 1 : slideIdx % images.length;
  const showActiveVideo = Boolean(primaryVideo && isActiveVideo && inView && !videoBlocked && !hovered);

  return (
    <Link
      ref={cardRef}
      to={`/san-pham/${product.slug}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-300 hover:border-primary/40 hover:shadow-md"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        {images.map((img, idx) => (
          <img
            key={img.id || `${product.id}-img-${idx}`}
            src={img.image_url}
            alt={img.alt_text || product.name}
            loading="lazy"
            className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 group-hover:scale-105 ${
              !showActiveVideo && idx === displayIdx ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          />
        ))}

        {primaryVideo && isActiveVideo && inView && !videoBlocked && (
          <video
            ref={videoRef}
            src={primaryVideo.image_url}
            poster={primaryVideo.poster_url || images[0]?.image_url}
            muted={muted}
            loop
            playsInline
            preload="metadata"
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
              showActiveVideo ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          />
        )}

        <div className="absolute left-2 top-2 z-10 flex flex-wrap gap-1">
          {Boolean(product.is_featured) && (
            <Badge className="bg-primary text-white text-[10px] px-1.5 py-0.5">Nổi bật</Badge>
          )}
          {Boolean(product.is_new) && (
            <Badge className="bg-accent text-accent-foreground text-[10px] px-1.5 py-0.5">Mới</Badge>
          )}
          {primaryVideo && (
            <Badge className="bg-slate-900/80 text-white text-[10px] px-1.5 py-0.5 gap-0.5">
              <Play className="h-2.5 w-2.5 fill-white" /> Video
            </Badge>
          )}
        </div>

        {showActiveVideo && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMuted((m) => !m);
            }}
            aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            className="absolute right-2 bottom-2 z-10 rounded-full bg-slate-900/75 p-1.5 text-white hover:bg-slate-900 transition"
          >
            {muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
          </button>
        )}

        {hasMultipleImages && !showActiveVideo && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1">
            {images.slice(0, 5).map((_, idx) => (
              <span
                key={idx}
                className={`h-1 rounded-full transition-all ${
                  idx === displayIdx ? "w-3 bg-white shadow" : "w-1 bg-white/55"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-3 sm:p-4">
        <div>
          <div className="mb-1 flex items-center justify-between gap-1.5">
            {product.category_name && (
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 line-clamp-1">
                {product.category_name}
              </p>
            )}
            {product.product_code && (
              <span className="text-[10px] font-mono text-slate-400 shrink-0">{product.product_code}</span>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 line-clamp-2 group-hover:text-primary">
            {product.name}
          </h3>
          {product.material && (
            <p className="mt-1 text-xs text-slate-600 line-clamp-1">
              Chất liệu: {product.material}
            </p>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 gap-2">
          <div className="min-w-0">
            {hasDiscount && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-400 line-through">
                  {origPrice.toLocaleString("vi-VN")} đ
                </span>
                <span className="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-bold text-emerald-700">
                  -{discountPct}%
                </span>
              </div>
            )}
            <span className={`text-xs sm:text-sm font-semibold ${hasDiscount ? "text-emerald-700" : "text-primary"}`}>
              {formatPriceDisplay(product.price_display, product.base_price)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                addProduct(product, 1);
                toast.success(`Đã thêm "${product.name}" vào giỏ hàng`);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary hover:text-white transition"
              title="Thêm vào giỏ hàng"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Thêm giỏ</span>
            </button>
            <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500 group-hover:text-primary">
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
