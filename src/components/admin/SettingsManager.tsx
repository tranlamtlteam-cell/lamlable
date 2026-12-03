import { useEffect, useState } from "react";
import { Edit, HardDrive, Plus, RefreshCw, Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiRequest, LamlableUser, uploadAdminFile } from "@/lib/lamlable-api";
import { toast } from "sonner";

export function SettingsManager({ currentUser }: { currentUser: LamlableUser }) {
  const [system, setSystem] = useState<Record<string, string>>({});
  const [notifications, setNotifications] = useState<Record<string, string>>({});
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [consultants, setConsultants] = useState<any[]>([]);
  const [editingConsultantId, setEditingConsultantId] = useState<string | null>(null);
  const [newConsultant, setNewConsultant] = useState({
    name: "",
    role_title: "",
    phone: "",
    zalo_url: "",
    messenger_url: "",
  });
  const [subTab, setSubTab] = useState<"brand" | "consultants" | "email" | "storage" | "audit">("brand");
  const [storageFiles, setStorageFiles] = useState<any[]>([]);
  const [storageQuota, setStorageQuota] = useState<any>(null);
  const [cleaningStorage, setCleaningStorage] = useState(false);

  const canUpdate = currentUser.is_super_admin || currentUser.permissions.includes("settings.update");
  const canAudit = currentUser.is_super_admin || currentUser.permissions.includes("audit.view");
  const canFiles = currentUser.is_super_admin || currentUser.permissions.includes("files.view");
  const canDeleteFiles = currentUser.is_super_admin || currentUser.permissions.includes("files.delete");

  const loadAll = async () => {
    try {
      const [sRes, eRes, cRes] = await Promise.all([
        apiRequest<{ system: Record<string, string>; notifications: Record<string, string> }>("/api/v1/admin/settings", { auth: true }),
        apiRequest<{ logs: any[] }>("/api/v1/admin/email-logs", { auth: true }),
        apiRequest<{ consultants: any[] }>("/api/v1/admin/consultants", { auth: true }),
      ]);
      setSystem(sRes.system || {});
      setNotifications(sRes.notifications || {});
      setEmailLogs(eRes.logs || []);
      setConsultants(cRes.consultants || []);

      if (canAudit) {
        const aRes = await apiRequest<{ logs: any[] }>("/api/v1/admin/audit-logs", { auth: true });
        setAuditLogs(aRes.logs || []);
      }
      if (canFiles) {
        const fRes = await apiRequest<{ files: any[]; quota: any }>("/api/v1/admin/files", { auth: true });
        setStorageFiles(fRes.files || []);
        setStorageQuota(fRes.quota || null);
      }
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/v1/admin/settings", {
        method: "PUT",
        auth: true,
        body: JSON.stringify({ system, notifications }),
      });
      toast.success("Đã lưu cấu hình hệ thống");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const uploadBrandAsset = async (field: "logo_url" | "cover_url", file: File) => {
    try {
      const res = await uploadAdminFile(file, "brand");
      setSystem((prev) => ({ ...prev, [field]: res.url }));
      toast.success("Đã tải ảnh thương hiệu");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const retryEmail = async (id: string) => {
    try {
      const res = await apiRequest<{ status: string; error?: string }>(`/api/v1/admin/email-logs/${id}/retry`, {
        method: "POST",
        auth: true,
      });
      if (res.status === "SENT") toast.success("Gửi lại email thành công");
      else toast.error(res.error || "Gửi lại thất bại");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const saveConsultant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConsultant.name.trim()) return;
    try {
      if (editingConsultantId) {
        await apiRequest(`/api/v1/admin/consultants/${editingConsultantId}`, {
          method: "PUT",
          auth: true,
          body: JSON.stringify(newConsultant),
        });
        toast.success("Đã cập nhật nhân viên tư vấn");
      } else {
        await apiRequest("/api/v1/admin/consultants", {
          method: "POST",
          auth: true,
          body: JSON.stringify(newConsultant),
        });
        toast.success("Đã thêm nhân viên tư vấn");
      }
      setEditingConsultantId(null);
      setNewConsultant({ name: "", role_title: "", phone: "", zalo_url: "", messenger_url: "" });
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const deleteConsultant = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/consultants/${id}`, { method: "DELETE", auth: true });
      toast.success("Đã xóa nhân viên tư vấn");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const deleteStorageFile = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/files/${id}`, { method: "DELETE", auth: true });
      toast.success("Đã xóa file và giải phóng dung lượng");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const cleanupOldOrderFiles = async () => {
    const candidates = storageFiles.filter(
      (f) => f.purpose === "order_design" && Number(f.active_order_refs || 0) === 0,
    );
    if (candidates.length === 0) {
      toast.info("Không có file thiết kế cũ nào cần dọn.");
      return;
    }
    setCleaningStorage(true);
    let deleted = 0;
    try {
      for (const f of candidates) {
        await apiRequest(`/api/v1/admin/files/${f.id}`, { method: "DELETE", auth: true });
        deleted += 1;
      }
      toast.success(`Đã dọn ${deleted} file cũ để giải phóng dung lượng!`);
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCleaningStorage(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant={subTab === "brand" ? "default" : "outline"} size="sm" onClick={() => setSubTab("brand")}>
          Thương hiệu &amp; Nội dung
        </Button>
        <Button variant={subTab === "consultants" ? "default" : "outline"} size="sm" onClick={() => setSubTab("consultants")}>
          Nhân viên tư vấn (Zalo/Mess/SĐT)
        </Button>
        <Button variant={subTab === "email" ? "default" : "outline"} size="sm" onClick={() => setSubTab("email")}>
          Email thông báo &amp; Logs
        </Button>
        {canFiles && (
          <Button variant={subTab === "storage" ? "default" : "outline"} size="sm" onClick={() => setSubTab("storage")} className="gap-1.5">
            <HardDrive className="h-3.5 w-3.5" /> Lưu trữ &amp; Dọn dẹp
          </Button>
        )}
        {canAudit && (
          <Button variant={subTab === "audit" ? "default" : "outline"} size="sm" onClick={() => setSubTab("audit")}>
            Nhật ký hoạt động
          </Button>
        )}
      </div>

      {subTab === "brand" && (
        <form onSubmit={saveSettings} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Tên thương hiệu</Label>
              <Input
                value={system.brand_name || ""}
                onChange={(e) => setSystem({ ...system, brand_name: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Slogan / Tagline</Label>
              <Input
                value={system.brand_tagline || ""}
                onChange={(e) => setSystem({ ...system, brand_tagline: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Logo URL</Label>
              <div className="mt-1 flex gap-2">
                <Input
                  value={system.logo_url || ""}
                  onChange={(e) => setSystem({ ...system, logo_url: e.target.value })}
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 text-xs hover:bg-slate-50 shrink-0">
                  <UploadCloud className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadBrandAsset("logo_url", e.target.files[0])}
                  />
                </label>
              </div>
            </div>
            <div>
              <Label>Ảnh bìa Banner</Label>
              <div className="mt-1 flex gap-2">
                <Input
                  value={system.cover_url || ""}
                  onChange={(e) => setSystem({ ...system, cover_url: e.target.value })}
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 text-xs hover:bg-slate-50 shrink-0">
                  <UploadCloud className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadBrandAsset("cover_url", e.target.files[0])}
                  />
                </label>
              </div>
            </div>
            <div>
              <Label>Hotline</Label>
              <Input
                value={system.hotline || ""}
                onChange={(e) => setSystem({ ...system, hotline: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Email liên hệ</Label>
              <Input
                value={system.contact_email || ""}
                onChange={(e) => setSystem({ ...system, contact_email: e.target.value })}
                className="mt-1"
              />
            </div>
          </div>
          <div>
            <Label>Địa chỉ công ty / xưởng</Label>
            <Input
              value={system.company_address || ""}
              onChange={(e) => setSystem({ ...system, company_address: e.target.value })}
              className="mt-1"
            />
          </div>
          <div>
            <Label>Tiêu đề Hero Trang chủ</Label>
            <Input
              value={system.hero_title || ""}
              onChange={(e) => setSystem({ ...system, hero_title: e.target.value })}
              className="mt-1"
            />
          </div>
          <div>
            <Label>Mô tả Hero</Label>
            <Textarea
              rows={2}
              value={system.hero_subtitle || ""}
              onChange={(e) => setSystem({ ...system, hero_subtitle: e.target.value })}
              className="mt-1"
            />
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <h4 className="text-sm font-bold text-primary">Cấu hình Mẫu Báo Giá &amp; Chứng từ PDF (A4)</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label className="text-xs">Mã số thuế công ty</Label>
                <Input
                  value={system.company_tax_code || ""}
                  onChange={(e) => setSystem({ ...system, company_tax_code: e.target.value })}
                  placeholder="010xxxxxxx"
                  className="mt-1 h-9"
                />
              </div>
              <div>
                <Label className="text-xs">Website hiển thị trên PDF</Label>
                <Input
                  value={system.company_website || ""}
                  onChange={(e) => setSystem({ ...system, company_website: e.target.value })}
                  placeholder="https://lamlable.com"
                  className="mt-1 h-9"
                />
              </div>
              <div>
                <Label className="text-xs">Màu chủ đạo PDF (Hex)</Label>
                <Input
                  value={system.quote_primary_color || "#0f2942"}
                  onChange={(e) => setSystem({ ...system, quote_primary_color: e.target.value })}
                  placeholder="#0f2942"
                  className="mt-1 h-9"
                />
              </div>
              <div>
                <Label className="text-xs">Tên người đại diện mặc định</Label>
                <Input
                  value={system.quote_rep_name || ""}
                  onChange={(e) => setSystem({ ...system, quote_rep_name: e.target.value })}
                  placeholder="VD: Trần Lâm"
                  className="mt-1 h-9"
                />
              </div>
              <div>
                <Label className="text-xs">Chức vụ đại diện</Label>
                <Input
                  value={system.quote_rep_title || ""}
                  onChange={(e) => setSystem({ ...system, quote_rep_title: e.target.value })}
                  placeholder="Phòng Kinh Doanh & Báo Giá"
                  className="mt-1 h-9"
                />
              </div>
              <div>
                <Label className="text-xs">URL ảnh chữ ký (nếu có)</Label>
                <Input
                  value={system.quote_signature_url || ""}
                  onChange={(e) => setSystem({ ...system, quote_signature_url: e.target.value })}
                  placeholder="https://..."
                  className="mt-1 h-9"
                />
              </div>
              <div className="sm:col-span-3">
                <Label className="text-xs">Điều khoản mặc định trên báo giá</Label>
                <Input
                  value={system.quote_default_terms || ""}
                  onChange={(e) => setSystem({ ...system, quote_default_terms: e.target.value })}
                  placeholder="VD: Báo giá có hiệu lực 07 ngày. Hỗ trợ kiểm tra file in miễn phí."
                  className="mt-1 h-9"
                />
              </div>
              <div className="sm:col-span-3">
                <Label className="text-xs">Chân trang PDF (Footer)</Label>
                <Input
                  value={system.quote_footer_note || ""}
                  onChange={(e) => setSystem({ ...system, quote_footer_note: e.target.value })}
                  placeholder="VD: Cảm ơn Quý khách đã tin tưởng dịch vụ in ấn Lamlable!"
                  className="mt-1 h-9"
                />
              </div>
            </div>
          </div>
          {canUpdate && <Button type="submit">Lưu cấu hình website</Button>}
        </form>
      )}

      {subTab === "consultants" && (
        <div className="space-y-4">
          {canUpdate && (
            <form onSubmit={saveConsultant} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-primary">
                  {editingConsultantId ? "Sửa thông tin nhân viên tư vấn" : "Thêm nhân viên tư vấn hiển thị trên Website"}
                </h4>
                {editingConsultantId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingConsultantId(null);
                      setNewConsultant({ name: "", role_title: "", phone: "", zalo_url: "", messenger_url: "" });
                    }}
                  >
                    Hủy sửa
                  </Button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  required
                  placeholder="Tên nhân viên *"
                  value={newConsultant.name}
                  onChange={(e) => setNewConsultant({ ...newConsultant, name: e.target.value })}
                />
                <Input
                  placeholder="Chức danh / Phụ trách (VD: Tư vấn tem decal)"
                  value={newConsultant.role_title}
                  onChange={(e) => setNewConsultant({ ...newConsultant, role_title: e.target.value })}
                />
                <Input
                  placeholder="Số điện thoại (VD: 0901234567)"
                  value={newConsultant.phone}
                  onChange={(e) => setNewConsultant({ ...newConsultant, phone: e.target.value })}
                />
                <Input
                  placeholder="Link Zalo (VD: https://zalo.me/0901234567)"
                  value={newConsultant.zalo_url}
                  onChange={(e) => setNewConsultant({ ...newConsultant, zalo_url: e.target.value })}
                />
                <Input
                  placeholder="Link Messenger (VD: https://m.me/Vertx.Consequences)"
                  value={newConsultant.messenger_url}
                  onChange={(e) => setNewConsultant({ ...newConsultant, messenger_url: e.target.value })}
                  className="sm:col-span-2"
                />
              </div>
              <Button type="submit" size="sm" className="gap-1">
                {editingConsultantId ? "Lưu thay đổi" : <><Plus className="h-4 w-4" /> Thêm nhân viên tư vấn</>}
              </Button>
            </form>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {consultants.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 flex items-start justify-between gap-3">
                <div className="space-y-1 text-xs min-w-0">
                  <p className="text-sm font-bold text-slate-900">{c.name}</p>
                  {c.role_title && <p className="text-slate-500">{c.role_title}</p>}
                  {c.phone && <p>SĐT: {c.phone}</p>}
                  {c.zalo_url && <p className="truncate max-w-[240px]">Zalo: {c.zalo_url}</p>}
                  {c.messenger_url && <p className="truncate max-w-[240px]">Mess: {c.messenger_url}</p>}
                </div>
                {canUpdate && (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-slate-600 hover:text-primary"
                      onClick={() => {
                        setEditingConsultantId(c.id);
                        setNewConsultant({
                          name: c.name || "",
                          role_title: c.role_title || "",
                          phone: c.phone || "",
                          zalo_url: c.zalo_url || "",
                          messenger_url: c.messenger_url || "",
                        });
                      }}
                      title="Sửa nhân viên tư vấn"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600"
                      onClick={() => deleteConsultant(c.id)}
                      title="Xóa nhân viên tư vấn"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "email" && (
        <div className="space-y-4">
          <form onSubmit={saveSettings} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={notifications.email_enabled === "true"}
                onChange={(e) =>
                  setNotifications({ ...notifications, email_enabled: e.target.checked ? "true" : "false" })
                }
              />
              Bật gửi email tự động khi có đơn hàng / yêu cầu tư vấn mới
            </label>
            <div>
              <Label>Email nhận thông báo (cách nhau bởi dấu phẩy)</Label>
              <Input
                placeholder="sales@lamlable.vn, admin@lamlable.vn"
                value={notifications.notification_emails || ""}
                onChange={(e) => setNotifications({ ...notifications, notification_emails: e.target.value })}
                className="mt-1"
              />
            </div>
            {canUpdate && <Button type="submit">Lưu cấu hình email</Button>}
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="text-sm font-bold text-primary">Lịch sử gửi email ({emailLogs.length})</h4>
            {emailLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 text-xs">
                <div>
                  <p className="font-semibold">{log.subject}</p>
                  <p className="text-slate-500">Tới: {log.recipient} · {log.error_message || "OK"}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={log.status === "SENT" ? "default" : "destructive"}>{log.status}</Badge>
                  {log.status !== "SENT" && canUpdate && (
                    <Button size="sm" variant="outline" onClick={() => retryEmail(log.id)} className="h-7 gap-1">
                      <RefreshCw className="h-3 w-3" /> Thử lại
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "storage" && canFiles && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-primary">
                  Giới hạn an toàn gói Miễn phí (Chặn tự động trước 10 GB)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hệ thống tự động khóa tải lên mới nếu chạm ngưỡng an toàn 9.0 GB (R2 Free 10 GB) để không bao giờ phát sinh phí.
                </p>
              </div>
              {canDeleteFiles && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={cleanupOldOrderFiles}
                  disabled={cleaningStorage}
                  className="gap-1.5 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  {cleaningStorage ? "Đang dọn..." : "Dọn file đơn đã Hoàn thành / Hủy"}
                </Button>
              )}
            </div>

            {storageQuota && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>Cloudflare R2 (Ảnh/Video/File mới)</span>
                    <span className="text-primary">
                      {(storageQuota.r2_used_bytes / 1024 / 1024).toFixed(2)} MB / 9.00 GB
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{
                        width: `${Math.min(100, (storageQuota.r2_used_bytes / (storageQuota.r2_limit_bytes || 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>D1 Blob (File cũ trước khi bật R2)</span>
                    <span className="text-primary">
                      {(storageQuota.d1_used_bytes / 1024 / 1024).toFixed(2)} MB / 320 MB
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{
                        width: `${Math.min(100, (storageQuota.d1_used_bytes / (storageQuota.d1_limit_bytes || 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="text-sm font-bold text-primary">Danh sách file đang lưu ({storageFiles.length})</h4>
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {storageFiles.map((f) => {
                const locked = Number(f.active_order_refs || 0) > 0;
                return (
                  <div key={f.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{f.original_name}</p>
                      <p className="text-slate-500">
                        {(Number(f.size_bytes || 0) / 1024).toFixed(1)} KB · {f.purpose} ·{" "}
                        <span className="uppercase font-medium">{f.storage_driver}</span> ·{" "}
                        {new Date(f.created_at).toLocaleDateString("vi-VN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {locked ? (
                        <Badge variant="secondary" className="text-[10px]">Đang gắn đơn xử lý</Badge>
                      ) : (
                        canDeleteFiles && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-red-600 hover:bg-red-50"
                            onClick={() => deleteStorageFile(f.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {subTab === "audit" && canAudit && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <h4 className="text-sm font-bold text-primary">Nhật ký hoạt động hệ thống</h4>
          <div className="space-y-1.5 max-h-[500px] overflow-y-auto">
            {auditLogs.map((a) => (
              <div key={a.id} className="border-b border-slate-100 py-2 text-xs flex justify-between gap-2">
                <div>
                  <span className="font-semibold text-primary">{a.user_name}</span> —{" "}
                  <Badge variant="outline" className="text-[10px]">{a.action}</Badge>{" "}
                  <span className="text-slate-600">{a.entity_type} {a.entity_id ? `#${a.entity_id.slice(0, 8)}` : ""}</span>
                </div>
                <span className="text-slate-400 shrink-0">
                  {new Date(a.created_at).toLocaleString("vi-VN")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
