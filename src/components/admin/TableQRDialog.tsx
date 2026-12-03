import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QRCodeSVG } from "qrcode.react";
import { Printer, QrCode } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  storeId: string;
  storeName: string;
}

/**
 * Generates one QR per table for a food store.
 * Each QR encodes: {origin}/cua-hang/{storeId}?table={n}
 */
export function TableQRDialog({ open, onOpenChange, storeId, storeName }: Props) {
  const [tableCount, setTableCount] = useState("10");
  const count = Math.max(0, Math.min(200, parseInt(tableCount) || 0));

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const tables = Array.from({ length: count }, (_, i) => i + 1);

  const buildUrl = (n: number) => `${baseUrl}/cua-hang/${storeId}?table=${n}`;

  const handlePrint = () => {
    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (!printWindow) return;
    const items = tables
      .map((n) => {
        const url = buildUrl(n);
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(url)}`;
        return `
          <div style="page-break-inside:avoid;border:2px dashed #999;border-radius:12px;padding:16px;text-align:center;width:280px;margin:8px;">
            <h2 style="margin:0 0 8px;font-size:16px;">${storeName}</h2>
            <div style="font-size:32px;font-weight:bold;margin:8px 0;color:#16a34a;">Bàn ${n}</div>
            <img src="${qrUrl}" alt="QR Bàn ${n}" style="width:240px;height:240px;" />
            <p style="margin:8px 0 0;font-size:11px;color:#666;word-break:break-all;">${url}</p>
            <p style="margin:6px 0 0;font-size:11px;color:#333;">Quét QR để gọi món tại bàn</p>
          </div>`;
      })
      .join("");
    printWindow.document.write(`
      <html>
        <head>
          <title>QR Bàn - ${storeName}</title>
          <style>
            body{font-family:system-ui,sans-serif;display:flex;flex-wrap:wrap;justify-content:center;margin:0;padding:16px;background:#fff;}
            @media print { body{padding:0;} }
          </style>
        </head>
        <body>${items}</body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 500);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="w-5 h-5" /> QR Gọi món tại bàn — {storeName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-end gap-2 flex-wrap">
            <div className="flex-1 min-w-[160px]">
              <label className="text-xs text-muted-foreground mb-1 block">Tổng số bàn</label>
              <Input
                type="number"
                min={1}
                max={200}
                value={tableCount}
                onChange={(e) => setTableCount(e.target.value)}
              />
            </div>
            <Button onClick={handlePrint} disabled={count === 0} className="gap-1.5">
              <Printer className="w-4 h-4" /> In tất cả QR
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Mỗi mã QR mã hóa link: <code className="text-foreground">/cua-hang/{storeId}?table=&lt;số bàn&gt;</code>.
            Khách quét sẽ tự động chọn "Ăn tại quán" và điền sẵn số bàn.
          </p>

          {count === 0 ? (
            <p className="text-center py-8 text-muted-foreground text-sm">
              Nhập số bàn để xem QR
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {tables.map((n) => (
                <div
                  key={n}
                  className="border-2 border-dashed border-border rounded-lg p-3 text-center bg-card"
                >
                  <div className="text-xs font-semibold text-muted-foreground">{storeName}</div>
                  <div className="text-2xl font-bold text-primary my-1">Bàn {n}</div>
                  <div className="bg-white p-2 rounded inline-block">
                    <QRCodeSVG value={buildUrl(n)} size={120} level="M" />
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1 break-all">
                    ?table={n}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
