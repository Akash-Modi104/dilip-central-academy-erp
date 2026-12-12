import React from "react";
import Link from "next/link";

/** Shared centered card for the sign-in related pages. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <img src="/images/school-crest.png" alt="School crest" className="h-10 w-10 rounded-full border border-rose-200 bg-[#fffaf3] object-contain p-0.5" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {children}
        <div className="mt-6 text-center">
          <Link href="/login" className="text-xs font-semibold text-indigo-600 hover:underline">
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

export const inputCls =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";
export const buttonCls =
  "w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60";

export function PasswordRules() {
  return (
    <p className="text-[11px] text-slate-500">
      At least 8 characters, with at least one letter and one number. Avoid common passwords like
      &quot;password123&quot;.
    </p>
  );
}
