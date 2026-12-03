import { Mail, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSiteData } from "@/components/public/SiteContext";
import { A4_QUOTE_CSS, A4QuoteDocData, buildA4QuoteBodyHtml, buildA4QuoteHtml } from "@/lib/a4-quote-template";

export type CommercialDocType = "QUOTE" | "ORDER_CONFIRMATION" | "PAYMENT_REQUEST" | "PAYMENT_RECEIPT";
export type CommercialDocData = A4QuoteDocData;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  doc: CommercialDocData | null;
  onSendEmail?: () => void;
}

export function CommercialDocPrintModal({ open, onOpenChange, doc, onSendEmail }: Props) {
  const { settings } = useSiteData();
  if (!doc) return null;

  const printViaIframe = () => {
    const html = buildA4QuoteHtml(doc, settings);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "210mm";
    iframe.style.height = "297mm";
    iframe.style.border = "0";
    iframe.style.opacity = "0";
    iframe.style.pointerEvents = "none";
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!frameDoc) {
      document.body.removeChild(iframe);
      return;
    }
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (document.body.contains(iframe)) document.body.removeChild(iframe);
        }, 1500);
      }
    }, 250);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[94vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <span className="text-sm sm:text-base font-bold text-primary">
              BẢNG BÁO GIÁ A4 — {doc.docCode}
              {doc.version ? ` (Phiên bản V${doc.version})` : ""}
            </span>
            <div className="flex flex-wrap gap-2">
              {onSendEmail && doc.customerEmail && (
                <Button size="sm" variant="outline" onClick={onSendEmail} className="gap-1.5 h-8 text-xs">
                  <Mail className="h-3.5 w-3.5" /> Gửi Email
                </Button>
              )}
              <Button size="sm" onClick={printViaIframe} className="gap-1.5 h-8 text-xs">
                <Printer className="h-3.5 w-3.5" /> In / Lưu file PDF (A4)
              </Button>
            </div>
          </DialogTitle>
          <p className="text-[11px] text-slate-500">
            Mẹo: Khi bấm <strong>In / Lưu file PDF (A4)</strong>, chọn mục Đích (Destination) là <strong>Lưu dưới dạng PDF (Save as PDF)</strong> để tải file PDF chuẩn A4.
          </p>
        </DialogHeader>

        <style>{`.a4-preview-frame { width: 100%; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 24px; } ${A4_QUOTE_CSS}`}</style>
        <div
          className="a4-preview-frame"
          dangerouslySetInnerHTML={{ __html: buildA4QuoteBodyHtml(doc, settings) }}
        />
      </DialogContent>
    </Dialog>
  );
}
