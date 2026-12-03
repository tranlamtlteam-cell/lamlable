import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Bell,
  Bot,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  Users,
  UserCog,
  ExternalLink,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { apiRequest, LamlableUser, setStoredToken } from "@/lib/lamlable-api";
import { OrdersManager } from "@/components/admin/OrdersManager";
import { ProductsManager } from "@/components/admin/ProductsManager";
import { CustomersManager } from "@/components/admin/CustomersManager";
import { EmployeesManager } from "@/components/admin/EmployeesManager";
import { AiManager } from "@/components/admin/AiManager";
import { SettingsManager } from "@/components/admin/SettingsManager";
import { toast } from "sonner";

type TabId = "dashboard" | "orders" | "products" | "customers" | "employees" | "ai" | "settings";

function formatShortLabel(label: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) {
    const [, m, d] = label.split("-");
    return `${d}/${m}`;
  }
  if (/^\d{4}-\d{2}$/.test(label)) {
    const [y, m] = label.split("-");
    return `T${m}/${y.slice(-2)}`;
  }
  return label;
}

function padChartSeries(rows: any[], mode: "day" | "month" | "year", defaults: Record<string, number>) {
  if (mode === "year") return rows || [];
  const map = new Map<string, any>();
  for (const r of rows || []) {
    if (r?.label) map.set(r.label, r);
  }
  const out: any[] = [];
  const now = new Date();
  if (mode === "day") {
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400_000);
      const key = d.toISOString().slice(0, 10);
      out.push({ label: key, ...defaults, ...(map.get(key) || {}) });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = d.toISOString().slice(0, 7);
      out.push({ label: key, ...defaults, ...(map.get(key) || {}) });
    }
  }
  return out;
}

export default function AdminDashboardPage() {
  const [user, setUser] = useState<LamlableUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [authView, setAuthView] = useState<"login" | "forgot" | "reset">("login");
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetNewPass, setResetNewPass] = useState("");
  const [sendingReset, setSendingReset] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const validTabs: TabId[] = ["dashboard", "orders", "products", "customers", "employees", "ai", "settings"];
  const rawTab = searchParams.get("tab") as TabId | null;
  const tab: TabId = rawTab && validTabs.includes(rawTab) ? rawTab : "dashboard";
  const setTab = (next: TabId) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === "dashboard") p.delete("tab");
      else p.set("tab", next);
      return p;
    }, { replace: true });
  };
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [chartMode, setChartMode] = useState<"day" | "month" | "year">("day");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const prevCountsRef = useRef<{ orders: number; handoffs: number; latestChatAt: string | null } | null>(null);

  const playNotifyChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // ignore audio autoplay restrictions
    }
  };

  const checkSession = async () => {
    setChecking(true);
    try {
      const res = await apiRequest<{ authenticated: boolean; user: LamlableUser | null }>(
        "/api/v1/auth/session",
        { auth: true },
      );
      setUser(res.authenticated ? res.user : null);
    } catch {
      setUser(null);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkSession();
  }, []);

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams();
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    const qs = params.toString() ? `?${params.toString()}` : "";
    const loadDash = () => {
      apiRequest<any>(`/api/v1/admin/dashboard${qs}`, { auth: true })
        .then((res) => {
          setDashboardData(res);
          const newOrders = res?.kpis?.by_status?.NEW ?? 0;
          const pendingHandoffs = res?.kpis?.pending_handoffs ?? 0;
          const latestChatAt = res?.kpis?.latest_user_chat_at || null;
          if (prevCountsRef.current) {
            if (newOrders > prevCountsRef.current.orders) {
              playNotifyChime();
              toast.info("Có đơn hàng / yêu cầu tư vấn mới!", { duration: 5000 });
            }
            if (
              pendingHandoffs > prevCountsRef.current.handoffs ||
              (latestChatAt && latestChatAt !== prevCountsRef.current.latestChatAt)
            ) {
              playNotifyChime();
              toast.warning("Khách hàng vừa nhắn tin mới trong Live Chat!", { duration: 5000 });
            }
          }
          prevCountsRef.current = { orders: newOrders, handoffs: pendingHandoffs, latestChatAt };
        })
        .catch(() => {});
    };
    loadDash();
    const timer = setInterval(loadDash, 5000);
    return () => clearInterval(timer);
  }, [user, tab, dateFrom, dateTo]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    try {
      const res = await apiRequest<{ access_token: string; user: LamlableUser }>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      setStoredToken(res.access_token);
      setUser(res.user);
      toast.success(`Xin chào ${res.user.full_name}`);
    } catch (err: any) {
      toast.error(err.message || "Đăng nhập thất bại");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await apiRequest("/api/v1/auth/logout", { method: "POST", auth: true }).catch(() => {});
    setStoredToken(null);
    setUser(null);
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingReset(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/v1/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: resetEmail.trim() }),
      });
      toast.success(res.message);
      setAuthView("reset");
    } catch (err: any) {
      toast.error(err.message || "Không gửi được mã xác nhận");
    } finally {
      setSendingReset(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingReset(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          email: resetEmail.trim(),
          code: resetCode.trim(),
          new_password: resetNewPass,
        }),
      });
      toast.success(res.message);
      setAuthView("login");
      setUsername(resetEmail.trim());
      setResetCode("");
      setResetNewPass("");
    } catch (err: any) {
      toast.error(err.message || "Đổi mật khẩu thất bại");
    } finally {
      setSendingReset(false);
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-lg space-y-5">
          <div className="flex items-center gap-3">
            <img src="/lamlable-logo.jpg" alt="Lamlable" className="h-12 w-12 rounded-xl object-cover border" />
            <div>
              <h1 className="text-xl font-extrabold text-primary">Quản trị Lamlable</h1>
              <p className="text-xs text-slate-500">
                {authView === "login"
                  ? "Đăng nhập bằng Email hoặc tên đăng nhập"
                  : "Khôi phục mật khẩu qua mã xác nhận Email"}
              </p>
            </div>
          </div>

          {authView === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-3">
                <div>
                  <Label htmlFor="adm-user">Email hoặc Tên đăng nhập</Label>
                  <Input
                    id="adm-user"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nhập email hoặc tên đăng nhập"
                    className="mt-1 h-11"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="adm-pass">Mật khẩu</Label>
                    <button
                      type="button"
                      onClick={() => setAuthView("forgot")}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Quên mật khẩu?
                    </button>
                  </div>
                  <Input
                    id="adm-pass"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 h-11"
                  />
                </div>
              </div>

              <Button type="submit" className="w-full h-11 font-bold" disabled={loggingIn}>
                {loggingIn ? "Đang đăng nhập..." : "Đăng nhập"}
              </Button>
            </form>
          )}

          {authView === "forgot" && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <Label htmlFor="reset-email">Nhập Email tài khoản Admin</Label>
                <Input
                  id="reset-email"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Nhập email tài khoản"
                  className="mt-1 h-11"
                />
              </div>
              <Button type="submit" className="w-full h-11 font-bold" disabled={sendingReset}>
                {sendingReset ? "Đang gửi mã..." : "Gửi mã xác nhận về Email"}
              </Button>
              <button
                type="button"
                onClick={() => setAuthView("login")}
                className="w-full text-center text-xs text-slate-500 hover:text-primary"
              >
                ← Quay lại đăng nhập
              </button>
            </form>
          )}

          {authView === "reset" && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="space-y-3">
                <div>
                  <Label htmlFor="reset-code">Mã xác nhận 6 số (trong Gmail)</Label>
                  <Input
                    id="reset-code"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="mt-1 h-11 tracking-widest font-bold"
                  />
                </div>
                <div>
                  <Label htmlFor="reset-new-pass">Mật khẩu mới (tối thiểu 6 ký tự)</Label>
                  <Input
                    id="reset-new-pass"
                    type="password"
                    required
                    minLength={6}
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 h-11"
                  />
                </div>
              </div>
              <Button type="submit" className="w-full h-11 font-bold" disabled={sendingReset}>
                {sendingReset ? "Đang cập nhật..." : "Xác nhận đổi mật khẩu"}
              </Button>
              <button
                type="button"
                onClick={() => setAuthView("forgot")}
                className="w-full text-center text-xs text-slate-500 hover:text-primary"
              >
                Gửi lại mã khác
              </button>
            </form>
          )}

          <div className="text-center border-t border-slate-100 pt-3">
            <Link to="/" className="text-xs text-slate-500 hover:text-primary">
              ← Quay về trang chủ khách hàng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const can = (perm: string) => user.is_super_admin || user.permissions.includes(perm);

  const navItems: { id: TabId; label: string; icon: any; visible: boolean }[] = [
    { id: "dashboard", label: "Tổng quan", icon: LayoutDashboard, visible: true },
    { id: "orders", label: "Đơn hàng & Tư vấn", icon: ShoppingBag, visible: can("orders.view") },
    { id: "products", label: "Sản phẩm & Danh mục", icon: Package, visible: can("products.view") },
    { id: "customers", label: "Khách hàng", icon: Users, visible: can("customers.view") },
    { id: "employees", label: "Nhân viên & Phân quyền", icon: UserCog, visible: user.is_super_admin },
    { id: "ai", label: "AI Chatbot & Hỗ trợ", icon: Bot, visible: can("ai.view") },
    { id: "settings", label: "Cấu hình, Email & Logs", icon: Settings, visible: can("settings.view") },
  ].filter((item) => item.visible);

  const SidebarContent = (
    <div className="flex h-full flex-col bg-primary text-slate-100">
      <div className="flex items-center gap-3 border-b border-white/10 p-4">
        <img src="/lamlable-logo.jpg" alt="Lamlable" className="h-9 w-9 rounded-lg object-cover bg-white" />
        <div className="min-w-0">
          <p className="font-bold text-sm truncate">Lamlable Admin</p>
          <p className="text-[11px] text-slate-300 truncate">{user.full_name}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active ? "bg-accent text-primary font-bold" : "text-slate-200 hover:bg-white/10"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1 text-left">{item.label}</span>
              {item.id === "ai" && (dashboardData?.kpis?.pending_handoffs ?? 0) > 0 && (
                <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {dashboardData.kpis.pending_handoffs}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-1.5">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs text-slate-300 hover:bg-white/10"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Xem website khách hàng
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2 text-xs text-red-300 hover:bg-white/10"
        >
          <LogOut className="h-3.5 w-3.5" /> Đăng xuất
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100 overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0">{SidebarContent}</aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
          <div className="flex items-center gap-2">
            <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-0 border-0">
                <SheetTitle className="sr-only">Menu quản trị</SheetTitle>
                {SidebarContent}
              </SheetContent>
            </Sheet>
            <h2 className="text-base sm:text-lg font-bold text-primary">
              {navItems.find((n) => n.id === tab)?.label || "Dashboard"}
            </h2>
          </div>

          <div className="flex items-center gap-2 relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Thông báo mới"
              className="relative rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            >
              <Bell className="h-4 w-4" />
              {((dashboardData?.kpis?.by_status?.NEW ?? 0) + (dashboardData?.kpis?.pending_handoffs ?? 0)) > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {(dashboardData?.kpis?.by_status?.NEW ?? 0) + (dashboardData?.kpis?.pending_handoffs ?? 0)}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 z-50 w-[calc(100vw-24px)] max-w-xs sm:w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl space-y-2 text-xs">
                <p className="font-bold text-primary border-b border-slate-100 pb-1.5">
                  Thông báo cần xử lý
                </p>
                {can("orders.view") && (
                  <button
                    type="button"
                    onClick={() => {
                      setTab("orders");
                      setNotifOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg bg-slate-50 p-2.5 hover:bg-slate-100 text-left"
                  >
                    <span className="font-medium text-slate-800">Đơn hàng / Tư vấn mới</span>
                    <Badge variant={(dashboardData?.kpis?.by_status?.NEW ?? 0) > 0 ? "destructive" : "secondary"}>
                      {dashboardData?.kpis?.by_status?.NEW ?? 0}
                    </Badge>
                  </button>
                )}
                {can("ai.view") && (
                  <button
                    type="button"
                    onClick={() => {
                      setTab("ai");
                      setNotifOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg bg-slate-50 p-2.5 hover:bg-slate-100 text-left"
                  >
                    <span className="font-medium text-slate-800">Khách chờ Live Chat</span>
                    <Badge variant={(dashboardData?.kpis?.pending_handoffs ?? 0) > 0 ? "destructive" : "secondary"}>
                      {dashboardData?.kpis?.pending_handoffs ?? 0}
                    </Badge>
                  </button>
                )}
              </div>
            )}

            <Badge variant="outline" className="hidden sm:inline-flex">
              {user.is_super_admin ? "Super Admin" : "Nhân viên"}
            </Badge>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="text-xs text-slate-600">
              Đăng xuất
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {tab === "dashboard" && (
            <div className="space-y-6">
              {/* Bộ lọc thời gian */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600 mr-1">Lọc thời gian:</span>
                  {[
                    { label: "Tất cả", from: "", to: "" },
                    {
                      label: "Hôm nay",
                      from: new Date().toISOString().slice(0, 10),
                      to: new Date().toISOString().slice(0, 10),
                    },
                    {
                      label: "7 ngày",
                      from: new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10),
                      to: new Date().toISOString().slice(0, 10),
                    },
                    {
                      label: "30 ngày",
                      from: new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10),
                      to: new Date().toISOString().slice(0, 10),
                    },
                    {
                      label: "Năm nay",
                      from: `${new Date().getFullYear()}-01-01`,
                      to: new Date().toISOString().slice(0, 10),
                    },
                  ].map((p) => {
                    const active = dateFrom === p.from && dateTo === p.to;
                    return (
                      <Button
                        key={p.label}
                        size="sm"
                        variant={active ? "default" : "outline"}
                        className="h-7 text-xs px-2.5"
                        onClick={() => {
                          setDateFrom(p.from);
                          setDateTo(p.to);
                        }}
                      >
                        {p.label}
                      </Button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="h-8 w-36 text-xs"
                  />
                  <span className="text-slate-400">→</span>
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="h-8 w-36 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { label: "Tổng đơn hàng", val: dashboardData?.kpis?.total_orders ?? 0, sub: "Mọi trạng thái" },
                  { label: "Đang xử lý", val: dashboardData?.kpis?.processing_orders ?? 0, sub: "Mới → Sản xuất" },
                  { label: "Hoàn thành", val: dashboardData?.kpis?.completed_orders ?? 0, sub: "Ghi nhận doanh thu" },
                  { label: "Đã hủy", val: dashboardData?.kpis?.cancelled_orders ?? 0, sub: "Không tính doanh thu" },
                  {
                    label: "Doanh thu thực hiện",
                    val: `${Number(dashboardData?.kpis?.total_revenue || 0).toLocaleString("vi-VN")} đ`,
                    sub: "Chỉ tính đơn Hoàn thành",
                    highlight: true,
                  },
                ].map((kpi: any, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl border p-4 shadow-sm ${
                      kpi.highlight ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-white"
                    }`}
                  >
                    <p className="text-xs text-slate-500">{kpi.label}</p>
                    <p className={`mt-1 text-xl sm:text-2xl font-extrabold ${kpi.highlight ? "text-emerald-700" : "text-primary"}`}>
                      {kpi.val}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Hôm nay / 7 ngày / 30 ngày</p>
                  <p className="mt-1 text-sm font-bold text-slate-900">
                    {dashboardData?.kpis?.today_orders ?? 0} / {dashboardData?.kpis?.week_orders ?? 0} /{" "}
                    {dashboardData?.kpis?.month_orders ?? 0} đơn
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Khách hàng</p>
                  <p className="mt-1 text-xl font-bold text-primary">
                    {dashboardData?.kpis?.total_customers ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Sản phẩm</p>
                  <p className="mt-1 text-xl font-bold text-primary">
                    {dashboardData?.kpis?.total_products ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Lượt xem / Khách truy cập</p>
                  <p className="mt-1 text-xl font-bold text-primary">
                    {dashboardData?.kpis?.total_views ?? 0}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      ({dashboardData?.kpis?.unique_visitors ?? 0} khách)
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Lượt tìm kiếm SP</p>
                  <p className="mt-1 text-xl font-bold text-primary">
                    {dashboardData?.kpis?.total_searches ?? 0}
                  </p>
                </div>
              </div>

              {/* Biểu đồ Đơn hàng & Lượt truy cập */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-primary">Biểu đồ thống kê</h3>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant={chartMode === "day" ? "default" : "outline"}
                      onClick={() => setChartMode("day")}
                    >
                      Theo ngày
                    </Button>
                    <Button
                      size="sm"
                      variant={chartMode === "month" ? "default" : "outline"}
                      onClick={() => setChartMode("month")}
                    >
                      Theo tháng
                    </Button>
                    <Button
                      size="sm"
                      variant={chartMode === "year" ? "default" : "outline"}
                      onClick={() => setChartMode("year")}
                    >
                      Theo năm
                    </Button>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h4 className="mb-3 text-sm font-bold text-slate-800">
                      Doanh thu thực hiện (chỉ đơn Hoàn thành)
                    </h4>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={padChartSeries(
                            chartMode === "day"
                              ? dashboardData?.charts?.orders_by_day || []
                              : chartMode === "month"
                                ? dashboardData?.charts?.orders_by_month || []
                                : dashboardData?.charts?.revenue_by_year || [],
                            chartMode,
                            { revenue: 0 },
                          )}
                        >
                          <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#f1f5f9" />
                          <XAxis
                            dataKey="label"
                            tickFormatter={formatShortLabel}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: "#64748b" }}
                          />
                          <YAxis
                            allowDecimals={false}
                            axisLine={false}
                            tickLine={false}
                            width={48}
                            tickFormatter={(v: number) =>
                              v >= 1_000_000 ? `${Math.round(v / 100_000) / 10}tr` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                            }
                            tick={{ fontSize: 11, fill: "#64748b" }}
                          />
                          <Tooltip
                            cursor={{ fill: "rgba(15, 41, 66, 0.04)" }}
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #e2e8f0",
                              boxShadow: "0 8px 24px rgba(15,23,42,0.08)",
                              fontSize: "12px",
                            }}
                            labelFormatter={(l) => `Ngày/Kỳ: ${formatShortLabel(String(l))}`}
                            formatter={(val: any) => [`${Number(val || 0).toLocaleString("vi-VN")} đ`, "Doanh thu"]}
                          />
                          <Legend iconType="circle" wrapperStyle={{ fontSize: "12px" }} />
                          <Bar dataKey="revenue" name="Doanh thu (VNĐ)" fill="#059669" maxBarSize={26} radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h4 className="mb-3 text-sm font-bold text-slate-800">
                      Đơn đặt hàng &amp; Yêu cầu tư vấn
                    </h4>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          barGap={4}
                          data={padChartSeries(
                            chartMode === "day"
                              ? dashboardData?.charts?.orders_by_day || []
                              : dashboardData?.charts?.orders_by_month || [],
                            chartMode === "year" ? "month" : chartMode,
                            { orders: 0, consultations: 0 },
                          )}
                        >
                          <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#f1f5f9" />
                          <XAxis
                            dataKey="label"
                            tickFormatter={formatShortLabel}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: "#64748b" }}
                          />
                          <YAxis
                            allowDecimals={false}
                            axisLine={false}
                            tickLine={false}
                            width={30}
                            tick={{ fontSize: 11, fill: "#64748b" }}
                          />
                          <Tooltip
                            cursor={{ fill: "rgba(15, 41, 66, 0.04)" }}
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #e2e8f0",
                              boxShadow: "0 8px 24px rgba(15,23,42,0.08)",
                              fontSize: "12px",
                            }}
                            labelFormatter={(l) => `Ngày/Kỳ: ${formatShortLabel(String(l))}`}
                          />
                          <Legend iconType="circle" wrapperStyle={{ fontSize: "12px" }} />
                          <Bar dataKey="orders" name="Đặt hàng" fill="#0f2942" maxBarSize={22} radius={[6, 6, 0, 0]} />
                          <Bar dataKey="consultations" name="Tư vấn" fill="#c59b4f" maxBarSize={22} radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-3 text-sm font-bold text-slate-800">Doanh thu theo nhân viên</h4>
                    {(dashboardData?.charts?.revenue_by_staff || []).length === 0 ? (
                      <p className="text-xs text-slate-500">Chưa có đơn hàng hoàn thành trong khoảng thời gian này.</p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {dashboardData.charts.revenue_by_staff.map((st: any, idx: number) => (
                          <div key={idx} className="flex items-center justify-between border-b border-slate-100 pb-1.5 last:border-0">
                            <span className="font-medium text-slate-800">
                              {st.staff_name} <span className="text-slate-400">({st.completed_orders} đơn)</span>
                            </span>
                            <span className="font-bold text-emerald-700">
                              {Number(st.revenue || 0).toLocaleString("vi-VN")} đ
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-3 text-sm font-bold text-slate-800">Doanh thu theo sản phẩm</h4>
                    {(dashboardData?.charts?.revenue_by_product || []).length === 0 ? (
                      <p className="text-xs text-slate-500">Chưa có sản phẩm hoàn thành trong khoảng thời gian này.</p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {dashboardData.charts.revenue_by_product.map((pr: any, idx: number) => (
                          <div key={idx} className="flex items-center justify-between border-b border-slate-100 pb-1.5 last:border-0">
                            <span className="font-medium text-slate-800 truncate pr-2">
                              {pr.product_name} <span className="text-slate-400">({pr.order_count} đơn)</span>
                            </span>
                            <span className="font-bold text-primary shrink-0">
                              {Number(pr.revenue || 0).toLocaleString("vi-VN")} đ
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h4 className="mb-3 text-sm font-bold text-slate-800">
                      Lượt xem trang &amp; Tìm kiếm sản phẩm
                    </h4>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={padChartSeries(
                            chartMode === "day"
                              ? dashboardData?.charts?.traffic_by_day || []
                              : dashboardData?.charts?.traffic_by_month || [],
                            chartMode === "year" ? "month" : chartMode,
                            { views: 0, visitors: 0, searches: 0 },
                          )}
                        >
                          <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#f1f5f9" />
                          <XAxis
                            dataKey="label"
                            tickFormatter={formatShortLabel}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: "#64748b" }}
                          />
                          <YAxis
                            allowDecimals={false}
                            axisLine={false}
                            tickLine={false}
                            width={34}
                            tick={{ fontSize: 11, fill: "#64748b" }}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #e2e8f0",
                              boxShadow: "0 8px 24px rgba(15,23,42,0.08)",
                              fontSize: "12px",
                            }}
                            labelFormatter={(l) => `Ngày/Kỳ: ${formatShortLabel(String(l))}`}
                          />
                          <Legend iconType="circle" wrapperStyle={{ fontSize: "12px" }} />
                          <Area
                            type="monotone"
                            dataKey="views"
                            name="Lượt xem"
                            stroke="#0f2942"
                            fill="#0f2942"
                            fillOpacity={0.15}
                          />
                          <Area
                            type="monotone"
                            dataKey="visitors"
                            name="Khách truy cập"
                            stroke="#059669"
                            fill="#059669"
                            fillOpacity={0.12}
                          />
                          <Area
                            type="monotone"
                            dataKey="searches"
                            name="Tìm kiếm SP"
                            stroke="#c59b4f"
                            fill="#c59b4f"
                            fillOpacity={0.2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                {(dashboardData?.charts?.top_searches || []).length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-2 text-sm font-bold text-slate-800">
                      Từ khóa khách tìm kiếm nhiều nhất
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {dashboardData.charts.top_searches.map((s: any) => (
                        <Badge key={s.query} variant="secondary" className="text-xs px-3 py-1">
                          {s.query} ({s.count})
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-bold text-primary">Đơn hàng &amp; Tư vấn mới nhất</h3>
                  {can("orders.view") && (
                    <Button size="sm" variant="outline" onClick={() => setTab("orders")}>
                      Quản lý đơn hàng
                    </Button>
                  )}
                </div>
                <div className="divide-y divide-slate-100 text-sm">
                  {(dashboardData?.recent_orders || []).map((o: any) => (
                    <div key={o.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-primary">{o.order_code}</span> —{" "}
                        <span>{o.customer_name}</span> ({o.customer_phone})
                      </div>
                      <Badge variant="secondary">{o.status}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "orders" && <OrdersManager currentUser={user} />}
          {tab === "products" && <ProductsManager currentUser={user} />}
          {tab === "customers" && <CustomersManager currentUser={user} />}
          {tab === "employees" && <EmployeesManager currentUser={user} />}
          {tab === "ai" && <AiManager currentUser={user} />}
          {tab === "settings" && <SettingsManager currentUser={user} />}
        </main>
      </div>
    </div>
  );
}
