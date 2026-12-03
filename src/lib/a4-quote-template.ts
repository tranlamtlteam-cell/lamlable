import { formatVnd, numberToVietnameseWords } from "./vn-money";

export interface A4QuoteLine {
  id?: string;
  product_name: string;
  material?: string | null;
  dimensions?: string | null;
  unit?: string | null;
  custom_specs?: string | null;
  quantity_value: number;
  original_unit_price_vnd?: number;
  unit_price_vnd: number;
  line_total_vnd: number;
}

export interface A4QuoteDocData {
  docType?: string;
  docCode: string;
  version?: number;
  status?: string;
  issuedAt?: string;
  validUntil?: string | null;
  customerName: string;
  customerCompany?: string | null;
  customerContact?: string | null;
  customerPhone: string;
  customerEmail?: string | null;
  customerAddress?: string | null;
  customerTaxCode?: string | null;
  items: A4QuoteLine[];
  subtotalVnd: number;
  discountVnd: number;
  shippingFeeVnd?: number;
  vatPercentBps: number;
  vatVnd: number;
  totalVnd: number;
  notes?: string | null;
  staffName?: string | null;
}

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateVi(iso?: string | null): string {
  if (!iso) return new Date().toLocaleDateString("vi-VN");
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString("vi-VN");
}

export function buildA4QuoteBodyHtml(doc: A4QuoteDocData, settings: Record<string, string> = {}): string {
  const primary = settings.quote_primary_color || "#0f2942";
  const gold = "#c59b4f";
  const brandName = settings.brand_name || "LAMLABLE";
  const logoUrl = settings.logo_url || "/lamlable-logo.jpg";
  const vatPct = doc.vatPercentBps ? doc.vatPercentBps / 100 : 0;

  const rowsHtml = (doc.items || [])
    .map((it, idx) => {
      const specs = [it.material && `Chất liệu: ${it.material}`, it.dimensions && `KT: ${it.dimensions}`, it.custom_specs]
        .filter(Boolean)
        .map(escapeHtml)
        .join(" · ");
      const origHtml =
        it.original_unit_price_vnd && it.original_unit_price_vnd > it.unit_price_vnd
          ? `<div class="orig-price">${escapeHtml(formatVnd(it.original_unit_price_vnd))}</div>`
          : "";
      return `
        <tr>
          <td class="c-center">${idx + 1}</td>
          <td>
            <div class="prod-name">${escapeHtml(it.product_name)}</div>
            ${specs ? `<div class="prod-specs">${specs}</div>` : ""}
          </td>
          <td class="c-center">${escapeHtml(it.quantity_value.toLocaleString("vi-VN"))} ${escapeHtml(it.unit || "cái")}</td>
          <td class="c-right">${origHtml}<span class="price-val">${escapeHtml(formatVnd(it.unit_price_vnd))}</span></td>
          <td class="c-right c-bold">${escapeHtml(formatVnd(it.line_total_vnd))}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <div class="a4-sheet">
      <header class="doc-header" style="border-bottom-color: ${escapeHtml(primary)};">
        <div class="brand-block">
          <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brandName)}" class="brand-logo" />
          <div class="brand-info">
            <h1 style="color: ${escapeHtml(primary)};">${escapeHtml(brandName)}</h1>
            ${settings.brand_tagline ? `<p class="tagline">${escapeHtml(settings.brand_tagline)}</p>` : ""}
            ${settings.company_address ? `<p>Địa chỉ: ${escapeHtml(settings.company_address)}</p>` : ""}
            <p>
              ${settings.hotline ? `Hotline: <strong>${escapeHtml(settings.hotline)}</strong>` : ""}
              ${settings.contact_email ? `${settings.hotline ? " &nbsp;|&nbsp; " : ""}Email: ${escapeHtml(settings.contact_email)}` : ""}
            </p>
            <p>
              Website: ${escapeHtml(settings.company_website || "https://lamlable.com")}
              ${settings.company_tax_code ? ` &nbsp;|&nbsp; MST: ${escapeHtml(settings.company_tax_code)}` : ""}
            </p>
          </div>
        </div>
        <div class="title-block">
          <div class="doc-title" style="color: ${escapeHtml(primary)};">BẢNG BÁO GIÁ</div>
          <div class="gold-bar" style="background: ${gold};"></div>
          <p class="meta-line">Mã đơn / Báo giá: <strong>${escapeHtml(doc.docCode)}</strong>${doc.version ? ` <span class="ver-badge">V${doc.version}</span>` : ""}</p>
          <p class="meta-line">Ngày lập: <strong>${escapeHtml(formatDateVi(doc.issuedAt))}</strong></p>
          ${doc.validUntil ? `<p class="meta-line">Hiệu lực đến: <strong>${escapeHtml(formatDateVi(doc.validUntil))}</strong></p>` : ""}
        </div>
      </header>

      <section class="customer-box" style="border-left-color: ${escapeHtml(primary)};">
        <div class="cust-grid">
          <div><span class="lbl">Kính gửi:</span> <strong>${escapeHtml(doc.customerCompany || doc.customerName)}</strong></div>
          <div><span class="lbl">Điện thoại:</span> <strong>${escapeHtml(doc.customerPhone)}</strong></div>
          ${doc.customerEmail ? `<div><span class="lbl">Email:</span> ${escapeHtml(doc.customerEmail)}</div>` : ""}
          ${doc.customerTaxCode ? `<div><span class="lbl">Mã số thuế:</span> ${escapeHtml(doc.customerTaxCode)}</div>` : ""}
          ${doc.customerAddress ? `<div class="full-col"><span class="lbl">Địa chỉ giao hàng:</span> ${escapeHtml(doc.customerAddress)}</div>` : ""}
        </div>
      </section>

      <table class="items-table">
        <thead>
          <tr style="background: ${escapeHtml(primary)}; color: #ffffff;">
            <th style="width: 6%;" class="c-center">STT</th>
            <th style="width: 44%;">Sản phẩm &amp; Quy cách in</th>
            <th style="width: 12%;" class="c-center">Số lượng</th>
            <th style="width: 17%;" class="c-right">Đơn giá</th>
            <th style="width: 21%;" class="c-right">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || `<tr><td colspan="5" class="c-center" style="padding: 16px; color: #64748b;">Chưa có sản phẩm trong báo giá</td></tr>`}
        </tbody>
      </table>

      <section class="summary-wrap avoid-break">
        <div class="words-box">
          <div class="words-label">Bằng chữ:</div>
          <div class="words-val">${escapeHtml(numberToVietnameseWords(doc.totalVnd))}</div>
          ${doc.notes ? `<div class="notes-box"><strong>Ghi chú &amp; Điều khoản:</strong> ${escapeHtml(doc.notes)}</div>` : ""}
        </div>
        <table class="totals-table">
          <tr>
            <td>Tạm tính:</td>
            <td class="c-right">${escapeHtml(formatVnd(doc.subtotalVnd))}</td>
          </tr>
          ${
            doc.discountVnd > 0
              ? `<tr>
                  <td>Chiết khấu / Giảm giá:</td>
                  <td class="c-right" style="color: #047857;">-${escapeHtml(formatVnd(doc.discountVnd))}</td>
                </tr>`
              : ""
          }
          ${
            vatPct > 0
              ? `<tr>
                  <td>Thuế GTGT (VAT ${vatPct}%):</td>
                  <td class="c-right">${escapeHtml(formatVnd(doc.vatVnd))}</td>
                </tr>`
              : ""
          }
          <tr class="grand-total" style="background: ${escapeHtml(primary)}; color: #ffffff;">
            <td>TỔNG THANH TOÁN:</td>
            <td class="c-right">${escapeHtml(formatVnd(doc.totalVnd))}</td>
          </tr>
        </table>
      </section>

      <section class="sign-grid avoid-break">
        <div class="sign-col">
          <p class="sign-title">ĐẠI DIỆN KHÁCH HÀNG</p>
          <p class="sign-sub">(Ký, ghi rõ họ tên)</p>
          <div class="sign-space"></div>
        </div>
        <div class="sign-col">
          <p class="sign-title">ĐẠI DIỆN ${escapeHtml(brandName)}</p>
          <p class="sign-sub">(Ký, đóng dấu / Xác nhận)</p>
          <div class="sign-space"></div>
          ${doc.staffName ? `<p class="staff-name">${escapeHtml(doc.staffName)}</p>` : ""}
        </div>
      </section>

      <footer class="doc-footer avoid-break">
        ${escapeHtml(brandName)} — Giải pháp in tem nhãn &amp; bao bì chuyên nghiệp · Cảm ơn Quý khách đã tin tưởng hợp tác!
      </footer>
    </div>
  `;
}

export const A4_QUOTE_CSS = `
  @page {
    size: A4 portrait;
    margin: 12mm 14mm;
  }
  * {
    box-sizing: border-box;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
    font-family: 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    font-size: 10pt;
    line-height: 1.45;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .a4-sheet {
    width: 100%;
    max-width: 100%;
    margin: 0;
    padding: 0;
    background: #ffffff;
  }
  .doc-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 12px;
    border-bottom: 2.5px solid #0f2942;
    margin-bottom: 14px;
  }
  .brand-block {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    flex: 1;
    min-width: 0;
  }
  .brand-logo {
    width: 60px;
    height: 60px;
    object-fit: cover;
    border-radius: 8px;
    border: 1px solid #e2e8f0;
    flex-shrink: 0;
  }
  .brand-info h1 {
    margin: 0 0 2px 0;
    font-size: 15pt;
    font-weight: 800;
    letter-spacing: 0.3px;
    text-transform: uppercase;
  }
  .brand-info p {
    margin: 1px 0;
    font-size: 8.8pt;
    color: #475569;
  }
  .brand-info .tagline {
    font-weight: 600;
    color: #1e293b;
  }
  .title-block {
    text-align: right;
    flex-shrink: 0;
    min-width: 185px;
  }
  .doc-title {
    font-size: 17pt;
    font-weight: 800;
    letter-spacing: 0.5px;
    line-height: 1.15;
  }
  .gold-bar {
    height: 3px;
    width: 68px;
    margin: 5px 0 7px auto;
    border-radius: 2px;
  }
  .meta-line {
    margin: 2px 0;
    font-size: 9pt;
    color: #334155;
  }
  .ver-badge {
    display: inline-block;
    background: #fef3c7;
    color: #92400e;
    border: 1px solid #f59e0b;
    border-radius: 4px;
    padding: 0 5px;
    font-size: 8pt;
    font-weight: 700;
    margin-left: 4px;
  }
  .customer-box {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 4px solid #0f2942;
    border-radius: 6px;
    padding: 10px 14px;
    margin-bottom: 14px;
  }
  .cust-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5px 18px;
    font-size: 9.5pt;
  }
  .cust-grid .full-col {
    grid-column: 1 / -1;
  }
  .cust-grid .lbl {
    color: #475569;
  }
  .items-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: 14px;
    font-size: 9.5pt;
  }
  .items-table thead {
    display: table-header-group;
  }
  .items-table th {
    padding: 8px 8px;
    font-size: 9pt;
    font-weight: 700;
    text-align: left;
    border: 1px solid #0f2942;
  }
  .items-table td {
    padding: 8px 8px;
    border: 1px solid #cbd5e1;
    vertical-align: top;
    word-wrap: break-word;
  }
  .items-table tbody tr:nth-child(even) {
    background: #f8fafc;
  }
  .items-table tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .prod-name {
    font-weight: 700;
    color: #0f172a;
  }
  .prod-specs {
    margin-top: 2px;
    font-size: 8.5pt;
    color: #475569;
  }
  .orig-price {
    font-size: 8pt;
    color: #94a3b8;
    text-decoration: line-through;
  }
  .c-center { text-align: center !important; }
  .c-right { text-align: right !important; }
  .c-bold { font-weight: 700; }
  .summary-wrap {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 18px;
  }
  .words-box {
    flex: 1;
    min-width: 0;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 9px 12px;
    font-size: 9pt;
  }
  .words-label {
    color: #64748b;
    font-size: 8.5pt;
  }
  .words-val {
    font-weight: 700;
    font-style: italic;
    color: #0f2942;
    margin-top: 2px;
  }
  .notes-box {
    margin-top: 8px;
    padding-top: 7px;
    border-top: 1px dashed #cbd5e1;
    color: #334155;
    font-size: 8.8pt;
    white-space: pre-line;
  }
  .totals-table {
    width: 310px;
    flex-shrink: 0;
    border-collapse: collapse;
    font-size: 9.5pt;
  }
  .totals-table td {
    padding: 6px 10px;
    border: 1px solid #cbd5e1;
  }
  .totals-table td:last-child {
    white-space: nowrap;
  }
  .totals-table .grand-total td {
    font-weight: 800;
    font-size: 10pt;
    border-color: #0f2942;
    padding: 8px 10px;
    white-space: nowrap;
  }
  .sign-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 24px;
    margin-top: 14px;
    padding-top: 10px;
  }
  .sign-col {
    text-align: center;
  }
  .sign-title {
    margin: 0;
    font-weight: 700;
    font-size: 9.5pt;
    color: #0f2942;
  }
  .sign-sub {
    margin: 2px 0 0 0;
    font-size: 8.5pt;
    color: #64748b;
    font-style: italic;
  }
  .sign-space {
    height: 62px;
  }
  .staff-name {
    margin: 0;
    font-weight: 600;
    font-size: 9.5pt;
  }
  .doc-footer {
    margin-top: 16px;
    padding-top: 8px;
    border-top: 1px solid #e2e8f0;
    text-align: center;
    font-size: 8.5pt;
    color: #64748b;
  }
  .avoid-break {
    break-inside: avoid;
    page-break-inside: avoid;
  }
`;

export function buildA4QuoteHtml(doc: A4QuoteDocData, settings: Record<string, string> = {}): string {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Bảng Báo Giá - ${escapeHtml(doc.docCode)}</title>
  <style>${A4_QUOTE_CSS}</style>
</head>
<body>
  ${buildA4QuoteBodyHtml(doc, settings)}
</body>
</html>`;
}
