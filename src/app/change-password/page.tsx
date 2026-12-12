"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthCard, PasswordRules, buttonCls, inputCls } from "@/components/auth/AuthCard";

// Forced password change (first sign-in with a temporary password) and self-service change.
export default function ChangePasswordPage() {
  const router = useRouter();
  const [forced, setForced] = useState(false);
  const [name, setName] = useState("");
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (r) => {
        if (r.status === 401) {
          router.replace("/login");
          return;
        }
        const d = await r.json();
        setForced(Boolean(d.user?.mustChangePassword));
        setName(d.user?.name || "");
      })
      .catch(() => {});
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (pw !== pw2) {
      setError("The two new passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: pw }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Could not change password.");
      else {
        router.push("/");
        router.refresh();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    const success = await fetch("/api/auth/logout", { method: "POST" })
      .then((response) => response.ok).catch(() => false);
    if (!success) {
      setError("Could not sign out. Please try again.");
      return;
    }
    router.push("/login");
  }

  return (
    <AuthCard
      title={forced ? "Set your own password" : "Change password"}
      subtitle={forced ? `Welcome${name ? `, ${name}` : ""}. Replace your temporary password to continue.` : undefined}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
        <div>
          <label className="block text-xs font-medium text-slate-700">{forced ? "Temporary password" : "Current password"}</label>
          <input type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={inputCls} autoComplete="current-password" />
        </div>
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
          {loading ? "Saving..." : "Save new password"}
        </button>
        {forced && (
          <button type="button" onClick={() => void signOut()} className="w-full text-xs font-semibold text-slate-500 hover:underline">
            Sign out
          </button>
        )}
      </form>
    </AuthCard>
  );
}
