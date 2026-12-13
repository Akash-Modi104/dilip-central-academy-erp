"use client";

import { tuitionError } from "@/lib/form-values";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Layers, Rocket, School, UserPlus, X } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function QuickSetupWizard({
  userRole,
  onStartCollecting,
}: {
  userRole: string;
  onStartCollecting?: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(userRole === "ADMIN" ? 1 : 2);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const [readiness, setReadiness] = useState({
    schoolReady: false,
    gradesTotal: 0,
    configuredGrades: 0,
    activeStudents: 0,
    transportCount: 0,
  });
  const [schoolForm, setSchoolForm] = useState({
    schoolName: "",
    address: "",
    phone: "",
    academicSession: "2026-27",
    upiId: "",
    upiPayeeName: "",
  });
  const [grades, setGrades] = useState<Array<{ gradeLevel: string; amount: number | string; includeTransport: boolean; dueDay: number | string }>>([]);
  const [initialGrades, setInitialGrades] = useState<Record<string, number>>({});
  const [classrooms, setClassrooms] = useState<Array<{ id: string; name: string }>>([]);
  const [routes, setRoutes] = useState<Array<{ id: string; routeCode: string; routeName: string; monthlyFee: number }>>([]);
  const [stuForm, setStuForm] = useState({
    name: "",
    fatherName: "",
    classroomId: "",
    guardianPhone: "",
    transportRouteId: "",
    openingDue: "0",
    admissionNo: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/fees/setup");
    if (res.ok) {
      const d = await res.json();
      if (d.schoolConfig) {
        setSchoolForm({
          schoolName: d.schoolConfig.schoolName || "",
          address: d.schoolConfig.address || "",
          phone: d.schoolConfig.phone || "",
          academicSession: d.schoolConfig.academicSession || "2026-27",
          upiId: d.schoolConfig.upiId || "",
          upiPayeeName: d.schoolConfig.upiPayeeName || "",
        });
      }
      setGrades(d.gradeTuitions || []);
      const baseline: Record<string, number> = {};
      for (const g of d.gradeTuitions || []) baseline[g.gradeLevel] = g.amount;
      setInitialGrades(baseline);
      setClassrooms(d.classrooms || []);
      setRoutes(d.transportRoutes || []);
      if (d.readiness) setReadiness(d.readiness);
      if (d.classrooms?.[0]?.id) {
        setStuForm((p) => ({ ...p, classroomId: p.classroomId || d.classrooms[0].id }));
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveSchool(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/fees/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_quick_config", ...schoolForm }),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setMsg({ text: d.error || "Could not save school config.", error: true });
    setMsg({ text: "Step 1 saved! Moving to Class Monthly Fees." });
    await load();
    setStep(2);
  }

  async function saveGrades() {
    if (userRole !== "ADMIN") {
      setMsg({ text: "Only Owner / Admin can modify master class fee rates.", error: true });
      return;
    }
    const error = tuitionError(grades);
    if (error) return setMsg({ text: error, error: true });
    const changed = grades.filter((g) => (initialGrades[g.gradeLevel] ?? 0) !== Number(g.amount) && Number(g.amount) > 0);
    const diffPreview = changed.length
      ? changed.map((g) => `${g.gradeLevel}: ₹${initialGrades[g.gradeLevel] ?? 0} -> ₹${g.amount}`).join("\n")
      : `Confirm saving class monthly tuition rates (${grades.filter((g) => Number(g.amount) > 0).length} classes)?`;
    if (!window.confirm(`Confirm Class Tuition Changes (Audit Logged):\n${diffPreview}\n\nNote: Applies to future invoices only.`)) {
      return;
    }
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/fees/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_grade_tuitions", grades }),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setMsg({ text: d.error || "Could not save class fees.", error: true });
    setMsg({ text: `Saved monthly tuition for ${d.updatedCount} class(es)!` });
    await load();
    setStep(3);
  }

  async function addQuickStudent(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/fees/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "quick_add_student",
        ...stuForm,
        openingDue: stuForm.openingDue,
      }),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setMsg({ text: d.error || "Could not add student.", error: true });
    setMsg({ text: `Added ${d.student?.user?.name} (${d.student?.admissionNo}) cleanly! Add next or proceed to Counter.` });
    setStuForm((p) => ({ ...p, name: "", fatherName: "", guardianPhone: "", openingDue: "0", admissionNo: "" }));
    await load();
  }

  if (loading) return <p className="py-6 text-xs text-slate-500">Loading 4-step fee counter setup…</p>;

  return (
    <div className="space-y-4">
      {/* Progress & Readiness Bar */}
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Easy 4-Step Fee Setup (No Technical Jargon)</h2>
            <p className="text-xs text-slate-600">
              Complete only what you need right now to start cutting receipts immediately. Everything else can wait!
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className={`rounded-full px-2.5 py-1 ${readiness.schoolReady ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
              {readiness.schoolReady ? "✓" : "•"} School Ready
            </span>
            <span className={`rounded-full px-2.5 py-1 ${readiness.configuredGrades > 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
              {readiness.configuredGrades}/{readiness.gradesTotal} Class Fees
            </span>
            <span className={`rounded-full px-2.5 py-1 ${readiness.activeStudents > 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
              {readiness.activeStudents} Active Students
            </span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { id: 1, label: "1. School & UPI", Icon: School, show: userRole === "ADMIN" },
            { id: 2, label: "2. Class Tuition ₹", Icon: Layers, show: userRole !== "PRINCIPAL" },
            { id: 3, label: "3. Add Students", Icon: UserPlus, show: userRole !== "ACCOUNTANT" },
            { id: 4, label: "4. Cut Receipts!", Icon: Rocket, show: userRole !== "PRINCIPAL" },
          ]
            .filter((s) => s.show)
            .map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id as 1 | 2 | 3 | 4)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  step === s.id ? "border-indigo-600 bg-indigo-600 text-white shadow-xs" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <s.Icon className="h-4 w-4 shrink-0" />
                <span>{s.label}</span>
              </button>
            ))}
        </div>
      </div>

      {msg && (
        <div role="status" className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-xs font-medium ${msg.error ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"}`}>
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {step === 1 && userRole === "ADMIN" && (
        <form onSubmit={saveSchool} className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">Step 1: What prints on your fee receipts?</h3>
          <p className="mb-4 text-xs text-slate-500">स्कूल का नाम, पता, फोन और UPI ID भरें — यही हर रसीद पर छपेगा।</p>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <label className="font-medium text-slate-700">
              School Name *
              <input required value={schoolForm.schoolName} onChange={(e) => setSchoolForm({ ...schoolForm, schoolName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              School Phone *
              <input value={schoolForm.phone} onChange={(e) => setSchoolForm({ ...schoolForm, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700 sm:col-span-2">
              School Address
              <input value={schoolForm.address} onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              School UPI ID (for QR Code)
              <input value={schoolForm.upiId} onChange={(e) => setSchoolForm({ ...schoolForm, upiId: e.target.value })} placeholder="e.g. schoolname@sbi" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="grid grid-cols-1 gap-2">
              <label className="font-medium text-slate-700">
                Academic Session
                <input value={schoolForm.academicSession} onChange={(e) => setSchoolForm({ ...schoolForm, academicSession: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>
          </div>
          <button type="submit" disabled={saving} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
            Save &amp; Next: Set Class Fees <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </form>
      )}

      {step === 2 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">Step 2: Enter Monthly Tuition Fee per Class (All at Once)</h3>
          <p className="mb-3 text-xs text-slate-500">हर कक्षा की मासिक ट्यूशन फीस एक साथ भरें। बस किराया अलग से ऑटो जुड़ जाएगा।</p>
          <p className="mb-2 text-xs text-slate-600">₹0 skips that class and keeps any existing fee. Due day must be 1–28.</p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Class / Grade</th>
                  <th className="px-3 py-2">Monthly Tuition (₹)</th>
                  <th className="px-3 py-2">Auto-Add Student Bus Fee?</th>
                  <th className="px-3 py-2">Due Day</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grades.map((g, idx) => (
                  <tr key={g.gradeLevel}>
                    <td className="px-3 py-2 font-semibold text-slate-900">{g.gradeLevel}</td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        min={0}
                        disabled={userRole !== "ADMIN"}
                        required max={10000000} step="0.01" aria-label={g.gradeLevel + " monthly fee"} value={g.amount}
                        onChange={(e) => {
                          const next = [...grades];
                          next[idx] = { ...next[idx], amount: e.target.value };
                          setGrades(next);
                        }}
                        className="w-28 rounded border border-slate-300 px-2.5 py-1 text-xs font-bold disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={g.includeTransport}
                          onChange={(e) => {
                            const next = [...grades];
                            next[idx] = { ...next[idx], includeTransport: e.target.checked };
                            setGrades(next);
                          }}
                        />
                        Yes
                      </label>
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        min={1}
                        max={28}
                        required disabled={userRole !== "ADMIN"} aria-label={g.gradeLevel + " due day"} value={g.dueDay}
                        onChange={(e) => {
                          const next = [...grades];
                          next[idx] = { ...next[idx], dueDay: e.target.value };
                          setGrades(next);
                        }}
                        className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {userRole === "ADMIN" ? (
            <button type="button" disabled={saving} onClick={() => void saveGrades()} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
              Save All Class Fees &amp; Continue <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              Read-only view: Only Owner / Admin can change master class fees. Ask Admin if a grade fee needs updating.
            </div>
          )}
        </div>
      )}

      {step === 3 && userRole !== "ACCOUNTANT" && (
        <form onSubmit={addQuickStudent} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Step 3: Quick-Add a Student (Only 5 Fields Needed)</h3>
              <p className="text-xs text-slate-500">सिर्फ 5 जानकारी भरकर छात्र जोड़ें, या फोटो OCR / Excel के लिए Register Migration खोलें।</p>
            </div>
            <Link href="/migration" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#6d1832] hover:bg-rose-50">
              Have Paper Register? Use Photo OCR →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <label className="font-medium text-slate-700">
              Student Name *
              <input required value={stuForm.name} onChange={(e) => setStuForm({ ...stuForm, name: e.target.value })} placeholder="e.g. Aarav Kumar" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Father / Guardian Name *
              <input required value={stuForm.fatherName} onChange={(e) => setStuForm({ ...stuForm, fatherName: e.target.value })} placeholder="e.g. Rajesh Kumar" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              10-Digit Mobile *
              <input required value={stuForm.guardianPhone} onChange={(e) => setStuForm({ ...stuForm, guardianPhone: e.target.value })} placeholder="9876543210" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Class *
              <select value={stuForm.classroomId} onChange={(e) => setStuForm({ ...stuForm, classroomId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {classrooms.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Bus Route (Optional)
              <select value={stuForm.transportRouteId} onChange={(e) => setStuForm({ ...stuForm, transportRouteId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">No School Bus</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} (₹{r.monthlyFee}/mo)</option>)}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Old Unpaid Arrear ₹ (Optional)
              <input type="number" min={0} max={10000000} required step="0.01" value={stuForm.openingDue} onChange={(e) => setStuForm({ ...stuForm, openingDue: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
              Save Student &amp; Add Another
            </button>
            <button type="button" onClick={() => setStep(4)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Done Adding → Go Cut Receipts <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      )}

      {step === 4 && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h3 className="mt-2 text-lg font-bold text-slate-900">Your School Fee Counter Is Ready!</h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
            Search any student by name, pick pending dues or cut this month&apos;s fee directly, accept Cash / UPI / Cheque, and print 58mm/80mm POS or A4 receipts immediately.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            {onStartCollecting && (
              <button type="button" onClick={onStartCollecting} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700">
                <Rocket className="h-4 w-4" /> Open Fee Counter &amp; Cut First Receipt
              </button>
            )}
            <Link href="/guide" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              View Visual Hindi/English Guide
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
