import { useEffect, useState } from "react";
import { Search, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, LamlableUser } from "@/lib/lamlable-api";
import { toast } from "sonner";

export function CustomersManager({ currentUser }: { currentUser: LamlableUser }) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [notes, setNotes] = useState("");

  const canUpdate = currentUser.is_super_admin || currentUser.permissions.includes("customers.update");

  const load = async () => {
    try {
      const res = await apiRequest<{ customers: any[] }>(
        `/api/v1/admin/customers?q=${encodeURIComponent(q.trim())}`,
        { auth: true },
      );
      setCustomers(res.customers || []);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCustomer = async (id: string) => {
    try {
      const res = await apiRequest<{ customer: any; orders: any[] }>(`/api/v1/admin/customers/${id}`, {
        auth: true,
      });
      setSelected(res);
      setNotes(res.customer.notes || "");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const saveCustomer = async () => {
    if (!selected?.customer) return;
    try {
      await apiRequest(`/api/v1/admin/customers/${selected.customer.id}`, {
        method: "PUT",
        auth: true,
        body: JSON.stringify({ notes }),
      });
      toast.success("Đã cập nhật thông tin khách hàng");
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2 max-w-md">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load()}
            placeholder="Tìm tên, số điện thoại, email..."
            className="pl-9 bg-white"
          />
        </div>
        <Button variant="outline" onClick={load}>Tìm</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {customers.map((c) => (
          <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <span className="font-bold text-slate-900">{c.full_name}</span>
              </div>
              <span className="text-xs font-medium text-primary">{c.order_count || 0} đơn</span>
            </div>
            <p className="text-sm text-slate-700">{c.phone}</p>
            {c.email && <p className="text-xs text-slate-500">{c.email}</p>}
            {c.address && <p className="text-xs text-slate-500 line-clamp-1">{c.address}</p>}
            <Button size="sm" variant="outline" className="w-full" onClick={() => openCustomer(c.id)}>
              Xem lịch sử đơn
            </Button>
          </div>
        ))}
      </div>

      <Dialog open={Boolean(selected)} onOpenChange={(v) => !v && setSelected(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          {selected?.customer && (
            <div className="space-y-4 text-sm">
              <DialogHeader>
                <DialogTitle>{selected.customer.full_name} — {selected.customer.phone}</DialogTitle>
              </DialogHeader>
              {selected.customer.address && <p><strong>Địa chỉ:</strong> {selected.customer.address}</p>}
              <div>
                <h4 className="font-bold text-primary mb-2">Lịch sử đơn hàng / tư vấn</h4>
                <div className="space-y-2">
                  {(selected.orders || []).map((o: any) => (
                    <div key={o.id} className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5 text-xs">
                      <span className="font-semibold text-primary">{o.order_code}</span>
                      <span>{o.status}</span>
                      <span className="text-slate-500">{new Date(o.created_at).toLocaleDateString("vi-VN")}</span>
                    </div>
                  ))}
                </div>
              </div>
              {canUpdate && (
                <div className="space-y-2">
                  <h4 className="font-bold text-primary">Ghi chú khách hàng</h4>
                  <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  <Button size="sm" onClick={saveCustomer}>Lưu ghi chú</Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
