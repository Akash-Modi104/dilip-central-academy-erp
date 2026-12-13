"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Search,
  Download,
  RefreshCw,
  Settings,
  ChevronLeft,
  ChevronRight,
  Monitor,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  SlidersHorizontal,
  Clock,
  Globe,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { downloadPdfTable } from "@/lib/download";
import { trackClientActivity } from "@/lib/client-audit";
import { formatCurrency } from "@/lib/format";
import type { SessionUser } from "@/lib/auth";

interface AuditRow {
  id: string;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  operation?: string;
  action: string;
  entity: string;
  entityId?: string | null;
  details: string;
  changesSummary?: string | null;
  beforeData?: string | null;
  afterData?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  systemName?: string | null;
  riskLevel?: string;
  path?: string | null;
  createdAt: string;
}

interface StaffSummaryRow {
  userId: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
  loginsToday: number;
  actionsToday: number;
  viewsToday?: number;
  exportsToday?: number;
  highRiskToday: number;
  failedLoginsToday: number;
  firstActivityAt: string | null;
  lastActivityAt: string | null;
  ips: string[];
  systems: string[];
  multiDeviceFlag: boolean;
}

interface ReviewAlert {
  alertKey: string;
  ruleCode: string;
  category: "ANTI_FRAUD" | "ANTI_ILLEGAL" | "ANTI_CHANGE";
  section?: "FEE" | "EXPENSE_REFUND" | "CERT_HR" | "ACADEMIC_OPS" | "SECURITY";
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  title: string;
  explanation: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  ipAddress: string | null;
  systemName: string | null;
  entity: string;
  entityId: string | null;
  action: string;
  changesSummary: string | null;
  occurredAt: string;
  auditLogId: string | null;
  reviewStatus: "PENDING" | "INVESTIGATING" | "DISMISSED_OK" | "CONFIRMED_MISUSE";
  reviewNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

interface ReviewSummary {
  totalActive: number;
  critical: number;
  high: number;
  medium: number;
  reviewed: number;
  confirmedMisuse: number;
  bySection?: Record<string, number>;
}

interface FeeRiskMetrics {
  cashRefunds: number;
  cashExpenseTotalLookback: number;
  cashCollectedLookback: number;
  cashDepositedLookback: number;
  undepositedCashGap: number;
  reversedAmountLookback: number;
  reversedCountLookback: number;
  stalePdcCount: number;
  bouncedChequeCount: number;
  duplicateRefCount: number;
  paperAfterDigitalCount: number;
  cashExpenseSplitDays: number;
}

function fmtIstTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function fmtIstDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Kolkata",
  });
}

function friendlyCategory(cat: ReviewAlert["category"]): string {
  if (cat === "ANTI_FRAUD") return "Fee & Receipt Check";
  if (cat === "ANTI_CHANGE") return "Settings / Rate Change";
  return "Access & Security";
}

function friendlySection(sec?: ReviewAlert["section"]): string {
  if (sec === "FEE") return "Fee & Cash Desk";
  if (sec === "EXPENSE_REFUND") return "Expenses & Refunds";
  if (sec === "CERT_HR") return "TC & HR";
  if (sec === "ACADEMIC_OPS") return "Exams & Library";
  return "Access & Config";
}

export function AuditClient({ user }: { user: SessionUser }) {
  const isAdmin = user.role === "ADMIN";
  const isPrincipal = user.role === "PRINCIPAL";
  const canFilterOthers = isAdmin || isPrincipal;

  const [tab, setTab] = useState<"review" | "staff" | "stream">(isAdmin ? "review" : "stream");
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [entities, setEntities] = useState<string[]>([]);
  const [actors, setActors] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [staffSummary, setStaffSummary] = useState<StaffSummaryRow[]>([]);
  const [reviewAlerts, setReviewAlerts] = useState<ReviewAlert[]>([]);
  const [flaggedLogIds, setFlaggedLogIds] = useState<Set<string>>(new Set());
  const [reviewSummary, setReviewSummary] = useState<ReviewSummary | null>(null);
  const [feeRiskMetrics, setFeeRiskMetrics] = useState<FeeRiskMetrics | null>(null);
  const [summaryDate, setSummaryDate] = useState("");
  const [schoolName, setSchoolName] = useState("Dilip Central Academy");
  const [stats, setStats] = useState({
    totalFiltered: 0,
    todayCount: 0,
    securityCount: 0,
    highRiskCount: 0,
    exportCount: 0,
    viewCount: 0,
  });

  // Stream filters
  const [activityScope, setActivityScope] = useState<"important" | "exports" | "security" | "all">("important");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [actorIdFilter, setActorIdFilter] = useState("ALL");
  const [opFilter, setOpFilter] = useState("ALL");
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [ipFilter, setIpFilter] = useState("");
  const [systemFilter, setSystemFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Review tab filters
  const [reviewFilter, setReviewFilter] = useState<"ACTIVE" | "ALL" | "CONFIRMED">("ACTIVE");
  const [reviewCat, setReviewCat] = useState<"ALL" | ReviewAlert["category"]>("ALL");
  const [reviewSection, setReviewSection] = useState<
    "ALL" | "FEE" | "EXPENSE_REFUND" | "CERT_HR" | "ACADEMIC_OPS" | "SECURITY"
  >("ALL");
  const [savingAlertKey, setSavingAlertKey] = useState<string | null>(null);

  const [inspectLog, setInspectLog] = useState<AuditRow | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "40",
      scope: isAdmin ? activityScope : "important",
    });
    if (debounced) params.set("search", debounced);
    if (entityFilter !== "ALL") params.set("entity", entityFilter);
    if (roleFilter !== "ALL") params.set("role", roleFilter);
    if (actorIdFilter !== "ALL") params.set("actorId", actorIdFilter);
    if (opFilter !== "ALL") params.set("operation", opFilter);
    if (riskFilter !== "ALL") params.set("riskLevel", riskFilter);
    if (ipFilter.trim()) params.set("ip", ipFilter.trim());
    if (systemFilter.trim()) params.set("system", systemFilter.trim());
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (summaryDate) params.set("summaryDate", summaryDate);

    const res = await fetch(`/api/audit?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setLogs(data.logs || []);
      setTotal(data.total || 0);
      setPages(data.pages || 1);
      setEntities(data.entities || []);
      setActors(data.actors || []);
      setStaffSummary(data.staffSummary || []);
      setReviewAlerts(data.reviewAlerts || []);
      setFlaggedLogIds(new Set(data.flaggedLogIds || []));
      if (data.reviewSummary) setReviewSummary(data.reviewSummary);
      setFeeRiskMetrics(data.feeRiskMetrics || null);
      if (!summaryDate && data.summaryDate) setSummaryDate(data.summaryDate);
      setSchoolName(data.schoolName || "Dilip Central Academy");
      if (data.stats) setStats(data.stats);
    }
    setLoading(false);
  }, [
    page,
    debounced,
    entityFilter,
    roleFilter,
    actorIdFilter,
    opFilter,
    riskFilter,
    ipFilter,
    systemFilter,
    fromDate,
    toDate,
    summaryDate,
    isAdmin,
    activityScope,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decideAlert(
    alert: ReviewAlert,
    status: "INVESTIGATING" | "DISMISSED_OK" | "CONFIRMED_MISUSE"
  ) {
    let notes = "";
    if (status !== "INVESTIGATING") {
      const entered = window.prompt(
        `Add review note for "${alert.title}" (required, at least 5 characters):`,
        alert.reviewNotes || ""
      );
      if (entered === null) return;
      notes = entered.trim();
      if (notes.length < 5) { window.alert("Explain the decision in at least 5 characters."); return; }
    }
    setSavingAlertKey(alert.alertKey);
    try {
    const res = await fetch("/api/audit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        alertKey: alert.alertKey,
        previousReview: alert.reviewedAt,
        ruleCode: alert.ruleCode,
        severity: alert.severity,
        status,
        notes,
      }),
    });
    if (!res.ok) window.alert((await res.json()).error || "Review could not be saved.");
    void load();
    } catch { window.alert("Connection interrupted. Refresh to check review status."); }
    finally { setSavingAlertKey(null); }
  }

  function clearFilters() {
    setActivityScope("important");
    setSearch("");
    setDebounced("");
    setEntityFilter("ALL");
    setRoleFilter("ALL");
    setActorIdFilter("ALL");
    setOpFilter("ALL");
    setRiskFilter("ALL");
    setIpFilter("");
    setSystemFilter("");
    setFromDate("");
    setToDate("");
    setPage(1);
  }

  const csvParams = new URLSearchParams({ format: "csv", scope: isAdmin ? activityScope : "important" });
  if (debounced) csvParams.set("search", debounced);
  if (entityFilter !== "ALL") csvParams.set("entity", entityFilter);
  if (roleFilter !== "ALL") csvParams.set("role", roleFilter);
  if (actorIdFilter !== "ALL") csvParams.set("actorId", actorIdFilter);
  if (opFilter !== "ALL") csvParams.set("operation", opFilter);
  if (riskFilter !== "ALL") csvParams.set("riskLevel", riskFilter);
  if (ipFilter.trim()) csvParams.set("ip", ipFilter.trim());
  if (systemFilter.trim()) csvParams.set("system", systemFilter.trim());
  if (fromDate) csvParams.set("from", fromDate);
  if (toDate) csvParams.set("to", toDate);
  const csvHref = `/api/audit?${csvParams.toString()}`;

  const visibleAlerts = reviewAlerts.filter((a) => {
    if (reviewFilter === "ACTIVE" && a.reviewStatus === "DISMISSED_OK") return false;
    if (reviewFilter === "CONFIRMED" && a.reviewStatus !== "CONFIRMED_MISUSE") return false;
    if (reviewCat !== "ALL" && a.category !== reviewCat) return false;
    if (reviewSection !== "ALL" && (a.section || "SECURITY") !== reviewSection) return false;
    return true;
  });

  const pageTitle = isAdmin
    ? "Activity & Audit Log"
    : isPrincipal
    ? "Team & Personal Activity Log"
    : "My Activity Log";

  const pageSubtitle = isAdmin
    ? "Review sign-ins, devices, fee changes, and highlighted items needing verification across the school"
    : isPrincipal
    ? "Your own activity plus non-financial academic and library actions by Teachers and Librarians"
    : "Check your sign-in times, devices, IP addresses, and recorded actions";

  if (!isAdmin) {
    const myRow = staffSummary.find((s) => s.userId === user.id) || staffSummary[0];
    return (
      <AppShell
        user={user}
        title={isPrincipal ? "Team & My Activity Log" : "My Activity Log"}
        subtitle={
          isPrincipal
            ? "Recent academic, library, and personal sign-in activity"
            : "Your recent sign-ins, devices, and actions recorded in the system"
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <a
              href={csvHref}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() =>
                downloadPdfTable({
                  filename: "My_Activity_Log.pdf",
                  schoolName,
                  title: isPrincipal ? "TEAM & PERSONAL ACTIVITY LOG" : "MY ACTIVITY LOG",
                  meta: [`Name: ${user.name} (${user.role})`, `Entries: ${total}`],
                  columns: ["Date & Time (IST)", "User", "Action", "Module", "Details", "Device"],
                  rows: logs.map((l) => [
                    fmtIstDateTime(l.createdAt),
                    l.actorName,
                    l.action.replace(/_/g, " "),
                    l.entity,
                    l.details,
                    `${l.systemName || "-"} (${l.ipAddress || "-"})`,
                  ]),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
          </div>
        }
      >
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Sign-Ins Today
            </div>
            <div className="mt-1 text-2xl font-bold text-indigo-700">
              {myRow?.loginsToday ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Actions Today
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {stats.todayCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Recent Device &amp; IP
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {myRow?.systems?.slice(0, 2).map((sys) => (
                <span key={sys} className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800">
                  <Monitor className="h-3 w-3" /> {sys}
                </span>
              ))}
              {myRow?.ips?.slice(0, 2).map((ip) => (
                <span key={ip} className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                  <Globe className="h-3 w-3 text-slate-400" /> {ip}
                </span>
              ))}
              {(!myRow || (myRow.systems.length === 0 && myRow.ips.length === 0)) && (
                <span className="text-xs text-slate-400">Current session active</span>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700">
            <span>Activity History ({total})</span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading activity history…</div>
          ) : logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No activity entries yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col gap-1.5 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{log.actorName}</span>
                      <Badge variant="indigo">{log.action.replace(/_/g, " ")}</Badge>
                      <Badge variant="slate">{log.entity}</Badge>
                    </div>
                    <p className="break-words text-slate-600">{log.details}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {log.systemName && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                          <Monitor className="h-3 w-3 text-slate-400" /> {log.systemName}
                        </span>
                      )}
                      {log.ipAddress && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">
                          IP {log.ipAddress}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 font-mono text-[11px] text-slate-500">
                    {fmtIstDateTime(log.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {page} / {pages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      user={user}
      title={pageTitle}
      subtitle={pageSubtitle}
      actions={
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Settings className="h-3.5 w-3.5" />
              Settings
            </Link>
          )}
          <a
            href={csvHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "Activity_Log_Report.pdf",
                schoolName,
                title: isAdmin ? "SCHOOL ACTIVITY & AUDIT REPORT" : "PERSONAL ACTIVITY REPORT",
                meta: [`Generated for: ${user.name} (${user.role})`, `Records: ${total}`],
                columns: ["Time (IST)", "Priority", "User", "Device & IP", "Action", "Details"],
                rows: logs.map((l) => [
                  fmtIstDateTime(l.createdAt),
                  l.riskLevel || "NORMAL",
                  `${l.actorName} (${l.actorRole})`,
                  `${l.systemName || "-"} · ${l.ipAddress || "-"}`,
                  l.action,
                  l.details,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
        </div>
      }
    >
      {/* Clean Overview Strip */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Activity Today
          </div>
          <div className="mt-1 text-2xl font-bold text-indigo-700">{stats.todayCount}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Total visible actions: {total}</div>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => setTab("review")}
            className={`rounded-xl border p-4 text-left shadow-xs transition ${
              (reviewSummary?.totalActive || 0) > 0
                ? "border-rose-200 bg-rose-50/60 hover:bg-rose-50"
                : "border-emerald-200 bg-emerald-50/40"
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-rose-700">
              <AlertCircle className="h-3.5 w-3.5" />
              Needs Admin Review
            </div>
            <div className="mt-1 text-2xl font-bold text-rose-700">
              {reviewSummary?.totalActive ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              {reviewSummary?.critical || 0} high priority · {reviewSummary?.reviewed || 0} reviewed
            </div>
          </button>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Important Events
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-700">{stats.highRiskCount}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Changes &amp; security checks</div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Sign-Ins &amp; Security
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.securityCount}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Logins, logouts &amp; password events</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Access Scope
          </div>
          <div className="mt-1 text-sm font-bold text-slate-900">
            {isAdmin ? "Full School Log" : isPrincipal ? "Academic Team & Self" : "My Account Only"}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {isAdmin
              ? "All staff & financial modules"
              : isPrincipal
              ? "Own logs + Teachers & Librarian"
              : "Private to your login"}
          </div>
        </div>
      </div>

      {/* Friendly Navigation Tabs */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap gap-1.5">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab("review")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tab === "review"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              <AlertCircle className="h-3.5 w-3.5" />
              Needs Review ({reviewSummary?.totalActive ?? 0})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("staff")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === "staff"
                ? "bg-indigo-600 text-white shadow-xs"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            {isAdmin ? "Staff Sign-Ins & Devices" : isPrincipal ? "Team Daily Summary" : "My Sign-Ins & Devices"}
          </button>
          <button
            type="button"
            onClick={() => setTab("stream")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === "stream"
                ? "bg-indigo-600 text-white shadow-xs"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            All Activity ({total})
          </button>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* TAB 1: ADMIN AUTO-DETECTED EXCEPTIONS & CHANGES REVIEW QUEUE */}
      {isAdmin && tab === "review" && (
        <div className="space-y-4">
          {feeRiskMetrics && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Cash Drawer vs Deposited (30d)
                </div>
                <div
                  className={`mt-1 text-lg font-bold ${
                    feeRiskMetrics.undepositedCashGap > 0 ? "text-rose-700" : "text-emerald-700"
                  }`}
                >
                  Gap {formatCurrency(feeRiskMetrics.undepositedCashGap)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Collected {formatCurrency(feeRiskMetrics.cashCollectedLookback)} · Banked{" "}
                  {formatCurrency(feeRiskMetrics.cashDepositedLookback)} · Cash expenses {formatCurrency(feeRiskMetrics.cashExpenseTotalLookback)} · Refunds {formatCurrency(feeRiskMetrics.cashRefunds)}
                  <br />30 calendar days (IST). Check opening cash and deposit slips. Flags require verification.
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Cancelled / Reversed Receipts
                </div>
                <div
                  className={`mt-1 text-lg font-bold ${
                    feeRiskMetrics.reversedCountLookback > 0 ? "text-amber-700" : "text-slate-900"
                  }`}
                >
                  {feeRiskMetrics.reversedCountLookback} ({formatCurrency(feeRiskMetrics.reversedAmountLookback)})
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Cancel-and-recollect lower alerts tracked automatically
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  UTR &amp; Paper-After-Digital Flags
                </div>
                <div
                  className={`mt-1 text-lg font-bold ${
                    feeRiskMetrics.duplicateRefCount + feeRiskMetrics.paperAfterDigitalCount > 0
                      ? "text-rose-700"
                      : "text-slate-900"
                  }`}
                >
                  {feeRiskMetrics.duplicateRefCount + feeRiskMetrics.paperAfterDigitalCount} flags
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {feeRiskMetrics.duplicateRefCount} duplicate/weak UTR ·{" "}
                  {feeRiskMetrics.paperAfterDigitalCount} paper-after-digital
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  PDC / Bounce &amp; Cash Split
                </div>
                <div
                  className={`mt-1 text-lg font-bold ${
                    feeRiskMetrics.stalePdcCount +
                      feeRiskMetrics.bouncedChequeCount +
                      feeRiskMetrics.cashExpenseSplitDays >
                    0
                      ? "text-amber-700"
                      : "text-slate-900"
                  }`}
                >
                  {feeRiskMetrics.stalePdcCount + feeRiskMetrics.bouncedChequeCount} cheque ·{" "}
                  {feeRiskMetrics.cashExpenseSplitDays} split
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {feeRiskMetrics.stalePdcCount} matured PDC · {feeRiskMetrics.bouncedChequeCount} bounced
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Automated Verification Queue (Last 30 Days)
                </h2>
                <p className="text-xs text-slate-500">
                  Concrete fee desk, cash-gap, duplicate UTR, split expense, TC override, mark edit, library overdue, and security checks needing Admin verification.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter Review Status"
                  value={reviewFilter}
                  onChange={(e) => setReviewFilter(e.target.value as "ACTIVE" | "ALL" | "CONFIRMED")}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="ACTIVE">Needs Review / Open</option>
                  <option value="ALL">All Items ({reviewAlerts.length})</option>
                  <option value="CONFIRMED">Confirmed Issues ({reviewSummary?.confirmedMisuse || 0})</option>
                </select>
                <select
                  aria-label="Filter Review Category"
                  value={reviewCat}
                  onChange={(e) => setReviewCat(e.target.value as "ALL" | ReviewAlert["category"])}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="ALL">All Categories</option>
                  <option value="ANTI_FRAUD">Fee &amp; Receipt Checks</option>
                  <option value="ANTI_CHANGE">Settings &amp; Rate Changes</option>
                  <option value="ANTI_ILLEGAL">Access &amp; Security</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["ALL", "All Sections", reviewAlerts.filter((a) => reviewFilter !== "ACTIVE" || a.reviewStatus !== "DISMISSED_OK").length],
                  ["FEE", "Fee & Cash Risk", reviewSummary?.bySection?.FEE ?? 0],
                  ["EXPENSE_REFUND", "Expenses & Refunds", reviewSummary?.bySection?.EXPENSE_REFUND ?? 0],
                  ["CERT_HR", "TC & HR", reviewSummary?.bySection?.CERT_HR ?? 0],
                  ["ACADEMIC_OPS", "Exams & Library", reviewSummary?.bySection?.ACADEMIC_OPS ?? 0],
                  ["SECURITY", "Access & Config", reviewSummary?.bySection?.SECURITY ?? 0],
                ] as const
              ).map(([secKey, label, cnt]) => (
                <button
                  key={secKey}
                  type="button"
                  onClick={() => setReviewSection(secKey)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    reviewSection === secKey
                      ? "bg-[#6d1832] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {label} ({cnt})
                </button>
              ))}
            </div>
          </div>

          {visibleAlerts.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-8 text-center">
              <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600" />
              <div className="mt-2 text-sm font-semibold text-slate-900">
                No pending items to review
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Every flagged change, reversal, and sign-in alert has been verified.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleAlerts.map((a) => (
                <div
                  key={a.alertKey}
                  className={`rounded-xl border bg-white p-4 shadow-xs border-l-4 ${
                    a.reviewStatus === "DISMISSED_OK"
                      ? "border-slate-200 border-l-emerald-500 opacity-75"
                      : a.severity === "CRITICAL"
                      ? "border-rose-200 border-l-rose-600 bg-rose-50/20"
                      : a.severity === "HIGH"
                      ? "border-amber-200 border-l-amber-500"
                      : "border-slate-200 border-l-indigo-500"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            a.severity === "CRITICAL"
                              ? "rose"
                              : a.severity === "HIGH"
                              ? "amber"
                              : "indigo"
                          }
                        >
                          {a.severity === "CRITICAL" ? "High Priority" : a.severity === "HIGH" ? "Check Needed" : "Notice"}
                        </Badge>
                        <Badge variant="slate">{friendlyCategory(a.category)}</Badge>
                        {a.section && <Badge variant="slate">{friendlySection(a.section)}</Badge>}
                        {a.reviewStatus === "DISMISSED_OK" && <Badge variant="emerald">Verified OK</Badge>}
                        {a.reviewStatus === "INVESTIGATING" && <Badge variant="amber">Under Review</Badge>}
                        {a.reviewStatus === "CONFIRMED_MISUSE" && <Badge variant="rose">Issue Confirmed</Badge>}
                        <span className="text-[11px] font-medium text-slate-500">
                          {fmtIstDateTime(a.occurredAt)}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900">{a.title}</h3>
                      <p className="text-xs leading-relaxed text-slate-600">{a.explanation}</p>

                      {a.changesSummary && (
                        <p className="rounded-md bg-amber-50 px-2.5 py-1 font-mono text-[11px] text-amber-900">
                          Changes: {a.changesSummary}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">
                          By: {a.actorName} ({a.actorRole})
                        </span>
                        {a.ipAddress && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                            <Globe className="h-3 w-3 text-slate-500" /> {a.ipAddress}
                          </span>
                        )}
                        {a.systemName && (
                          <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-800">
                            <Monitor className="h-3 w-3" /> {a.systemName}
                          </span>
                        )}
                      </div>
                      {a.reviewNotes && (
                        <p className="text-[11px] font-medium text-slate-500">
                          Review note ({a.reviewedBy}): {a.reviewNotes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-1.5 sm:flex-col sm:items-end">
                      {a.reviewStatus !== "DISMISSED_OK" && (
                        <button
                          type="button"
                          disabled={savingAlertKey === a.alertKey}
                          onClick={() => void decideAlert(a, "DISMISSED_OK")}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Mark Verified OK
                        </button>
                      )}
                      {a.reviewStatus === "PENDING" && (
                        <button
                          type="button"
                          disabled={savingAlertKey === a.alertKey}
                          onClick={() => void decideAlert(a, "INVESTIGATING")}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                        >
                          Keep Open
                        </button>
                      )}
                      {a.reviewStatus !== "CONFIRMED_MISUSE" && (
                        <button
                          type="button"
                          disabled={savingAlertKey === a.alertKey}
                          onClick={() => void decideAlert(a, "CONFIRMED_MISUSE")}
                          className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          Flag Issue
                        </button>
                      )}
                      {a.actorId && (
                        <button
                          type="button"
                          onClick={() => {
                            setActorIdFilter(a.actorId!);
                            setPage(1);
                            setTab("stream");
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          View Person&apos;s Logs →
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DAILY SIGN-INS, DEVICES & LIVE HIT SUMMARY */}
      {tab === "staff" && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isAdmin ? "Staff Sign-Ins, Live Activity Count & Devices" : "Daily Sign-In & Device Summary"}
              </h2>
              <p className="text-xs text-slate-500">
                Shows how many times each user signed in, total actions for the day, active hours, IP addresses, and devices used.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600">Date:</label>
              <input
                type="date"
                value={summaryDate}
                onChange={(e) => setSummaryDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Staff Member</th>
                  <th className="px-3 py-2.5 text-center">Sign-Ins</th>
                  <th className="px-3 py-2.5 text-center">Live Actions</th>
                  <th className="px-3 py-2.5 text-center">Highlighted</th>
                  <th className="px-3 py-2.5 text-center">Failed Logins</th>
                  <th className="px-3 py-2.5">First → Last Active (IST)</th>
                  <th className="px-3 py-2.5">Devices &amp; IP Addresses</th>
                  {canFilterOthers && <th className="px-3 py-2.5 text-right">Activity</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffSummary.map((st) => (
                  <tr
                    key={st.userId}
                    className={st.highRiskToday > 0 || st.multiDeviceFlag || st.failedLoginsToday > 0 ? "bg-rose-50/35" : ""}
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{st.name}</div>
                      <div className="text-[11px] text-slate-500">{st.role} · {st.email}</div>
                    </td>
                    <td className="px-3 py-3 text-center font-bold text-indigo-700">{st.loginsToday}</td>
                    <td className="px-3 py-3 text-center">
                      <div className="font-semibold text-slate-800">{st.actionsToday}</div>
                      {(st.viewsToday || st.exportsToday) ? (
                        <div className="text-[10px] text-slate-500">
                          {st.exportsToday ? `${st.exportsToday} print/csv · ` : ""}
                          {st.viewsToday || 0} views
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {st.highRiskToday > 0 ? (
                        <Badge variant="rose">{st.highRiskToday}</Badge>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {st.failedLoginsToday > 0 ? (
                        <Badge variant="amber">{st.failedLoginsToday}</Badge>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-600">
                      <Clock className="mr-1 inline h-3 w-3 text-slate-400" />
                      {fmtIstTime(st.firstActivityAt)} → {fmtIstTime(st.lastActivityAt)}
                    </td>
                    <td className="max-w-xs px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {st.multiDeviceFlag && (
                          <Badge variant="rose">Multiple Devices / IPs</Badge>
                        )}
                        {st.ips.length === 0 && st.systems.length === 0 ? (
                          <span className="text-[11px] text-slate-400">No activity on {summaryDate || "selected date"}</span>
                        ) : (
                          <>
                            {st.ips.map((ip) => (
                              <span key={ip} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                                IP {ip}
                              </span>
                            ))}
                            {st.systems.map((sys) => (
                              <span key={sys} className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800">
                                <Monitor className="h-2.5 w-2.5" /> {sys}
                              </span>
                            ))}
                          </>
                        )}
                      </div>
                    </td>
                    {canFilterOthers && (
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex flex-col items-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setActivityScope("important");
                              setActorIdFilter(st.userId);
                              setPage(1);
                              setTab("stream");
                            }}
                            className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                          >
                            See Activity →
                          </button>
                          {isAdmin && (st.viewsToday || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setActivityScope("all");
                                setActorIdFilter(st.userId);
                                setPage(1);
                                setTab("stream");
                              }}
                              className="text-[10px] font-medium text-slate-500 hover:text-indigo-700 hover:underline"
                            >
                              Full Trail ({st.actionsToday + (st.viewsToday || 0)}) →
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SIMPLE, USER-FRIENDLY ACTIVITY STREAM */}
      {tab === "stream" && (
        <>
          <div data-tour="audit-filters" className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            {isAdmin && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["important", "Key Actions & Changes", stats.todayCount],
                      ["exports", "Downloads & Prints", stats.exportCount || 0],
                      ["security", "Security & Blocked Access", stats.securityCount || 0],
                      ["all", "Everything (All Views & Clicks)", (stats.viewCount || 0) + (stats.todayCount || 0)],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActivityScope(id);
                        setOpFilter("ALL");
                        setPage(1);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        activityScope === id
                          ? id === "all"
                            ? "bg-slate-900 text-white"
                            : id === "security"
                            ? "bg-rose-600 text-white"
                            : "bg-indigo-600 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {activityScope === "important" && (stats.viewCount || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivityScope("all");
                      setPage(1);
                    }}
                    className="text-[11px] text-slate-500 hover:text-indigo-700"
                  >
                    Also captured <strong>{stats.viewCount}</strong> page/profile views —{" "}
                    <span className="font-semibold underline">Show Everything</span>
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search user, receipt, student, IP, or device..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs"
                />
              </div>

              {canFilterOthers && (
                <select
                  aria-label="Filter by Person"
                  value={actorIdFilter}
                  onChange={(e) => {
                    setActorIdFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                >
                  <option value="ALL">Everyone</option>
                  {actors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.role})
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Filter Activity Type"
                value={opFilter}
                onChange={(e) => {
                  setOpFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="ALL">All Activity Types</option>
                <option value="AUTH">Sign-Ins &amp; Security</option>
                <option value="CREATE">New Entries &amp; Receipts</option>
                <option value="UPDATE">Edits &amp; Approvals</option>
                <option value="DELETE">Reversals, Voids &amp; Deletes</option>
                <option value="EXPORT">Downloads &amp; Prints</option>
                <option value="SYSTEM">Backups &amp; System Jobs</option>
                {isAdmin && <option value="VIEW">Page, Profile &amp; Ledger Views</option>}
              </select>

              <button
                type="button"
                onClick={() => {
                  setRiskFilter(riskFilter === "HIGH" ? "ALL" : "HIGH");
                  setPage(1);
                }}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                  riskFilter === "HIGH"
                    ? "border-rose-600 bg-rose-600 text-white"
                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                }`}
              >
                {riskFilter === "HIGH" ? "Showing Highlighted Only ✓" : "Only Highlighted"}
              </button>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {showAdvanced ? "Hide Filters" : "More Filters"}
              </button>

              {(search || entityFilter !== "ALL" || roleFilter !== "ALL" || actorIdFilter !== "ALL" || opFilter !== "ALL" || riskFilter !== "ALL" || ipFilter || systemFilter || fromDate || toDate) && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>

            {showAdvanced && (
              <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-5">
                <select
                  aria-label="Filter by Module"
                  value={entityFilter}
                  onChange={(e) => {
                    setEntityFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">All Modules</option>
                  {entities.map((ent) => (
                    <option key={ent} value={ent}>
                      {ent}
                    </option>
                  ))}
                </select>
                {canFilterOthers && (
                  <select
                    aria-label="Filter by Role"
                    value={roleFilter}
                    onChange={(e) => {
                      setRoleFilter(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="ALL">All Roles</option>
                    {isAdmin && <option value="ADMIN">ADMIN</option>}
                    <option value="PRINCIPAL">PRINCIPAL</option>
                    {isAdmin && <option value="ACCOUNTANT">ACCOUNTANT</option>}
                    <option value="TEACHER">TEACHER</option>
                    <option value="LIBRARIAN">LIBRARIAN</option>
                  </select>
                )}
                <input
                  type="text"
                  placeholder="IP address (e.g. 192.168)"
                  value={ipFilter}
                  onChange={(e) => {
                    setIpFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  type="text"
                  placeholder="Device / System (e.g. Chrome, PC)"
                  value={systemFilter}
                  onChange={(e) => {
                    setSystemFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setPage(1);
                    }}
                    title="From Date"
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <span className="text-xs text-slate-400">–</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setPage(1);
                    }}
                    title="To Date"
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700">
              <span>Showing {logs.length} of {total} recorded events</span>
              <span className="text-[11px] font-normal text-slate-500">Page {page} / {pages}</span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading activity history…</div>
            ) : logs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No activity matches your filters.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const isHighlighted =
                    log.riskLevel === "HIGH" || flaggedLogIds.has(log.id);
                  const isNotice = log.riskLevel === "WATCH";
                  return (
                    <div
                      key={log.id}
                      className={`flex flex-col gap-2 px-4 py-3.5 text-xs sm:flex-row sm:items-start sm:justify-between ${
                        isHighlighted
                          ? "border-l-4 border-l-rose-500 bg-rose-50/35"
                          : isNotice
                          ? "border-l-4 border-l-amber-400 bg-amber-50/25"
                          : ""
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isHighlighted && <Badge variant="rose">Needs Review</Badge>}
                          {!isHighlighted && isNotice && <Badge variant="amber">Check</Badge>}
                          <span className="font-bold text-slate-900">{log.actorName}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {log.actorRole}
                          </span>
                          <Badge variant={log.operation === "VIEW" ? "slate" : log.operation === "DELETE" ? "rose" : log.operation === "EXPORT" ? "amber" : "indigo"}>
                            {log.action.replace(/_/g, " ")}
                          </Badge>
                          <Badge variant="slate">{log.entity}</Badge>
                        </div>

                        <p className="break-words text-slate-700">{log.details}</p>

                        {log.changesSummary && (
                          <p className="rounded bg-amber-50/90 px-2 py-1 font-mono text-[11px] text-amber-900">
                            {log.changesSummary}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-slate-500">
                          {log.systemName && (
                            <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-800">
                              <Monitor className="h-3 w-3" /> {log.systemName}
                            </span>
                          )}
                          {log.ipAddress && (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                              <Globe className="h-3 w-3 text-slate-400" /> {log.ipAddress}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                        <span className="font-mono text-[11px] text-slate-500">
                          {fmtIstDateTime(log.createdAt)}
                        </span>
                        {(log.beforeData || log.afterData) && (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectLog(log);
                              trackClientActivity({
                                action: "AUDIT_DIFF_INSPECTED",
                                entity: "AuditLog",
                                entityId: log.id,
                                details: `Inspected change diff for ${log.action} (${log.entity})`,
                              });
                            }}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                          >
                            Compare Changes
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <span>
                Showing {(page - 1) * 40 + (logs.length > 0 ? 1 : 0)}–{(page - 1) * 40 + logs.length} of{" "}
                <strong>{total}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {inspectLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {inspectLog.action.replace(/_/g, " ")} · {inspectLog.entity}
                </h3>
                <p className="text-xs text-slate-500">
                  By {inspectLog.actorName} ({inspectLog.actorRole})
                  {inspectLog.ipAddress ? ` · IP ${inspectLog.ipAddress}` : ""}
                  {inspectLog.systemName ? ` · ${inspectLog.systemName}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectLog(null)}
                className="rounded px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-700">{inspectLog.details}</p>
            <div className="grid gap-3 text-[11px] sm:grid-cols-2">
              <div>
                <div className="mb-1 font-bold uppercase text-rose-700">Before Change</div>
                <pre className="max-h-60 overflow-auto rounded-lg bg-rose-50/60 p-2.5 font-mono text-slate-800">
                  {inspectLog.beforeData ? JSON.stringify(JSON.parse(inspectLog.beforeData), null, 2) : "(none)"}
                </pre>
              </div>
              <div>
                <div className="mb-1 font-bold uppercase text-emerald-700">After Change</div>
                <pre className="max-h-60 overflow-auto rounded-lg bg-emerald-50/60 p-2.5 font-mono text-slate-800">
                  {inspectLog.afterData ? JSON.stringify(JSON.parse(inspectLog.afterData), null, 2) : "(none)"}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
