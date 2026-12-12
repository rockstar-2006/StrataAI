"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import {
  getGoogleAuthStatus,
  getGoogleLoginUrl,
  loginUser,
  registerUser,
  setStoredToken,
} from "@/lib/api";
import { AquariumCanvas } from "@/components/ui/AquariumCanvas";

function AuthInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = searchParams.get("token");
    const oauthErr = searchParams.get("error");
    if (token) {
      setStoredToken(token);
      router.replace("/workspace");
      return;
    }
    if (oauthErr) {
      setError(oauthErr);
    }
    getGoogleAuthStatus()
      .then((res) => setGoogleConfigured(res.configured))
      .catch(() => setGoogleConfigured(false));
  }, [searchParams, router]);

  const handleGoogleClick = () => {
    if (googleConfigured === false) {
      setError(
        "Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to your backend .env file."
      );
      return;
    }
    window.location.href = getGoogleLoginUrl();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === "login"
          ? await loginUser(email, password)
          : await registerUser(email, fullName, password);
      setStoredToken(res.access_token);
      router.push("/workspace");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 relative overflow-hidden">
      <AquariumCanvas fishCount={24} />
      <div className="relative z-10 w-full max-w-md glass-panel rounded-[26px] p-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-[#06303b]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl accent-gradient text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            StrataAI
          </Link>
          <span className="rounded-full border border-white/60 bg-white/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#0b4757]">
            250 Free Credits
          </span>
        </div>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-[#06303b]">
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="mt-1 text-xs text-[#3b6f7e]">
          {mode === "login"
            ? "Sign in with Google or email to access your workspace (250 free credits for new accounts)."
            : "New accounts start with 250 free analysis credits."}
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        {/* Google Sign-In */}
        <button
          type="button"
          onClick={handleGoogleClick}
          className="mt-5 w-full flex items-center justify-center gap-2.5 rounded-xl border border-white/75 bg-white/75 px-4 py-2.5 text-xs font-semibold text-[#04242e] shadow-sm hover:bg-white transition"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-[11px] text-[#3b6f7e]">
          <div className="h-px flex-1 bg-white/45" />
          <span>or continue with email</span>
          <div className="h-px flex-1 bg-white/45" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <div>
              <label className="block text-[11px] font-semibold text-[#0b4757] mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full rounded-xl border border-white/60 bg-white/45 px-3.5 py-2.5 text-sm text-[#06303b] focus:outline-none focus:ring-2 focus:ring-cyan-400"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#0b4757] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="analyst@company.com"
              className="w-full rounded-xl border border-white/60 bg-white/45 px-3.5 py-2.5 text-sm text-[#06303b] focus:outline-none focus:ring-2 focus:ring-cyan-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#0b4757] mb-1">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/60 bg-white/45 px-3.5 py-2.5 text-sm text-[#06303b] focus:outline-none focus:ring-2 focus:ring-cyan-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl accent-gradient px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:brightness-110 transition disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                {mode === "login" ? "Sign In" : "Create Account"}{" "}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-center text-xs text-[#3b6f7e]">
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError(null);
            }}
            className="hover:text-[#06303b] font-medium"
          >
            {mode === "login" ? "Need an account? Register" : "Already have an account? Sign In"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <AuthInner />
    </Suspense>
  );
}
