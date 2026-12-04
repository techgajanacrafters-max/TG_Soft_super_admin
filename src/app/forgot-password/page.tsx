"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ArrowLeft,
  Mail,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Loading } from "@/components/ui/Loading";
import { requestPasswordReset } from "@/lib/auth/client-auth";
import { siteConfig } from "@/config/site";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setFeedback(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setFeedback({
        type: "error",
        message: "Please enter a valid administrator email address.",
      });
      return;
    }

    setIsLoading(true);

    try {
      const result = await requestPasswordReset(trimmedEmail);
      if (result.success) {
        setFeedback({
          type: "success",
          message: result.message,
        });
      } else {
        setFeedback({
          type: "error",
          message: result.message,
        });
      }
    } catch {
      setFeedback({
        type: "error",
        message: "An unexpected error occurred while processing your request. Please try again later.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-140px)] items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
      {/* Subtle Professional Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 flex select-none items-center justify-center overflow-hidden"
      >
        <img
          src="/tg%20logo.jpeg"
          alt=""
          className="w-[420px] max-w-[80vw] object-contain opacity-[0.03] mix-blend-multiply"
        />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-8">
        <div className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg shadow-zinc-900/5">
            <img
              src="/tg%20logo.jpeg"
              alt="TGSoft Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
            Password Recovery
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            Reset administrative credentials for {siteConfig.name}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950 sm:p-10">
          {feedback && (
            <div
              role="alert"
              className={`mb-6 flex items-start gap-3 rounded-xl p-4 text-xs font-medium leading-relaxed ${
                feedback.type === "success"
                  ? "border border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "border border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              )}
              <div className="flex-1">{feedback.message}</div>
            </div>
          )}

          <form className="space-y-6" onSubmit={handleSubmit} noValidate>
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300"
              >
                Administrator Email Address
              </label>
              <div className="relative mt-2">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-zinc-400">
                  <Mail className="h-4 w-4" />
                </div>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={isLoading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@tgsoft.com"
                  className="block w-full rounded-xl border border-zinc-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-zinc-900 placeholder-zinc-400 shadow-sm transition-colors focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500 dark:disabled:bg-zinc-900/50"
                />
              </div>
              <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                A password reset link will be sent via Firebase Authentication if the account is registered.
              </p>
            </div>

            <div>
              <button
                type="submit"
                disabled={isLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-500/20 transition-all hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading ? (
                  <>
                    <Loading label="Sending recovery request" size="compact" />
                    <span>Transmitting Request...</span>
                  </>
                ) : (
                  <span>Send Recovery Email</span>
                )}
              </button>
            </div>
          </form>

          <div className="mt-6 border-t border-zinc-100 pt-6 text-center dark:border-zinc-800/80">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 hover:text-blue-600 dark:text-zinc-400 dark:hover:text-blue-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
