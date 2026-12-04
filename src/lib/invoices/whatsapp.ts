import type { InvoiceRecord } from "./schema";

export interface WhatsAppShareResult {
  url: string;
  message: string;
  cleanPhone: string;
  hasValidPhone: boolean;
}

/**
 * Normalizes phone number into international format for WhatsApp.
 * Handles 10-digit Indian numbers by prefixing 91.
 */
export function normalizeWhatsAppPhone(phone: string): string {
  if (!phone) return "";
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }
  return digits;
}

/**
 * Formats a clean, readable text message for WhatsApp invoice sharing.
 */
export function formatInvoiceWhatsAppMessage(invoice: InvoiceRecord): string {
  const formattedAmount = (Number(invoice.grandTotal) || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const formattedDate = invoice.date ? new Date(invoice.date).toLocaleDateString("en-IN") : "—";
  const statusLabel = (invoice.paymentStatus || "completed").toUpperCase();

  const lines = [
    `🧾 *TGSoft Tax / Retail Invoice: ${invoice.invoiceNumber}*`,
    `🏢 *Business:* ${invoice.businessName || "TGSoft Platform"}`,
    `👤 *Customer:* ${invoice.customerName || "Customer"}`,
    `📅 *Date:* ${formattedDate}`,
    `💰 *Grand Total:* INR ${formattedAmount}`,
    `💳 *Payment Method:* ${invoice.paymentMethod || "Cash"} (${statusLabel})`,
  ];

  if (invoice.items && invoice.items.length > 0) {
    lines.push(`\n📦 *Items Summary:*`);
    for (const item of invoice.items.slice(0, 5)) {
      const itemPrice = (Number(item.sellingPrice) || 0).toFixed(2);
      lines.push(`• ${item.productName} × ${item.quantity} (₹${itemPrice})`);
    }
    if (invoice.items.length > 5) {
      lines.push(`• ... and ${invoice.items.length - 5} more items`);
    }
  }

  lines.push(`\nThank you for your business!`);
  lines.push(`*Powered by TGSoft Super Admin Platform*`);

  return lines.join("\n");
}

/**
 * Generates WhatsApp share link and details.
 */
export function getWhatsAppShareDetails(invoice: InvoiceRecord): WhatsAppShareResult {
  const cleanPhone = normalizeWhatsAppPhone(invoice.customerPhone);
  const message = formatInvoiceWhatsAppMessage(invoice);
  const encodedText = encodeURIComponent(message);

  const url = cleanPhone.length >= 10
    ? `https://wa.me/${cleanPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;

  return {
    url,
    message,
    cleanPhone,
    hasValidPhone: cleanPhone.length >= 10,
  };
}
