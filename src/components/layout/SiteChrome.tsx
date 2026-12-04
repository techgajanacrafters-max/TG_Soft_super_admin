"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function SiteChrome({
  children,
  header,
  footer,
}: {
  children: ReactNode;
  header: ReactNode;
  footer: ReactNode;
}) {
  const pathname = usePathname();
  const isApplicationRoute =
    pathname === "/login" ||
    pathname === "/dashboard" ||
    pathname.startsWith("/admin");

  return (
    <div className="flex min-h-svh flex-col">
      {!isApplicationRoute && header}
      <div className="flex-1">{children}</div>
      {!isApplicationRoute && footer}
    </div>
  );
}
