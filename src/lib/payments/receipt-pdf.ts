// Client-side pure PDF generator for TGSoft Payment Receipts
// Generates standard A4 portrait PDF (595 x 842 points) without external heavy dependencies.

export interface ReceiptData {
  receiptNumber: string;
  receivedFrom: string;
  businessName: string;
  paymentDate: string;
  paymentMethod: string;
  transactionId: string;
  amount: string | number;
  currency?: string;
  status?: string;
  receivedBy?: string;
}

function escapePdf(text: string): string {
  if (!text) return "";
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[\r\n\t]/g, " ");
}

/**
 * Splits text into lines that fit within maxChars per line without overflowing.
 */
function wrapText(text: string, maxChars: number = 38): string[] {
  if (!text) return ["—"];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    if (!word) continue;
    // If a single word exceeds maxChars, break it up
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

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : ["—"];
}

/**
 * Generates an A4 portrait PDF binary string for a Payment Receipt.
 * Page size: A4 = 595.28 x 841.89 pt (595 x 842).
 * Centered professional card layout with clean borders, header, metadata rows, and attestation.
 */
export function buildReceiptPdf(data: ReceiptData, logoJpegBytes?: Uint8Array | null): Uint8Array {
  const safeReceiptNo = escapePdf(data.receiptNumber || "—");
  const safeReceivedFrom = data.receivedFrom || "—";
  // Clean business name only - absolutely NO internal shop IDs or UIDs
  const safeBusinessName = data.businessName || "—";
  const safeDate = escapePdf(data.paymentDate || "—");
  const safeMethod = escapePdf((data.paymentMethod || "—").toUpperCase());
  const safeTxnId = escapePdf(data.transactionId || "—");
  const numAmount = typeof data.amount === "number" ? data.amount : parseFloat(String(data.amount || 0));
  const formattedAmount = isNaN(numAmount) ? "0.00" : numAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const safeAmount = `INR ${formattedAmount}`;
  const safeReceivedBy = escapePdf(data.receivedBy || "TGSoft Super Admin Platform");

  // Page dimensions: A4 portrait
  const pageWidth = 595;
  const pageHeight = 842;

  // Receipt Card dimensions (centered on A4 page)
  const cardWidth = 475;
  const cardHeight = 640;
  const cardX = (pageWidth - cardWidth) / 2; // 60
  const cardY = (pageHeight - cardHeight) / 2; // 101

  // Color palette (RGB normalized 0.0 - 1.0)
  // Primary Teal: #0d9488 -> 0.051, 0.580, 0.533
  // Dark text: #0f172a -> 0.059, 0.090, 0.165
  // Muted text: #64748b -> 0.392, 0.455, 0.545
  // Card BG: #ffffff -> 1, 1, 1
  // Header accent bar: #0f766e -> 0.059, 0.463, 0.431
  // Row line: #e2e8f0 -> 0.886, 0.910, 0.941
  // Card Border: #cbd5e1 -> 0.796, 0.835, 0.882
  // Page BG: #f8fafc -> 0.973, 0.980, 0.988

  const streams: string[] = [];

  // 1. Draw Page Background
  streams.push(`
    q
    0.973 0.980 0.988 rg
    0 0 ${pageWidth} ${pageHeight} re f
    Q
  `);

  // 2. Draw Receipt Card Background with rounded shadow effect
  streams.push(`
    q
    0.88 0.91 0.94 rg
    ${cardX + 2} ${cardY - 3} ${cardWidth} ${cardHeight} re f
    1 1 1 rg
    ${cardX} ${cardY} ${cardWidth} ${cardHeight} re f
    0.796 0.835 0.882 RG
    1 w
    ${cardX} ${cardY} ${cardWidth} ${cardHeight} re S
    Q
  `);

  // 3. Card Top Header Decorative Bar
  const headerBarHeight = 6;
  const headerBarY = cardY + cardHeight - headerBarHeight;
  streams.push(`
    q
    0.051 0.580 0.533 rg
    ${cardX} ${headerBarY} ${cardWidth} ${headerBarHeight} re f
    Q
  `);

  // 4. Header Content: Logo + "TGSoft Platform Receipt" + Receipt #
  // Notice: Unwanted subtitle "Official Super Admin Manual Payment Voucher" is COMPLETELY REMOVED.
  let currentY = cardY + cardHeight - 38;

  // If Logo is present, draw it on the left/top
  const hasLogo = !!logoJpegBytes && logoJpegBytes.length > 0;
  if (hasLogo) {
    // 40x40 logo at cardX + 24, currentY - 32
    streams.push(`
      q
      40 0 0 40 ${cardX + 24} ${currentY - 30} cm
      /Im1 Do
      Q
    `);
  }

  const titleX = hasLogo ? cardX + 74 : cardX + 24;

  streams.push(`
    BT
    /F2 18 Tf
    0.051 0.580 0.533 rg
    ${titleX} ${currentY - 14} Td
    (TGSoft Platform Receipt) Tj
    ET
  `);

  // Right-aligned Receipt Number badge
  streams.push(`
    BT
    /F2 11 Tf
    0.059 0.090 0.165 rg
    ${cardX + cardWidth - 165} ${currentY - 14} Td
    (RECEIPT: ${safeReceiptNo}) Tj
    ET
  `);

  currentY -= 48;

  // Separator line under header
  streams.push(`
    q
    0.886 0.910 0.941 RG
    1 w
    ${cardX + 20} ${currentY} m
    ${cardX + cardWidth - 20} ${currentY} l
    S
    Q
  `);

  currentY -= 24;

  // 5. Data Rows Table
  // Left Label column: cardX + 24 (width 140)
  // Right Value column: cardX + 175 (width 275) - nicely wrapped, no horizontal overflow!
  const labelX = cardX + 24;
  const valX = cardX + 175;

  const rows: Array<{ label: string; text: string; isBold?: boolean; isAmount?: boolean }> = [
    { label: "Receipt Number", text: safeReceiptNo, isBold: true },
    { label: "Received From", text: safeReceivedFrom },
    { label: "Business / Shop", text: safeBusinessName, isBold: true },
    { label: "Payment Date", text: safeDate },
    { label: "Payment Method", text: safeMethod },
    { label: "Transaction ID", text: safeTxnId },
    { label: "Amount Paid", text: safeAmount, isBold: true, isAmount: true },
    { label: "Payment Status", text: "CONFIRMED & COMPLETED" },
  ];

  for (const row of rows) {
    const wrappedLines = wrapText(row.text, 36);
    const lineHeight = 15;
    const blockHeight = Math.max(wrappedLines.length * lineHeight + 12, 32);

    // Subtle alternating row background or border
    streams.push(`
      q
      0.93 0.95 0.97 RG
      0.5 w
      ${cardX + 20} ${currentY - blockHeight + 8} m
      ${cardX + cardWidth - 20} ${currentY - blockHeight + 8} l
      S
      Q
    `);

    // Draw Label
    streams.push(`
      BT
      /F1 10 Tf
      0.392 0.455 0.545 rg
      ${labelX} ${currentY - 4} Td
      (${escapePdf(row.label)}) Tj
      ET
    `);

    // Draw Value (supporting multi-line wrapped text)
    const fontName = row.isBold ? "/F2" : "/F1";
    const fontSize = row.isAmount ? 12 : 10;
    const fontColor = row.isAmount ? "0.051 0.580 0.533 rg" : "0.059 0.090 0.165 rg";

    let lineY = currentY - 4;
    for (const line of wrappedLines) {
      streams.push(`
        BT
        ${fontName} ${fontSize} Tf
        ${fontColor}
        ${valX} ${lineY} Td
        (${escapePdf(line)}) Tj
        ET
      `);
      lineY -= lineHeight;
    }

    currentY -= blockHeight;
  }

  currentY -= 15;

  // 6. Authorized Attestation Box
  const attestationBoxY = currentY - 55;
  streams.push(`
    q
    0.96 0.98 0.98 rg
    ${cardX + 20} ${attestationBoxY} ${cardWidth - 40} 55 re f
    0.80 0.90 0.88 RG
    0.8 w
    ${cardX + 20} ${attestationBoxY} ${cardWidth - 40} 55 re S
    Q
    BT
    /F2 9.5 Tf
    0.051 0.580 0.533 rg
    ${cardX + 32} ${attestationBoxY + 36} Td
    (Official Platform Attestation) Tj
    ET
    BT
    /F1 8.5 Tf
    0.392 0.455 0.545 rg
    ${cardX + 32} ${attestationBoxY + 22} Td
    (This is an official computer-generated receipt issued by ${safeReceivedBy}.) Tj
    ET
    BT
    /F1 8.5 Tf
    0.392 0.455 0.545 rg
    ${cardX + 32} ${attestationBoxY + 10} Td
    (Recorded on the TGSoft Super Admin Central Payment Ledger. Valid without physical signature.) Tj
    ET
  `);

  // 7. Footer text centered
  streams.push(`
    BT
    /F1 8 Tf
    0.55 0.60 0.65 rg
    ${cardX + 90} ${cardY + 14} Td
    (Thank you for choosing TGSoft Platform - Secure Cloud Business Management) Tj
    ET
  `);

  const streamContent = streams.join("\n");
  const streamLength = Buffer.byteLength(streamContent, "latin1");

  // Build PDF Objects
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

  // 4: Font F1 (Helvetica regular)
  addObject(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`);

  // 5: Font F2 (Helvetica-Bold)
  addObject(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj`);

  // 6: Image XObject if logo provided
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

export interface GenerateReceiptPdfOptions {
  receiptNo: string;
  ownerName?: string;
  businessName?: string;
  shopId?: string; // Shop ID is NOT displayed on the receipt PDF to maintain clean customer presentation
  date?: string;
  method?: string;
  transactionReference?: string;
  amount?: string | number;
  currency?: string;
  attestation?: string;
}

/**
 * Generates an A4 portrait PDF Blob for the payment receipt.
 */
export async function generateReceiptPdfBlob(options: GenerateReceiptPdfOptions): Promise<Blob> {
  let logoBytes: Uint8Array | null = null;
  try {
    const res = await fetch("/tg%20logo.jpeg");
    if (res.ok) {
      const arrayBuffer = await res.arrayBuffer();
      logoBytes = new Uint8Array(arrayBuffer);
    }
  } catch (err) {
    console.warn("Logo could not be fetched for PDF receipt, generating without logo:", err);
  }

  const receiptData: ReceiptData = {
    receiptNumber: options.receiptNo,
    receivedFrom: options.ownerName || "—",
    // Ensure clean business name without any shop ID suffix
    businessName: options.businessName || "—",
    paymentDate: options.date || "—",
    paymentMethod: options.method || "—",
    transactionId: options.transactionReference || "—",
    amount: options.amount || "0.00",
    currency: options.currency || "INR",
    receivedBy: options.attestation || "TGSoft Super Admin Platform",
  };

  const pdfBytes = buildReceiptPdf(receiptData, logoBytes);
  return new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" });
}

/**
 * Downloads the receipt PDF for client-side execution.
 * Fetches the existing /tg%20logo.jpeg asset if present in public.
 */
export async function downloadReceiptPdf(data: ReceiptData): Promise<void> {
  let logoBytes: Uint8Array | null = null;
  try {
    const res = await fetch("/tg%20logo.jpeg");
    if (res.ok) {
      const arrayBuffer = await res.arrayBuffer();
      logoBytes = new Uint8Array(arrayBuffer);
    }
  } catch (err) {
    console.warn("Logo could not be fetched for PDF receipt, generating without logo:", err);
  }

  const pdfBytes = buildReceiptPdf(data, logoBytes);
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeNum = (data.receiptNumber || "receipt").replace(/[^a-zA-Z0-9-_]/g, "_");
  a.download = `TGSoft-Payment-Receipt-${safeNum}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
