import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Plus, Trash2, ShieldCheck, UserCog } from "lucide-react";
import { ADMIN_MODULES, type AdminModule } from "@/lib/auth";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface ProfileRow { id: string; user_id: string; display_name: string; email: string | null; is_active: boolean; }
interface RoleRow { user_id: string; role: string; }
interface PermRow { user_id: string; module: string; can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean; }

export function AccountsAdmin() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<ProfileRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const { data: profiles = [] } = useQuery<ProfileRow[]>({
    queryKey: ["admin-profiles"],
    queryFn: async () => {
      const { data, error } = await api.from("profiles").select("*").order("created_at");
      if (error) throw error;
      return (data ?? []) as ProfileRow[];
    },
  });

  const { data: roles = [] } = useQuery<RoleRow[]>({
    queryKey: ["admin-roles"],
    queryFn: async () => {
      const { data } = await api.from("user_roles").select("user_id,role");
      return (data ?? []) as RoleRow[];
    },
  });

  const isSA = (uid: string) => roles.some((r) => r.user_id === uid && r.role === "super_admin");

  const setActive = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: boolean }) => {
      const { error } = await api.from("profiles").update({ is_active: v }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-profiles"] }),
  });

  const setSuperAdmin = useMutation({
    mutationFn: async ({ uid, on }: { uid: string; on: boolean }) => {
      if (on) {
        const { error } = await api.from("user_roles").insert({ user_id: uid, role: "super_admin" });
        if (error) throw error;
      } else {
        const { error } = await api.from("user_roles").delete().eq("user_id", uid).eq("role", "super_admin");
        if (error) throw error;
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-roles"] }); toast.success("Đã cập nhật quyền"); },
    onError: (e: any) => toast.error(e?.message || "Lỗi"),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-foreground flex items-center gap-2"><UserCog className="w-4 h-4" /> Tài khoản nhân viên</h2>
        <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4 mr-1" /> Tạo tài khoản</Button>
      </div>

      <div className="space-y-2">
        {profiles.map((p) => (
          <div key={p.id} className="bg-card border rounded-lg p-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="font-medium text-foreground flex items-center gap-2">
                {p.display_name || p.email}
                {isSA(p.user_id) && <span className="text-[10px] bg-primary/15 text-primary px-1.5 py-0.5 rounded flex items-center gap-1"><ShieldCheck className="w-3 h-3" />Super Admin</span>}
              </div>
              <div className="text-xs text-muted-foreground truncate">{p.email}</div>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs">
                <Switch checked={p.is_active} onCheckedChange={(v) => setActive.mutate({ id: p.id, v })} /> Hoạt động
              </label>
              <label className="flex items-center gap-1.5 text-xs">
                <Switch checked={isSA(p.user_id)} onCheckedChange={(v) => setSuperAdmin.mutate({ uid: p.user_id, on: v })} /> SA
              </label>
              <Button size="sm" variant="outline" onClick={() => setEditing(p)} disabled={isSA(p.user_id)}>Phân quyền</Button>
            </div>
          </div>
        ))}
        {profiles.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">Chưa có tài khoản nào.</p>}
      </div>

      {editing && <PermissionsDialog profile={editing} onClose={() => setEditing(null)} />}
      {createOpen && <CreateUserDialog onClose={() => setCreateOpen(false)} />}
    </div>
  );
}

function PermissionsDialog({ profile, onClose }: { profile: ProfileRow; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: existing = [] } = useQuery<PermRow[]>({
    queryKey: ["user-perms", profile.user_id],
    queryFn: async () => {
      const { data } = await api.from("user_permissions").select("*").eq("user_id", profile.user_id);
      return (data ?? []) as PermRow[];
    },
  });

  const [draft, setDraft] = useState<Record<string, PermRow>>({});

  // Initialize draft from existing once loaded
  if (Object.keys(draft).length === 0 && existing.length >= 0) {
    const map: Record<string, PermRow> = {};
    ADMIN_MODULES.forEach((m) => {
      const found = existing.find((e) => e.module === m.key);
      map[m.key] = found || { user_id: profile.user_id, module: m.key, can_view: false, can_create: false, can_edit: false, can_delete: false };
    });
    if (Object.keys(map).length > 0 && Object.keys(draft).length === 0) {
      // set once
      setTimeout(() => setDraft(map), 0);
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      const rows = Object.values(draft).map((r) => ({
        user_id: profile.user_id, module: r.module,
        can_view: r.can_view, can_create: r.can_create, can_edit: r.can_edit, can_delete: r.can_delete,
      }));
      const { error } = await api.from("user_permissions").upsert(rows, { onConflict: "user_id,module" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Đã lưu phân quyền"); qc.invalidateQueries({ queryKey: ["user-perms"] }); onClose(); },
    onError: (e: any) => toast.error(e?.message),
  });

  const toggle = (mod: string, key: keyof PermRow, v: boolean) => {
    setDraft((d) => ({ ...d, [mod]: { ...d[mod], [key]: v } as PermRow }));
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Phân quyền: {profile.display_name || profile.email}</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_60px_60px_60px_60px] gap-2 text-xs font-semibold text-muted-foreground border-b pb-2">
            <div>Module</div><div className="text-center">Xem</div><div className="text-center">Tạo</div><div className="text-center">Sửa</div><div className="text-center">Xóa</div>
          </div>
          {ADMIN_MODULES.map((m) => {
            const r = draft[m.key];
            if (!r) return null;
            return (
              <div key={m.key} className="grid grid-cols-[1fr_60px_60px_60px_60px] gap-2 items-center py-1.5 border-b border-border/50">
                <div className="text-sm">{m.label}</div>
                <div className="flex justify-center"><Checkbox checked={r.can_view} onCheckedChange={(v) => toggle(m.key, "can_view", !!v)} /></div>
                <div className="flex justify-center"><Checkbox checked={r.can_create} onCheckedChange={(v) => toggle(m.key, "can_create", !!v)} /></div>
                <div className="flex justify-center"><Checkbox checked={r.can_edit} onCheckedChange={(v) => toggle(m.key, "can_edit", !!v)} /></div>
                <div className="flex justify-center"><Checkbox checked={r.can_delete} onCheckedChange={(v) => toggle(m.key, "can_delete", !!v)} /></div>
              </div>
            );
          })}
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" onClick={onClose}>Hủy</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>Lưu</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CreateUserDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);

  const create = async () => {
    if (!email || password.length < 6) { toast.error("Email và mật khẩu (≥6 ký tự) bắt buộc"); return; }
    setLoading(true);
    // Use signUp — admin sẽ giữ session bằng auto-refresh; nhưng signUp sẽ thay session.
    // Để tránh đăng xuất, dùng admin email/password tạo qua signUp tạm rồi khôi phục session.
    const currentSession = (await api.auth.getSession()).data.session;
    const { data, error } = await api.auth.signUp({
      email, password,
      options: { data: { display_name: displayName || email.split("@")[0] } },
    });
    if (error) { setLoading(false); toast.error(error.message); return; }
    // Restore admin session
    if (currentSession) {
      await api.auth.setSession({ access_token: currentSession.access_token, refresh_token: currentSession.refresh_token });
    }
    setLoading(false);
    toast.success("Đã tạo tài khoản. Vào 'Phân quyền' để cấp quyền.");
    qc.invalidateQueries({ queryKey: ["admin-profiles"] });
    onClose();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Tạo tài khoản nhân viên</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Input placeholder="Tên hiển thị" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input type="password" placeholder="Mật khẩu (≥6 ký tự)" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Hủy</Button>
            <Button onClick={create} disabled={loading}>{loading ? "Đang tạo..." : "Tạo"}</Button>
          </div>
          <p className="text-[10px] text-muted-foreground">Lưu ý: tài khoản mới mặc định không có quyền nào. Hãy bấm "Phân quyền" để cấp module.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
