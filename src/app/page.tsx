import { redirect } from "next/navigation";
import { verifySuperAdminSession } from "@/lib/auth/session";

export default async function HomePage() {
  const session = await verifySuperAdminSession();

  redirect(session.isValid && session.admin ? "/admin" : "/login");
}
