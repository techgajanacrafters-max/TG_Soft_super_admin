import { siteConfig } from "@/config/site";
import { TARGET_FIREBASE_PROJECT_ID } from "@/lib/firebase/client";

export function Footer() {
  return (
    <footer className="border-t border-zinc-200 bg-white py-6 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          &copy; 2026 {siteConfig.name}. All rights reserved.
        </p>
        <div className="flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <span>Target Firebase: <code className="font-mono text-zinc-700 dark:text-zinc-300">{TARGET_FIREBASE_PROJECT_ID}</code></span>
          <span>&bull;</span>
          <span>Version: {siteConfig.version}</span>
        </div>
      </div>
    </footer>
  );
}
