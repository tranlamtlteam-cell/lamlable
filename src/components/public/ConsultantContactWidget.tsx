import { useState } from "react";
import { Headphones, MessageCircle, Phone, X } from "lucide-react";
import { useSiteData } from "./SiteContext";

function toZaloUrl(zaloUrl?: string | null, phone?: string | null): string | null {
  const raw = (zaloUrl || "").trim();
  if (raw) {
    if (/^https?:\/\//i.test(raw)) {
      const m = raw.match(/^https?:\/\/zalo\.me\/(.+)$/i);
      if (m) {
        const digits = m[1].replace(/[^\d]/g, "");
        return digits ? `https://zalo.me/${digits}` : raw;
      }
      return raw;
    }
    const digits = raw.replace(/[^\d]/g, "");
    if (digits) return `https://zalo.me/${digits}`;
  }
  const pDigits = (phone || "").replace(/[^\d]/g, "");
  return pDigits ? `https://zalo.me/${pDigits}` : null;
}

export function ConsultantContactWidget({ bottomOffsetClass = "bottom-16" }: { bottomOffsetClass?: string }) {
  const { consultants } = useSiteData();
  const [open, setOpen] = useState(false);

  if (!consultants || consultants.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Danh sách nhân viên tư vấn"
        title="Nhân viên tư vấn trực tiếp"
        className={`fixed right-3 sm:right-4 ${bottomOffsetClass} z-40 flex h-12 w-12 sm:h-[52px] sm:w-[52px] items-center justify-center rounded-full border-2 border-accent/60 bg-white text-primary shadow-xl transition-transform hover:scale-105 active:scale-95`}
      >
        <Headphones className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
      </button>

      {open && (
        <div className="fixed inset-x-3 bottom-32 sm:inset-x-auto sm:bottom-36 sm:right-4 z-50 sm:w-[330px] rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between bg-primary px-4 py-2.5 text-white">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-accent">Đội ngũ tư vấn</p>
              <p className="text-[11px] text-slate-200">Chọn kênh liên hệ trực tiếp bên dưới</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
              aria-label="Đóng danh sách tư vấn"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 p-2">
            {consultants.map((c) => {
              const telHref = c.phone ? `tel:${c.phone.replace(/[^\d+]/g, "")}` : null;
              const zaloHref = toZaloUrl(c.zalo_url, c.phone);
              return (
                <div key={c.id} className="p-2.5 space-y-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{c.name}</p>
                    {c.role_title && <p className="text-[11px] text-slate-500">{c.role_title}</p>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {telHref && (
                      <a
                        href={telHref}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <Phone className="h-3 w-3" /> {c.phone}
                      </a>
                    )}
                    {zaloHref && (
                      <a
                        href={zaloHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Zalo
                      </a>
                    )}
                    {c.messenger_url && (
                      <a
                        href={c.messenger_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <MessageCircle className="h-3 w-3" /> Messenger
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
