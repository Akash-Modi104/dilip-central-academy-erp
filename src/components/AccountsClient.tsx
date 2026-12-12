"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Download,
  RefreshCw,
  Send,
  Check,
  X,
  Trash2,
  BarChart3,
  Printer,
  AlertTriangle,
  TrendingUp,
  Wallet,
  CreditCard,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { StudentPicker } from "./StudentPicker";
import { Badge, statusVariant } from "./Badge";
import { KpiBreakdown } from "./KpiBreakdown";
import { ListSearch, matchesSearch } from "./ListSearch";
import { Pagination, paginateSlice } from "./Pagination";
import { formatCurrency, formatDate, formatDateTime, todayISO } from "@/lib/format";
import {
  downloadCSV,
  downloadFeeDemandSlipsPdf,
  downloadPdfTable,
} from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tab =
  | "analytics"
  | "daybook"
  | "ageing"
  | "income"
  | "statements"
  | "deposits"
  | "refunds"
  | "approvals"
  | "reminders"
  | "statement"
  | "tally";

const TABS: Array<[Tab, string]> = [
  ["analytics", "Analytics & KPIs"],
  ["daybook", "Day Book"],
  ["ageing", "Dues Ageing"],
  ["income", "Income & Expense"],
  ["statements", "Trial Bal / P&L / GST"],
  ["deposits", "Cash Deposits"],
  ["refunds", "Refunds & Wallets"],
  ["approvals", "Concession Approvals"],
  ["reminders", "Reminders"],
  ["statement", "Student Statement"],
  ["tally", "Tally Export"],
];

const card = "rounded-xl border border-slate-200 bg-white p-5 shadow-xs";
const th =
  "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const td = "px-3 py-2 text-xs text-slate-700";
const inputCls = "rounded-lg border border-slate-300 px-3 py-1.5 text-sm";
const btn =
  "inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50";
const btnLight =
  "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50";

const MODE_COLORS: Record<string, string> = {
  UPI: "#059669",
  CASH: "#6d1832",
  BANK_TRANSFER: "#4f46e5",
  CHEQUE: "#d97706",
  DD: "#b45309",
  CARD: "#0284c7",
  ADVANCE_CREDIT: "#7c3aed",
};

function fyStart(): string {
  const t = todayISO();
  const y = Number(t.slice(0, 4));
  return Number(t.slice(5, 7)) >= 4 ? `${y}-04-01` : `${y - 1}-04-01`;
}
const money = (n: number | undefined) => formatCurrency(n || 0);
const inr = (n: number | undefined) =>
  `Rs. ${(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function compactInr(n: number): string {
  if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(1)}K`;
  return `₹${Math.round(n)}`;
}

/** Pure SVG Donut Chart for Payment Mode Distribution */
function ModeDonutChart({
  slices,
  digitalPct,
  totalLabel,
}: {
  slices: Array<{ mode: string; amount: number; count: number; sharePct: number }>;
  digitalPct: number;
  totalLabel: string;
}) {
  const total = slices.reduce((s, x) => s + x.amount, 0);
  const r = 48;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth="16"
          />
          {total > 0 &&
            slices.map((sl) => {
              const len = (sl.amount / total) * c;
              const dash = `${len} ${Math.max(0, c - len)}`;
              const curOffset = offset;
              offset += len;
              return (
                <circle
                  key={sl.mode}
                  cx="60"
                  cy="60"
                  r={r}
                  fill="none"
                  stroke={MODE_COLORS[sl.mode] || "#64748b"}
                  strokeWidth="16"
                  strokeDasharray={dash}
                  strokeDashoffset={-curOffset}
                >
                  <title>{`${sl.mode}: ${money(sl.amount)} (${sl.sharePct}%)`}</title>
                </circle>
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-semibold uppercase text-slate-400">
            Digital Share
          </span>
          <span className="text-base font-bold text-slate-900">{digitalPct}%</span>
          <span className="text-[9px] text-slate-500">{totalLabel}</span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2 text-xs">
        {slices.length === 0 ? (
          <p className="text-slate-400">No payments recorded in selected period.</p>
        ) : (
          slices.map((sl) => (
            <div key={sl.mode} className="space-y-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: MODE_COLORS[sl.mode] || "#64748b" }}
                  />
                  <span className="font-semibold text-slate-800">{sl.mode}</span>
                  <span className="text-[10px] text-slate-400">({sl.count} txns)</span>
                </div>
                <div className="font-bold text-slate-900">
                  {money(sl.amount)}{" "}
                  <span className="font-normal text-slate-500">({sl.sharePct}%)</span>
                </div>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, sl.sharePct)}%`,
                    backgroundColor: MODE_COLORS[sl.mode] || "#64748b",
                  }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Pure SVG Grouped Bar Chart for Monthly Revenue vs Expense + Payroll */
function MonthlyCashflowSvg({
  months,
}: {
  months: Array<{
    month: string;
    feeIncome: number;
    expenses: number;
    payroll: number;
    netCashflow: number;
  }>;
}) {
  if (!months.length) {
    return <p className="py-8 text-center text-xs text-slate-400">No cashflow data for period.</p>;
  }
  const maxVal = Math.max(
    1,
    ...months.flatMap((m) => [m.feeIncome, m.expenses + m.payroll])
  );
  const w = Math.max(520, months.length * 76);
  const chartH = 165;

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${w} 210`} className="h-56 w-full min-w-[460px]">
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = 16 + (1 - frac) * chartH;
          return (
            <g key={frac}>
              <line x1="46" y1={y} x2={w - 12} y2={y} stroke="#f1f5f9" strokeWidth="1" />
              <text x="40" y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {compactInr(maxVal * frac)}
              </text>
            </g>
          );
        })}
        {months.map((m, idx) => {
          const gx = 58 + idx * 72;
          const incH = (m.feeIncome / maxVal) * chartH;
          const expH = (m.expenses / maxVal) * chartH;
          const payH = (m.payroll / maxVal) * chartH;
          return (
            <g key={m.month}>
              {/* Income Bar */}
              <rect
                x={gx}
                y={16 + chartH - incH}
                width="16"
                height={Math.max(2, incH)}
                rx="3"
                fill="#059669"
              >
                <title>{`${m.month} Fee Income: ${money(m.feeIncome)}`}</title>
              </rect>
              {/* Operating Expense Bar */}
              <rect
                x={gx + 19}
                y={16 + chartH - expH}
                width="14"
                height={Math.max(m.expenses > 0 ? 2 : 0, expH)}
                rx="3"
                fill="#f59e0b"
              >
                <title>{`${m.month} Expenses: ${money(m.expenses)}`}</title>
              </rect>
              {/* Staff Payroll Bar */}
              <rect
                x={gx + 35}
                y={16 + chartH - payH}
                width="14"
                height={Math.max(m.payroll > 0 ? 2 : 0, payH)}
                rx="3"
                fill="#6d1832"
              >
                <title>{`${m.month} Payroll Paid: ${money(m.payroll)}`}</title>
              </rect>
              <text x={gx + 24} y={197} textAnchor="middle" fontSize="10" fill="#475569" fontWeight="600">
                {m.month}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** 14-Day Daily Fee Counter Velocity Chart */
function DailyVelocitySvg({
  days,
}: {
  days: Array<{ date: string; label: string; amount: number; count: number }>;
}) {
  const max = Math.max(1, ...days.map((d) => d.amount));
  const chartH = 95;
  return (
    <div className="overflow-x-auto">
      <svg viewBox="0 0 560 135" className="h-36 w-full min-w-[440px]">
        {days.map((d, i) => {
          const x = 14 + i * 38.5;
          const bh = (d.amount / max) * chartH;
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={16 + chartH - bh}
                width="24"
                height={Math.max(d.amount > 0 ? 4 : 2, bh)}
                rx="4"
                fill={d.amount > 0 ? "#4f46e5" : "#e2e8f0"}
              >
                <title>{`${formatDate(d.date)}: ${money(d.amount)} (${d.count} receipts)`}</title>
              </rect>
              {d.amount > 0 && (
                <text x={x + 12} y={12 + chartH - bh} textAnchor="middle" fontSize="8" fill="#312e81" fontWeight="700">
                  {compactInr(d.amount)}
                </text>
              )}
              <text x={x + 12} y={128} textAnchor="middle" fontSize="8.5" fill="#64748b">
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function AccountsClient({ user }: { user: SessionUser }) {
  const isAdmin = user.role === "ADMIN";
  const [tab, setTab] = useState<Tab>(isAdmin ? "analytics" : "daybook");
  const [subPage, setSubPage] = useState(1);
  const [subPage2, setSubPage2] = useState(1);
  const [showKpiDetails, setShowKpiDetails] = useState(false);
  const [tableSearch, setTableSearch] = useState("");
  // Store data paired with the tab that produced it so rapid tab switches NEVER crash on mismatched keys
  const [loaded, setLoaded] = useState<{ tab: Tab; payload: any } | null>(null);
  const [loading, setLoading] = useState(false);
  const [printingDemandSlips, setPrintingDemandSlips] = useState(false);
  const [banner, setBanner] = useState<{ text: string; error?: boolean } | null>(null);
  const [date, setDate] = useState(todayISO());
  const [from, setFrom] = useState(fyStart());
  const [to, setTo] = useState(todayISO());
  const [studentId, setStudentId] = useState("");
  const [monthlyModal, setMonthlyModal] = useState(false);
  const [billingMonth, setBillingMonth] = useState(todayISO().slice(0, 7));
  const [depositModal, setDepositModal] = useState(false);
  const [depositForm, setDepositForm] = useState({
    bankName: "State Bank of India",
    reference: "",
    depositDate: todayISO(),
  });
  const [refundTarget, setRefundTarget] = useState<{
    id: string;
    name: string;
    max: number;
  } | null>(null);
  const [refundForm, setRefundForm] = useState({
    amount: "",
    method: "BANK_TRANSFER",
    reference: "",
    reason: "",
  });
  const data = loaded?.tab === tab ? loaded.payload : null;
  const visibleTabs = isAdmin
    ? TABS
    : TABS.filter(([k]) => !["analytics", "income", "statements"].includes(k));

  const load = useCallback(async () => {
    if (tab === "tally") {
      setLoaded(null);
      return;
    }
    if (tab === "statement" && !studentId) {
      setLoaded(null);
      return;
    }
    setLoading(true);
    let url = "";
    if (tab === "statements") {
      const params = new URLSearchParams({ from, to });
      url = `/api/fees/enterprise?${params}`;
    } else {
      const params = new URLSearchParams({ view: tab === "income" ? "income" : tab });
      if (tab === "daybook") params.set("date", date);
      if (tab === "analytics" || tab === "income" || tab === "statement") {
        params.set("from", from);
        params.set("to", to);
      }
      if (tab === "statement") params.set("studentId", studentId);
      url = `/api/fees/accounts?${params}`;
    }
    const res = await fetch(url);
    const d = await res.json();
    setLoading(false);
    if (!res.ok) {
      setBanner({ text: d.error || "Could not load the report.", error: true });
      setLoaded(null);
      return;
    }
    setLoaded({ tab, payload: d });
  }, [tab, date, from, to, studentId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(url: string, body: Record<string, unknown>, method = "POST") {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    setBanner(
      res.ok
        ? { text: d.message || "Done." }
        : { text: d.error || "Action failed.", error: true }
    );
    if (res.ok) void load();
    return res.ok ? d : null;
  }

  async function runJob(action: string, label: string, extra: Record<string, unknown> = {}) {
    const d = await post("/api/fees", { action, ...extra });
    if (d) {
      const parts = Object.entries(d)
        .filter(([k]) => k !== "ok")
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      setBanner({ text: `${label} done — ${parts}` });
    }
  }

  async function printDemandSlips(report: Parameters<typeof downloadFeeDemandSlipsPdf>[0]) {
    setPrintingDemandSlips(true);
    setBanner(null);
    try {
      await downloadFeeDemandSlipsPdf(report);
    } catch {
      setBanner({ text: "Could not generate the fee demand slips.", error: true });
    } finally {
      setPrintingDemandSlips(false);
    }
  }

  return (
    <AppShell
      user={user}
      title="Accounts, Analytics & Reports"
      subtitle={
        isAdmin
          ? "Visual financial KPIs, class recovery, day book, dues ageing, deposits, refunds, approvals & Tally export"
          : "Daily money KPIs, Day Book, bank deposits, dues ageing, approvals, reminders & Tally export"
      }
      actions={
        <div className="no-print flex flex-wrap gap-2">
          <button type="button" className={btnLight} onClick={() => setMonthlyModal(true)}>
            Raise monthly invoices now
          </button>
          <button
            type="button"
            className={btnLight}
            onClick={() => void runJob("auto_apply_late_fines", "Late fines")}
          >
            Update late fines now
          </button>
          <button
            type="button"
            className={btnLight}
            onClick={() => void runJob("run_reminders", "Reminders")}
          >
            Prepare reminders now
          </button>
        </div>
      }
    >
      <div data-tour="accounts-tabs" className="no-print mb-4 flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {visibleTabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setBanner(null);
              setSubPage(1);
              setSubPage2(1);
              setTableSearch("");
              setTab(k);
            }}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              tab === k
                ? "bg-[#6d1832] text-white shadow-xs"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {banner && (
        <div
          className={`mb-4 flex items-start justify-between rounded-lg px-4 py-2.5 text-xs font-medium ${
            banner.error
              ? "bg-rose-50 text-rose-700"
              : "bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {loading && <p className="mb-3 text-xs text-slate-500">Loading financial data…</p>}

      {/* TAB 0: MULTI-ANGLE GRAPHICAL ANALYTICS & KPI STUDIO */}
      {tab === "analytics" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-bold text-[#6d1832]">
                <BarChart3 className="h-4 w-4" /> Financial Period:
              </span>
              <label className="font-medium text-slate-600">
                From{" "}
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className={`ml-1 ${inputCls}`}
                />
              </label>
              <label className="font-medium text-slate-600">
                To{" "}
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className={`ml-1 ${inputCls}`}
                />
              </label>
            </div>
            {data && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btnLight}
                  onClick={() =>
                    downloadCSV(
                      `Class_Fee_Recovery_${data.from}_to_${data.to}.csv`,
                      ["Class", "Students", "NetBilled", "Collected", "Pending", "CollectionPct"],
                      (data.byClassroom || []).map((c: any) => [
                        c.className,
                        c.studentCount,
                        c.billed,
                        c.collected,
                        c.pending,
                        `${c.collectionPct}%`,
                      ])
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Class Recovery CSV
                </button>
                <button
                  type="button"
                  className={btnLight}
                  onClick={() =>
                    void downloadPdfTable({
                      filename: `Executive_Accounts_Summary_${data.from}_to_${data.to}.pdf`,
                      title: `EXECUTIVE FINANCIAL ANALYTICS (${formatDate(data.from)} – ${formatDate(data.to)})`,
                      meta: [
                        `Net Collectible: ${inr(data.kpis.netCollectible)}  |  Collected: ${inr(data.kpis.totalCollected)} (${data.kpis.collectionRatePct}%)  |  Outstanding: ${inr(data.kpis.outstandingBalance)}`,
                        `Expenses: ${inr(data.kpis.totalExpenses)}  |  Payroll Paid: ${inr(data.kpis.payrollDisbursed)}  |  Net Surplus: ${inr(data.kpis.netSurplus)} (${data.kpis.surplusMarginPct}%)`,
                      ],
                      columns: ["Class", "Students", "Billed", "Collected", "Pending", "Recovery %"],
                      rows: (data.byClassroom || []).map((c: any) => [
                        c.className,
                        String(c.studentCount),
                        inr(c.billed),
                        inr(c.collected),
                        inr(c.pending),
                        `${c.collectionPct}%`,
                      ]),
                      colWeights: [2, 1, 1.5, 1.5, 1.5, 1.2],
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Executive PDF
                </button>
              </div>
            )}
          </div>

          {data && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Complete Multi-Angle Financial KPIs ({formatDate(data.from)} – {formatDate(data.to)})
                </span>
                <button
                  type="button"
                  onClick={() => setShowKpiDetails((v) => !v)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  {showKpiDetails ? "Hide data behind all KPIs" : "Show data behind all KPIs"}
                </button>
              </div>
              {/* ANGLE 1: 8 Multi-Angle Financial & Risk KPIs */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className={card}>
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                    <span>Net Collectible &amp; Gross</span>
                    <TrendingUp className="h-3.5 w-3.5 text-indigo-600" />
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900">
                    {money(data.kpis.netCollectible)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Gross {money(data.kpis.grossBilled)} − Waivers {money(data.kpis.totalConcessions)}
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Gross Billed − Concessions + Late Fines"
                    rows={[
                      { label: "Gross Billed", value: money(data.kpis.grossBilled) },
                      { label: "Concessions (−)", value: money(data.kpis.totalConcessions) },
                      { label: "Late Fines (+)", value: money(data.kpis.lateFines) },
                    ]}
                  />
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                    <span>Fee Collected &amp; Rate</span>
                    <Badge variant="emerald">{data.kpis.collectionRatePct}%</Badge>
                  </div>
                  <div className="mt-1 text-xl font-bold text-emerald-700">
                    {money(data.kpis.totalCollected)}
                  </div>
                  {Number(data.kpis.paperRecorded) > 0 && (
                    <div className="mt-0.5 text-[11px] text-slate-500">Separately: {money(Number(data.kpis.paperRecorded))} from paper register (not counted)</div>
                  )}
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${Math.min(100, data.kpis.collectionRatePct)}%` }}
                    />
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Active Receipts in period; Rate % = Total Invoice Settled / Net Collectible"
                    rows={[
                      { label: "Period Receipts", value: `${money(data.kpis.totalCollected)} (${data.kpis.receiptCount} rcpts)` },
                      { label: "Paper Register (Sep.)", value: money(data.kpis.paperRecorded) },
                      { label: "Recovery Rate", value: `${data.kpis.collectionRatePct}%` },
                    ]}
                  />
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                    <span>Outstanding &amp; Overdue</span>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  </div>
                  <div className="mt-1 text-xl font-bold text-amber-700">
                    {money(data.kpis.outstandingBalance)}
                  </div>
                  <div className="mt-1 text-[11px] text-rose-700">
                    Overdue: {money(data.kpis.overdueBalance)} ({data.kpis.overdueCount} invs)
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Max(0, Net Collectible − Total Invoice Settled)"
                    rows={[
                      { label: "Net Collectible", value: money(data.kpis.netCollectible) },
                      { label: "Overdue Past Due Date", value: `${money(data.kpis.overdueBalance)} (${data.kpis.overdueCount} invs)` },
                    ]}
                  />
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                    <span>True Net Surplus</span>
                    <Badge variant={data.kpis.netSurplus >= 0 ? "emerald" : "rose"}>
                      {data.kpis.surplusMarginPct}% margin
                    </Badge>
                  </div>
                  <div
                    className={`mt-1 text-xl font-bold ${
                      data.kpis.netSurplus >= 0 ? "text-slate-900" : "text-rose-700"
                    }`}
                  >
                    {money(data.kpis.netSurplus)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Exp {money(data.kpis.totalExpenses)} · Payroll {money(data.kpis.payrollDisbursed)}
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Period Fee Collected − Expenses − Payroll Paid − Wallet Refunds"
                    rows={[
                      { label: "Fee Collected (+)", value: money(data.kpis.totalCollected) },
                      { label: "Operating Expenses (−)", value: money(data.kpis.totalExpenses) },
                      { label: "Payroll Paid (−)", value: money(data.kpis.payrollDisbursed) },
                      { label: "Wallet Refunds (−)", value: money(data.kpis.walletRefunds) },
                    ]}
                  />
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                    <span>Cash Drawer &amp; Bank</span>
                    <Wallet className="h-3.5 w-3.5 text-[#6d1832]" />
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {money(data.kpis.cashInHand)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Undeposited Cash: {money(data.kpis.undepositedCash)} ({data.kpis.undepositedCount})
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Cumulative Cash Receipts − Cash Expenses − Cash Refunds − Cash Deposits"
                    rows={[
                      { label: "Cash in Drawer", value: money(data.kpis.cashInHand) },
                      { label: "Unbanked Cash Receipts", value: `${money(data.kpis.undepositedCash)} (${data.kpis.undepositedCount})` },
                    ]}
                  />
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                    <span>Receipt Ticket &amp; Digital</span>
                    <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {money(data.kpis.avgReceiptAmount)} / rcpt
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {data.kpis.receiptCount} receipts · Digital {data.kpis.digitalPct}%
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Total Cash/Digital Received / Receipt Count; Digital % = (UPI+Bank+Card) / Total"
                    rows={[
                      { label: "Receipt Count", value: data.kpis.receiptCount },
                      { label: "Digital Volume", value: `${money(data.kpis.digitalAmount)} (${data.kpis.digitalPct}%)` },
                    ]}
                  />
                </div>

                <div className={card}>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Concessions, RTE &amp; Fines
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {money(data.kpis.totalConcessions)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    RTE {money(data.kpis.rteWaivers)} · Late Fines {money(data.kpis.lateFines)}
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Sum(Invoice.discount) across non-void invoices, split by RTE vs general waivers"
                    rows={[
                      { label: "RTE 25% Quota Waivers", value: money(data.kpis.rteWaivers) },
                      { label: "Staff / Other Discounts", value: money(Math.max(0, (data.kpis.totalConcessions || 0) - (data.kpis.rteWaivers || 0))) },
                      { label: "Late Fines Assessed", value: money(data.kpis.lateFines) },
                    ]}
                  />
                </div>

                <div className={card}>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Approvals, Cheques &amp; Wallets
                  </div>
                  <div className="mt-1 text-lg font-bold text-indigo-700">
                    {data.kpis.pendingApprovalCount} Pending ({money(data.kpis.pendingApprovalAmount)})
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Bounced Cheques: {data.kpis.bouncedChequeCount} · Wallets: {money(data.kpis.activeAdvanceWallets)}
                  </div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Pending FeeApproval queue + Reversed BOUNCED cheques + Sum(Student advanceCredit)"
                    rows={[
                      { label: "Pending Waiver Approvals", value: `${data.kpis.pendingApprovalCount} (${money(data.kpis.pendingApprovalAmount)})` },
                      { label: "Bounced Cheques", value: `${data.kpis.bouncedChequeCount} (${money(data.kpis.bouncedChequeAmount)})` },
                      { label: "Active Student Wallets", value: money(data.kpis.activeAdvanceWallets) },
                    ]}
                  />
                </div>
              </div>

              {/* ANGLE 2 & 3: 14-Day Velocity + Monthly Cashflow Bars */}
              <div className="grid gap-5 lg:grid-cols-[0.95fr_1.35fr]">
                <div className={card}>
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Last 14 Days Counter Velocity
                      </h3>
                      <p className="text-[11px] text-slate-500">Daily receipt volume &amp; cashflow pulse</p>
                    </div>
                  </div>
                  <DailyVelocitySvg days={data.dailyTrend || []} />
                </div>

                <div className={card}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Monthly Fee Revenue vs Operating Expense &amp; Payroll
                      </h3>
                      <p className="text-[11px] text-slate-500">Side-by-side financial health per month</p>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-[#059669]" /> Fee Income
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-[#f59e0b]" /> Expenses
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-[#6d1832]" /> Payroll
                      </span>
                    </div>
                  </div>
                  <MonthlyCashflowSvg months={data.monthlyCashflow || []} />
                </div>
              </div>

              {/* ANGLE 4 & 5: Payment Mode Donut + Fee Head & Expense Share Bars */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className={card}>
                  <h3 className="mb-3 text-sm font-bold text-slate-900">
                    Collection Split by Payment Mode
                  </h3>
                  <ModeDonutChart
                    slices={data.byPaymentMode || []}
                    digitalPct={data.kpis.digitalPct}
                    totalLabel={`${data.kpis.receiptCount} receipts`}
                  />
                </div>

                <div className={card}>
                  <h3 className="mb-3 text-sm font-bold text-slate-900">
                    Income by Fee Head &amp; Expense Categories
                  </h3>
                  <div className="space-y-3 text-xs">
                    {(data.incomeByHead || []).map((h: any) => (
                      <div key={h.head} className="space-y-1">
                        <div className="flex justify-between">
                          <span className="font-semibold text-slate-800">{h.head}</span>
                          <span className="font-bold text-slate-900">
                            {money(h.amount)} <span className="font-normal text-slate-500">({h.sharePct}%)</span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-600"
                            style={{ width: `${Math.min(100, h.sharePct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                    {(data.expenseByCategory || []).length > 0 && (
                      <div className="border-t border-slate-100 pt-2">
                        <div className="mb-1.5 text-[10px] font-bold uppercase text-rose-700">
                          Operating Expenses Breakdown
                        </div>
                        {(data.expenseByCategory || []).map((e: any) => (
                          <div key={e.category} className="mb-1.5 space-y-0.5">
                            <div className="flex justify-between">
                              <span className="text-slate-700">{e.category.replace(/_/g, " ")}</span>
                              <span className="font-semibold text-rose-700">
                                {money(e.amount)} ({e.sharePct}%)
                              </span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-rose-50">
                              <div
                                className="h-full rounded-full bg-rose-500"
                                style={{ width: `${Math.min(100, e.sharePct)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ANGLE 6 & 7: Class-Wise Recovery + Dues Ageing Visual & Top Defaulters */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className={card}>
                  <h3 className="mb-3 text-sm font-bold text-slate-900">
                    Class-Wise Fee Recovery Leaderboard (Nursery → Class X)
                  </h3>
                  <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1 text-xs">
                    {(data.byClassroom || []).map((c: any) => (
                      <div key={c.className} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {c.className}{" "}
                            <span className="font-normal text-slate-400">({c.studentCount} stu)</span>
                          </span>
                          <span className="font-bold text-slate-800">
                            {money(c.collected)} / {money(c.billed)}{" "}
                            <span
                              className={
                                c.collectionPct >= 85
                                  ? "text-emerald-700"
                                  : c.collectionPct >= 60
                                  ? "text-amber-700"
                                  : "text-rose-700"
                              }
                            >
                              ({c.collectionPct}%)
                            </span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              c.collectionPct >= 85
                                ? "bg-emerald-600"
                                : c.collectionPct >= 60
                                ? "bg-amber-500"
                                : "bg-rose-600"
                            }`}
                            style={{ width: `${Math.min(100, c.collectionPct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={card}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Dues Ageing Slabs &amp; Top Pending Accounts
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Total unpaid spread by delay + cut-out diary slips
                      </p>
                    </div>
                    {(data.topDefaulters || []).length > 0 && (
                      <button
                        type="button"
                        disabled={printingDemandSlips}
                        onClick={() =>
                          void printDemandSlips({
                            school: data.school,
                            asOfDate: data.asOf,
                            slips: data.topDefaulters,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4c0f22] disabled:opacity-50"
                      >
                        <Printer className="h-3.5 w-3.5" /> {printingDemandSlips ? "Preparing slips…" : "6-Up Slips for Top Accounts"}
                      </button>
                    )}
                  </div>

                  {/* Ageing Risk Horizontal Bars */}
                  <div className="mb-4 space-y-2 text-xs">
                    {(() => {
                      const maxSlab = Math.max(
                        1,
                        ...(data.ageingSlabs || []).map((s: any) => s.amount)
                      );
                      return (data.ageingSlabs || []).map((s: any) => (
                        <div key={s.key} className="space-y-0.5">
                          <div className="flex justify-between">
                            <span className="font-medium text-slate-700">
                              {s.label} ({s.studentCount} stu)
                            </span>
                            <span className="font-bold text-slate-900">{money(s.amount)}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${
                                s.key === "d90"
                                  ? "bg-rose-600"
                                  : s.key === "d61_90"
                                  ? "bg-orange-500"
                                  : s.key === "d31_60"
                                  ? "bg-amber-500"
                                  : s.key === "d0_30"
                                  ? "bg-indigo-500"
                                  : "bg-slate-400"
                              }`}
                              style={{ width: `${Math.min(100, (s.amount / maxSlab) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ));
                    })()}
                  </div>

                  <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-100">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-2.5 py-1.5 text-left">Top Overdue Students</th>
                          <th className="px-2.5 py-1.5 text-right">Due</th>
                          <th className="px-2.5 py-1.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(data.topDefaulters || []).slice(0, 8).map((d: any) => (
                          <tr key={d.studentId}>
                            <td className="px-2.5 py-1.5">
                              <div className="font-semibold text-slate-900">{d.name}</div>
                              <div className="text-[10px] text-slate-500">
                                {d.admissionNo} · {d.className}
                              </div>
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-bold text-rose-700">
                              {money(d.total)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right">
                              {d.whatsapp && (
                                <a
                                  href={d.whatsapp}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white"
                                >
                                  <Send className="h-2.5 w-2.5" /> WhatsApp
                                </a>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 1: DAY BOOK */}
      {tab === "daybook" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-slate-600">
              Date{" "}
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`ml-1 ${inputCls}`}
              />
            </label>
            {data && (
              <button
                type="button"
                className={btnLight}
                onClick={() =>
                  void downloadPdfTable({
                    filename: `Day_Book_${data.date}.pdf`,
                    title: `DAY BOOK — ${formatDate(data.date)}`,
                    meta: [
                      `Opening cash: ${inr(data.openingCash)}   Closing cash: ${inr(data.closingCash)}`,
                      `Receipts: ${inr(data.totalReceipts)}   Expenses: ${inr(data.totalExpenses)}   Refunds: ${inr(data.totalRefunds)}`,
                    ],
                    columns: ["Receipt", "Student", "Adm No", "Invoice", "Mode", "Amount"],
                    rows: (data.payments || []).map((p: any) => [
                      p.receiptNo,
                      p.student,
                      p.admissionNo,
                      p.invoiceNo,
                      p.method,
                      inr(p.amount),
                    ]),
                    colWeights: [2, 3, 1.6, 2, 1.2, 1.6],
                  })
                }
              >
                <Download className="h-3.5 w-3.5" /> PDF
              </button>
            )}
          </div>
          {data && (() => {
            const cashReceipts = data.receiptsByMode?.CASH || 0;
            const digitalReceipts = (data.totalReceipts || 0) - cashReceipts;
            const cashExpenses = (data.expenses || []).filter((e: any) => e.method === "CASH").reduce((s: number, e: any) => s + e.amount, 0);
            const cashRefunds = (data.refunds || []).filter((r: any) => r.method === "CASH").reduce((s: number, r: any) => s + r.amount, 0);
            const cashDeposits = (data.deposits || []).reduce((s: number, d: any) => s + d.cashAmount, 0);
            const filteredPayments = (data.payments || []).filter((p: any) => matchesSearch(p, tableSearch));
            return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Daily Money KPIs — {formatDate(data.date)}
                </span>
                <button
                  type="button"
                  onClick={() => setShowKpiDetails((v) => !v)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  {showKpiDetails ? "Hide data behind all KPIs" : "Show data behind all KPIs"}
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className={card}>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Opening cash</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">{money(data.openingCash)}</div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Prior days cumulative Cash Receipts − Cash Expenses − Cash Refunds − Cash Bank Deposits"
                    rows={[{ label: `Carried into ${formatDate(data.date)}`, value: money(data.openingCash) }]}
                  />
                </div>
                <div className={card}>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Receipts (all modes)</div>
                  <div className="mt-1 text-lg font-bold text-emerald-700">{money(data.totalReceipts)}</div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Sum(Active receipts collected on selected day excluding Paper Register & Wallet credit)"
                    rows={[
                      { label: "Cash Collected", value: money(cashReceipts) },
                      { label: "Digital / Cheque Collected", value: money(digitalReceipts) },
                      { label: "Receipt Count", value: (data.payments || []).length },
                    ]}
                  />
                </div>
                <div className={card}>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Expenses + refunds</div>
                  <div className="mt-1 text-lg font-bold text-amber-700">{money((data.totalExpenses || 0) + (data.totalRefunds || 0))}</div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Expenses dated on selected day + Wallet refunds paid on selected day"
                    rows={[
                      { label: `Total Expenses (${(data.expenses || []).length})`, value: money(data.totalExpenses) },
                      { label: "Cash Expenses (−drawer)", value: money(cashExpenses) },
                      { label: `Wallet Refunds (${(data.refunds || []).length})`, value: money(data.totalRefunds) },
                    ]}
                  />
                </div>
                <div className={card}>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Closing cash</div>
                  <div className="mt-1 text-lg font-bold text-indigo-700">{money(data.closingCash)}</div>
                  <KpiBreakdown
                    forceOpen={showKpiDetails}
                    formula="Opening Cash + Cash Receipts − Cash Expenses − Cash Refunds − Cash Deposits"
                    rows={[
                      { label: "Opening (+)", value: money(data.openingCash) },
                      { label: "Cash Receipts (+)", value: money(cashReceipts) },
                      { label: "Cash Out + Bank Deposit (−)", value: money(cashExpenses + cashRefunds + cashDeposits) },
                    ]}
                  />
                </div>
              </div>
              <div className={card}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Day Book Receipts ({filteredPayments.length})
                  </div>
                  <ListSearch
                    value={tableSearch}
                    onChange={(v) => {
                      setTableSearch(v);
                      setSubPage(1);
                    }}
                    placeholder="Filter receipt, student, adm no, mode..."
                    count={filteredPayments.length}
                    total={(data.payments || []).length}
                    className="w-full sm:w-72"
                  />
                </div>
                {/* Visual Mode Proportion Strip */}
                {(data.totalReceipts || 0) > 0 && (
                  <div className="mb-3 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                    {Object.entries(data.receiptsByMode || {}).map(([m, v]) => (
                      <div
                        key={m}
                        title={`${m}: ${money(v as number)}`}
                        style={{
                          width: `${((v as number) / data.totalReceipts) * 100}%`,
                          backgroundColor: MODE_COLORS[m] || "#64748b",
                        }}
                      />
                    ))}
                  </div>
                )}
                <div className="mb-3 flex flex-wrap gap-2 text-xs">
                  {Object.entries(data.receiptsByMode || {}).map(([m, v]) => (
                    <span key={m} className="inline-flex items-center gap-1.5 rounded bg-slate-100 px-2.5 py-1">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: MODE_COLORS[m] || "#64748b" }}
                      />
                      {m}: <strong>{money(v as number)}</strong>
                    </span>
                  ))}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px]">
                    <thead>
                      <tr>
                        <th className={th}>Time (IST)</th>
                        <th className={th}>Receipt</th>
                        <th className={th}>Student</th>
                        <th className={th}>Invoice</th>
                        <th className={th}>Mode</th>
                        <th className={th}>Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginateSlice<any>(filteredPayments, subPage, 20).rows.map((p: any) => (
                        <tr key={p.receiptNo}>
                          <td className={td}>{p.time ? formatDateTime(p.time) : "—"}</td>
                          <td className={td}>{p.receiptNo}</td>
                          <td className={td}>
                            {p.student} · {p.admissionNo}
                          </td>
                          <td className={td}>{p.invoiceNo}</td>
                          <td className={td}>{p.method}</td>
                          <td className={td}>{money(p.amount)}</td>
                        </tr>
                      ))}
                      {filteredPayments.length === 0 && (
                        <tr>
                          <td className={td} colSpan={6}>
                            No matching receipts on this day.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={subPage}
                  total={filteredPayments.length}
                  pageSize={20}
                  onChange={setSubPage}
                  label="receipts"
                />
              </div>
            </>
            );
          })()}
        </div>
      )}

      {/* TAB 2: DUES AGEING */}
      {tab === "ageing" && data && (
        <div className="space-y-4">
          <div className={card}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Unpaid dues by delay duration as of {formatDate(data.asOf)}. Oldest dues first.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={printingDemandSlips || !data.rows?.length}
                  onClick={() =>
                    void printDemandSlips({
                      school: data.school,
                      asOfDate: data.asOf,
                      slips: data.rows,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22] disabled:opacity-50"
                >
                  <Printer className="h-3.5 w-3.5" /> {printingDemandSlips ? "Preparing slips…" : "6-Up Diary Demand Slips PDF"}
                </button>
                <button
                  type="button"
                  className={btnLight}
                  onClick={() =>
                    void downloadPdfTable({
                      filename: `Dues_Ageing_${data.asOf}.pdf`,
                      title: "FEE DEFAULTERS — DUES AGEING",
                      meta: [
                        `As of ${formatDate(data.asOf)} · Total due ${inr(data.totals?.total)}`,
                      ],
                      columns: ["Student", "Class", "Not due", "0-30", "31-60", "61-90", "90+", "Total"],
                      rows: (data.rows || []).map((r: any) => [
                        `${r.name} (${r.admissionNo})`,
                        r.className,
                        inr(r.notDue),
                        inr(r.d0_30),
                        inr(r.d31_60),
                        inr(r.d61_90),
                        inr(r.d90),
                        inr(r.total),
                      ]),
                      colWeights: [3.2, 1.8, 1.3, 1.3, 1.3, 1.3, 1.3, 1.5],
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
            </div>

            {/* Ageing Summary Bar */}
            {(data.totals?.total || 0) > 0 && (
              <div className="mb-4 grid gap-2 sm:grid-cols-5">
                {[
                  ["Not Due Yet", data.totals.notDue, "bg-slate-100 text-slate-800"],
                  ["0–30 Days", data.totals.d0_30, "bg-indigo-50 text-indigo-800"],
                  ["31–60 Days", data.totals.d31_60, "bg-amber-50 text-amber-800"],
                  ["61–90 Days", data.totals.d61_90, "bg-orange-50 text-orange-800"],
                  ["90+ High Risk", data.totals.d90, "bg-rose-50 text-rose-800"],
                ].map(([label, val, cls]) => (
                  <div key={String(label)} className={`rounded-lg px-3 py-2 text-xs ${cls}`}>
                    <div className="text-[10px] font-semibold uppercase">{label}</div>
                    <div className="mt-0.5 font-bold">{money(val as number)}</div>
                  </div>
                ))}
              </div>
            )}

              <div className="mb-3">
                <ListSearch
                  value={tableSearch}
                  onChange={(v) => {
                    setTableSearch(v);
                    setSubPage(1);
                  }}
                  placeholder="Filter student name, adm no or class..."
                  count={(data.rows || []).filter((r: any) => matchesSearch(r, tableSearch)).length}
                  total={(data.rows || []).length}
                />
              </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr>
                    <th className={th}>Student</th>
                    <th className={th}>Class</th>
                    <th className={th}>Not yet due</th>
                    <th className={th}>0–30 days</th>
                    <th className={th}>31–60</th>
                    <th className={th}>61–90</th>
                    <th className={th}>90+</th>
                    <th className={th}>Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="bg-slate-50 font-semibold">
                    <td className={td}>All students ({(data.rows || []).length})</td>
                    <td className={td}></td>
                    <td className={td}>{money(data.totals?.notDue)}</td>
                    <td className={td}>{money(data.totals?.d0_30)}</td>
                    <td className={td}>{money(data.totals?.d31_60)}</td>
                    <td className={td}>{money(data.totals?.d61_90)}</td>
                    <td className={td}>{money(data.totals?.d90)}</td>
                    <td className={td}>{money(data.totals?.total)}</td>
                  </tr>
                  {paginateSlice<any>((data.rows || []).filter((r: any) => matchesSearch(r, tableSearch)), subPage, 20).rows.map((r: any) => (
                    <tr key={r.studentId}>
                      <td className={td}>
                        {r.name} · {r.admissionNo}
                      </td>
                      <td className={td}>{r.className}</td>
                      <td className={td}>{money(r.notDue)}</td>
                      <td className={td}>{money(r.d0_30)}</td>
                      <td className={td}>{money(r.d31_60)}</td>
                      <td className={td}>{money(r.d61_90)}</td>
                      <td className={`${td} ${r.d90 > 0 ? "font-semibold text-rose-700" : ""}`}>
                        {money(r.d90)}
                      </td>
                      <td className={`${td} font-semibold`}>{money(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={subPage}
              total={(data.rows || []).filter((r: any) => matchesSearch(r, tableSearch)).length}
              pageSize={20}
              onChange={setSubPage}
              label="students with dues"
            />
          </div>
        </div>
      )}

      {/* TAB 3: INCOME & EXPENSE */}
      {tab === "income" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label className="font-medium text-slate-600">
                From{" "}
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className={`ml-1 ${inputCls}`}
                />
              </label>
              <label className="font-medium text-slate-600">
                To{" "}
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className={`ml-1 ${inputCls}`}
                />
              </label>
            </div>
            {data && (
              <div className="flex gap-2">
                <button
                  type="button"
                  className={btnLight}
                  onClick={() =>
                    downloadCSV(
                      `Income_Expense_${data.from}_to_${data.to}.csv`,
                      ["Month", "FeeRevenue", "Expenses", "WalletRefunds", "NetSurplus"],
                      (data.months || []).map((m: any) => [
                        m.month,
                        m.income,
                        m.expense,
                        m.refunds,
                        m.net,
                      ])
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                <button
                  type="button"
                  className={btnLight}
                  onClick={() =>
                    void downloadPdfTable({
                      filename: `Income_Expense_${data.from}_to_${data.to}.pdf`,
                      title: `INCOME & EXPENSE LEDGER (${formatDate(data.from)} – ${formatDate(data.to)})`,
                      meta: [
                        `Earned Fee Revenue: ${inr(data.totalIncome)}   |   Expenses: ${inr(data.totalExpense)}   |   Refunds: ${inr(data.totalRefunds)}   |   Surplus: ${inr(data.surplus)}`,
                        `Advance Wallet Inflow: ${inr(data.advancesReceived)}   |   Applied to Fees: ${inr(data.advancesApplied)}`,
                      ],
                      columns: ["Month", "Fee Income", "Expenses", "Refunds", "Net"],
                      rows: (data.months || []).map((m: any) => [
                        m.month,
                        inr(m.income),
                        inr(m.expense),
                        inr(m.refunds),
                        inr(m.net),
                      ]),
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
            )}
          </div>
          {data && (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                {[
                  ["Earned fee revenue", data.totalIncome],
                  ["Expenses", data.totalExpense],
                  ["Wallet refunds", data.totalRefunds],
                  ["Net surplus", data.surplus],
                ].map(([l, v]) => (
                  <div key={l as string} className={card}>
                    <div className="text-[11px] font-semibold uppercase text-slate-500">
                      {l}
                    </div>
                    <div
                      className={`mt-1 text-lg font-bold ${
                        (v as number) < 0 ? "text-rose-700" : "text-slate-900"
                      }`}
                    >
                      {money(v as number)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className={card}>
                  <h3 className="mb-2 text-sm font-semibold">Income ledger by fee head</h3>
                  <div className="space-y-2 text-xs">
                    {Object.entries(data.incomeByHead || {}).map(([k, v]) => {
                      const pct =
                        (data.totalIncome || 0) > 0
                          ? Math.round(((v as number) / data.totalIncome) * 100)
                          : 0;
                      return (
                        <div key={k} className="space-y-0.5">
                          <div className="flex justify-between">
                            <span>{k}</span>
                            <span className="font-semibold">
                              {money(v as number)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-indigo-600"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {(data.advancesReceived || 0) > 0 && (
                      <div className="flex justify-between pt-1 text-indigo-700">
                        <span>Advances collected into wallets (liability)</span>
                        <strong>{money(data.advancesReceived)}</strong>
                      </div>
                    )}
                  </div>
                </div>
                <div className={card}>
                  <h3 className="mb-2 text-sm font-semibold">Expense ledger by category</h3>
                  <table className="w-full">
                    <tbody className="divide-y divide-slate-100">
                      {Object.entries(data.expenseByCategory || {}).map(([k, v]) => (
                        <tr key={k}>
                          <td className={td}>{k.replace(/_/g, " ")}</td>
                          <td className={`${td} text-right`}>{money(v as number)}</td>
                        </tr>
                      ))}
                      {Object.keys(data.expenseByCategory || {}).length === 0 && (
                        <tr>
                          <td className={td}>No expenses in this period.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className={card}>
                <h3 className="mb-2 text-sm font-semibold">Month by month</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px]">
                    <thead>
                      <tr>
                        <th className={th}>Month</th>
                        <th className={th}>Income</th>
                        <th className={th}>Expenses</th>
                        <th className={th}>Refunds</th>
                        <th className={th}>Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.months || []).map((m: any) => (
                        <tr key={m.month}>
                          <td className={td}>{m.month}</td>
                          <td className={td}>{money(m.income)}</td>
                          <td className={td}>{money(m.expense)}</td>
                          <td className={td}>{money(m.refunds)}</td>
                          <td className={`${td} font-semibold ${m.net < 0 ? "text-rose-700" : ""}`}>
                            {money(m.net)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: CASH DEPOSITS */}
      {tab === "deposits" && data && (
        <div className="space-y-4">
          <div className={card}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="text-xs text-slate-600">
                Cash in drawer (after cash expenses/refunds):{" "}
                <strong className="text-slate-900">{money(data.cashInHand)}</strong> · Cash
                receipts un-batched for deposit:{" "}
                <strong className="text-slate-900">{money(data.undepositedCash)}</strong> (
                {data.undepositedCount} receipts)
              </div>
              <button
                type="button"
                className={btn}
                disabled={!data.undepositedCount}
                onClick={() => setDepositModal(true)}
              >
                Make deposit slip
              </button>
            </div>
          </div>
          <div className={card}>
            <div className="mb-3">
              <ListSearch
                value={tableSearch}
                onChange={(v) => {
                  setTableSearch(v);
                  setSubPage(1);
                }}
                placeholder="Filter deposits by slip no, bank, reference or date..."
                count={(data.deposits || []).filter((d: any) => matchesSearch(d, tableSearch)).length}
                total={(data.deposits || []).length}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={th}>Slip</th>
                    <th className={th}>Date</th>
                    <th className={th}>Bank</th>
                    <th className={th}>Reference</th>
                    <th className={th}>Cash</th>
                    <th className={th}>Cheques</th>
                    <th className={th}>In bank statement?</th>
                    <th className={th}></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginateSlice<any>((data.deposits || []).filter((d: any) => matchesSearch(d, tableSearch)), subPage, 12).rows.map((d: any) => (
                    <tr key={d.id}>
                      <td className={td}>{d.depositNo}</td>
                      <td className={td}>
                        <div>{formatDate(d.depositDate)}</div>
                        {d.createdAt ? <div className="text-[10px] text-slate-400">Logged {formatDateTime(d.createdAt)}</div> : null}
                      </td>
                      <td className={td}>{d.bankName}</td>
                      <td className={td}>{d.reference || "—"}</td>
                      <td className={td}>{money(d.cashAmount)}</td>
                      <td className={td}>{money(d.chequeAmount)}</td>
                      <td className={td}>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={d.reconciled}
                            onChange={(e) =>
                              void post("/api/fees/accounts", {
                                action: "reconcile_deposit",
                                id: d.id,
                                reconciled: e.target.checked,
                              })
                            }
                          />
                          {d.reconciled ? "Matched" : "Not yet"}
                        </label>
                      </td>
                      <td className={`${td} text-right`}>
                        {!d.reconciled && (
                          <button
                            type="button"
                            title="Undo deposit slip & release receipts"
                            onClick={() =>
                              void post("/api/fees/accounts", {
                                action: "delete_deposit",
                                id: d.id,
                              })
                            }
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(data.deposits || []).length === 0 && (
                    <tr>
                      <td className={td} colSpan={8}>
                        No deposits yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={subPage}
              total={(data.deposits || []).filter((d: any) => matchesSearch(d, tableSearch)).length}
              pageSize={12}
              onChange={setSubPage}
              label="deposit slips"
            />
          </div>
        </div>
      )}

      {/* TAB 5: REFUNDS & WALLETS */}
      {tab === "refunds" && data && (
        <div className="space-y-4">
          <ListSearch
            value={tableSearch}
            onChange={(v) => {
              setTableSearch(v);
              setSubPage(1);
              setSubPage2(1);
            }}
            placeholder="Search wallets & refunds by student, adm no, refund no, reason..."
            count={(data.wallets || []).filter((w: any) => matchesSearch(w, tableSearch)).length + (data.refunds || []).filter((r: any) => matchesSearch(r, tableSearch)).length}
            total={(data.wallets || []).length + (data.refunds || []).length}
          />
          <div className="grid gap-4 lg:grid-cols-2">
          <div className={card}>
            <h3 className="mb-1 text-sm font-semibold">Advance wallet balances</h3>
            <p className="mb-2 text-xs text-slate-500">
              Money paid in advance or overpaid. Refund it when a student leaves, or apply to future fees.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[400px]">
                <tbody className="divide-y divide-slate-100">
                  {paginateSlice<any>((data.wallets || []).filter((w: any) => matchesSearch(w, tableSearch)), subPage, 10).rows.map((w: any) => (
                    <tr key={w.id}>
                      <td className={td}>
                        {w.user?.name} · {w.admissionNo}
                        <div className="text-[10px] text-slate-400">
                          {w.classroom?.name || "—"} · {w.enrollmentStatus}
                        </div>
                      </td>
                      <td className={`${td} text-right font-semibold`}>
                        {money(w.advanceCredit)}
                      </td>
                      <td className={`${td} text-right`}>
                        <button
                          type="button"
                          className={btnLight}
                          onClick={() => {
                            setRefundTarget({
                              id: w.id,
                              name: w.user?.name || w.admissionNo,
                              max: w.advanceCredit,
                            });
                            setRefundForm({
                              amount: String(w.advanceCredit),
                              method: "BANK_TRANSFER",
                              reference: "",
                              reason: "",
                            });
                          }}
                        >
                          Refund
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(data.wallets || []).length === 0 && (
                    <tr>
                      <td className={td}>No student has an advance balance.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={subPage}
              total={(data.wallets || []).filter((w: any) => matchesSearch(w, tableSearch)).length}
              pageSize={10}
              onChange={setSubPage}
              label="wallets"
            />
          </div>
          <div className={card}>
            <h3 className="mb-2 text-sm font-semibold">Refunds and credit notes</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[400px]">
                <tbody className="divide-y divide-slate-100">
                  {paginateSlice<any>((data.refunds || []).filter((r: any) => matchesSearch(r, tableSearch)), subPage2, 10).rows.map((r: any) => (
                    <tr key={r.id}>
                      <td className={td}>
                        <strong>{r.refundNo}</strong> ·{" "}
                        {r.kind === "CREDIT_NOTE" ? "Credit note" : r.method}
                        <div className="text-[10px] text-slate-400">
                          {formatDateTime(r.createdAt)} · {r.reason} · by {r.createdBy}
                        </div>
                      </td>
                      <td className={`${td} text-right font-semibold`}>{money(r.amount)}</td>
                      {isAdmin && (
                        <td className={`${td} text-right`}>
                          {r.kind === "CREDIT_NOTE" && r.invoiceId && (
                            <button
                              type="button"
                              onClick={() => {
                                const reason = window.prompt(
                                  `Reverse credit note ${r.refundNo}? Reason (min 5 chars):`
                                );
                                if (!reason) return;
                                void post(
                                  "/api/fees",
                                  {
                                    action: "reverse_credit_note",
                                    invoiceId: r.invoiceId,
                                    refundId: r.id,
                                    reason,
                                  },
                                  "PATCH"
                                );
                              }}
                              className="rounded border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              Reverse CN
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {(data.refunds || []).length === 0 && (
                    <tr>
                      <td className={td}>None yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={subPage2}
              total={(data.refunds || []).filter((r: any) => matchesSearch(r, tableSearch)).length}
              pageSize={10}
              onChange={setSubPage2}
              label="refunds"
            />
          </div>
        </div>
        </div>
      )}

      {/* TAB 6: CONCESSION APPROVALS */}
      {tab === "approvals" && data && (
        <div className={card}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Discounts and fine waivers above the limit set in Settings.{" "}
              {isAdmin ? "Approve or reject below." : "Only the Owner / Admin can decide."}
            </p>
            <ListSearch
              value={tableSearch}
              onChange={(v) => {
                setTableSearch(v);
                setSubPage(1);
              }}
              placeholder="Filter by student, invoice, requester or reason..."
              count={(data.approvals || []).filter((a: any) => matchesSearch(a, tableSearch)).length}
              total={(data.approvals || []).length}
              className="w-full sm:w-72"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px]">
              <thead>
                <tr>
                  <th className={th}>Requested</th>
                  <th className={th}>Student / invoice</th>
                  <th className={th}>Type</th>
                  <th className={th}>Amount</th>
                  <th className={th}>Reason</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginateSlice<any>((data.approvals || []).filter((a: any) => matchesSearch(a, tableSearch)), subPage, 15).rows.map((a: any) => (
                  <tr key={a.id}>
                    <td className={td}>
                      {formatDateTime(a.createdAt)}
                      <div className="text-[10px] text-slate-400">by {a.requestedBy}</div>
                    </td>
                    <td className={td}>
                      {a.invoice?.student?.user?.name}
                      <div className="text-[10px] text-slate-400">
                        {a.invoice?.invoiceNo} · {a.invoice?.title}
                      </div>
                    </td>
                    <td className={td}>
                      {a.type === "DISCOUNT" ? "Concession" : "Waive late fine"}
                    </td>
                    <td className={td}>{money(a.amount)}</td>
                    <td className={td}>{a.reason}</td>
                    <td className={td}>
                      {a.status === "PENDING" && isAdmin ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            className={btn}
                            onClick={() =>
                              void post(
                                "/api/fees",
                                { action: "decide_approval", approvalId: a.id, approve: true },
                                "PATCH"
                              )
                            }
                          >
                            <Check className="h-3 w-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            className={btnLight}
                            onClick={() =>
                              void post(
                                "/api/fees",
                                { action: "decide_approval", approvalId: a.id, approve: false },
                                "PATCH"
                              )
                            }
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <Badge variant={statusVariant(a.status)}>
                          {a.status}
                          {a.decidedBy ? ` · ${a.decidedBy}` : ""}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
                {(data.approvals || []).length === 0 && (
                  <tr>
                    <td className={td} colSpan={6}>
                      No requests.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={subPage}
            total={(data.approvals || []).filter((a: any) => matchesSearch(a, tableSearch)).length}
            pageSize={15}
            onChange={setSubPage}
            label="approvals"
          />
        </div>
      )}

      {/* TAB 7: REMINDERS */}
      {tab === "reminders" && data && (
        <div className={card}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Reminders from the last 7 days. &quot;To send&quot; links open WhatsApp pre-filled — press Send there, then mark sent.
            </p>
            <ListSearch
              value={tableSearch}
              onChange={(v) => {
                setTableSearch(v);
                setSubPage(1);
              }}
              placeholder="Filter reminders by student, invoice or recipient..."
              count={(data.reminders || []).filter((r: any) => matchesSearch(r, tableSearch)).length}
              total={(data.reminders || []).length}
              className="w-full sm:w-72"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px]">
              <thead>
                <tr>
                  <th className={th}>Prepared</th>
                  <th className={th}>Student</th>
                  <th className={th}>To</th>
                  <th className={th}>Status</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginateSlice<any>((data.reminders || []).filter((r: any) => matchesSearch(r, tableSearch)), subPage, 15).rows.map((r: any) => (
                  <tr key={r.id}>
                    <td className={td}>{formatDateTime(r.sentAt)}</td>
                    <td className={td}>
                      {r.student}
                      <div className="text-[10px] text-slate-400">
                        {r.invoiceNo} · {r.invoiceStatus}
                      </div>
                    </td>
                    <td className={td}>{r.recipient}</td>
                    <td className={td}>
                      <Badge variant={r.deliveryStatus === "TO_SEND" ? "amber" : "emerald"}>
                        {r.deliveryStatus === "TO_SEND"
                          ? "To send"
                          : r.deliveryStatus === "EMAILED"
                          ? "Emailed"
                          : "Sent on WhatsApp"}
                      </Badge>
                    </td>
                    <td className={`${td} text-right`}>
                      {r.deliveryStatus === "TO_SEND" && (
                        <div className="flex justify-end gap-1.5">
                          {r.whatsapp ? (
                            <a
                              href={r.whatsapp}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={btn}
                            >
                              <Send className="h-3 w-3" />
                              WhatsApp
                            </a>
                          ) : (
                            <span className="text-[11px] text-rose-600">No valid mobile</span>
                          )}
                          <button
                            type="button"
                            className={btnLight}
                            onClick={() =>
                              void post("/api/fees/reminders", { id: r.id }, "PATCH")
                            }
                          >
                            Mark sent
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {(data.reminders || []).length === 0 && (
                  <tr>
                    <td className={td} colSpan={5}>
                      No reminders in the last 7 days. Use &quot;Prepare reminders now&quot; above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={subPage}
            total={(data.reminders || []).filter((r: any) => matchesSearch(r, tableSearch)).length}
            pageSize={15}
            onChange={setSubPage}
            label="reminders"
          />
        </div>
      )}

      {/* TAB 8: STUDENT STATEMENT */}
      {tab === "statement" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="w-full sm:w-auto sm:min-w-[260px]">
              <StudentPicker value={studentId} onChange={setStudentId} />
            </div>
            <label className="font-medium text-slate-600">
              From{" "}
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className={`ml-1 ${inputCls}`}
              />
            </label>
            <label className="font-medium text-slate-600">
              To{" "}
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className={`ml-1 ${inputCls}`}
              />
            </label>
          </div>
          {data && data.student && (
            <div className={card}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm">
                  <strong>{data.student.name}</strong> · {data.student.admissionNo} ·{" "}
                  {data.student.className}
                </div>
                <button
                  type="button"
                  className={btnLight}
                  onClick={() =>
                    void downloadPdfTable({
                      filename: `Fee_Statement_${data.student.admissionNo}.pdf`,
                      title: "FEE STATEMENT",
                      meta: [
                        `${data.student.name} · Adm ${data.student.admissionNo} · ${data.student.className}${
                          data.student.fatherName ? ` · Father: ${data.student.fatherName}` : ""
                        }`,
                        `Period: ${formatDate(data.from)} to ${formatDate(data.to)}`,
                        `Billed ${inr(data.totals?.billed)} · Paid ${inr(data.totals?.paid)} · Balance ${inr(data.totals?.balance)} · Tuition fee paid ${inr(data.totals?.tuitionPaid)}`,
                      ],
                      columns: ["Invoice", "Description", "Due", "Amount", "Paid", "Balance"],
                      rows: (data.invoices || []).map((i: any) => [
                        i.invoiceNo,
                        i.title,
                        formatDate(i.dueDate),
                        inr(i.net),
                        inr(i.paid),
                        inr(i.balance),
                      ]),
                      colWeights: [2, 4, 1.6, 1.5, 1.5, 1.5],
                      footerLines: [
                        "This statement is computer generated from the school's fee records.",
                      ],
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Statement PDF
                </button>
              </div>
              <div className="mb-3 flex flex-wrap gap-2 text-xs">
                <span className="rounded bg-slate-100 px-2 py-1">
                  Billed <strong>{money(data.totals?.billed)}</strong>
                </span>
                <span className="rounded bg-slate-100 px-2 py-1">
                  Paid <strong>{money(data.totals?.paid)}</strong>
                </span>
                <span className="rounded bg-slate-100 px-2 py-1">
                  Balance <strong>{money(data.totals?.balance)}</strong>
                </span>
                <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-800">
                  Tuition fee paid (tax deduction){" "}
                  <strong>{money(data.totals?.tuitionPaid)}</strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px]">
                  <thead>
                    <tr>
                      <th className={th}>Invoice</th>
                      <th className={th}>Description</th>
                      <th className={th}>Due</th>
                      <th className={th}>Amount</th>
                      <th className={th}>Paid</th>
                      <th className={th}>Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginateSlice<any>(data.invoices || [], subPage, 15).rows.map((i: any) => (
                      <tr key={i.invoiceNo}>
                        <td className={td}>{i.invoiceNo}</td>
                        <td className={td}>{i.title}</td>
                        <td className={td}>
                          <div>Due {formatDate(i.dueDate)}</div>
                          {i.createdAt ? <div className="text-[10px] text-slate-400">Billed {formatDateTime(i.createdAt)}</div> : null}
                        </td>
                        <td className={td}>{money(i.net)}</td>
                        <td className={td}>{money(i.paid)}</td>
                        <td className={`${td} font-semibold`}>{money(i.balance)}</td>
                      </tr>
                    ))}
                    {(data.invoices || []).length === 0 && (
                      <tr>
                        <td className={td} colSpan={6}>
                          No invoices in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={subPage}
                total={(data.invoices || []).length}
                pageSize={15}
                onChange={setSubPage}
                label="invoices"
              />
            </div>
          )}
        </div>
      )}

      {/* TAB: TRIAL BALANCE, INCOME & EXPENDITURE (P&L), BALANCE SHEET & GST SUMMARY */}
      {tab === "statements" && data?.statements && (
        <div className="space-y-4">
          <div className={`${card} flex flex-wrap items-center justify-between gap-2 text-xs`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#6d1832]">Financial Statements &amp; GST Period</span>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
              <span className="text-slate-400">to</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
            </div>
            <button
              type="button"
              className={btn}
              onClick={() =>
                downloadPdfTable({
                  filename: `Financial_Statements_${from}_to_${to}.pdf`,
                  title: `TRIAL BALANCE & FINANCIAL SUMMARY (${from} TO ${to})`,
                  meta: [
                    `Total Income: ${inr(data.statements.incomeExpenditure.totalIncome)} | Expenses: ${inr(data.statements.incomeExpenditure.totalExpenses)} | Net Surplus: ${inr(data.statements.incomeExpenditure.netSurplus)}`,
                    `Assets: ${inr(data.statements.balanceSheet.totalAssets)} | Liabilities + Surplus: ${inr(data.statements.balanceSheet.totalLiabilities)}`,
                  ],
                  columns: ["Ledger Account", "Group", "Debit (Rs.)", "Credit (Rs.)"],
                  rows: data.statements.trialBalance.map((t: any) => [
                    t.ledger,
                    t.group,
                    t.debit > 0 ? t.debit.toFixed(2) : "0.00",
                    t.credit > 0 ? t.credit.toFixed(2) : "0.00",
                  ]),
                })
              }
            >
              <Download className="h-3.5 w-3.5" /> Statements PDF
            </button>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Income & Expenditure (P&L) */}
            <div className={card}>
              <h3 className="text-sm font-bold text-slate-900">Income &amp; Expenditure Statement (P&amp;L)</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-lg bg-emerald-50/60 p-3">
                  <div className="mb-1.5 font-bold uppercase text-emerald-900">Income (Collected Excl. GST)</div>
                  {Object.entries(data.statements.incomeExpenditure.feeIncomeByCategory || {}).map(([cat, amt]: any) => (
                    <div key={cat} className="flex justify-between py-0.5 text-slate-700">
                      <span>{cat} Fees</span>
                      <span className="font-semibold">{money(amt)}</span>
                    </div>
                  ))}
                  {data.statements.incomeExpenditure.deductionIncome > 0 && (
                    <div className="flex justify-between py-0.5 text-slate-700">
                      <span>Caution Deductions</span>
                      <span className="font-semibold">{money(data.statements.incomeExpenditure.deductionIncome)}</span>
                    </div>
                  )}
                  <div className="mt-2 flex justify-between border-t border-emerald-200 pt-1.5 font-bold text-emerald-900">
                    <span>Total Income</span>
                    <span>{money(data.statements.incomeExpenditure.totalIncome)}</span>
                  </div>
                </div>

                <div className="rounded-lg bg-rose-50/60 p-3">
                  <div className="mb-1.5 font-bold uppercase text-rose-900">Expenditure (Expenses + Payroll)</div>
                  {Object.entries(data.statements.incomeExpenditure.expenseByCategory || {}).map(([cat, amt]: any) => (
                    <div key={cat} className="flex justify-between py-0.5 text-slate-700">
                      <span>{cat.replace(/_/g, " ")}</span>
                      <span className="font-semibold">{money(amt)}</span>
                    </div>
                  ))}
                  <div className="mt-2 flex justify-between border-t border-rose-200 pt-1.5 font-bold text-rose-900">
                    <span>Total Expenses</span>
                    <span>{money(data.statements.incomeExpenditure.totalExpenses)}</span>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white">
                <span>NET OPERATING SURPLUS / DEFICIT</span>
                <span>{money(data.statements.incomeExpenditure.netSurplus)}</span>
              </div>
            </div>

            {/* Balance Sheet */}
            <div className={card}>
              <h3 className="text-sm font-bold text-slate-900">Balance Sheet Snapshot (As on {formatDate(to)})</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-lg bg-indigo-50/60 p-3">
                  <div className="mb-1.5 font-bold uppercase text-indigo-900">Assets &amp; Receivables</div>
                  {(data.statements.balanceSheet.assets || []).map((a: any) => (
                    <div key={a.label} className="flex justify-between py-0.5 text-slate-700">
                      <span>{a.label}</span>
                      <span className="font-semibold">{money(a.amount)}</span>
                    </div>
                  ))}
                  <div className="mt-2 flex justify-between border-t border-indigo-200 pt-1.5 font-bold text-indigo-900">
                    <span>Total Assets</span>
                    <span>{money(data.statements.balanceSheet.totalAssets)}</span>
                  </div>
                </div>
                <div className="rounded-lg bg-amber-50/60 p-3">
                  <div className="mb-1.5 font-bold uppercase text-amber-900">Liabilities &amp; Reserves</div>
                  {(data.statements.balanceSheet.liabilities || []).map((l: any) => (
                    <div key={l.label} className="flex justify-between py-0.5 text-slate-700">
                      <span>{l.label}</span>
                      <span className="font-semibold">{money(l.amount)}</span>
                    </div>
                  ))}
                  <div className="mt-2 flex justify-between border-t border-amber-200 pt-1.5 font-bold text-amber-900">
                    <span>Total Liabilities + Surplus</span>
                    <span>{money(data.statements.balanceSheet.totalLiabilities)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Trial Balance + GST Tax Output Table */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className={`${card} lg:col-span-8`}>
              <h3 className="mb-2 text-sm font-bold text-slate-900">Trial Balance (Ledger Summary)</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className={th}>Ledger Account</th>
                      <th className={th}>Group</th>
                      <th className={`${th} text-right`}>Debit (Dr)</th>
                      <th className={`${th} text-right`}>Credit (Cr)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.statements.trialBalance || []).map((r: any) => (
                      <tr key={r.ledger}>
                        <td className={`${td} font-medium text-slate-900`}>{r.ledger}</td>
                        <td className={td}><Badge>{r.group}</Badge></td>
                        <td className={`${td} text-right font-mono`}>{r.debit > 0 ? money(r.debit) : "—"}</td>
                        <td className={`${td} text-right font-mono`}>{r.credit > 0 ? money(r.credit) : "—"}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-900 font-bold text-white">
                      <td className="px-3 py-2" colSpan={2}>GRAND TOTAL (BALANCED)</td>
                      <td className="px-3 py-2 text-right font-mono">
                        {money((data.statements.trialBalance || []).reduce((s: number, r: any) => s + r.debit, 0))}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {money((data.statements.trialBalance || []).reduce((s: number, r: any) => s + r.credit, 0))}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className={`${card} lg:col-span-4`}>
              <h3 className="mb-2 text-sm font-bold text-slate-900">GST / Tax Output Summary</h3>
              <p className="mb-3 text-[11px] text-slate-500">Educational tuition is 0% Exempt; Uniforms &amp; taxable store items roll up by GST slab.</p>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className={th}>Rate</th>
                    <th className={`${th} text-right`}>Base</th>
                    <th className={`${th} text-right`}>GST</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.statements.gstSummary || []).map((g: any) => (
                    <tr key={g.rate}>
                      <td className={`${td} font-semibold`}>{g.rate === 0 ? "0% Exempt" : `${g.rate}% GST`}</td>
                      <td className={`${td} text-right`}>{money(g.taxableValue)}</td>
                      <td className={`${td} text-right font-semibold`}>{money(g.gstAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 9: TALLY EXPORT */}
      {tab === "tally" && (
        <div className={card}>
          <h3 className="text-sm font-semibold">Export to Tally</h3>
          <p className="mt-1 text-xs text-slate-500">
            Downloads receipts, expenses and refunds as Tally vouchers (XML). In Tally: Gateway of
            Tally → Import → Vouchers. Create ledgers: Cash, Bank Account, Student Advances, Tuition
            Fee, Transport Fee, Lab Fee, Library Fee, Exam Fee, Admission Fee, Late Fine, Other
            Fee Income, and Expense category ledgers.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <label className="font-medium text-slate-600">
              From{" "}
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className={`ml-1 ${inputCls}`}
              />
            </label>
            <label className="font-medium text-slate-600">
              To{" "}
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className={`ml-1 ${inputCls}`}
              />
            </label>
            <a className={btn} href={`/api/fees/accounts?view=tally&from=${from}&to=${to}`}>
              <Download className="h-3.5 w-3.5" /> Download Tally XML
            </a>
          </div>
        </div>
      )}

      {monthlyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold">Raise Monthly Invoices</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setMonthlyModal(false);
                void runJob("run_monthly_invoices", "Monthly invoices", { billingMonth });
              }}
              className="mt-3 space-y-3"
            >
              <label className="block text-xs font-medium text-slate-700">
                Billing Month *
                <input
                  type="month"
                  required
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  className={`mt-1 w-full ${inputCls}`}
                />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={btn}>
                  Generate Now
                </button>
                <button
                  type="button"
                  onClick={() => setMonthlyModal(false)}
                  className={btnLight}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {depositModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold">Create Bank Deposit Slip</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDepositModal(false);
                void post("/api/fees/accounts", { action: "create_deposit", ...depositForm });
              }}
              className="mt-3 space-y-3"
            >
              <label className="block text-xs font-medium text-slate-700">
                Bank Account Name *
                <input
                  required
                  value={depositForm.bankName}
                  onChange={(e) => setDepositForm({ ...depositForm, bankName: e.target.value })}
                  className={`mt-1 w-full ${inputCls}`}
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Deposit Date *
                <input
                  type="date"
                  required
                  value={depositForm.depositDate}
                  onChange={(e) =>
                    setDepositForm({ ...depositForm, depositDate: e.target.value })
                  }
                  className={`mt-1 w-full ${inputCls}`}
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Challan / Slip Reference
                <input
                  value={depositForm.reference}
                  onChange={(e) => setDepositForm({ ...depositForm, reference: e.target.value })}
                  placeholder="Optional bank slip ref"
                  className={`mt-1 w-full ${inputCls}`}
                />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={btn}>
                  Create Deposit Slip
                </button>
                <button
                  type="button"
                  onClick={() => setDepositModal(false)}
                  className={btnLight}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold">Refund Wallet — {refundTarget.name}</h3>
            <p className="text-xs text-slate-500">
              Available balance: {money(refundTarget.max)}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const payload = {
                  action: "refund_wallet",
                  studentId: refundTarget.id,
                  amount: Number(refundForm.amount),
                  method: refundForm.method,
                  reference: refundForm.reference,
                  reason: refundForm.reason,
                };
                setRefundTarget(null);
                void post("/api/fees/accounts", payload);
              }}
              className="mt-3 space-y-3"
            >
              <label className="block text-xs font-medium text-slate-700">
                Refund Amount (₹) *
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  max={refundTarget.max}
                  required
                  value={refundForm.amount}
                  onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })}
                  className={`mt-1 w-full ${inputCls}`}
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Refund Mode *
                <select
                  value={refundForm.method}
                  onChange={(e) => setRefundForm({ ...refundForm, method: e.target.value })}
                  className={`mt-1 w-full ${inputCls}`}
                >
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Reference (Optional)
                <input
                  value={refundForm.reference}
                  onChange={(e) =>
                    setRefundForm({ ...refundForm, reference: e.target.value })
                  }
                  placeholder="UTR / Voucher No"
                  className={`mt-1 w-full ${inputCls}`}
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Reason *
                <input
                  required
                  minLength={3}
                  value={refundForm.reason}
                  onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                  placeholder="e.g. TC issued / excess refunded"
                  className={`mt-1 w-full ${inputCls}`}
                />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={btn}>
                  Confirm Refund
                </button>
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className={btnLight}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {!loading && !data && tab !== "tally" && tab !== "statement" && (
        <button type="button" className={btnLight} onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" /> Reload
        </button>
      )}
    </AppShell>
  );
}
