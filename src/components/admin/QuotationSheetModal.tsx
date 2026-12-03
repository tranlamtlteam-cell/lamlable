import { CommercialDocPrintModal } from "./CommercialDocPrintModal";

interface QuotationSheetModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
  items: any[];
  quotes: any[];
  selectedQuote?: any | null;
  previewBreakdown?: {
    subtotal: number;
    discount: number;
    vatPercent: number;
    vatAmount: number;
    total: number;
    notes?: string;
  } | null;
  onSendEmail?: () => void;
}

export function QuotationSheetModal({
  open,
  onOpenChange,
  order,
  items,
  quotes,
  selectedQuote,
  previewBreakdown,
  onSendEmail,
}: QuotationSheetModalProps) {
  if (!order) return null;

  const targetQuote = selectedQuote || quotes?.[0];
  let snapshot: any = null;
  if (targetQuote?.snapshot_json) {
    try {
      snapshot = JSON.parse(targetQuote.snapshot_json);
    } catch {
      snapshot = null;
    }
  }

  const effectiveItems = snapshot?.items || items || [];
  const mappedItems = effectiveItems.map((it: any) => {
    const qtyNum = Math.max(1, Math.round(parseFloat(String(it.quantity || "1").replace(/[^\d.]/g, "")) || 1));
    const unitPriceVnd = Math.round(Number(it.unit_price || 0));
    const origPriceVnd = Math.round(Number(it.original_unit_price || 0));
    const lineTotalVnd = Math.round(Number(it.line_total || unitPriceVnd * qtyNum));
    return {
      id: it.id,
      product_name: it.product_name_snapshot || "Sản phẩm đặt in",
      material: it.material_snapshot,
      dimensions: it.size_snapshot,
      unit: "cái",
      custom_specs: it.custom_specs,
      quantity_value: qtyNum,
      original_unit_price_vnd: origPriceVnd,
      unit_price_vnd: unitPriceVnd,
      line_total_vnd: lineTotalVnd,
    };
  });

  const computedSubtotal = mappedItems.reduce((sum: number, it: any) => sum + it.line_total_vnd, 0);
  const savedSub = Number(snapshot?.subtotal ?? targetQuote?.subtotal ?? 0);
  const discountVnd = Math.round(
    previewBreakdown?.discount ?? Number(snapshot?.discount_amount ?? targetQuote?.discount_amount ?? 0),
  );
  const vatPercent = previewBreakdown?.vatPercent ?? Number(snapshot?.vat_percent ?? targetQuote?.vat_percent ?? 0);
  const vatVnd = Math.round(
    previewBreakdown?.vatAmount ?? Number(snapshot?.vat_amount ?? targetQuote?.vat_amount ?? 0),
  );
  const totalVnd = Math.round(
    previewBreakdown?.total ??
      Number(snapshot?.amount ?? targetQuote?.amount ?? order.quoted_total ?? Math.max(0, computedSubtotal - discountVnd + vatVnd)),
  );
  const subtotalVnd = Math.round(
    previewBreakdown?.subtotal ?? (savedSub > 0 ? savedSub : computedSubtotal > 0 ? computedSubtotal : totalVnd),
  );

  return (
    <CommercialDocPrintModal
      open={open}
      onOpenChange={onOpenChange}
      onSendEmail={onSendEmail}
      doc={{
        docType: "QUOTE",
        docCode: snapshot?.order_code || order.order_code,
        version: snapshot?.version || targetQuote?.version || 1,
        issuedAt: snapshot?.issued_at || targetQuote?.created_at || order.created_at,
        validUntil: snapshot?.valid_until || targetQuote?.valid_until || null,
        customerName: snapshot?.customer_name || order.customer_name,
        customerPhone: snapshot?.customer_phone || order.customer_phone,
        customerEmail: snapshot?.customer_email || order.customer_email,
        customerAddress: snapshot?.address || order.address,
        items: mappedItems,
        subtotalVnd,
        discountVnd,
        shippingFeeVnd: 0,
        vatPercentBps: Math.round(vatPercent * 100),
        vatVnd,
        totalVnd,
        notes: previewBreakdown?.notes ?? snapshot?.notes ?? targetQuote?.notes ?? order.requirement_note,
        staffName: snapshot?.assigned_staff_name || order.assigned_staff_name,
      }}
    />
  );
}
