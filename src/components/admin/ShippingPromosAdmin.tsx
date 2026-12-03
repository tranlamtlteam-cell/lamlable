import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Truck } from "lucide-react";

type FormShape = {
  name: string;
  code: string;
  discount_percent: string;
  max_discount: string;
  is_active: boolean;
  applies_globally: boolean;
};

const empty: FormShape = {
  name: "",
  code: "",
  discount_percent: "0",
  max_discount: "0",
  is_active: true,
  applies_globally: false,
};

export function ShippingPromosAdmin() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormShape>(empty);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: promos = [], isLoading } = useQuery({
    queryKey: ["admin-shipping-promotions"],
    queryFn: async () => {
      const { data, error } = await api
        .from("shipping_promotions")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const reset = () => { setForm(empty); setEditingId(null); };

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim() || null,
        discount_percent: parseFloat(form.discount_percent) || 0,
        max_discount: parseFloat(form.max_discount) || 0,
        is_active: form.is_active,
        applies_globally: form.applies_globally,
      };
      if (editingId) {
        const { error } = await api.from("shipping_promotions").update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await api.from("shipping_promotions").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Đã cập nhật!" : "Đã thêm khuyến mãi!");
      queryClient.invalidateQueries({ queryKey: ["admin-shipping-promotions"] });
      reset();
    },
    onError: () => toast.error("Có lỗi!"),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from("shipping_promotions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Đã xóa!");
      queryClient.invalidateQueries({ queryKey: ["admin-shipping-promotions"] });
    },
  });

  const toggle = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await api.from("shipping_promotions").update({ is_active: value }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-shipping-promotions"] }),
  });

  const startEdit = (p: any) => {
    setForm({
      name: p.name || "",
      code: p.code || "",
      discount_percent: String(p.discount_percent ?? 0),
      max_discount: String(p.max_discount ?? 0),
      is_active: !!p.is_active,
      applies_globally: !!p.applies_globally,
    });
    setEditingId(p.id);
  };

  return (
    <div className="space-y-6">
      <div className="bg-card border rounded-lg p-4 space-y-3">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Plus className="w-4 h-4" /> {editingId ? "Sửa khuyến mãi" : "Thêm khuyến mãi phí ship"}
        </h2>
        <Input
          placeholder="Tên chương trình *"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <Input
          placeholder="Mã code (để trống = áp dụng tự động)"
          value={form.code}
          onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-xs text-muted-foreground">% giảm phí ship</label>
            <Input
              type="number"
              min={0}
              max={100}
              value={form.discount_percent}
              onChange={(e) => setForm({ ...form, discount_percent: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Giảm tối đa (đ, 0 = không giới hạn)</label>
            <Input
              type="number"
              min={0}
              value={form.max_discount}
              onChange={(e) => setForm({ ...form, max_discount: e.target.value })}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 pt-1">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={form.applies_globally}
              onCheckedChange={(v) => setForm({ ...form, applies_globally: !!v })}
            />
            Tự động áp dụng cho mọi đơn (không cần nhập code)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={form.is_active}
              onCheckedChange={(v) => setForm({ ...form, is_active: v })}
            />
            Đang bật
          </label>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => save.mutate()} disabled={!form.name.trim()} className="flex-1">
            {editingId ? "Cập nhật" : "Thêm"}
          </Button>
          {editingId && <Button variant="outline" onClick={reset}>Hủy</Button>}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold text-foreground">Danh sách khuyến mãi ({promos.length})</h2>
        {isLoading ? (
          <p className="text-muted-foreground text-sm">Đang tải...</p>
        ) : promos.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground text-sm">Chưa có khuyến mãi phí ship</p>
        ) : (
          promos.map((p: any) => (
            <div key={p.id} className="flex items-center gap-3 p-3 bg-card border rounded-lg">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                <Truck className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm text-foreground truncate">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {p.code ? <span className="font-mono">{p.code}</span> : <span className="italic">Tự động</span>}
                  {" · "}
                  Giảm {p.discount_percent}%
                  {p.max_discount > 0 && ` · tối đa ${Number(p.max_discount).toLocaleString("vi-VN")}đ`}
                  {p.applies_globally && " · Áp dụng mọi đơn"}
                </p>
              </div>
              <Switch checked={p.is_active} onCheckedChange={(v) => toggle.mutate({ id: p.id, value: v })} />
              <Button size="icon" variant="ghost" onClick={() => startEdit(p)} className="h-8 w-8">
                <Pencil className="w-3.5 h-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => del.mutate(p.id)}
                className="h-8 w-8 text-destructive"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
