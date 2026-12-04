import type { InvoiceRecord } from "./schema";

function escapePdf(text: string): string {
  if (!text) return "";
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[\r\n\t]/g, " ");
}

function wrapText(text: string, maxChars: number = 38): string[] {
  if (!text) return ["—"];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    if (!word) continue;
    if (word.length > maxChars) {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = "";
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.substring(i, i + maxChars));
      }
      continue;
    }

    if (!currentLine) {
      currentLine = word;
    } else if ((currentLine + " " + word).length <= maxChars) {
      currentLine += " " + word;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }

  if (currentLine) lines.push(currentLine);
  return lines.length > 0 ? lines : ["—"];
}

/**
 * Builds an A4 portrait PDF (595 x 842 pt) for an invoice.
 */
export function buildInvoicePdf(invoice: InvoiceRecord, logoJpegBytes?: Uint8Array | null): Uint8Array {
  const pageWidth = 595;
  const pageHeight = 842;

  // Margins
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2; // 515 pt

  const streams: string[] = [];

  // 1. Draw Page Background
  streams.push(`
    q
    0.985 0.990 0.995 rg
    0 0 ${pageWidth} ${pageHeight} re f
    Q
  `);

  // 2. Invoice Document Container Card
  const cardX = marginX;
  const cardY = 35;
  const cardWidth = contentWidth;
  const cardHeight = pageHeight - 70; // 772 pt

  streams.push(`
    q
    1 1 1 rg
    ${cardX} ${cardY} ${cardWidth} ${cardHeight} re f
    0.80 0.84 0.88 RG
    1 w
    ${cardX} ${cardY} ${cardWidth} ${cardHeight} re S
    Q
  `);

  // 3. Top Decorative Accent Bar
  const isB2B = invoice.billType === "b2b";
  const headerBarHeight = 6;
  const headerBarY = cardY + cardHeight - headerBarHeight;
  streams.push(`
    q
    0.051 0.580 0.533 rg
    ${cardX} ${headerBarY} ${cardWidth} ${headerBarHeight} re f
    Q
  `);

  let currentY = cardY + cardHeight - 35;

  // 4. Logo + Header Info
  const hasLogo = !!logoJpegBytes && logoJpegBytes.length > 0;
  if (hasLogo) {
    streams.push(`
      q
      38 0 0 38 ${cardX + 20} ${currentY - 26} cm
      /Im1 Do
      Q
    `);
  }

  const headerLeftX = hasLogo ? cardX + 68 : cardX + 20;

  // Business Name
  const safeBusinessName = escapePdf(invoice.businessName || "TGSoft Platform");
  streams.push(`
    BT
    /F2 15 Tf
    0.059 0.090 0.165 rg
    ${headerLeftX} ${currentY} Td
    (${safeBusinessName}) Tj
    ET
  `);

  // Invoice Title Right Aligned
  const invoiceTitle = isB2B ? "TAX INVOICE (B2B)" : "RETAIL INVOICE";
  streams.push(`
    BT
    /F2 14 Tf
    0.051 0.580 0.533 rg
    ${cardX + cardWidth - 190} ${currentY} Td
    (${invoiceTitle}) Tj
    ET
  `);

  currentY -= 16;

  // Shop ID & Owner
  const safeShop = escapePdf(invoice.shopId ? `Shop ID: ${invoice.shopId}` : "");
  const safeOwner = escapePdf(invoice.ownerName ? `Proprietor: ${invoice.ownerName}` : "");
  streams.push(`
    BT
    /F1 9 Tf
    0.392 0.455 0.545 rg
    ${headerLeftX} ${currentY} Td
    (${safeShop} · ${safeOwner}) Tj
    ET
  `);

  // Invoice Number Right Aligned
  const safeInvNo = escapePdf(invoice.invoiceNumber || "—");
  streams.push(`
    BT
    /F2 10 Tf
    0.059 0.090 0.165 rg
    ${cardX + cardWidth - 190} ${currentY} Td
    (Invoice No: ${safeInvNo}) Tj
    ET
  `);

  currentY -= 16;

  // Date
  const safeDate = invoice.date ? escapePdf(new Date(invoice.date).toLocaleDateString("en-IN")) : "—";
  streams.push(`
    BT
    /F1 9 Tf
    0.392 0.455 0.545 rg
    ${cardX + cardWidth - 190} ${currentY} Td
    (Date: ${safeDate}) Tj
    ET
  `);

  currentY -= 20;

  // Header separator line
  streams.push(`
    q
    0.886 0.910 0.941 RG
    1 w
    ${cardX + 20} ${currentY} m
    ${cardX + cardWidth - 20} ${currentY} l
    S
    Q
  `);

  currentY -= 20;

  // 5. Bill To Box (Customer Information)
  const billToY = currentY - 58;
  streams.push(`
    q
    0.970 0.980 0.990 rg
    ${cardX + 20} ${billToY} ${cardWidth - 40} 58 re f
    0.85 0.88 0.92 RG
    0.8 w
    ${cardX + 20} ${billToY} ${cardWidth - 40} 58 re S
    Q
  `);

  streams.push(`
    BT
    /F2 9.5 Tf
    0.051 0.580 0.533 rg
    ${cardX + 32} ${billToY + 42} Td
    (BILLED TO / CUSTOMER DETAILS) Tj
    ET
  `);

  const safeCustName = escapePdf(invoice.customerName || "Walk-in Customer");
  const safePhone = escapePdf(invoice.customerPhone || "—");
  const safeEmail = invoice.customerEmail ? ` · ${escapePdf(invoice.customerEmail)}` : "";
  streams.push(`
    BT
    /F2 9 Tf
    0.059 0.090 0.165 rg
    ${cardX + 32} ${billToY + 28} Td
    (${safeCustName}  |  Phone: ${safePhone}${safeEmail}) Tj
    ET
  `);

  let b2bLine = "";
  if (invoice.gstNumber) b2bLine += `GSTIN: ${escapePdf(invoice.gstNumber)}  `;
  if (invoice.panNumber) b2bLine += `PAN: ${escapePdf(invoice.panNumber)}  `;
  if (invoice.customerAddress) b2bLine += `Address: ${escapePdf(invoice.customerAddress)}`;
  if (!b2bLine) b2bLine = `Payment: ${escapePdf(invoice.paymentMethod || "Cash")} (${escapePdf(invoice.paymentStatus || "completed")})`;

  streams.push(`
    BT
    /F1 8.5 Tf
    0.392 0.455 0.545 rg
    ${cardX + 32} ${billToY + 14} Td
    (${b2bLine.substring(0, 85)}) Tj
    ET
  `);

  currentY = billToY - 24;

  // 6. Items Table
  // Columns:
  // # (width 25): cardX + 20
  // Item Description (width 220): cardX + 50
  // Qty (width 50, right): cardX + 275
  // Price (width 60, right): cardX + 335
  // Disc (width 50, right): cardX + 395
  // Total (width 65, right): cardX + 450
  const thY = currentY;
  streams.push(`
    q
    0.93 0.95 0.97 rg
    ${cardX + 20} ${thY - 6} ${cardWidth - 40} 20 re f
    0.80 0.84 0.88 RG
    0.5 w
    ${cardX + 20} ${thY - 6} ${cardWidth - 40} 20 re S
    Q
  `);

  streams.push(`
    BT
    /F2 8.5 Tf
    0.059 0.090 0.165 rg
    ${cardX + 28} ${thY} Td (#) Tj
    ET
    BT
    /F2 8.5 Tf
    0.059 0.090 0.165 rg
    ${cardX + 56} ${thY} Td (Item Description) Tj
    ET
    BT
    /F2 8.5 Tf
    0.059 0.090 0.165 rg
    ${cardX + 285} ${thY} Td (Qty) Tj
    ET
    BT
    /F2 8.5 Tf
    0.059 0.090 0.165 rg
    ${cardX + 345} ${thY} Td (Rate) Tj
    ET
    BT
    /F2 8.5 Tf
    0.059 0.090 0.165 rg
    ${cardX + 400} ${thY} Td (Disc) Tj
    ET
    BT
    /F2 8.5 Tf
    0.059 0.090 0.165 rg
    ${cardX + 455} ${thY} Td (Total) Tj
    ET
  `);

  currentY = thY - 24;

  const items = invoice.items || [];
  let itemIndex = 1;

  for (const item of items) {
    const rawQty = Math.max(1, Number(item.quantity) || 1);
    const rawPrice = Math.max(0, Number(item.sellingPrice ?? item.price) || 0);
    const rawDisc = Math.max(0, Number(item.discount) || 0);
    const lineTotal = Number(((rawQty * rawPrice) - rawDisc).toFixed(2));

    const wrappedName = wrapText(item.productName || "Product", 32);
    const rowHeight = Math.max(wrappedName.length * 12 + 6, 20);

    // Row separator
    streams.push(`
      q
      0.90 0.92 0.94 RG
      0.5 w
      ${cardX + 20} ${currentY - rowHeight + 10} m
      ${cardX + cardWidth - 20} ${currentY - rowHeight + 10} l
      S
      Q
    `);

    // Item #
    streams.push(`
      BT
      /F1 8.5 Tf
      0.392 0.455 0.545 rg
      ${cardX + 28} ${currentY} Td (${itemIndex}) Tj
      ET
    `);

    // Name lines
    let nameY = currentY;
    for (const line of wrappedName) {
      streams.push(`
        BT
        /F2 8.5 Tf
        0.059 0.090 0.165 rg
        ${cardX + 56} ${nameY} Td (${escapePdf(line)}) Tj
        ET
      `);
      nameY -= 12;
    }

    // Qty
    streams.push(`
      BT
      /F1 8.5 Tf
      0.059 0.090 0.165 rg
      ${cardX + 290} ${currentY} Td (${rawQty}) Tj
      ET
    `);

    // Rate
    streams.push(`
      BT
      /F1 8.5 Tf
      0.059 0.090 0.165 rg
      ${cardX + 340} ${currentY} Td (${rawPrice.toFixed(2)}) Tj
      ET
    `);

    // Discount
    streams.push(`
      BT
      /F1 8.5 Tf
      0.392 0.455 0.545 rg
      ${cardX + 400} ${currentY} Td (${rawDisc > 0 ? rawDisc.toFixed(2) : "—"}) Tj
      ET
    `);

    // Total
    streams.push(`
      BT
      /F2 8.5 Tf
      0.059 0.090 0.165 rg
      ${cardX + 450} ${currentY} Td (${lineTotal.toFixed(2)}) Tj
      ET
    `);

    currentY -= rowHeight;
    itemIndex++;
    if (currentY < cardY + 160) break; // page break boundary safety
  }

  currentY -= 10;

  // 7. Totals & Tax Breakdown Block
  const totalsBoxWidth = 220;
  const totalsBoxX = cardX + cardWidth - totalsBoxWidth - 20;
  const totalsBoxY = currentY - 95;

  streams.push(`
    q
    0.98 0.99 1.0 rg
    ${totalsBoxX} ${totalsBoxY} ${totalsBoxWidth} 95 re f
    0.85 0.88 0.92 RG
    0.8 w
    ${totalsBoxX} ${totalsBoxY} ${totalsBoxWidth} 95 re S
    Q
  `);

  const numSubtotal = Number(invoice.subtotal) || 0;
  const numDiscount = Number(invoice.totalDiscount || invoice.discount) || 0;
  const numGst = Number(invoice.totalGst || 0);
  const gstRate = Number(invoice.gst) || 0;
  const numGrand = Number(invoice.grandTotal) || 0;

  const tLines: Array<{ label: string; val: string; bold?: boolean; color?: string }> = [
    { label: "Items Subtotal:", val: `INR ${numSubtotal.toFixed(2)}` },
    { label: "Total Discount:", val: numDiscount > 0 ? `- INR ${numDiscount.toFixed(2)}` : "INR 0.00" },
    { label: `GST (${gstRate}%):`, val: `+ INR ${numGst.toFixed(2)}` },
    { label: "Grand Total:", val: `INR ${numGrand.toFixed(2)}`, bold: true, color: "0.051 0.580 0.533 rg" },
  ];

  let tY = totalsBoxY + 76;
  for (const tl of tLines) {
    streams.push(`
      BT
      ${tl.bold ? "/F2 9.5" : "/F1 8.5"} Tf
      ${tl.color || "0.059 0.090 0.165 rg"}
      ${totalsBoxX + 12} ${tY} Td (${escapePdf(tl.label)}) Tj
      ET
      BT
      ${tl.bold ? "/F2 9.5" : "/F1 8.5"} Tf
      ${tl.color || "0.059 0.090 0.165 rg"}
      ${totalsBoxX + totalsBoxWidth - 85} ${tY} Td (${escapePdf(tl.val)}) Tj
      ET
    `);
    tY -= 20;
  }

  // Left note box beside totals
  const noteBoxWidth = totalsBoxX - cardX - 30;
  const noteBoxY = totalsBoxY;
  streams.push(`
    q
    0.96 0.98 0.98 rg
    ${cardX + 20} ${noteBoxY} ${noteBoxWidth} 95 re f
    0.80 0.90 0.88 RG
    0.8 w
    ${cardX + 20} ${noteBoxY} ${noteBoxWidth} 95 re S
    Q
    BT
    /F2 8.5 Tf
    0.051 0.580 0.533 rg
    ${cardX + 30} ${noteBoxY + 76} Td (Payment & Verification Status) Tj
    ET
    BT
    /F1 8 Tf
    0.392 0.455 0.545 rg
    ${cardX + 30} ${noteBoxY + 60} Td (Payment Method: ${escapePdf(invoice.paymentMethod || "Cash")}) Tj
    ET
    BT
    /F1 8 Tf
    0.392 0.455 0.545 rg
    ${cardX + 30} ${noteBoxY + 46} Td (Status: ${escapePdf((invoice.paymentStatus || "completed").toUpperCase())}) Tj
    ET
    BT
    /F1 8 Tf
    0.392 0.455 0.545 rg
    ${cardX + 30} ${noteBoxY + 32} Td (Creator: ${escapePdf(invoice.createdBy === "super_admin" ? "Super Admin" : "Business Owner")}) Tj
    ET
    BT
    /F1 7.5 Tf
    0.50 0.55 0.60 rg
    ${cardX + 30} ${noteBoxY + 16} Td (Computer-generated invoice recorded on TGSoft Central Ledger.) Tj
    ET
  `);

  // 8. Footer Attestation
  streams.push(`
    BT
    /F1 7.5 Tf
    0.55 0.60 0.65 rg
    ${cardX + 90} ${cardY + 14} Td
    (TGSoft Platform - Smart Business Management & Centralized Billing - Valid without physical signature.) Tj
    ET
  `);

  const streamContent = streams.join("\n");
  const streamLength = Buffer.byteLength(streamContent, "latin1");

  let pdf = `%PDF-1.4\n`;
  const offsets: number[] = [0];

  function addObject(content: string) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += content + "\n";
  }

  // 1: Catalog
  addObject(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`);

  // 2: Pages
  addObject(`2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj`);

  // 3: Page (A4: 595 x 842 pt)
  const resourceXObject = hasLogo ? `/XObject << /Im1 6 0 R >>` : "";
  addObject(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 7 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> ${resourceXObject} >> >>\nendobj`);

  // 4: Font F1 (Helvetica)
  addObject(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`);

  // 5: Font F2 (Helvetica-Bold)
  addObject(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj`);

  // 6: Image XObject
  if (hasLogo && logoJpegBytes) {
    const imgLen = logoJpegBytes.length;
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `6 0 obj\n<< /Type /XObject /Subtype /Image /Width 120 /Height 120 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgLen} >>\nstream\n`;
    const beforeStream = Buffer.from(pdf, "latin1");
    const streamBuf = Buffer.from(logoJpegBytes);
    const afterStream = Buffer.from("\nendstream\nendobj\n", "latin1");
    const totalBuf = Buffer.concat([beforeStream, streamBuf, afterStream]);
    pdf = totalBuf.toString("latin1");
  } else {
    addObject(`6 0 obj\n<< >>\nendobj`);
  }

  // 7: Contents Stream
  addObject(`7 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamContent}\nendstream\nendobj`);

  // XREF Table
  const startXref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 8\n0000000000 65535 f \n`;
  for (let i = 1; i <= 7; i++) {
    const off = String(offsets[i]).padStart(10, "0");
    pdf += `${off} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;

  const finalBuf = Buffer.from(pdf, "latin1");
  return new Uint8Array(finalBuf);
}

/**
 * Generates an A4 PDF Blob for the invoice.
 */
export async function generateInvoicePdfBlob(invoice: InvoiceRecord): Promise<Blob> {
  let logoBytes: Uint8Array | null = null;
  try {
    const res = await fetch("/tg%20logo.jpeg");
    if (res.ok) {
      const arrayBuffer = await res.arrayBuffer();
      logoBytes = new Uint8Array(arrayBuffer);
    }
  } catch (err) {
    console.warn("Logo could not be fetched for Invoice PDF, generating without logo:", err);
  }

  const pdfBytes = buildInvoicePdf(invoice, logoBytes);
  return new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" });
}

/**
 * Downloads invoice PDF directly in the browser.
 */
export async function downloadInvoicePdf(invoice: InvoiceRecord): Promise<void> {
  const blob = await generateInvoicePdfBlob(invoice);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeNum = (invoice.invoiceNumber || "invoice").replace(/[^a-zA-Z0-9-_]/g, "_");
  a.download = `TGSoft-Invoice-${safeNum}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
