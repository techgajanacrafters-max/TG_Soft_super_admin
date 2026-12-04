import { redirect } from "next/navigation";
import { verifySuperAdminSession } from "@/lib/auth/session";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await verifySuperAdminSession();

  if (!session.isValid || !session.admin) {
    redirect(`/login?error=${session.code || "UNAUTHENTICATED"}`);
  }

  return <>{children}</>;
}
