"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { Loading } from "@/components/ui/Loading";
import { logoutSuperAdmin } from "@/lib/auth/client-auth";

export function SignOutButton() {
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logoutSuperAdmin();
  };

  return (
    <button
      onClick={handleLogout}
      disabled={isLoggingOut}
      className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-sm transition-colors hover:bg-zinc-50 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      {isLoggingOut ? (
        <Loading label="Signing out" size="compact" />
      ) : (
        <LogOut className="h-3.5 w-3.5 text-zinc-500" />
      )}
      <span>Sign Out</span>
    </button>
  );
}
