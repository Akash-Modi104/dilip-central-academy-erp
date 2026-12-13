"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Settings,
  ScrollText,
  ArrowRightLeft,
  KeyRound,
  Check,
  Download,
  UserPlus,
  Database,
  RefreshCw,
  Mail,
} from "lucide-react";
import { PromotionReview } from "./PromotionReview";
import { AppShell } from "./AppShell";
import { FeeRulesCard } from "./FeeRulesCard";
import { Badge } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { SearchableSelect } from "./SearchableSelect";
import { SignaturePad } from "./SignaturePad";
import { formatDateTime } from "@/lib/format";
import { clearSignatureCache } from "@/lib/download";
import { canOpen, configurable, modules } from "@/lib/access";
import type { SessionUser, UserRole } from "@/lib/auth";
import { gradeRank } from "@/lib/validation";

/** Default promotion target: next grade, same section (e.g. Class I - A -> Class II - A); Class X/XII -> graduate */
function suggestNextClass<T extends { id: string; name: string }>(rooms: T[], fromId: string): string {
  const from = rooms.find((r) => r.id === fromId);
  if (!from) return "";
  const rank = gradeRank(from.name);
  const section = from.name.split("-").pop()?.trim() || "";
  const next = rooms.filter((r) => gradeRank(r.name) === rank + 1);
  return (next.find((r) => r.name.split("-").pop()?.trim() === section) || next[0])?.id || "";
}

export function SettingsClient({ user }: { user: SessionUser }) {
  const [config, setConfig] = useState({
    schoolName: "",
    tagline: "",
    board: "JAC / CBSE",
    udiseCode: "",
    affiliationNo: "",
    academicSession: "2026-27",
    address: "",
    phone: "",
    email: "",
    principalName: "",
    lateFinePerDay: 20,
    upiId: "dilipcentral@sbi",
    upiPayeeName: "Dilip Central Academy",
    principalSignature: "",
    accountantSignature: "",
  });
  const [savingSig, setSavingSig] = useState(false);
  const [users, setUsers] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      blockedModules: string;
      isActive: boolean;
      mustChangePassword?: boolean;
      lockedUntil?: string | null;
      lastLoginAt?: string | null;
    }>
  >([]);
  // One-time credential shown to the admin (temporary password or reset link)
  const [credential, setCredential] = useState<{ title: string; value: string; note: string } | null>(null);

  async function saveSignature(field: "principalSignature" | "accountantSignature", dataUrl: string) {
    setSavingSig(true);
    setToast("");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_signatures", [field]: dataUrl }),
    });
    const d = await res.json().catch(() => ({}));
    setSavingSig(false);
    if (!res.ok) {
      setToast(d.error || "Could not save signature.");
      return;
    }
    clearSignatureCache();
    setConfig((prev) => ({
      ...prev,
      ...(field === "principalSignature"
        ? { principalSignature: d.principalSignature ?? dataUrl }
        : { accountantSignature: d.accountantSignature ?? dataUrl }),
    }));
    setToast(
      dataUrl
        ? `${field === "principalSignature" ? "Principal" : "Accountant / Cashier"} digital signature saved — it will appear on newly generated PDFs.`
        : `${field === "principalSignature" ? "Principal" : "Accountant"} signature removed.`
    );
  }

  async function issueResetLink(u: { id: string; name: string }) {
    const res = await fetch("/api/auth/admin-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, sendEmail: true }),
    });
    const data = await res.json();
    if (!res.ok) {
      setToast(data.error || "Could not create reset link.");
      return;
    }
    setCredential({
      title: `Password reset link for ${u.name}`,
      value: data.link,
      note: `Valid for ${data.expiresInHours} hours and works once.${data.emailed ? " It was also emailed to them." : " Share it on WhatsApp or in person."} Their account is unlocked.`,
    });
    void load();
  }
  const [classrooms, setClassrooms] = useState<
    Array<{ id: string; name: string; _count: { students: number } }>
  >([]);
  const [toast, setToast] = useState("");
  const [backups, setBackups] = useState<
    Array<{
      name: string;
      tier: string;
      type: string;
      sizeBytes: number;
      createdAt: string;
      sha256?: string;
    }>
  >([]);
  const [backupPolicy, setBackupPolicy] = useState("14 daily · 8 weekly · 12 monthly");
  const [cloudRemote, setCloudRemote] = useState<string | null>(null);
  const [runningBackup, setRunningBackup] = useState(false);
  const [staffSearch, setStaffSearch] = useState("");
  const [backupSearch, setBackupSearch] = useState("");
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "" });
  const [promotions, setPromotions] = useState<Array<{ id: string; name: string; targets: { id: string; name: string }[] }>>([]);
  const [promo, setPromo] = useState({
    fromClassroomId: "",
    toClassroomId: "",
    markGraduated: false,
  });
  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    role: "ACCOUNTANT",
  });
  const [resetForm, setResetForm] = useState({
    maxGrade: "Class V",
    password: "",
    confirmText: "",
  });
  const [resettingDemo, setResettingDemo] = useState(false);

  async function load() {
    const res = await fetch("/api/settings");
    const data = await res.json();
    if (data.schoolConfig) setConfig(data.schoolConfig);
    setUsers(data.users || []);
    setClassrooms(data.classrooms || []);
    setPromotions(data.promotions || []);
    if (data.classrooms?.[0]) {
      setPromo((p) => ({
        ...p,
        fromClassroomId: p.fromClassroomId || data.classrooms[0].id,
        toClassroomId:
          p.toClassroomId ||
          suggestNextClass(data.classrooms, p.fromClassroomId || data.classrooms[0].id),
      }));
    }
    if (user.role === "ADMIN") {
      const bRes = await fetch("/api/backups");
      if (bRes.ok) {
        const bData = await bRes.json();
        setBackups(bData.backups || []);
        if (bData.retentionPolicy) setBackupPolicy(bData.retentionPolicy);
        setCloudRemote(bData.cloudSyncRemote || null);
      }
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runServerBackupNow() {
    setRunningBackup(true);
    setToast("");
    const res = await fetch("/api/backups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "run_now" }),
    });
    const data = await res.json();
    setRunningBackup(false);
    if (res.ok) {
      setBackups(data.backups || []);
      setToast(
        `Verified server backup created (${data.dbFile} + Export ZIP, Integrity: ${
          data.integrityOk ? "OK" : "CHECK"
        })${data.emailedTo ? ` · Emailed off-server copy to ${data.emailedTo}` : ""}.`
      );
      void load();
    } else {
      setToast(data.error || "Failed to create server backup.");
    }
  }

  async function emailBackupNow() {
    setRunningBackup(true);
    setToast("");
    const res = await fetch("/api/backups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "email_backup" }),
    });
    const data = await res.json().catch(() => ({}));
    setRunningBackup(false);
    setToast(
      res.ok
        ? `Off-server backup ZIP & SQLite snapshot emailed to ${data.recipient}.`
        : data.error || "Could not send backup email."
    );
  }

  async function restoreServerBackup(tier: string, file: string) {
    const typed = window.prompt(
      `Restore database from ${tier}/${file}?\n\nA safety snapshot of current data will be saved first.\nType RESTORE to confirm:`,
      ""
    );
    if ((typed || "").trim().toUpperCase() !== "RESTORE") {
      return;
    }
    setRunningBackup(true);
    setToast("");
    const res = await fetch("/api/backups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore_server", tier, file }),
    });
    const data = await res.json();
    setRunningBackup(false);
    if (res.ok) {
      setToast(
        `Database restored cleanly from ${data.restoredFrom} (safety copy: ${data.safetyCopy}).`
      );
      void load();
    } else {
      setToast(data.error || "Restore failed.");
    }
  }

  async function postAction(payload: Record<string, unknown>, msg: string) {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      setToast(msg);
      if (data.tempPassword) {
        setCredential({
          title: `Temporary password for ${data.user?.name || "new user"}`,
          value: data.tempPassword,
          note: "Shown only once. They must set their own password at first sign-in.",
        });
      }
      void load();
    } else {
      setToast(data.error || "Action failed.");
    }
  }

  return (
    <AppShell
      user={user}
      title="School Settings"
      subtitle="School identity, digital signatures, financial limits, staff access, class promotion & backups"
      actions={
        user.role === "ADMIN" || user.role === "PRINCIPAL" ? (
          <Link
            href="/audit"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <ScrollText className="h-3.5 w-3.5" />
            View Audit &amp; Security Logs →
          </Link>
        ) : undefined
      }
    >
      {credential && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold">{credential.title}</div>
              <code className="mt-1 block break-all rounded bg-white px-2 py-1 font-mono text-[12px] text-slate-900">
                {credential.value}
              </code>
              <div className="mt-1 text-amber-800">{credential.note}</div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(credential.value)}
                className="rounded-md bg-amber-600 px-2.5 py-1 font-semibold text-white"
              >
                Copy
              </button>
              <button type="button" onClick={() => setCredential(null)} className="rounded-md border border-amber-300 px-2.5 py-1 font-semibold">
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <Check className="h-4 w-4" />
          {toast}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Self-Service Password Change */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Account Security &amp; Password Update
            </h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void postAction(
                { action: "change_password", ...pwForm },
                "Password updated securely."
              );
              setPwForm({ currentPassword: "", newPassword: "" });
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Current Password *</label>
              <input
                type="password"
                required
                placeholder="Current Password"
                value={pwForm.currentPassword}
                onChange={(e) =>
                  setPwForm({ ...pwForm, currentPassword: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">New Password (min 8 chars, letters + numbers) *</label>
              <input
                type="password"
                required
                minLength={6}
                placeholder="New Password (min 8 chars, letters + numbers)"
                value={pwForm.newPassword}
                onChange={(e) =>
                  setPwForm({ ...pwForm, newPassword: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Update Password
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm("Sign out of all active browsers and devices right now?")) return;
                  const success = await fetch("/api/auth/logout", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ allDevices: true }),
                  }).then((response) => response.ok).catch(() => false);
                  if (!success) {
                    window.alert("Could not sign out of all devices. Please try again.");
                    return;
                  }
                  window.location.assign("/login");
                }}
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                Sign Out All Devices
              </button>
            </div>
          </form>
        </div>

        {user.role === "TEACHER" && promotions.map(room => (
          <section key={room.id} className="rounded-xl border bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold">Year-end promotion · {room.name}</h2>
            {room.targets.length === 1 ? <>
              <p className="my-2 text-xs">Next class · {room.targets[0].name}. Confirm final results before moving pupils. The office handles exceptions and graduation.</p>
              <PromotionReview teacher move={{ fromClassroomId: room.id, toClassroomId: room.targets[0].id, markGraduated: false }}
                source={room.name} target={room.targets[0].name} reload={load} />
            </> : <p className="text-xs">Ask the principal or owner to choose the next class or graduate pupils.</p>}
          </section>
        ))}
        {/* Principal: School Summary (Read-Only) + Academic Class Promotion */}
        {user.role === "PRINCIPAL" && (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <Settings className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  School Profile &amp; Governance Separation
                </h2>
              </div>
              <dl className="space-y-2 text-xs text-slate-600">
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt>School</dt>
                  <dd className="font-semibold text-slate-900">{config.schoolName || "Dilip Central Academy"}</dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt>UDISE+ / Board</dt>
                  <dd className="font-medium text-slate-800">{config.udiseCode} · {config.board}</dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt>Principal</dt>
                  <dd className="font-medium text-slate-800">{config.principalName}</dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt>Academic Session</dt>
                  <dd className="font-mono text-slate-800">{config.academicSession}</dd>
                </div>
              </dl>
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                Owner / Admin controls school financials, fees, salaries, staff accounts &amp; backups. Principal manages academics, class promotions, TC &amp; faculty leaves.
              </p>
            </div>

            {canOpen(user, "students") && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
              <div className="mb-3 flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Year-End Class Promotion (Principal Authority)
                </h2>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <SearchableSelect
                  value={promo.fromClassroomId}
                  onChange={(val) => {
                    const next = suggestNextClass(classrooms, val);
                    setPromo({ ...promo, fromClassroomId: val, toClassroomId: next, markGraduated: false });
                  }}
                  placeholder="Promote From Class..."
                  searchPlaceholder="Search source class..."
                  options={classrooms.map((c) => ({
                    value: c.id,
                    label: `From: ${c.name}`,
                    sublabel: `${c._count.students} active students`,
                  }))}
                />
                {!promo.markGraduated ? (
                  <SearchableSelect
                    value={promo.toClassroomId}
                    onChange={(val) => setPromo({ ...promo, toClassroomId: val })}
                    placeholder="Promote To Class..."
                    searchPlaceholder="Search target class..."
                    options={classrooms.map((c) => ({
                      value: c.id,
                      label: `To: ${c.name}`,
                      sublabel: `${c._count.students} students`,
                    }))}
                  />
                ) : (
                  <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500">
                    Graduating to Alumni
                  </div>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={promo.markGraduated}
                    onChange={(e) =>
                      setPromo({ ...promo, markGraduated: e.target.checked })
                    }
                  />
                  Mark as Graduated / Alumni
                </label>
              </div>
              <PromotionReview key={JSON.stringify(promo)} move={promo} reload={load}
                source={classrooms.find(c => c.id === promo.fromClassroomId)?.name}
                target={classrooms.find(c => c.id === promo.toClassroomId)?.name} />
            </div>
            )}
          </>
        )}

        {/* Admin: School White-Label Config */}
        {user.role === "ADMIN" && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <Settings className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                School Identity &amp; Jharkhand UDISE+ Configuration
              </h2>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postAction(
                  { action: "update_school_config", ...config },
                  "School configuration updated."
                );
              }}
              className="grid gap-2.5 sm:grid-cols-2"
            >
              <label className="text-[11px] font-medium text-slate-700 sm:col-span-2">
                School Name *
                <input
                  value={config.schoolName}
                  onChange={(e) =>
                    setConfig({ ...config, schoolName: e.target.value })
                  }
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700 sm:col-span-2">
                Tagline / Subtitle
                <input
                  value={config.tagline || ""}
                  onChange={(e) =>
                    setConfig({ ...config, tagline: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700">
                Education Board
                <input
                  value={config.board || ""}
                  onChange={(e) =>
                    setConfig({ ...config, board: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700">
                UDISE+ School Code
                <input
                  value={config.udiseCode}
                  onChange={(e) =>
                    setConfig({ ...config, udiseCode: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700">
                Affiliation Number (Optional — hidden everywhere when blank)
                <input
                  value={config.affiliationNo}
                  placeholder="Leave blank if not affiliated"
                  onChange={(e) =>
                    setConfig({ ...config, affiliationNo: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700">
                Academic Session
                <input
                  value={config.academicSession}
                  onChange={(e) =>
                    setConfig({ ...config, academicSession: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700">
                Principal Name
                <input
                  value={config.principalName}
                  onChange={(e) =>
                    setConfig({ ...config, principalName: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700">
                School Contact Phone
                <input
                  value={config.phone || ""}
                  onChange={(e) =>
                    setConfig({ ...config, phone: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700 sm:col-span-2">
                Official Email
                <input
                  value={config.email || ""}
                  onChange={(e) =>
                    setConfig({ ...config, email: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700 sm:col-span-2">
                School Address
                <input
                  value={config.address || ""}
                  onChange={(e) =>
                    setConfig({ ...config, address: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700 sm:col-span-2">
                School UPI ID
                <input
                  value={config.upiId || ""}
                  onChange={(e) =>
                    setConfig({ ...config, upiId: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white sm:col-span-2"
              >
                Save School Config
              </button>
            </form>
          </div>
        )}

        {/* Principal, Accountant & Admin: Authorized Digital Signatures */}
        {(user.role === "ADMIN" || user.role === "PRINCIPAL" || user.role === "ACCOUNTANT") && (
          <div data-tour="settings-signatures" className="rounded-xl border border-rose-200/80 bg-white p-5 shadow-xs lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Authorized Digital Signatures (Printed on Official PDFs)
                </h2>
                <p className="text-xs text-slate-500">
                  {user.role === "ADMIN"
                    ? "For audit integrity, Admin cannot draw or sign on behalf of Principal or Accountant. Each signatory must log into their own account to sign; Owner / Admin can revoke outdated signatures below."
                    : "Draw using mouse/touchscreen or upload a clean signature image. Printed automatically on official PDFs issued under your authority."}
                </p>
              </div>
              <Badge variant="indigo">
                {user.role === "ADMIN" ? "Strict Non-Impersonation" : "Auto-Embedded in PDFs"}
              </Badge>
            </div>

            {user.role === "PRINCIPAL" && (
              <SignaturePad
                label="Principal Digital Signature (Your Own Signatory)"
                helper="Printed on Report Cards, Admit Cards, TC / Bonafide Certificates, Circulars & Student ID Cards"
                value={config.principalSignature || ""}
                saving={savingSig}
                onSave={(url) => saveSignature("principalSignature", url)}
              />
            )}

            {user.role === "ACCOUNTANT" && (
              <SignaturePad
                label="Accountant / Cashier Signature (Your Own Signatory)"
                helper="Printed on 2-Copy Fee Receipts, Diary Fee Demand Slips & Statutory Payslips"
                value={config.accountantSignature || ""}
                saving={savingSig}
                onSave={(url) => saveSignature("accountantSignature", url)}
              />
            )}

            {user.role === "ADMIN" && (
              <div className="grid gap-4 md:grid-cols-2">
                {[
                  {
                    field: "principalSignature" as const,
                    title: "Principal Digital Signature",
                    scope: "Report Cards, Admit Cards, TC / Certificates, Circulars & ID Cards",
                    val: config.principalSignature || "",
                    who: "Signed by Principal account",
                  },
                  {
                    field: "accountantSignature" as const,
                    title: "Accountant / Cashier Signature",
                    scope: "2-Copy Fee Receipts, Demand Slips & Payroll Payslips",
                    val: config.accountantSignature || "",
                    who: "Signed by Accountant account",
                  },
                ].map((sig) => (
                  <div key={sig.field} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">{sig.title}</div>
                        <p className="text-[11px] text-slate-500">{sig.scope}</p>
                      </div>
                      {sig.val && (
                        <button
                          type="button"
                          disabled={savingSig}
                          onClick={() => void saveSignature(sig.field, "")}
                          className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          Revoke / Clear
                        </button>
                      )}
                    </div>
                    <div className="mt-3 flex h-16 items-center justify-center rounded-lg border border-slate-200 bg-white px-3">
                      {sig.val ? (
                        <img src={sig.val} alt={sig.title} className="max-h-14 max-w-full object-contain" />
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Not signed yet ({sig.who})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Admin: Fee Rules, Bulk Promotion & Staff User Creation */}
        {user.role === "ADMIN" && (
          <div className="space-y-4">
            <FeeRulesCard />
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Year-End Class Promotion
                </h2>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <SearchableSelect
                  value={promo.fromClassroomId}
                  onChange={(val) => {
                    const next = suggestNextClass(classrooms, val);
                    setPromo({ ...promo, fromClassroomId: val, toClassroomId: next, markGraduated: false });
                  }}
                  placeholder="Promote From Class..."
                  searchPlaceholder="Search source class..."
                  options={classrooms.map((c) => ({
                    value: c.id,
                    label: `From: ${c.name}`,
                    sublabel: `${c._count.students} active students`,
                  }))}
                />
                {!promo.markGraduated ? (
                  <SearchableSelect
                    value={promo.toClassroomId}
                    onChange={(val) => setPromo({ ...promo, toClassroomId: val })}
                    placeholder="Promote To Class..."
                    searchPlaceholder="Search target class..."
                    options={classrooms.map((c) => ({
                      value: c.id,
                      label: `To: ${c.name}`,
                      sublabel: `${c._count.students} students`,
                    }))}
                  />
                ) : (
                  <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500">
                    Graduating to Alumni
                  </div>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={promo.markGraduated}
                    onChange={(e) =>
                      setPromo({ ...promo, markGraduated: e.target.checked })
                    }
                  />
                  Mark as Graduated / Alumni
                </label>
              </div>
              <PromotionReview key={JSON.stringify(promo)} move={promo} reload={load}
                source={classrooms.find(c => c.id === promo.fromClassroomId)?.name}
                target={classrooms.find(c => c.id === promo.toClassroomId)?.name} />
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Add Principal / Accountant / Librarian / Admin Role
                </h2>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void postAction(
                    { action: "create_staff_user", ...newUser },
                    "Staff user created."
                  );
                  setNewUser({ name: "", email: "", role: "ACCOUNTANT" });
                }}
                className="grid gap-2 sm:grid-cols-3"
              >
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Staff Name *</label>
                  <input
                    required
                    placeholder="Name"
                    value={newUser.name}
                    onChange={(e) =>
                      setNewUser({ ...newUser, name: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Email *</label>
                  <input
                    required
                    type="email"
                    placeholder="Email"
                    value={newUser.email}
                    onChange={(e) =>
                      setNewUser({ ...newUser, email: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Role</label>
                  <div className="flex gap-1.5">
                    <select
                      aria-label="Staff Role"
                      value={newUser.role}
                      onChange={(e) =>
                        setNewUser({ ...newUser, role: e.target.value })
                      }
                      className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    >
                      <option value="ACCOUNTANT">ACCOUNTANT</option>
                      <option value="LIBRARIAN">LIBRARIAN</option>
                      <option value="PRINCIPAL">PRINCIPAL</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                    <button
                      type="submit"
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Admin: Staff Accounts Access Control */}
        {user.role === "ADMIN" && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Staff Login Access Control ({users.filter((u) => !["STUDENT", "PARENT"].includes(u.role)).length} Staff)
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                Active staff: {users.filter((u) => !["STUDENT", "PARENT"].includes(u.role) && u.isActive).length}
              </span>
            </div>
            <ListSearch
              value={staffSearch}
              onChange={setStaffSearch}
              placeholder="Search staff by name, email or role..."
              count={users.filter((u) => !["STUDENT", "PARENT"].includes(u.role) && matchesSearch(u, staffSearch)).length}
              total={users.filter((u) => !["STUDENT", "PARENT"].includes(u.role)).length}
              className="mb-3"
            />
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {users
                .filter((u) => !["STUDENT", "PARENT"].includes(u.role) && matchesSearch(u, staffSearch))
                .map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-900">{u.name}</div>
                      <div className="truncate text-[11px] text-slate-500">
                        {u.role} · {u.email}
                      </div>
                      {u.role !== "ADMIN" && <details className="my-2" key={u.blockedModules}>
                        <summary className="cursor-pointer font-semibold text-indigo-700">Module access · {u.blockedModules ? u.blockedModules.split(",").length : 0} restricted</summary>
                        <form className="mt-2 grid gap-2" onSubmit={e => {
                          e.preventDefault();
                          const values = new FormData(e.currentTarget);
                          const blocked = configurable(u.role as UserRole).filter(key => !values.has(key));
                          void postAction({ action: "staff_access", userId: u.id, previous: u.blockedModules, blocked }, "Module access updated. Reload open pages.");
                        }}>
                          <p>Uncheck to restrict a module. Shared dashboard summaries, search and other permitted modules remain available.</p>
                          {configurable(u.role as UserRole).map(key => <label key={key}>
                            <input type="checkbox" name={key} defaultChecked={!u.blockedModules?.split(",").includes(key)} /> {key === "fees" ? "Fees & Accounts" : modules[key].label}
                          </label>)}
                          <button className="rounded bg-indigo-700 p-2 text-white">Save access</button>
                        </form>
                      </details>}
                      <div className="flex flex-wrap gap-1 pt-0.5 text-[10px]">
                        {u.lockedUntil && new Date(u.lockedUntil) > new Date() && (
                          <span className="rounded bg-rose-100 px-1 font-semibold text-rose-700">Locked</span>
                        )}
                        {u.mustChangePassword && (
                          <span className="rounded bg-amber-100 px-1 font-semibold text-amber-800">Must set password</span>
                        )}
                        <span className="text-slate-400">
                          {u.lastLoginAt ? `Last sign-in ${formatDateTime(u.lastLoginAt)}` : "Never signed in"}
                        </span>
                      </div>
                    </div>
                    {u.id !== user.id && (
                      <div className="flex shrink-0 flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => void issueResetLink(u)}
                        className="shrink-0 rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        Reset link
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void postAction(
                            {
                              action: "toggle_user_active",
                              userId: u.id,
                              isActive: !u.isActive,
                            },
                            `Updated access for ${u.name}.`
                          )
                        }
                        className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          u.isActive
                            ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            : "bg-emerald-600 text-white hover:bg-emerald-700"
                        }`}
                      >
                        {u.isActive ? "Disable" : "Enable"}
                      </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Admin: Daily Data Export & Automated Backups */}
        {user.role === "ADMIN" && (
          <div data-tour="settings-backups" className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Daily Data Export &amp; Disaster Recovery Backups
                  </h2>
                  <p className="text-xs text-slate-500">
                    Nightly VPS Schedule: 11:30 PM IST · Retention: {backupPolicy}
                    {cloudRemote ? ` · Off-Site Cloud: ${cloudRemote}` : " · Local Disk + Downloadable Archive"}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/backups?download=all_zip"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export All Data (.zip)
                </a>
                <a
                  href="/api/backups?download=db_gz"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download DB Snapshot (.sqlite.gz)
                </a>
                <button
                  type="button"
                  disabled={runningBackup}
                  onClick={() => void runServerBackupNow()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${runningBackup ? "animate-spin" : ""}`} />
                  {runningBackup ? "Backing up..." : "Run Server Backup Now"}
                </button>
                <button
                  type="button"
                  disabled={runningBackup}
                  onClick={() => void emailBackupNow()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-[#6d1832] hover:bg-rose-100 disabled:opacity-60"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email Off-Server Copy
                </button>
              </div>
            </div>

            <div className="mt-4">
              {backups.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No archived snapshots recorded yet. Click &ldquo;Run Server Backup Now&rdquo; to create and verify the first snapshot.
                </p>
              ) : (
                <div className="space-y-2">
                  <ListSearch
                    value={backupSearch}
                    onChange={setBackupSearch}
                    placeholder="Filter backup snapshots by filename, tier or hash..."
                    count={backups.filter((b) => matchesSearch(b, backupSearch)).length}
                    total={backups.length}
                  />
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                  {backups.filter((b) => matchesSearch(b, backupSearch)).slice(0, 12).map((b) => (
                    <div
                      key={`${b.tier}-${b.name}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={b.type === "DB" ? "indigo" : "emerald"}>
                          {b.tier.toUpperCase()} · {b.type === "DB" ? "SQLITE DB" : "ALL CSV ZIP"}
                        </Badge>
                        <span className="font-mono font-medium text-slate-900">{b.name}</span>
                        <span className="text-slate-500">
                          ({Math.max(1, Math.round(b.sizeBytes / 1024))} KB)
                        </span>
                        {b.sha256 && (
                          <span className="font-mono text-[10px] text-slate-400">
                            sha256:{b.sha256.slice(0, 10)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(b.createdAt)}
                        </span>
                        <a
                          href={`/api/backups?download=server&tier=${encodeURIComponent(b.tier)}&file=${encodeURIComponent(b.name)}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Download className="h-3 w-3" />
                          Download
                        </a>
                        {b.type === "DB" && (
                          <button
                            type="button"
                            disabled={runningBackup}
                            onClick={() => void restoreServerBackup(b.tier, b.name)}
                            className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Restore
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Admin: Production Go-Live Fresh Start */}
        {user.role === "ADMIN" && (
          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-5 shadow-xs lg:col-span-2">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-rose-900">
                  Production Go-Live: Fresh Start (Clear Demo Data)
                </h2>
                <p className="mt-0.5 text-xs text-rose-700">
                  Wipes dummy students, invoices, receipts, attendance, exams, homework, leaves, payrolls, and higher classes above your school&apos;s highest grade while keeping school config, signatures, and staff accounts.
                </p>
              </div>
              <a
                href="/api/backups?download=all_zip"
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download Backup ZIP First
              </a>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setResettingDemo(true);
                await postAction(
                  { action: "reset_demo_data", ...resetForm },
                  "Demo data cleared. Ready for production!"
                );
                setResetForm((f) => ({ ...f, password: "", confirmText: "" }));
                setResettingDemo(false);
              }}
              className="mt-3 grid gap-2 sm:grid-cols-4"
            >
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">Highest Class to Keep</label>
                <select
                  aria-label="Highest Class to Keep"
                  value={resetForm.maxGrade}
                  onChange={(e) => setResetForm({ ...resetForm, maxGrade: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="Nursery">Up to Nursery</option>
                  <option value="LKG">Up to LKG</option>
                  <option value="UKG">Up to UKG</option>
                  <option value="Class I">Up to Class I</option>
                  <option value="Class II">Up to Class II</option>
                  <option value="Class III">Up to Class III</option>
                  <option value="Class IV">Up to Class IV</option>
                  <option value="Class V">Up to Class V</option>
                  <option value="Class VI">Up to Class VI</option>
                  <option value="Class VII">Up to Class VII</option>
                  <option value="Class VIII">Up to Class VIII</option>
                  <option value="Class X">Up to Class X</option>
                  <option value="Class XII">Up to Class XII</option>
                  <option value="ALL">Keep All Existing Classes</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">Admin Password *</label>
                <input
                  required
                  type="password"
                  placeholder="Verify password"
                  value={resetForm.password}
                  onChange={(e) => setResetForm({ ...resetForm, password: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">Type RESET DEMO DATA *</label>
                <input
                  required
                  placeholder="RESET DEMO DATA"
                  value={resetForm.confirmText}
                  onChange={(e) => setResetForm({ ...resetForm, confirmText: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={resettingDemo}
                  className="w-full rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  {resettingDemo ? "Clearing..." : "Clear Demo Data"}
                </button>
              </div>
            </form>
          </div>
        )}

      </div>
    </AppShell>
  );
}
