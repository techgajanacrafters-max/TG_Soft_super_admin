import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateInvoiceTotals,
  validateInvoiceCreateInput,
  type InvoiceRecord,
} from "./schema";
import {
  getFinancialYearString,
  formatInvoiceNumber,
} from "./sequence";
import {
  normalizeWhatsAppPhone,
  formatInvoiceWhatsAppMessage,
  getWhatsAppShareDetails,
} from "./whatsapp";
import { buildInvoicePdf } from "./invoice-pdf";

describe("Invoice Calculations & Totals", () => {
  it("calculates accurate subtotal, discounts, GST and grand total without taxes", () => {
    const items = [
      { quantity: 2, sellingPrice: 500, discount: 50 }, // (2 * 500) - 50 = 950
      { quantity: 1, sellingPrice: 200, discount: 0 },  // 200
    ];
    // subtotal = 1200, itemDiscount = 50, overallDiscount = 50 -> totalDiscount = 100
    // taxable = 1100, GST = 0% -> grandTotal = 1100
    const totals = calculateInvoiceTotals(items, 50, 0);

    assert.equal(totals.subtotal, 1200);
    assert.equal(totals.totalDiscount, 100);
    assert.equal(totals.taxableAmount, 1100);
    assert.equal(totals.totalGst, 0);
    assert.equal(totals.grandTotal, 1100);
  });

  it("calculates accurate 18% GST on taxable value", () => {
    const items = [
      { quantity: 1, sellingPrice: 1000, discount: 0 },
    ];
    // taxable = 1000, GST = 18% -> 180, grandTotal = 1180
    const totals = calculateInvoiceTotals(items, 0, 18);

    assert.equal(totals.subtotal, 1000);
    assert.equal(totals.taxableAmount, 1000);
    assert.equal(totals.totalGst, 180);
    assert.equal(totals.grandTotal, 1180);
  });
});

describe("Invoice Input Validation", () => {
  it("accepts valid B2C retail invoice payload", () => {
    const res = validateInvoiceCreateInput({
      ownerUid: "owner_xyz_123",
      customerName: "Rahul Sharma",
      customerPhone: "9876543210",
      customerEmail: "rahul@example.com",
      billType: "b2c",
      items: [
        { productName: "Wireless Mouse", quantity: 2, sellingPrice: 450, discount: 0 },
      ],
      discount: 0,
      gst: 18,
      paymentMethod: "UPI",
      paymentStatus: "completed",
    });

    assert.equal(res.valid, true);
    assert.equal(res.value?.customerName, "Rahul Sharma");
    assert.equal(res.value?.billType, "b2c");
    assert.equal(res.value?.items.length, 1);
  });

  it("requires GSTIN for B2B tax invoices", () => {
    const res = validateInvoiceCreateInput({
      ownerUid: "owner_xyz_123",
      customerName: "Acme Enterprises",
      customerPhone: "9876543210",
      billType: "b2b",
      gstNumber: "",
      items: [
        { productName: "Enterprise Router", quantity: 1, sellingPrice: 5000, discount: 0 },
      ],
    });

    assert.equal(res.valid, false);
    assert.ok(res.errors.gstNumber);
  });

  it("rejects payload without items or owner", () => {
    const res = validateInvoiceCreateInput({
      ownerUid: "",
      customerName: "Test",
      customerPhone: "12345",
      items: [],
    });

    assert.equal(res.valid, false);
    assert.ok(res.errors.ownerUid);
    assert.ok(res.errors.items);
  });
});

describe("Invoice Sequence Generation", () => {
  it("formats financial year correctly", () => {
    const dateNov = new Date("2026-11-30T10:00:00Z");
    assert.equal(getFinancialYearString(dateNov), "2026-27");

    const dateFeb = new Date("2027-02-15T10:00:00Z");
    assert.equal(getFinancialYearString(dateFeb), "2026-27");
  });

  it("formats invoice number with 5 zero-padded digits", () => {
    const date = new Date("2026-11-30T10:00:00Z");
    assert.equal(formatInvoiceNumber(1, date), "2026-27/00001");
    assert.equal(formatInvoiceNumber(42, date), "2026-27/00042");
    assert.equal(formatInvoiceNumber(10050, date), "2026-27/10050");
  });
});

describe("WhatsApp Invoice Sharing", () => {
  it("normalizes 10-digit Indian numbers with 91 prefix", () => {
    assert.equal(normalizeWhatsAppPhone("9876543210"), "919876543210");
    assert.equal(normalizeWhatsAppPhone("+91 98765-43210"), "919876543210");
  });

  it("formats WhatsApp invoice message and constructs URL", () => {
    const dummyInvoice: InvoiceRecord = {
      id: "inv-test-1",
      invoiceNumber: "2026-27/00001",
      shopId: "shop_123",
      ownerUid: "owner_123",
      ownerName: "Deepa",
      businessName: "Sandalwood Tree",
      customerName: "Ravi Kumar",
      customerPhone: "9876543210",
      date: "2026-11-30T10:00:00.000Z",
      items: [
        { productName: "Sandalwood Incense", quantity: 2, sellingPrice: 150, discount: 0, total: 300 },
      ],
      discount: 0,
      gst: 0,
      subtotal: 300,
      totalDiscount: 0,
      totalGst: 0,
      grandTotal: 300,
      paymentMethod: "UPI",
      paymentStatus: "completed",
      invoiceType: "Sale",
      billType: "b2c",
      createdBy: "super_admin",
      creatorRole: "super_admin",
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
    };

    const details = getWhatsAppShareDetails(dummyInvoice);
    assert.equal(details.hasValidPhone, true);
    assert.ok(details.url.includes("https://wa.me/919876543210"));
    assert.ok(details.message.includes("2026-27/00001"));
    assert.ok(details.message.includes("Sandalwood Tree"));
    assert.ok(details.message.includes("INR 300.00"));
  });
});

describe("Invoice PDF Generator", () => {
  it("builds a valid A4 PDF binary buffer containing PDF header and invoice number", () => {
    const dummyInvoice: InvoiceRecord = {
      id: "inv-pdf-test",
      invoiceNumber: "2026-27/00088",
      shopId: "shop_88",
      ownerUid: "owner_88",
      ownerName: "Seran",
      businessName: "Seran Electronics",
      customerName: "Kavitha",
      customerPhone: "9988776655",
      date: "2026-11-30T10:00:00.000Z",
      items: [
        { productName: "LED Bulb 9W", quantity: 4, sellingPrice: 120, discount: 20, total: 460 },
      ],
      discount: 0,
      gst: 18,
      subtotal: 480,
      totalDiscount: 20,
      totalGst: 82.8,
      grandTotal: 542.8,
      paymentMethod: "Cash",
      paymentStatus: "completed",
      invoiceType: "Sale",
      billType: "b2c",
      createdBy: "super_admin",
      creatorRole: "super_admin",
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
    };

    const pdfBytes = buildInvoicePdf(dummyInvoice);
    assert.ok(pdfBytes instanceof Uint8Array);
    assert.ok(pdfBytes.length > 500);

    const pdfString = Buffer.from(pdfBytes).toString("latin1");
    assert.ok(pdfString.startsWith("%PDF-1.4"));
    assert.ok(pdfString.includes("2026-27/00088"));
    assert.ok(pdfString.includes("Seran Electronics"));
    assert.ok(pdfString.includes("%%EOF"));
  });
});
