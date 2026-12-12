"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  BookOpen,
  Calculator,
  Library,
  ArrowRight,
  FileText,
  Eye,
  EyeOff,
  Lock,
  CheckCircle2,
} from "lucide-react";

// Demo cards and the shared demo password only appear when the server is built with NEXT_PUBLIC_DEMO_MODE=1.
const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "1";
const DEMO_PASSWORD = "password123";

const DEMO_ACCOUNTS = [
  {
    role: "Owner / Admin",
    name: "Ankit Kumar Verma",
    email: "admin@school.edu.in",
    desc: "School Owner: full P&L, fees, payroll, concession approvals, backups & system control",
    icon: ShieldCheck,
    accent: "border-indigo-200 bg-indigo-50/70 hover:border-indigo-400",
    badge: "bg-indigo-600 text-white",
  },
  {
    role: "Principal",
    name: "Dr. Arvind Kumar Sinha",
    email: "principal@school.edu.in",
    desc: "Academic Head: classes, exams, attendance, admissions, TC & faculty leaves (no money/salaries)",
    icon: ShieldCheck,
    accent: "border-sky-200 bg-sky-50/70 hover:border-sky-400",
    badge: "bg-sky-600 text-white",
  },
  {
    role: "Accountant / Bursar",
    name: "Rameshwar Prasad Gupta",
    email: "accountant@school.edu.in",
    desc: "Fee counter, billing & payroll (within concession & expense limits)",
    icon: Calculator,
    accent: "border-violet-200 bg-violet-50/70 hover:border-violet-400",
    badge: "bg-violet-600 text-white",
  },
  {
    role: "Teacher / Faculty",
    name: "Prof. Rajeshwar Mahto",
    email: "teacher@school.edu.in",
    desc: "Daily attendance, homework diary, JAC/CBSE marks entry & leave requests",
    icon: BookOpen,
    accent: "border-emerald-200 bg-emerald-50/70 hover:border-emerald-400",
    badge: "bg-emerald-600 text-white",
  },
  {
    role: "Librarian",
    name: "Sunita Tirkey",
    email: "librarian@school.edu.in",
    desc: "Book catalog, student issue/return & automatic overdue fine billing",
    icon: Library,
    accent: "border-teal-200 bg-teal-50/70 hover:border-teal-400",
    badge: "bg-teal-600 text-white",
  },
];

export default function LoginPage() {
  const [demoFromServer, setDemoFromServer] = useState(false);
  const showDemo = DEMO_MODE || demoFromServer;
  const [email, setEmail] = useState(DEMO_MODE ? "admin@school.edu.in" : "");
  const [password, setPassword] = useState(DEMO_MODE ? DEMO_PASSWORD : "");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [workstationLabel, setWorkstationLabel] = useState("");
  const [terminalId, setTerminalId] = useState("");
  const [activeSession, setActiveSession] = useState<{ name: string; role: string } | null>(null);
  const [school, setSchool] = useState({
    schoolName: "Dilip Central Academy, Mandu",
    address: "Ramgarh, Jharkhand",
    academicSession: "2026-27",
  });
  useEffect(() => {
    try {
      let tid = window.localStorage.getItem("dca_terminal_id") || "";
      if (!tid) {
        tid = "PC-" + Math.random().toString(36).slice(2, 6).toUpperCase() + Date.now().toString(36).slice(-2).toUpperCase();
        window.localStorage.setItem("dca_terminal_id", tid);
      }
      setTerminalId(tid);
      setWorkstationLabel(window.localStorage.getItem("dca_workstation_label") || "");
    } catch {
      // ignore storage blocked
    }
    fetch("/api/public/apply")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.school) setSchool(d.school);
        if (d?.demoMode) {
          setDemoFromServer(true);
          setEmail((prev) => prev || "admin@school.edu.in");
          setPassword((prev) => prev || DEMO_PASSWORD);
        }
      })
      .catch(() => {});
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user?.name && d?.user?.role) {
          setActiveSession({ name: d.user.name, role: d.user.role });
        }
      })
      .catch(() => {});
  }, []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function signIn(targetEmail: string, targetPassword: string) {
    setError("");
    setLoading(true);
    try {
      if (workstationLabel.trim()) {
        window.localStorage.setItem("dca_workstation_label", workstationLabel.trim().slice(0, 32));
      } else {
        window.localStorage.removeItem("dca_workstation_label");
      }
    } catch {
      // ignore
    }
    try {
      const clientSystem = {
        terminalId: terminalId || undefined,
        label: workstationLabel.trim() || undefined,
        screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
        platform: navigator.platform || undefined,
        cores: navigator.hardwareConcurrency || undefined,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined,
      };
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: targetEmail,
          password: targetPassword,
          rememberMe,
          clientSystem,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign-in failed.");
        return;
      }
      // Full browser navigation guarantees the new HttpOnly cookie is present cleanly on first SSR load
      window.location.assign(data.mustChangePassword ? "/change-password" : "/");
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void signIn(email, password);
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl">
        <div className="animate-fade-in-up mb-6 overflow-hidden rounded-2xl border border-indigo-400/20 bg-slate-900/60 shadow-2xl">
          <div className="relative h-40 w-full sm:h-48">
            <img
              src="/images/campus-hero.jpg"
              alt="School campus"
              className="h-full w-full object-cover opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-4 p-5 text-white">
              <div className="flex items-center gap-3">
                <img
                  src="/images/school-crest.png"
                  alt="School crest"
                  className="h-12 w-12 rounded-full border border-white/30 bg-[#fffaf3] object-contain p-0.5 shadow-lg"
                />
                <div>
                  <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                    {school.schoolName}
                  </h1>
                  <p className="text-xs text-indigo-200 sm:text-sm">
                    {school.address} · Session {school.academicSession}
                  </p>
                </div>
              </div>
              <Link
                href="/apply"
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-300/40 bg-indigo-600/90 px-4 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-indigo-500"
              >
                <FileText className="h-4 w-4" />
                Online Admission Form ({school.academicSession})
              </Link>
            </div>
          </div>
        </div>

        <div className={showDemo ? "grid gap-6 lg:grid-cols-5" : "mx-auto grid max-w-md gap-6"}>
          {/* Standard Login Form */}
          <div className={`rounded-2xl bg-white p-6 shadow-xl sm:p-8 ${showDemo ? "lg:col-span-2" : ""}`}>
            {activeSession && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Signed in as <strong>{activeSession.name}</strong> ({activeSession.role})
                </span>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                >
                  Open Dashboard <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}

            <h2 className="text-lg font-semibold text-slate-900">
              Staff &amp; Admin Sign In
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {showDemo
                ? "Sign in with your school staff credentials or select a role card."
                : "Sign in with your school staff email and password."}
            </p>

            {error && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Staff Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 py-2 pr-10 pl-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Keep me signed in on this device (14-day auto-renewing session)
              </label>
              <div>
                <label className="block text-[11px] font-medium text-slate-500">
                  Desk / System Label (Optional, logged for audit{terminalId ? ` · ID: ${terminalId}` : ""})
                </label>
                <input
                  type="text"
                  maxLength={32}
                  placeholder="e.g. Fee Counter #1, Office PC, Principal Desk"
                  value={workstationLabel}
                  onChange={(e) => setWorkstationLabel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {loading ? "Signing in..." : "Sign In"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <Lock className="h-3 w-3 text-emerald-600" />
              <span>5-attempt lockout · Rate-limited · HttpOnly signed session</span>
            </div>

            <div className="mt-4 text-center">
              <Link href="/forgot-password" className="text-xs font-semibold text-indigo-600 hover:underline">
                Forgot password?
              </Link>
            </div>

            {showDemo && (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
                Demo password for all 5 staff accounts:{" "}
                <code className="font-mono font-semibold text-slate-700">{DEMO_PASSWORD}</code>
              </div>
            )}
          </div>

          {/* Staff Demo Role Cards (demo mode only) */}
          {showDemo && (
          <div className="rounded-2xl bg-white/95 p-6 shadow-xl sm:p-8 lg:col-span-3">
            <h2 className="text-lg font-semibold text-slate-900">
              School Staff Demo Accounts
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              One-click access for Principal, System Admin, Accountant, Faculty, and Librarian.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((acct) => {
                const Icon = acct.icon;
                return (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setEmail(acct.email);
                      setPassword(DEMO_PASSWORD);
                      void signIn(acct.email, DEMO_PASSWORD);
                    }}
                    className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition ${acct.accent}`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${acct.badge}`}
                        >
                          <Icon className="h-3 w-3" />
                          {acct.role}
                        </span>
                        <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-slate-700" />
                      </div>
                      <div className="mt-2.5 text-sm font-semibold text-slate-900">
                        {acct.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-600">
                        ID: {acct.email} · Pass: {DEMO_PASSWORD}
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                      {acct.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-[11px] text-indigo-200/80">
          <span>Mandu, Ramgarh, Jharkhand</span>
          <span>·</span>
          <a href="tel:+917352164288" className="hover:text-white hover:underline">+91 7352164288</a>
          <span>·</span>
          <a href="mailto:dilipcentralacademy100@gmail.com" className="hover:text-white hover:underline">dilipcentralacademy100@gmail.com</a>
          <span>·</span>
          <a href="https://dilipcentralacademy.tech/" target="_blank" rel="noreferrer" className="hover:text-white hover:underline">dilipcentralacademy.tech</a>
          <span>·</span>
          <a href="https://maps.app.goo.gl/6zgQWxNckKgL4XKb8" target="_blank" rel="noreferrer" className="hover:text-white hover:underline">Campus Map</a>
        </div>
      </div>
    </div>
  );
}
