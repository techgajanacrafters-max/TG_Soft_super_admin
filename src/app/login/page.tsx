"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Eye,
  EyeOff,
  AlertCircle,
  Lock,
  Mail,
  ShieldAlert,
} from "lucide-react";
import { Loading } from "@/components/ui/Loading";
import { loginSuperAdmin } from "@/lib/auth/client-auth";
import { siteConfig } from "@/config/site";

export default function LoginPage() {
  const router = useRouter();
  const brandName = siteConfig.name.split(" ")[0] || siteConfig.name;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setErrorMessage(null);

    // Client validation
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage("Please enter your administrator email address.");
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    if (!password) {
      setErrorMessage("Please enter your password.");
      return;
    }

    setIsLoading(true);

    try {
      const result = await loginSuperAdmin({
        email: trimmedEmail,
        password,
        rememberMe,
      });

      if (!result.success) {
        setErrorMessage(result.error || "Authentication failed. Access denied.");
        setIsLoading(false);
        return;
      }

      // Success: redirect to protected admin area
      router.push("/admin");
      router.refresh();
    } catch {
      setErrorMessage("An unexpected network error occurred. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-svh overflow-hidden bg-[#edf4ff] text-slate-900">
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="login-wave-one" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#c8e1ff" />
            <stop offset="100%" stopColor="#eef6ff" />
          </linearGradient>
          <linearGradient id="login-wave-two" x1="0" x2="1" y1="1" y2="0">
            <stop offset="0%" stopColor="#78b8ff" />
            <stop offset="100%" stopColor="#d2e8ff" />
          </linearGradient>
        </defs>
        <path d="M770 0h670v900H900c130-86 94-170 183-246 105-90 97-158-8-232-100-70-148-149-71-237 58-67 3-128-234-185Z" fill="url(#login-wave-one)" />
        <path d="M1110 0h330v900h-390c177-95 234-153 204-235-31-85-117-106-130-193-14-90 133-124 126-220-5-71-78-135-140-252Z" fill="url(#login-wave-two)" opacity=".72" />
        <path d="M1320 0h120v900h-270c126-81 196-132 177-205-22-81-81-126-46-196 35-68 125-108 117-188-7-68-62-151-98-311Z" fill="#4a9cf5" opacity=".8" />
      </svg>

      <main className="relative mx-auto grid min-h-svh w-full max-w-[1500px] grid-cols-1 items-stretch p-3 sm:p-5 lg:grid-cols-[1.02fr_0.98fr]">
        <section className="relative hidden overflow-hidden rounded-l-[28px] bg-gradient-to-br from-[#0a2448] via-[#0d3b78] to-[#075cc7] p-10 text-white shadow-2xl shadow-blue-950/15 lg:flex lg:flex-col lg:justify-between xl:p-14">
          <div className="absolute -right-36 -top-32 h-[440px] w-[440px] rounded-full border border-white/10 bg-white/[0.035]" />
          <div className="absolute -bottom-48 -left-20 h-[560px] w-[560px] rounded-full border border-white/10 bg-blue-300/[0.06]" />
          <div className="absolute bottom-0 right-0 h-52 w-full bg-gradient-to-t from-blue-400/20 to-transparent" />

          <div className="relative z-10 flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/30 bg-white p-1.5 shadow-lg shadow-blue-950/20 backdrop-blur">
              <img
                src="/tg%20logo.jpeg"
                alt="TGSoft Logo"
                className="h-full w-full object-contain"
              />
            </span>
            <div>
              <p className="text-lg font-bold tracking-tight">{brandName}</p>
              <p className="text-xs text-blue-100/70">Super Admin Portal</p>
            </div>
          </div>

          <div className="relative z-10 max-w-xl py-12">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-200/20 bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-blue-100">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              Secure platform access
            </p>
            <h2 className="text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
              Manage. Monitor. <span className="text-blue-200">Grow.</span>
            </h2>
            <p className="mt-5 max-w-md text-sm leading-7 text-blue-100/75">
              A secure workspace for overseeing the TGSoft platform and its subscription plans.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              {["Platform overview", "Plan management", "Secure access"].map((item) => (
                <span key={item} className="rounded-lg border border-white/15 bg-white/[0.08] px-3 py-2 text-xs text-blue-50/90 backdrop-blur">
                  {item}
                </span>
              ))}
            </div>
          </div>

          <p className="relative z-10 text-xs text-blue-100/55">Authorized TGSoft administrators only</p>
        </section>

        <section className="relative flex min-h-[calc(100svh-24px)] items-center justify-center px-3 py-8 sm:px-8 lg:min-h-0 lg:rounded-r-[28px] lg:bg-white/45 lg:px-8 lg:backdrop-blur-sm xl:px-12">
          {/* Subtle Professional Watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 flex select-none items-center justify-center overflow-hidden"
          >
            <img
              src="/tg%20logo.jpeg"
              alt=""
              className="w-[420px] max-w-[80vw] object-contain opacity-[0.035] mix-blend-multiply"
            />
          </div>

          <div className="relative z-10 w-full max-w-[430px] rounded-[24px] border border-white/80 bg-white/95 p-6 shadow-[0_24px_70px_rgba(27,75,140,0.16)] sm:p-9">
            <div className="text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-2 shadow-lg shadow-blue-900/10">
                <img
                  src="/tg%20logo.jpeg"
                  alt="TGSoft Logo"
                  className="h-full w-full object-contain"
                />
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#0c2d5a]">{brandName}</h1>
              <p className="mt-1 text-sm font-semibold text-[#163b70]">Super Admin Portal</p>
              <p className="mt-2 text-xs text-slate-500">Manage. Monitor. Grow.</p>
            </div>

            <div className="my-6 border-t border-slate-200" />

            <div className="mb-5 text-center">
              <h2 className="text-lg font-bold text-slate-900">Sign In</h2>
              <p className="mt-1 text-xs text-slate-500">Access your Super Admin account</p>
            </div>

            <form className="space-y-3" onSubmit={handleSubmit} noValidate>
              {errorMessage && (
                <div role="alert" className="mb-4 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div className="flex-1 font-medium leading-relaxed">{errorMessage}</div>
                </div>
              )}

              <div className="relative">
                <label htmlFor="email" className="sr-only">Administrator email</label>
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={isLoading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  className="block w-full rounded-lg border border-slate-200 bg-white py-3 pl-10 pr-3 text-xs text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 disabled:cursor-not-allowed disabled:bg-slate-50"
                />
              </div>

              <div className="relative">
                <label htmlFor="password" className="sr-only">Password</label>
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  disabled={isLoading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="block w-full rounded-lg border border-slate-200 bg-white py-3 pl-10 pr-11 text-xs text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 disabled:cursor-not-allowed disabled:bg-slate-50"
                />
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-400 transition hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 py-1">
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    disabled={isLoading}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Remember this device</span>
                </label>
                <Link href="/forgot-password" className="text-[11px] font-semibold text-blue-700 transition hover:text-blue-800">
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-700 to-blue-600 px-4 py-3 text-xs font-bold text-white shadow-md shadow-blue-600/20 transition hover:from-blue-800 hover:to-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading ? (
                  <>
                    <Loading label="Verifying credentials" size="compact" />
                    <span>Verifying credentials…</span>
                  </>
                ) : (
                  <span>Sign In <span aria-hidden="true">→</span></span>
                )}
              </button>
            </form>

            <div className="mt-5 flex items-center gap-3 text-[10px] text-slate-500">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <ShieldAlert className="h-3.5 w-3.5 text-blue-600" />
                Secure access for authorized Super Admins
              </span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>

            <p className="mt-5 text-center text-[10px] leading-5 text-slate-400">
              © 2026 {brandName}. All rights reserved.
              <br />
              Super Admin Portal
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
