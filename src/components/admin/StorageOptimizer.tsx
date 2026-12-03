import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import imageCompression from "browser-image-compression";
import { Image as ImageIcon, Loader2 } from "lucide-react";

const BUCKETS = ["stores", "products"] as const;
const TARGET_MAX_KB = 400; // chỉ recompress nếu file lớn hơn

async function listAll(bucket: string): Promise<string[]> {
  const all: string[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await api.storage.from(bucket).list("", { limit: 100, offset });
    if (error) throw error;
    if (!data || data.length === 0) break;
    data.forEach((f) => { if (f.name && !f.name.endsWith("/")) all.push(f.name); });
    if (data.length < 100) break;
    offset += 100;
  }
  return all;
}

export function StorageOptimizer() {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, skipped: 0, saved: 0 });

  const run = async () => {
    if (running) return;
    setRunning(true);
    setProgress({ done: 0, total: 0, skipped: 0, saved: 0 });
    let total = 0; let done = 0; let skipped = 0; let saved = 0;
    try {
      for (const bucket of BUCKETS) {
        const files = await listAll(bucket);
        total += files.length;
        setProgress((p) => ({ ...p, total }));
        for (const name of files) {
          try {
            const { data: blob } = await api.storage.from(bucket).download(name);
            if (!blob) { done++; setProgress({ done, total, skipped, saved }); continue; }
            const sizeKB = blob.size / 1024;
            if (sizeKB <= TARGET_MAX_KB) {
              skipped++; done++; setProgress({ done, total, skipped, saved }); continue;
            }
            const file = new File([blob], name, { type: blob.type || "image/webp" });
            const compressed = await imageCompression(file, { maxSizeMB: 0.4, maxWidthOrHeight: 1280, fileType: "image/webp", useWebWorker: true });
            const newName = name.replace(/\.[^.]+$/, "") + ".webp";
            const { error: upErr } = await api.storage.from(bucket).upload(newName, compressed, { contentType: "image/webp", cacheControl: "31536000", upsert: true });
            if (upErr) throw upErr;
            saved += blob.size - compressed.size;
            done++;
            setProgress({ done, total, skipped, saved });
          } catch (e) {
            done++;
            setProgress({ done, total, skipped, saved });
          }
        }
      }
      toast.success(`Hoàn thành! Đã nén ${done - skipped} file, tiết kiệm ${(saved / 1024 / 1024).toFixed(2)} MB`);
    } catch (e: any) {
      toast.error(e?.message || "Có lỗi");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="bg-card border rounded-lg p-4 space-y-3">
      <div className="flex items-center gap-2">
        <ImageIcon className="w-4 h-4 text-primary" />
        <h3 className="font-semibold">Tối ưu ảnh đã upload</h3>
      </div>
      <p className="text-xs text-muted-foreground">
        Quét toàn bộ ảnh trong kho lưu trữ, nén lại các ảnh lớn hơn {TARGET_MAX_KB}KB về định dạng WebP, max 1280px. Giúp giảm dung lượng và tăng tốc trang.
      </p>
      {progress.total > 0 && (
        <div className="text-xs space-y-1">
          <div>Tiến độ: {progress.done}/{progress.total} (bỏ qua {progress.skipped})</div>
          <div className="w-full h-2 bg-muted rounded overflow-hidden">
            <div className="h-full bg-primary transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
          <div className="text-muted-foreground">Đã tiết kiệm: {(progress.saved / 1024 / 1024).toFixed(2)} MB</div>
        </div>
      )}
      <Button onClick={run} disabled={running} size="sm">
        {running ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" /> Đang nén...</> : "Bắt đầu nén ảnh"}
      </Button>
    </div>
  );
}
