import { useEffect, useState } from "react";
import { api, type AuthSession as Session, type AuthUser as User } from "@/lib/api";

export const ADMIN_MODULES = [
  { key: "orders", label: "Đơn hàng" },
  { key: "products", label: "Món ăn" },
  { key: "stores", label: "Cửa hàng" },
  { key: "shipping_promos", label: "KM phí ship" },
  { key: "addons", label: "Món thêm" },
  { key: "vouchers", label: "Voucher" },
  { key: "categories", label: "Danh mục" },
  { key: "settings", label: "Cài đặt" },
  { key: "accounts", label: "Tài khoản" },
] as const;

export type AdminModule = (typeof ADMIN_MODULES)[number]["key"];
export type PermAction = "view" | "create" | "edit" | "delete";

export interface PermissionRow {
  module: AdminModule;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export function useAuthSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = api.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setUser(s?.user ?? null);
    });
    api.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return { session, user, loading };
}

export function usePermissions(userId: string | undefined) {
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [perms, setPerms] = useState<Record<string, PermissionRow>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setPerms({});
      setIsSuperAdmin(false);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [rolesRes, permsRes] = await Promise.all([
        api.from("user_roles").select("role").eq("user_id", userId),
        api.from("user_permissions").select("module,can_view,can_create,can_edit,can_delete").eq("user_id", userId),
      ]);
      if (cancelled) return;
      const isSA = !!rolesRes.data?.some((r: any) => r.role === "super_admin");
      setIsSuperAdmin(isSA);
      const map: Record<string, PermissionRow> = {};
      (permsRes.data || []).forEach((p: any) => { map[p.module] = p; });
      setPerms(map);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [userId]);

  const can = (module: AdminModule, action: PermAction): boolean => {
    if (isSuperAdmin) return true;
    const row = perms[module];
    if (!row) return false;
    return action === "view" ? row.can_view
      : action === "create" ? row.can_create
      : action === "edit" ? row.can_edit
      : row.can_delete;
  };

  return { isSuperAdmin, perms, can, loading };
}
