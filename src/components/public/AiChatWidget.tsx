import { useEffect, useRef, useState } from "react";
import { ExternalLink, ImagePlus, Send, UserCheck, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, uploadPublicFiles } from "@/lib/lamlable-api";
import { useSiteData } from "./SiteContext";
import { toast } from "sonner";

interface ProductCard {
  id?: string;
  name: string;
  slug: string;
  base_price?: number;
  unit?: string;
  thumbnail_url?: string;
  url?: string;
}

interface ChatMessage {
  id: string;
  sender_type: "user" | "ai" | "staff" | "system";
  sender_name?: string;
  content: string;
  metadata?: { products?: ProductCard[]; route_tier?: string; model?: string } | null;
  created_at?: string;
}

function renderInlineMarkdown(text: string) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function AiChatWidget({ bottomOffsetClass = "bottom-4" }: { bottomOffsetClass?: string }) {
  const { settings } = useSiteData();
  const [open, setOpen] = useState(false);
  const [showGreetingBubble, setShowGreetingBubble] = useState(() => !sessionStorage.getItem("lamlable_bot_greeted"));
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [mode, setMode] = useState<"ai" | "human">("ai");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [showHandoffForm, setShowHandoffForm] = useState(false);
  const [handoffName, setHandoffName] = useState("");
  const [handoffPhone, setHandoffPhone] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showGreetingBubble) return;
    const t = setTimeout(() => {
      setShowGreetingBubble(false);
      sessionStorage.setItem("lamlable_bot_greeted", "1");
    }, 5500);
    return () => clearTimeout(t);
  }, [showGreetingBubble]);

  const ensureSession = async () => {
    if (sessionId) return sessionId;
    const saved = sessionStorage.getItem("lamlable_chat_session");
    if (saved) {
      try {
        const res = await apiRequest<{ session: { id: string; mode: "ai" | "human" }; messages: ChatMessage[] }>(
          `/api/v1/public/ai/sessions/${saved}`,
        );
        setSessionId(res.session.id);
        setMode(res.session.mode);
        setMessages(res.messages);
        return res.session.id;
      } catch {
        sessionStorage.removeItem("lamlable_chat_session");
      }
    }
    const created = await apiRequest<{
      session_id?: string;
      mode?: "ai" | "human";
      session?: { id: string; mode: "ai" | "human" };
      messages: ChatMessage[];
    }>("/api/v1/public/ai/sessions", { method: "POST", body: JSON.stringify({}) });
    const newId = created.session_id || created.session?.id || "";
    const newMode = created.mode || created.session?.mode || "ai";
    sessionStorage.setItem("lamlable_chat_session", newId);
    setSessionId(newId);
    setMode(newMode);
    setMessages(created.messages || []);
    return newId;
  };

  useEffect(() => {
    if (open && !sessionId) {
      ensureSession().catch(() => { });
    }
  }, [open]);

  // Real-time 2s polling when chat is open so staff replies appear immediately
  useEffect(() => {
    if (!open || !sessionId) return;
    const timer = setInterval(async () => {
      try {
        const res = await apiRequest<{ session: { mode: "ai" | "human" }; messages: ChatMessage[] }>(
          `/api/v1/public/ai/sessions/${sessionId}`,
        );
        setMessages((prev) => (res.messages.length !== prev.length ? res.messages : prev));
        setMode(res.session.mode);
      } catch {
        // ignore polling error
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [open, sessionId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  const sendText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;
    setSending(true);
    setInput("");
    const tempId = `temp-${Date.now()}`;
    const streamId = `stream-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, sender_type: "user", content: text }]);
    try {
      const sid = await ensureSession();
      const response = await fetch(`/api/v1/public/ai/sessions/${sid}/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text }),
      });

      if (!response.ok || !response.body) {
        const res = await apiRequest<{ mode: "ai" | "human"; reply: ChatMessage | null }>(
          `/api/v1/public/ai/sessions/${sid}/messages`,
          { method: "POST", body: JSON.stringify({ content: text }) },
        );
        setMode(res.mode);
        if (res.reply) setMessages((prev) => [...prev, res.reply!]);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedContent = "";
      let receivedDone = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const evt of events) {
          const lines = evt.split("\n");
          const eventName = lines.find((l) => l.startsWith("event:"))?.slice(6).trim();
          const dataLine = lines.find((l) => l.startsWith("data:"))?.slice(5).trim();
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventName === "chunk" && payload.delta) {
            streamedContent += payload.delta;
            setMessages((prev) => {
              const exists = prev.some((m) => m.id === streamId);
              if (exists) {
                return prev.map((m) => (m.id === streamId ? { ...m, content: streamedContent } : m));
              }
              return [
                ...prev,
                { id: streamId, sender_type: "ai", sender_name: "Trợ lý Lamlable", content: streamedContent },
              ];
            });
          } else if (eventName === "done") {
            receivedDone = true;
            if (payload.mode) setMode(payload.mode);
            if (payload.reply) {
              setMessages((prev) => {
                const filtered = prev.filter((m) => m.id !== streamId);
                return [...filtered, payload.reply];
              });
            }
          }
        }
      }

      if (!receivedDone && !streamedContent) {
        const sess = await apiRequest<{ session: { mode: "ai" | "human" }; messages: ChatMessage[] }>(
          `/api/v1/public/ai/sessions/${sid}`,
        );
        setMode(sess.session.mode);
        setMessages(sess.messages || []);
      }
    } catch (err: any) {
      toast.error(err.message || "Không gửi được tin nhắn");
    } finally {
      setSending(false);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendText(input);
  };

  const submitHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoffPhone.trim()) {
      toast.error("Vui lòng nhập số điện thoại để nhân viên liên hệ");
      return;
    }
    try {
      const sid = await ensureSession();
      const res = await apiRequest<{ system_message: string }>(
        `/api/v1/public/ai/sessions/${sid}/handoff`,
        {
          method: "POST",
          body: JSON.stringify({
            customer_name: handoffName.trim() || "Khách hàng",
            customer_phone: handoffPhone.trim(),
            reason: "Khách yêu cầu tư vấn trực tiếp từ Chatbot",
          }),
        },
      );
      setMode("human");
      setShowHandoffForm(false);
      setMessages((prev) => [
        ...prev,
        { id: `sys-${Date.now()}`, sender_type: "system", content: res.system_message },
      ]);
      toast.success("Đã chuyển tiếp tới nhân viên tư vấn");
    } catch (err: any) {
      toast.error(err.message || "Không thể chuyển tiếp");
    }
  };

  return (
    <>
      {!open && (
        <div className={`fixed right-3 sm:right-4 ${bottomOffsetClass} z-40 flex items-center gap-2`}>
          {showGreetingBubble && (
            <div className="hidden xs:flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-lg">
              <span>Cần tư vấn in tem?</span>
              <button
                type="button"
                onClick={() => {
                  setShowGreetingBubble(false);
                  sessionStorage.setItem("lamlable_bot_greeted", "1");
                }}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Ẩn lời chào"
              >
                ×
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setShowGreetingBubble(false);
              sessionStorage.setItem("lamlable_bot_greeted", "1");
              setOpen(true);
            }}
            aria-label="Mở trợ lý tư vấn Lamlable"
            className="group relative flex h-14 w-14 sm:h-[60px] sm:w-[60px] items-center justify-center rounded-full bg-primary p-0.5 shadow-xl ring-2 ring-accent/70 transition-transform hover:scale-105 active:scale-95"
          >
            <span className="absolute inset-0 animate-ping rounded-full bg-accent/30 pointer-events-none" />
            <img
              src="/lamlable-bot.jpg"
              alt="Trợ lý AI Lamlable"
              className="relative h-full w-full rounded-full object-cover"
            />
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-x-2 top-[4.25rem] bottom-2 z-50 flex max-h-[calc(100dvh-5rem)] w-auto max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:inset-auto sm:top-auto sm:bottom-4 sm:right-4 sm:h-[540px] sm:w-[380px]">
          <div className="flex items-center justify-between gap-2 bg-primary px-3.5 py-2.5 text-white rounded-t-2xl">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/lamlable-bot.jpg"
                alt="Robot AI Lamlable"
                className="h-9 w-9 rounded-full object-cover border border-accent/60 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {mode === "human" ? "Nhân viên tư vấn Lamlable" : "Trợ lý Lamlable"}
                </p>
                <p className="text-[11px] text-slate-300 truncate">
                  {mode === "human" ? "Đang kết nối nhân viên hỗ trợ" : "Tư vấn chất liệu, báo giá & đơn hàng"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 shrink-0"
              aria-label="Đóng chat"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3 text-sm">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.sender_type === "user"
                    ? "items-end"
                    : m.sender_type === "system"
                      ? "items-center"
                      : "items-start"
                  }`}
              >
                {m.sender_type === "system" ? (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-center text-xs text-amber-900">
                    <div>{renderInlineMarkdown(m.content)}</div>
                    {Array.isArray(m.metadata?.products) && m.metadata!.products!.length > 0 && (
                      <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2">
                        {m.metadata!.products!.map((prod) => (
                          <a
                            key={prod.slug}
                            href={prod.url || `/san-pham/${prod.slug}`}
                            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-2 hover:bg-slate-100 transition"
                          >
                            {prod.thumbnail_url && (
                              <img
                                src={prod.thumbnail_url}
                                alt={prod.name}
                                className="h-10 w-10 rounded-lg object-cover shrink-0 border border-slate-200"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-primary truncate">{prod.name}</p>
                              <p className="text-[11px] text-slate-600">
                                Từ {Number(prod.base_price || 0).toLocaleString("vi-VN")}đ/{prod.unit || "tem"}
                              </p>
                            </div>
                            <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 leading-relaxed ${m.sender_type === "user"
                        ? "bg-primary text-white rounded-br-sm"
                        : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-sm"
                      }`}
                  >
                    {m.sender_type === "staff" && (
                      <p className="mb-0.5 text-[11px] font-semibold text-primary">
                        {m.sender_name || "Nhân viên"}
                      </p>
                    )}
                    <div>{renderInlineMarkdown(m.content)}</div>
                    {Array.isArray(m.metadata?.products) && m.metadata!.products!.length > 0 && (
                      <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2">
                        {m.metadata!.products!.map((prod) => (
                          <a
                            key={prod.slug}
                            href={prod.url || `/san-pham/${prod.slug}`}
                            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-2 hover:bg-slate-100 transition"
                          >
                            {prod.thumbnail_url && (
                              <img
                                src={prod.thumbnail_url}
                                alt={prod.name}
                                className="h-10 w-10 rounded-lg object-cover shrink-0 border border-slate-200"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-primary truncate">{prod.name}</p>
                              <p className="text-[11px] text-slate-600">
                                Từ {Number(prod.base_price || 0).toLocaleString("vi-VN")}đ/{prod.unit || "tem"}
                              </p>
                            </div>
                            <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            {mode === "ai" && messages.length <= 2 && !sending && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  "Tôi muốn in tem nhãn",
                  "Tôi cần tư vấn chất liệu",
                  "Tôi muốn báo giá sản phẩm",
                  "Tôi muốn kiểm tra đơn hàng",
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendText(q)}
                    className="rounded-full border border-primary/20 bg-white px-3 py-1 text-xs font-medium text-primary hover:bg-primary/5 transition"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {sending && (
              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500 shadow-sm">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> Đang trả lời...
              </div>
            )}
          </div>

          {showHandoffForm && (
            <form onSubmit={submitHandoff} className="border-t border-slate-200 bg-amber-50/70 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-800">
                Để lại số điện thoại để nhân viên hỗ trợ trực tiếp:
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="Họ tên"
                  value={handoffName}
                  onChange={(e) => setHandoffName(e.target.value)}
                  className="h-9 bg-white text-sm"
                />
                <Input
                  placeholder="Số điện thoại *"
                  type="tel"
                  value={handoffPhone}
                  onChange={(e) => setHandoffPhone(e.target.value)}
                  className="h-9 bg-white text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setShowHandoffForm(false)}>
                  Hủy
                </Button>
                <Button type="submit" size="sm">
                  Xác nhận chuyển nhân viên
                </Button>
              </div>
            </form>
          )}

          {mode === "ai" && !showHandoffForm && (
            <div className="border-t border-slate-100 bg-white px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
              {settings.hotline ? (
                <a
                  href={`https://zalo.me/${String(settings.hotline).replace(/[^\d]/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 font-medium hover:underline truncate"
                >
                  Chat Zalo nhanh
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setShowHandoffForm(true)}
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline shrink-0"
              >
                <UserCheck className="h-3.5 w-3.5" /> Gặp nhân viên tư vấn
              </button>
            </div>
          )}

          <form onSubmit={sendMessage} className="flex items-center gap-1.5 border-t border-slate-200 bg-white p-2 rounded-b-2xl">
            <label
              className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              title="Đính kèm ảnh mẫu"
            >
              {uploadingImg ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              <input
                type="file"
                accept="image/*"
                disabled={uploadingImg || sending}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingImg(true);
                  try {
                    const uploaded = await uploadPublicFiles([file]);
                    if (uploaded[0]?.url) {
                      await sendText(`Khách gửi ảnh mẫu: ${uploaded[0].url}`);
                    }
                  } catch (err: any) {
                    toast.error(err.message || "Không tải được ảnh");
                  } finally {
                    setUploadingImg(false);
                    e.target.value = "";
                  }
                }}
                className="hidden"
              />
            </label>
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập câu hỏi về tem mác, chất liệu..."
              className="h-10 flex-1 min-w-0 text-base sm:text-sm"
            />
            <Button type="submit" size="icon" className="h-10 w-10 shrink-0" disabled={sending || uploadingImg}>
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </>
  );
}
