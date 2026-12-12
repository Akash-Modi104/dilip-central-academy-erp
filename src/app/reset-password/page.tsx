"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthCard, PasswordRules, buttonCls, inputCls } from "@/components/auth/AuthCard";

function ResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") || "";
  const [status, setStatus] = useState<"checking" | "valid" | "invalid" | "done">("checking");
  const [who, setWho] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setStatus("invalid");
      return;
    }
    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = await r.json();
        if (r.ok) {
          setWho(`${d.name} (${d.email})`);
          setStatus("valid");
        } else {
          setError(d.error);
          setStatus("invalid");
        }
      })
      .catch(() => setStatus("invalid"));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (pw !== pw2) {
      setError("The two passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: pw }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Could not reset password.");
      else {
        setStatus("done");
        setTimeout(() => router.push("/login"), 2500);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (status === "checking") return <p className="text-sm text-slate-500">Checking your link...</p>;
  if (status === "invalid")
    return (
      <div className="rounded-lg bg-rose-50 px-3 py-3 text-sm text-rose-700">
        {error || "This reset link is invalid or has expired."} Ask for a new one from the sign-in page, or from the school admin.
      </div>
    );
  if (status === "done")
    return <div className="rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-800">Password updated. Taking you to sign in...</div>;

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-xs text-slate-600">Setting a new password for <strong>{who}</strong>.</p>
      {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
      <div>
        <label className="block text-xs font-medium text-slate-700">New password</label>
        <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} autoComplete="new-password" />
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700">Confirm new password</label>
        <input type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} className={inputCls} autoComplete="new-password" />
      </div>
      <PasswordRules />
      <button type="submit" disabled={loading} className={buttonCls}>
        {loading ? "Saving..." : "Set new password"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Set a new password">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading...</p>}>
        <ResetForm />
      </Suspense>
    </AuthCard>
  );
}
