"use client";

import React, { useEffect, useState } from "react";
import { Timer } from "lucide-react";

type Rules = {
  lateFinePerDay: number;
  lateFineCap: number;
  graceDays: number;
  concessionApprovalLimit: number;
  accountantExpenseLimit: number;
  autoInvoiceEnabled: boolean;
  autoInvoiceDay: number;
  autoLateFineEnabled: boolean;
  autoReminderEnabled: boolean;
  autoReminderDaysBefore: number;
};

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${on ? "bg-emerald-600" : "bg-slate-300"}`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm";

/** Settings card: fee rules and an ON/OFF switch for every automatic job (all start OFF). */
export function FeeRulesCard() {
  const [rules, setRules] = useState<Rules | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        const c = d.schoolConfig || {};
        setRules({
          lateFinePerDay: c.lateFinePerDay ?? 20,
          lateFineCap: c.lateFineCap ?? 500,
          graceDays: c.graceDays ?? 0,
          concessionApprovalLimit: c.concessionApprovalLimit ?? 500,
          accountantExpenseLimit: c.accountantExpenseLimit ?? 5000,
          autoInvoiceEnabled: !!c.autoInvoiceEnabled,
          autoInvoiceDay: c.autoInvoiceDay ?? 1,
          autoLateFineEnabled: !!c.autoLateFineEnabled,
          autoReminderEnabled: !!c.autoReminderEnabled,
          autoReminderDaysBefore: c.autoReminderDaysBefore ?? 3,
        });
      })
      .catch(() => {});
  }, []);

  async function save(next: Rules) {
    setRules(next);
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_fee_rules", ...next }),
    });
    const data = await res.json();
    setMsg(res.ok ? "Saved." : data.error || "Could not save.");
    setTimeout(() => setMsg(""), 2500);
  }

  if (!rules) return null;
  const set = (patch: Partial<Rules>) => setRules({ ...rules, ...patch });

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">Fee Rules &amp; Automatic Jobs</h2>
        </div>
        {msg && <span className="text-xs font-medium text-emerald-700">{msg}</span>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-600">
          Late fine per day (₹)
          <input type="number" min={0} value={rules.lateFinePerDay} onChange={(e) => set({ lateFinePerDay: Number(e.target.value) })} className={inputCls} />
        </label>
        <label className="text-xs text-slate-600">
          Maximum late fine per invoice (₹)
          <input type="number" min={0} value={rules.lateFineCap} onChange={(e) => set({ lateFineCap: Number(e.target.value) })} className={inputCls} />
        </label>
        <label className="text-xs text-slate-600">
          Grace days after due date
          <input type="number" min={0} max={60} value={rules.graceDays} onChange={(e) => set({ graceDays: Number(e.target.value) })} className={inputCls} />
        </label>
        <label className="text-xs text-slate-600">
          Accountant concessions &amp; refunds limit (₹)
          <input type="number" min={0} value={rules.concessionApprovalLimit} onChange={(e) => set({ concessionApprovalLimit: Number(e.target.value) })} className={inputCls} />
        </label>
        <label className="text-xs text-slate-600 sm:col-span-2">
          Accountant expense / receipt reversal / void invoice limit (₹) — above this requires Principal/Admin
          <input type="number" min={0} value={rules.accountantExpenseLimit} onChange={(e) => set({ accountantExpenseLimit: Number(e.target.value) })} className={inputCls} />
        </label>
      </div>

      <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
        <div className="flex items-center justify-between gap-3 p-3">
          <div className="text-xs">
            <div className="font-semibold text-slate-900">Raise monthly invoices automatically</div>
            <div className="text-slate-500">
              Uses the monthly fee structures + tagged bus fee. Runs on day{" "}
              <input type="number" min={1} max={28} value={rules.autoInvoiceDay} onChange={(e) => set({ autoInvoiceDay: Number(e.target.value) })} className="w-14 rounded border border-slate-300 px-1 py-0.5 text-xs" /> of each month.
            </div>
          </div>
          <Switch label="Automatic monthly invoices" on={rules.autoInvoiceEnabled} onChange={(v) => void save({ ...rules, autoInvoiceEnabled: v })} />
        </div>
        <div className="flex items-center justify-between gap-3 p-3">
          <div className="text-xs">
            <div className="font-semibold text-slate-900">Add late fines automatically every night</div>
            <div className="text-slate-500">Uses the fine, cap and grace days above. Waived fines are never added back.</div>
          </div>
          <Switch label="Automatic late fines" on={rules.autoLateFineEnabled} onChange={(v) => void save({ ...rules, autoLateFineEnabled: v })} />
        </div>
        <div className="flex items-center justify-between gap-3 p-3">
          <div className="text-xs">
            <div className="font-semibold text-slate-900">Prepare fee reminders automatically</div>
            <div className="text-slate-500">
              <input type="number" min={0} max={30} value={rules.autoReminderDaysBefore} onChange={(e) => set({ autoReminderDaysBefore: Number(e.target.value) })} className="w-14 rounded border border-slate-300 px-1 py-0.5 text-xs" /> days before the due date and the day after it. Free: emailed if email is set up, otherwise listed in Fees Reports for one-click WhatsApp.
            </div>
          </div>
          <Switch label="Automatic reminders" on={rules.autoReminderEnabled} onChange={(v) => void save({ ...rules, autoReminderEnabled: v })} />
        </div>
      </div>

      <button type="button" onClick={() => void save(rules)} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
        Save fee rules
      </button>
    </div>
  );
}
