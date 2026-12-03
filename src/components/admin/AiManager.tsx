import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bot,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { apiRequest, LamlableUser } from "@/lib/lamlable-api";
import { toast } from "sonner";

export function AiManager({ currentUser }: { currentUser: LamlableUser }) {
  const [subTab, setSubTab] = useState<"handoff" | "ai_sessions" | "knowledge" | "analytics">("handoff");
  const [sources, setSources] = useState<any[]>([]);
  const [handoffs, setHandoffs] = useState<any[]>([]);
  const [allSessions, setAllSessions] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [aiSettings, setAiSettings] = useState<Record<string, string>>({});
  const [envKeys, setEnvKeys] = useState<Record<string, boolean>>({});
  const [kbTitle, setKbTitle] = useState("");
  const [kbType, setKbType] = useState("faq");
  const [kbContent, setKbContent] = useState("");
  const [reindexing, setReindexing] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessionMemory, setSessionMemory] = useState<any>(null);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [replyText, setReplyText] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const can = (perm: string) => currentUser.is_super_admin || currentUser.permissions.includes(perm);

  const loadHandoffs = async () => {
    try {
      const [hRes, sessRes] = await Promise.all([
        apiRequest<{ handoffs: any[] }>("/api/v1/admin/ai/handoffs", { auth: true }),
        apiRequest<{ sessions: any[] }>("/api/v1/admin/ai/sessions", { auth: true }),
      ]);
      setHandoffs(hRes.handoffs || []);
      setAllSessions(sessRes.sessions || []);
    } catch {
      // ignore background poll errors
    }
  };

  const loadAll = async () => {
    try {
      const [kRes, hRes, sessRes, sRes, aRes] = await Promise.all([
        apiRequest<{ sources: any[] }>("/api/v1/admin/ai/knowledge", { auth: true }),
        apiRequest<{ handoffs: any[] }>("/api/v1/admin/ai/handoffs", { auth: true }),
        apiRequest<{ sessions: any[] }>("/api/v1/admin/ai/sessions", { auth: true }),
        apiRequest<{ settings: Record<string, string>; env_keys_configured?: Record<string, boolean> }>(
          "/api/v1/admin/ai/settings",
          { auth: true },
        ),
        apiRequest<any>("/api/v1/admin/ai/analytics", { auth: true }),
      ]);
      setSources(kRes.sources || []);
      setHandoffs(hRes.handoffs || []);
      setAllSessions(sessRes.sessions || []);
      setAiSettings(sRes.settings || {});
      setEnvKeys(sRes.env_keys_configured || {});
      setAnalytics(aRes);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Real-time 2s polling for handoff queue & active chat session
  useEffect(() => {
    const timer = setInterval(async () => {
      loadHandoffs();
      if (activeSessionId) {
        try {
          const sess = await apiRequest<{ session: any; messages: any[] }>(
            `/api/v1/public/ai/sessions/${activeSessionId}`,
          );
          setSessionMemory(sess.session?.memory || null);
          setChatMessages((prev) => (sess.messages?.length !== prev.length ? sess.messages || [] : prev));
        } catch {
          // ignore
        }
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [activeSessionId]);

  useEffect(() => {
    chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
  }, [chatMessages]);

  const addKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbTitle.trim() || !kbContent.trim()) return;
    try {
      await apiRequest("/api/v1/admin/ai/knowledge", {
        method: "POST",
        auth: true,
        body: JSON.stringify({ title: kbTitle, source_type: kbType, content: kbContent }),
      });
      setKbTitle("");
      setKbContent("");
      toast.success("Đã bổ sung & index dữ liệu kiến thức AI");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      setKbTitle(file.name.replace(/\.[^.]+$/, ""));
      setKbType(file.name.endsWith(".csv") ? "excel" : "text");
      setKbContent(text.slice(0, 25000));
      toast.success(`Đã đọc nội dung từ ${file.name}. Kiểm tra lại rồi bấm Thêm kiến thức.`);
    } catch {
      toast.error("Không đọc được file văn bản này (hỗ trợ TXT, MD, CSV, JSON)");
    }
  };

  const reindexKnowledge = async () => {
    setReindexing(true);
    try {
      const res = await apiRequest<{ sources: number; chunks: number }>("/api/v1/admin/ai/knowledge/reindex", {
        method: "POST",
        auth: true,
      });
      toast.success(`Đã index lại ${res.sources} tài liệu (${res.chunks} chunks)`);
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setReindexing(false);
    }
  };

  const deleteKnowledge = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/ai/knowledge/${id}`, { method: "DELETE", auth: true });
      toast.success("Đã xóa nguồn kiến thức");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/v1/admin/ai/settings", {
        method: "PUT",
        auth: true,
        body: JSON.stringify(aiSettings),
      });
      toast.success("Đã lưu cấu hình AI");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openSessionChat = async (sessionId: string, handoff?: any) => {
    try {
      if (handoff?.status === "PENDING") {
        await apiRequest(`/api/v1/admin/ai/handoffs/${handoff.id}/claim`, { method: "POST", auth: true });
      }
      const sess = await apiRequest<{ session: any; messages: any[] }>(`/api/v1/public/ai/sessions/${sessionId}`);
      setActiveSessionId(sessionId);
      setSessionMemory(sess.session?.memory || null);
      setChatMessages(sess.messages || []);
      loadHandoffs();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const rateAiMessage = async (msgId: string, rating: 1 | -1) => {
    try {
      await apiRequest(`/api/v1/admin/ai/messages/${msgId}/rating`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ rating }),
      });
      setChatMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, rating } : m)));
      toast.success(rating === 1 ? "Đã đánh dấu câu trả lời tốt" : "Đã đánh dấu cần cải thiện");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const sendStaffReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSessionId || !replyText.trim()) return;
    const text = replyText.trim();
    setReplyText("");
    try {
      await apiRequest(`/api/v1/admin/ai/sessions/${activeSessionId}/reply`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({ content: text }),
      });
      const sess = await apiRequest<{ session: any; messages: any[] }>(
        `/api/v1/public/ai/sessions/${activeSessionId}`,
      );
      setChatMessages(sess.messages || []);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const unreadCount = handoffs.filter((h) => h.status === "PENDING" || h.last_sender === "user").length;
  const aiOnlySessions = allSessions.filter((s) => s.mode !== "human");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          variant={subTab === "handoff" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("handoff")}
          className="gap-1.5"
        >
          <UserCheck className="h-4 w-4" />
          Nhân viên tư vấn ({handoffs.length})
          {unreadCount > 0 && (
            <span className="ml-1 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {unreadCount}
            </span>
          )}
        </Button>
        <Button
          variant={subTab === "ai_sessions" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("ai_sessions")}
          className="gap-1.5"
        >
          <MessageSquare className="h-4 w-4" />
          Chat với AI ({aiOnlySessions.length})
        </Button>
        {can("ai.knowledge.manage") && (
          <Button variant={subTab === "knowledge" ? "default" : "outline"} size="sm" onClick={() => setSubTab("knowledge")} className="gap-1.5">
            <Bot className="h-4 w-4" /> Dữ liệu kiến thức AI ({sources.length})
          </Button>
        )}
        <Button variant={subTab === "analytics" ? "default" : "outline"} size="sm" onClick={() => setSubTab("analytics")} className="gap-1.5">
          <BarChart3 className="h-4 w-4" /> Thống kê & Chi phí
        </Button>
      </div>

      {/* TAB 1 & 2: Tách riêng Nhân viên tư vấn (Handoff) và Chat với AI */}
      {(subTab === "handoff" || subTab === "ai_sessions") && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 min-h-[560px] lg:h-[calc(100vh-220px)] overflow-y-auto">
            {subTab === "handoff" ? (
              <>
                <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Khách cần nhân viên tư vấn ({handoffs.length})
                  </p>
                </div>
                {handoffs.length === 0 ? (
                  <p className="text-xs text-slate-500 px-1 py-6 text-center">
                    Chưa có khách nào yêu cầu chuyển nhân viên tư vấn.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {handoffs.map((h) => {
                      const hasUnread = h.status === "PENDING" || h.last_sender === "user";
                      return (
                        <div
                          key={h.id}
                          onClick={() => openSessionChat(h.session_id, can("ai.manage") ? h : undefined)}
                          className={`cursor-pointer rounded-xl border p-3 transition ${
                            activeSessionId === h.session_id
                              ? "border-primary bg-primary/5"
                              : hasUnread
                                ? "border-red-300 bg-red-50/40 hover:bg-red-50"
                                : "border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-slate-900 truncate flex items-center gap-1.5">
                                {hasUnread && <span className="h-2 w-2 rounded-full bg-red-600 shrink-0" />}
                                {h.customer_name} {h.customer_phone ? `— ${h.customer_phone}` : ""}
                              </p>
                              <p className="text-xs text-slate-600 line-clamp-2 mt-1">{h.last_message || h.reason}</p>
                            </div>
                            <Badge variant={hasUnread ? "destructive" : "secondary"} className="text-[10px] shrink-0">
                              {h.status === "PENDING" ? "Chờ tiếp nhận" : h.claimed_by_name || h.status}
                            </Badge>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Phiên hội thoại với AI ({aiOnlySessions.length})
                  </p>
                </div>
                {aiOnlySessions.length === 0 ? (
                  <p className="text-xs text-slate-500 px-1 py-6 text-center">
                    Chưa có phiên hội thoại AI nào.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {aiOnlySessions.slice(0, 40).map((s) => (
                      <div
                        key={s.id}
                        onClick={() => openSessionChat(s.id)}
                        className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                          activeSessionId === s.id ? "border-primary bg-primary/5" : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-800 truncate">
                            {s.visitor_name || "Khách vãng lai"} {s.visitor_phone ? `(${s.visitor_phone})` : ""}
                          </span>
                          <Badge variant="outline" className="text-[10px] shrink-0">AI</Badge>
                        </div>
                        <p className="text-xs text-slate-500 line-clamp-2 mt-1">{s.last_message || "Chưa có tin nhắn"}</p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="lg:col-span-7 flex flex-col rounded-xl border border-slate-200 bg-white min-h-[560px] lg:h-[calc(100vh-220px)] overflow-hidden">
            {!activeSessionId ? (
              <div className="flex flex-1 flex-col items-center justify-center text-slate-400 text-sm p-6 text-center">
                <MessageSquare className="h-10 w-10 mb-2 opacity-40" />
                Chọn một phiên chat ở cột bên trái để xem hội thoại, bộ nhớ ngữ cảnh, đánh giá chất lượng AI hoặc nhắn tin trực tiếp.
              </div>
            ) : (
              <>
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-primary">Chi tiết hội thoại</span>
                  {sessionMemory?.confirmed && (
                    <div className="flex flex-wrap gap-1">
                      {Object.entries(sessionMemory.confirmed)
                        .filter(([, v]) => Boolean(v))
                        .map(([k, v]) => (
                          <Badge key={k} variant="secondary" className="text-[10px]">
                            {k}: {String(v)}
                          </Badge>
                        ))}
                    </div>
                  )}
                </div>
                <div ref={chatScrollRef} className="flex-1 overflow-y-auto bg-slate-50/70 p-4 space-y-2.5 text-sm">
                  {chatMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        m.sender_type === "user"
                          ? "items-start"
                          : m.sender_type === "system"
                            ? "items-center"
                            : "items-end"
                      }`}
                    >
                      {m.sender_type === "system" ? (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
                          {m.content}
                        </div>
                      ) : (
                        <div
                          className={`max-w-[78%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 ${
                            m.sender_type === "user"
                              ? "bg-white border border-slate-200 text-slate-900 rounded-bl-sm shadow-sm"
                              : "bg-primary text-white rounded-br-sm"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-0.5">
                            <p className="text-[11px] font-semibold opacity-75">
                              {m.sender_name || m.sender_type}
                            </p>
                            {m.sender_type === "ai" && can("ai.manage") && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => rateAiMessage(m.id, 1)}
                                  className={`p-0.5 rounded ${m.rating === 1 ? "text-emerald-300" : "opacity-60 hover:opacity-100"}`}
                                  title="Trả lời tốt"
                                >
                                  <ThumbsUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => rateAiMessage(m.id, -1)}
                                  className={`p-0.5 rounded ${m.rating === -1 ? "text-red-300" : "opacity-60 hover:opacity-100"}`}
                                  title="Cần cải thiện"
                                >
                                  <ThumbsDown className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                          {m.content}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {can("ai.manage") && (
                  <form onSubmit={sendStaffReply} className="flex gap-2 border-t border-slate-200 bg-white p-3">
                    <Input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Nhập tin nhắn trả lời trực tiếp cho khách..."
                      className="h-10"
                    />
                    <Button type="submit" className="h-10 px-4 gap-1.5">
                      <Send className="h-4 w-4" /> Gửi
                    </Button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Knowledge Base */}
      {subTab === "knowledge" && can("ai.knowledge.manage") && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">Kho tri thức in ấn & tài liệu Lamlable</p>
            <Button type="button" size="sm" variant="outline" onClick={reindexKnowledge} disabled={reindexing} className="gap-1.5">
              <RefreshCw className={`h-4 w-4 ${reindexing ? "animate-spin" : ""}`} />
              Đồng bộ & Index lại toàn bộ
            </Button>
          </div>

          <form onSubmit={addKnowledge} className="space-y-3 rounded-xl bg-slate-50 p-4 border border-slate-200">
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                placeholder="Tiêu đề tài liệu / FAQ *"
                value={kbTitle}
                onChange={(e) => setKbTitle(e.target.value)}
                className="sm:col-span-2 bg-white"
              />
              <select
                value={kbType}
                onChange={(e) => setKbType(e.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="faq">Câu hỏi thường gặp</option>
                <option value="product_spec">Thông số sản phẩm</option>
                <option value="excel">Bảng giá / Bảng chất liệu</option>
                <option value="pdf">Tài liệu PDF / Quy trình</option>
                <option value="word">Tài liệu Word / Chính sách</option>
                <option value="text">Tài liệu văn bản</option>
              </select>
            </div>
            <Textarea
              rows={4}
              placeholder="Dán nội dung kiến thức từ PDF, Word, Excel hoặc tải file TXT/CSV/MD bên dưới..."
              value={kbContent}
              onChange={(e) => setKbContent(e.target.value)}
              className="bg-white"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" className="gap-1">
                <Plus className="h-4 w-4" /> Thêm kiến thức cho AI
              </Button>
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" /> Nạp file TXT / CSV / MD
                <input
                  type="file"
                  accept=".txt,.md,.csv,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportFile(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </form>

          <div className="space-y-2">
            {sources.map((s) => (
              <div key={s.id} className="rounded-lg border border-slate-200 p-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-sm flex flex-wrap items-center gap-1.5">
                    {s.title}
                    <Badge variant="outline" className="text-[10px]">{s.source_type}</Badge>
                    <Badge variant="secondary" className="text-[10px]">{s.chunk_count || 1} chunks</Badge>
                  </p>
                  <p className="mt-1 text-xs text-slate-600 whitespace-pre-line line-clamp-4">{s.content}</p>
                </div>
                <Button size="sm" variant="ghost" className="text-red-600 shrink-0" onClick={() => deleteKnowledge(s.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Analytics, Cost & Error Logs */}
      {subTab === "analytics" && (
        <div className="space-y-4">
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-xs text-slate-500">Tổng phiên chat</p>
              <p className="text-xl font-bold text-primary mt-1">{analytics?.totals?.total_sessions ?? 0}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-xs text-slate-500">Chi phí ước tính (USD)</p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                ${Number(analytics?.usage?.total_cost_usd || 0).toFixed(4)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-xs text-slate-500">Độ trễ TB (ms)</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {Math.round(Number(analytics?.usage?.avg_latency_ms || 0))} ms
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-xs text-slate-500">Đánh giá chất lượng</p>
              <p className="text-sm font-bold text-slate-900 mt-1.5">
                👍 {analytics?.ratings?.good_count ?? 0} / 👎 {analytics?.ratings?.bad_count ?? 0}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <p className="text-sm font-semibold text-slate-800">Thống kê theo Provider / Model</p>
            {(analytics?.by_provider || []).length === 0 ? (
              <p className="text-xs text-slate-500">Chưa có lượt gọi AI nào được ghi nhận.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left text-slate-500">
                      <th className="py-1.5 pr-3">Provider</th>
                      <th className="py-1.5 pr-3">Model</th>
                      <th className="py-1.5 pr-3">Lượt gọi</th>
                      <th className="py-1.5 pr-3">Latency TB</th>
                      <th className="py-1.5">Chi phí (USD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics?.by_provider || []).map((row: any, idx: number) => (
                      <tr key={idx} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium">{row.provider}</td>
                        <td className="py-2 pr-3">{row.model}</td>
                        <td className="py-2 pr-3">{row.calls}</td>
                        <td className="py-2 pr-3">{Math.round(Number(row.avg_latency_ms || 0))} ms</td>
                        <td className="py-2">${Number(row.cost_usd || 0).toFixed(5)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {(analytics?.recent_errors || []).length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-2">
              <p className="text-sm font-semibold text-red-800">Log lỗi API gần đây</p>
              {analytics.recent_errors.map((err: any) => (
                <div key={err.id} className="text-xs text-red-700 border-b border-red-100 pb-1.5 last:border-0">
                  <span className="font-semibold">[{err.provider} / {err.model}]</span> {err.error_message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4 removed from Admin UI — AI provider/API keys/models/prompt are configured in backend code & Worker env */}
    </div>
  );
}
