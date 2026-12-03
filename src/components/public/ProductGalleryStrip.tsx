import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { prefersReducedMotion } from "@/lib/media-coordinator";

export interface GalleryMediaItem {
  id: string;
  title: string;
  caption?: string;
  media_type: "image" | "video";
  media_url: string;
  poster_url?: string;
  link_url?: string;
  is_active?: boolean;
}

export function ProductGalleryStrip({ items }: { items: GalleryMediaItem[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const dragState = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  const activeItems = (items || []).filter((it) => it.is_active !== false && Boolean(it.media_url));

  useEffect(() => {
    const el = trackRef.current;
    if (!el || activeItems.length <= 2 || paused || prefersReducedMotion()) return;
    let rafId = 0;
    const step = () => {
      if (!dragState.current.active && el.scrollWidth > el.clientWidth) {
        el.scrollLeft += 0.45;
        if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) {
          el.scrollLeft = 0;
        }
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [activeItems.length, paused]);

  if (activeItems.length === 0) return null;

  const scrollByAmount = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    setPaused(true);
    el.scrollBy({ left: dir * Math.min(360, el.clientWidth * 0.75), behavior: "smooth" });
  };

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-10 overflow-hidden">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg sm:text-2xl font-bold text-primary">Thư viện Hình ảnh &amp; Video Thực tế</h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Hình ảnh thành phẩm &amp; video vận hành thực tế tại xưởng Lamlable
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollByAmount(-1)}
            aria-label="Cuộn sang trái"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shadow-sm"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount(1)}
            aria-label="Cuộn sang phải"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shadow-sm"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => {
          dragState.current.active = false;
          setPaused(false);
        }}
        onTouchStart={() => setPaused(true)}
        onMouseDown={(e) => {
          const el = trackRef.current;
          if (!el) return;
          dragState.current = { active: true, startX: e.pageX - el.offsetLeft, scrollLeft: el.scrollLeft, moved: false };
        }}
        onMouseMove={(e) => {
          if (!dragState.current.active || !trackRef.current) return;
          const x = e.pageX - trackRef.current.offsetLeft;
          const walk = (x - dragState.current.startX) * 1.2;
          if (Math.abs(walk) > 6) dragState.current.moved = true;
          trackRef.current.scrollLeft = dragState.current.scrollLeft - walk;
        }}
        onMouseUp={() => {
          dragState.current.active = false;
        }}
        onClickCapture={(e) => {
          if (dragState.current.moved) {
            e.preventDefault();
            e.stopPropagation();
            dragState.current.moved = false;
          }
        }}
        className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 select-none cursor-grab active:cursor-grabbing scrollbar-none"
        style={{ scrollbarWidth: "none" }}
      >
        {activeItems.map((item, idx) => {
          const isVid = item.media_type === "video";
          const cardBody = (
            <div className="group relative w-[240px] sm:w-[290px] lg:w-[320px] aspect-[16/10] shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-sm">
              {isVid && idx < 3 ? (
                <video
                  src={item.media_url}
                  poster={item.poster_url || undefined}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              ) : (
                <img
                  src={isVid ? item.poster_url || "/lamlable-cover.jpg" : item.media_url}
                  alt={item.title || "Thư viện Lamlable"}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/15 to-transparent" />

              {isVid && (
                <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                  <Play className="h-2.5 w-2.5 fill-white" /> Video
                </span>
              )}

              {(item.title || item.caption) && (
                <div className="absolute inset-x-0 bottom-0 p-3 text-white">
                  {item.caption && (
                    <p className="text-[10px] font-medium uppercase tracking-wider text-accent line-clamp-1">
                      {item.caption}
                    </p>
                  )}
                  {item.title && <p className="text-xs sm:text-sm font-bold line-clamp-1">{item.title}</p>}
                </div>
              )}
            </div>
          );

          return item.link_url ? (
            <Link key={item.id} to={item.link_url} className="shrink-0">
              {cardBody}
            </Link>
          ) : (
            <div key={item.id} className="shrink-0">
              {cardBody}
            </div>
          );
        })}
      </div>
    </section>
  );
}
