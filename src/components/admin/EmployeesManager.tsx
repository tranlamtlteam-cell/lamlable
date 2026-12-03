import { useEffect, useState } from "react";
import { Lock, Plus, Shield, Trash2, Unlock, Edit } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, LamlableUser } from "@/lib/lamlable-api";
import { toast } from "sonner";

export function EmployeesManager({ currentUser }: { currentUser: LamlableUser }) {
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [permissions, setPermissions] = useState<any[]>([]);
  const [modalUser, setModalUser] = useState<any>(null);

  const loadAll = async () => {
    try {
      const [uRes, rRes, pRes] = await Promise.all([
        apiRequest<{ users: any[] }>("/api/v1/admin/users", { auth: true }),
        apiRequest<{ roles: any[] }>("/api/v1/admin/roles", { auth: true }),
        apiRequest<{ permissions: any[] }>("/api/v1/admin/permissions", { auth: true }),
      ]);
      setUsers(uRes.users || []);
      setRoles(rRes.roles || []);
      setPermissions(pRes.permissions || []);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  if (!currentUser.is_super_admin) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Chỉ Super Admin mới có quyền tạo tài khoản nhân viên và cấu hình phân quyền chi tiết.
      </div>
    );
  }

  const openCreate = () => {
    setModalUser({
      username: "",
      full_name: "",
      email: "",
      phone: "",
      password: "",
      data_scope: "assigned",
      is_active: true,
      role_ids: [],
      permission_codes: [],
    });
  };

  const openEdit = (u: any) => {
    setModalUser({
      id: u.id,
      username: u.username,
      full_name: u.full_name,
      email: u.email || "",
      phone: u.phone || "",
      new_password: "",
      data_scope: u.data_scope || "assigned",
      is_active: u.is_active,
      is_super_admin: u.is_super_admin,
      role_ids: (u.roles || []).map((r: any) => r.id),
      permission_codes: u.custom_permissions || [],
    });
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modalUser.id) {
        await apiRequest(`/api/v1/admin/users/${modalUser.id}`, {
          method: "PUT",
          auth: true,
          body: JSON.stringify(modalUser),
        });
        toast.success("Đã cập nhật nhân viên");
      } else {
        await apiRequest("/api/v1/admin/users", {
          method: "POST",
          auth: true,
          body: JSON.stringify(modalUser),
        });
        toast.success("Đã tạo tài khoản nhân viên");
      }
      setModalUser(null);
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const toggleLock = async (u: any) => {
    try {
      await apiRequest(`/api/v1/admin/users/${u.id}`, {
        method: "PUT",
        auth: true,
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      toast.success(u.is_active ? "Đã khóa tài khoản" : "Đã mở khóa tài khoản");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const deleteUser = async (u: any) => {
    if (!confirm(`Xóa nhân viên ${u.full_name}?`)) return;
    try {
      await apiRequest(`/api/v1/admin/users/${u.id}`, { method: "DELETE", auth: true });
      toast.success("Đã xóa nhân viên");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const toggleItem = (arr: string[], val: string) =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-primary">Nhân viên &amp; Phân quyền ({users.length})</h3>
        <Button onClick={openCreate} className="gap-1.5">
          <Plus className="h-4 w-4" /> Tạo nhân viên
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {users.map((u) => (
          <div key={u.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  {u.full_name}
                  {u.is_super_admin && <Shield className="h-4 w-4 text-accent" />}
                </p>
                <p className="text-xs text-slate-500">@{u.username} {u.email ? `· ${u.email}` : ""}</p>
              </div>
              <Badge variant={u.is_active ? "default" : "destructive"}>
                {u.is_active ? "Hoạt động" : "Đã khóa"}
              </Badge>
            </div>

            <div className="flex flex-wrap gap-1">
              {(u.roles || []).map((r: any) => (
                <Badge key={r.id} variant="secondary" className="text-[10px]">{r.name}</Badge>
              ))}
              <Badge variant="outline" className="text-[10px]">
                Phạm vi: {u.data_scope === "all" ? "Tất cả đơn" : "Đơn được giao"}
              </Badge>
            </div>

            <div className="flex justify-end gap-1.5 border-t border-slate-100 pt-2">
              <Button size="sm" variant="outline" onClick={() => openEdit(u)} className="gap-1">
                <Edit className="h-3.5 w-3.5" /> Sửa / Quyền
              </Button>
              {!u.is_super_admin && (
                <>
                  <Button size="sm" variant="ghost" onClick={() => toggleLock(u)} title={u.is_active ? "Khóa" : "Mở khóa"}>
                    {u.is_active ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => deleteUser(u)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={Boolean(modalUser)} onOpenChange={(v) => !v && setModalUser(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {modalUser && (
            <form onSubmit={saveUser} className="space-y-4 text-sm">
              <DialogHeader>
                <DialogTitle>{modalUser.id ? "Cập nhật nhân viên & quyền" : "Tạo tài khoản nhân viên"}</DialogTitle>
              </DialogHeader>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Họ và tên *</Label>
                  <Input
                    required
                    value={modalUser.full_name}
                    onChange={(e) => setModalUser({ ...modalUser, full_name: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Tên đăng nhập *</Label>
                  <Input
                    required
                    disabled={Boolean(modalUser.id)}
                    value={modalUser.username}
                    onChange={(e) => setModalUser({ ...modalUser, username: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={modalUser.email}
                    onChange={(e) => setModalUser({ ...modalUser, email: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Số điện thoại</Label>
                  <Input
                    value={modalUser.phone}
                    onChange={(e) => setModalUser({ ...modalUser, phone: e.target.value })}
                    className="mt-1"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>{modalUser.id ? "Đổi mật khẩu mới (để trống nếu giữ nguyên)" : "Mật khẩu khởi tạo *"}</Label>
                  <Input
                    type="password"
                    required={!modalUser.id}
                    value={modalUser.id ? modalUser.new_password : modalUser.password}
                    onChange={(e) =>
                      setModalUser(
                        modalUser.id
                          ? { ...modalUser, new_password: e.target.value }
                          : { ...modalUser, password: e.target.value },
                      )
                    }
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Phạm vi dữ liệu đơn hàng</Label>
                  <select
                    value={modalUser.data_scope}
                    onChange={(e) => setModalUser({ ...modalUser, data_scope: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3"
                  >
                    <option value="assigned">Chỉ xem đơn được phân công</option>
                    <option value="all">Xem tất cả đơn hàng</option>
                  </select>
                </div>
              </div>

              {!modalUser.is_super_admin && (
                <>
                  <div>
                    <Label className="mb-1.5 block">Vai trò (Roles)</Label>
                    <div className="flex flex-wrap gap-2">
                      {roles
                        .filter((r) => r.code !== "super_admin")
                        .map((r) => (
                          <label
                            key={r.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={modalUser.role_ids.includes(r.id)}
                              onChange={() =>
                                setModalUser({ ...modalUser, role_ids: toggleItem(modalUser.role_ids, r.id) })
                              }
                            />
                            {r.name}
                          </label>
                        ))}
                    </div>
                  </div>

                  <div>
                    <Label className="mb-1.5 block">Quyền bổ sung chi tiết (Granular Permissions)</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto rounded-xl border border-slate-200 p-3">
                      {permissions.map((p) => (
                        <label key={p.code} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={modalUser.permission_codes.includes(p.code)}
                            onChange={() =>
                              setModalUser({
                                ...modalUser,
                                permission_codes: toggleItem(modalUser.permission_codes, p.code),
                              })
                            }
                          />
                          <span>{p.name}</span>
                          <span className="text-[10px] text-slate-400">({p.code})</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setModalUser(null)}>Hủy</Button>
                <Button type="submit">Lưu</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
