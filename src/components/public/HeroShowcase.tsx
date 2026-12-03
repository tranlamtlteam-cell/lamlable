import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Sparkles, UploadCloud, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Banner } from "./SiteContext";
import { prefersReducedMotion } from "@/lib/media-coordinator";

interface HeroShowcaseProps {
  banners: Banner[];
  settings: Record<string, string>;
}

export function HeroShowcase({ banners, settings }: HeroShowcaseProps) {
  const slides: Banner[] =
    banners.length > 0
      ? banners
      : [
          {
            id: "default-hero",
            title: settings.hero_title || "Giải pháp In Tem Mác & Nhãn Dán Chuyên Nghiệp",
            subtitle:
              settings.hero_subtitle ||
              "Thiết kế theo yêu cầu — In sắc nét trên mọi chất liệu — Giao hàng nhanh toàn quốc.",
            image_url: settings.cover_url || "/lamlable-cover.jpg",
            cta_label: "Đặt in ngay",
            cta_link: "/dat-hang",
          },
        ];

  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);

  const safeIdx = activeIdx % slides.length;
  const current = slides[safeIdx];

  useEffect(() => {
    if (slides.length <= 1 || paused || prefersReducedMotion()) return;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % slides.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [slides.length, paused]);

  return (
    <section
      className="relative overflow-hidden bg-primary text-white"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="mx-auto grid max-w-[1440px] gap-4 px-4 py-5 sm:px-6 md:grid-cols-12 md:items-center md:py-12">
        <div className="md:col-span-7 space-y-2.5 sm:space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] sm:text-xs font-medium text-accent">
            <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            {settings.brand_tagline || "In tem mác chuyên nghiệp"}
          </span>
          <h1 className="text-xl sm:text-4xl lg:text-5xl font-extrabold leading-snug sm:leading-tight tracking-tight transition-opacity duration-500">
            {current.title || settings.hero_title || "Giải pháp In Tem Mác & Nhãn Dán Chuyên Nghiệp"}
          </h1>
          <p className="text-xs sm:text-base text-slate-200 leading-relaxed max-w-2xl line-clamp-3 sm:line-clamp-none">
            {current.subtitle || settings.hero_subtitle}
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1 sm:flex sm:flex-row sm:gap-3">
            <Link to={current.cta_link || "/dat-hang"} className="sm:w-auto">
              <Button
                size="sm"
                className="w-full sm:w-auto h-10 sm:h-11 sm:px-6 bg-accent text-primary text-xs sm:text-sm font-bold hover:bg-accent/90 gap-1.5"
              >
                <UploadCloud className="h-4 w-4 shrink-0" />
                <span className="truncate">{current.cta_label || "Đặt in ngay"}</span>
              </Button>
            </Link>
            <Link to="/tu-van" className="sm:w-auto">
              <Button
                size="sm"
                variant="outline"
                className="w-full sm:w-auto h-10 sm:h-11 sm:px-6 border-white/30 bg-white/10 text-white text-xs sm:text-sm hover:bg-white/20"
              >
                Tư vấn miễn phí
              </Button>
            </Link>
          </div>
        </div>

        <div className="md:col-span-5">
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl sm:rounded-2xl border border-white/15 bg-slate-900/40 shadow-xl">
            {slides.map((slide, idx) => {
              const isActive = idx === safeIdx;
              const isVideo = Boolean(slide.video_url);
              return (
                <div
                  key={slide.id}
                  className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                    isActive ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
                  }`}
                >
                  {isVideo && isActive ? (
                    <video
                      src={slide.video_url!}
                      poster={slide.image_url || settings.cover_url || "/lamlable-cover.jpg"}
                      autoPlay
                      muted={muted}
                      loop
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <img
                      src={slide.image_url || settings.cover_url || "/lamlable-cover.jpg"}
                      alt={slide.title || settings.brand_name || "Lamlable"}
                      loading={idx === 0 ? "eager" : "lazy"}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
              );
            })}

            {current.video_url && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
                className="absolute right-2.5 top-2.5 z-20 rounded-full bg-slate-900/70 p-1.5 text-white hover:bg-slate-900 transition"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            )}

            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveIdx((prev) => (prev - 1 + slides.length) % slides.length)}
                  aria-label="Slide trước"
                  className="absolute left-2 top-1/2 -translate-y-1/2 z-20 rounded-full bg-slate-900/60 p-1.5 text-white hover:bg-slate-900 transition"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveIdx((prev) => (prev + 1) % slides.length)}
                  aria-label="Slide tiếp theo"
                  className="absolute right-2 top-1/2 -translate-y-1/2 z-20 rounded-full bg-slate-900/60 p-1.5 text-white hover:bg-slate-900 transition"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      aria-label={`Chọn slide ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === safeIdx ? "w-5 bg-accent" : "w-1.5 bg-white/60 hover:bg-white"
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
