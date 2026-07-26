"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Login failed.");
        return;
      }
      // Only allow relative redirects — an absolute `next` would turn the login
      // page into an open redirect.
      const next = params.get("next");
      router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } catch {
      setError("Login failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-1 text-lg font-bold text-blue-700">Ori-Plast</div>
      <div className="mb-5 text-sm text-slate-500">Lead Discovery Radar</div>

      <label className="mb-3 block">
        <span className="mb-1 block text-xs font-medium text-slate-600">Email</span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          required
          className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      <label className="mb-4 block">
        <span className="mb-1 block text-xs font-medium text-slate-600">Password</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
          className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      {error && <p className="mb-3 rounded bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:bg-slate-300"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    // Fixed overlay: the root layout always renders the nav sidebar, and a
    // signed-out user should not be looking at the app chrome behind the form.
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-50 p-6">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
