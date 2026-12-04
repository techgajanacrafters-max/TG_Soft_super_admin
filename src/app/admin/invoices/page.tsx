import { InvoicesClient } from "@/components/admin/InvoicesClient";

export const metadata = {
  title: "Invoices & Billing | TGSoft Super Admin",
  description: "Centralized invoice management, monitoring, WhatsApp sharing, and PDF downloading",
};

export default function InvoicesPage() {
  return <InvoicesClient />;
}
