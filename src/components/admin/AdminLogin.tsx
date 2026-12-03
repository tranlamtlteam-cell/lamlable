import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { Home, ShieldCheck } from "lucide-react";
import logo from "@/assets/kiot-food-logo.webp";

export default function AdminLogin() {
  const [mode, setMode] = useState<"login" | "claim">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);

  const onLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await api.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) toast.error(error.message);
    else toast.success("Đăng nhập thành công!");
  };

  const onClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { data, error } = await api.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin + "/admin",
        data: { display_name: displayName || email.split("@")[0] },
      },
    });
    if (error) { setLoading(false); toast.error(error.message); return; }
    if (data.session) {
      const { data: claimed } = await api.rpc("claim_super_admin");
      if (claimed) toast.success("Đã tạo Super Admin đầu tiên!");
      else toast.message("Tài khoản đã tạo. Liên hệ super admin để cấp quyền.");
    } else {
      toast.success("Đã tạo. Vui lòng đăng nhập.");
      setMode("login");
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <form onSubmit={mode === "login" ? onLogin : onClaim} className="w-full max-w-sm space-y-4 bg-card p-6 rounded-lg border shadow-sm">
        <div className="flex items-center gap-3 justify-center mb-2">
          <img src={logo} alt="KIOT Food" className="w-10 h-10 rounded-full" />
          <h1 className="text-xl font-bold text-foreground">Quản trị KIOT Food</h1>
        </div>
        {mode === "claim" && (
          <Input placeholder="Tên hiển thị" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        )}
        <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Input type="password" placeholder="Mật khẩu" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Đang xử lý..." : mode === "login" ? "Đăng nhập" : "Tạo Super Admin"}
        </Button>
        <button type="button" onClick={() => setMode(mode === "login" ? "claim" : "login")}
          className="w-full text-xs text-muted-foreground hover:text-primary flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" />
          {mode === "login" ? "Lần đầu cài đặt? Tạo Super Admin đầu tiên" : "Đã có tài khoản — đăng nhập"}
        </button>
        <Link to="/" className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors">
          <Home className="w-3.5 h-3.5" /> Về trang chủ
        </Link>
      </form>
    </div>
  );
}
