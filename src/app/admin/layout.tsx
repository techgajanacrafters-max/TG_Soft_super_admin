import { redirect } from "next/navigation";
import { verifySuperAdminSession } from "@/lib/auth/session";
import { AdminShell } from "@/components/admin/AdminShell";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Server-side session verification
  const session = await verifySuperAdminSession();

  if (!session.isValid || !session.admin) {
    redirect(`/login?error=${session.code || "UNAUTHENTICATED"}`);
  }

  return <AdminShell>{children}</AdminShell>;
}
