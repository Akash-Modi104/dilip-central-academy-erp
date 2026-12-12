"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Shield,
  Search,
  Download,
  RefreshCw,
  Settings,
  ChevronLeft,
  ChevronRight,
  Lock,
  AlertTriangle,
  Monitor,
  UserCheck,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { downloadPdfTable } from "@/lib/download";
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
  highRiskToday: number;
  failedLoginsToday: number;
  firstActivityAt: string | null;
  lastActivityAt: string | null;
  ips: string[];
  systems: string[];
  multiDeviceFlag: boolean;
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

export function AuditClient({ user }: { user: SessionUser }) {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [entities, setEntities] = useState<string[]>([]);
  const [actors, setActors] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [staffSummary, setStaffSummary] = useState<StaffSummaryRow[]>([]);
  const [summaryDate, setSummaryDate] = useState("");
  const [schoolName, setSchoolName] = useState("Dilip Central Academy");
  const [stats, setStats] = useState({
    totalFiltered: 0,
    todayCount: 0,
    securityCount: 0,
    highRiskCount: 0,
  });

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
  const [inspectLog, setInspectLog] = useState<AuditRow | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const isAdmin = user.role === "ADMIN";
  const isPrincipal = user.role === "PRINCIPAL";
  const canFilterOthers = isAdmin || isPrincipal;

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "40",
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
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  function clearFilters() {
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

  const csvParams = new URLSearchParams({ format: "csv" });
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

  const pageTitle = isAdmin
    ? "Master Activity & Anti-Fraud Surveillance"
    : isPrincipal
    ? "Academic Team & Personal Activity Log"
    : "My Activity & Login Security Log";

  const pageSubtitle = isAdmin
    ? "Full school surveillance: every staff login, workstation/system name, IP address, live daily hit count, financial edit & fraud alert"
    : isPrincipal
    ? "Your own full activity plus non-financial academic & library logs for Teachers and Librarians"
    : "Personal activity audit: verify every sign-in time, device/system used, IP address & actions under your account";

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
            CSV Export
          </a>
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "Activity_Surveillance_Report.pdf",
                schoolName,
                title: isAdmin ? "MASTER ACTIVITY & SURVEILLANCE REPORT" : "PERSONAL ACTIVITY LOG REPORT",
                meta: [
                  `Viewer: ${user.name} (${user.role})`,
                  `Matching Events: ${total}`,
                ],
                columns: ["Time (IST)", "Risk", "Actor", "IP / System", "Action", "Details"],
                rows: logs.map((l) => [
                  new Date(l.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Kolkata" }),
                  l.riskLevel || "NORMAL",
                  `${l.actorName} (${l.actorRole})`,
                  `${l.ipAddress || "-"} · ${l.systemName || "-"}`,
                  l.action,
                  l.details,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Surveillance PDF
          </button>
        </div>
      }
    >
      {/* Summary Strip */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Matching Events
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.totalFiltered}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Logged Today
          </div>
          <div className="mt-1 text-2xl font-bold text-indigo-700">{stats.todayCount}</div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-rose-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            High-Risk / Fraud Watch
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-700">{stats.highRiskCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Lock className="h-3.5 w-3.5 text-emerald-600" />
            Visibility Scope
          </div>
          <div className="mt-1 text-xs font-semibold text-slate-800">
            {isAdmin
              ? "Master: All Staff & Financial Logs"
              : isPrincipal
              ? "Principal: Self + Teachers / Librarian"
              : "Personal: Only Your Account Logs"}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Auth &amp; Login Events: {stats.securityCount}
          </div>
        </div>
      </div>

      {/* Live Daily Presence, Login Counts & System/Device Surveillance Table */}
      <div className="mb-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <UserCheck className="h-4 w-4 text-indigo-600" />
            {isAdmin
              ? "Staff Daily Live Presence, Login Count & System Surveillance"
              : isPrincipal
              ? "Academic Team Daily Presence & Devices"
              : "Your Daily Sign-In, IP & System Check"}
          </div>
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-medium text-slate-500">Date:</label>
            <input
              type="date"
              value={summaryDate}
              onChange={(e) => setSummaryDate(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Staff Member</th>
                <th className="px-3 py-2.5 text-center">Logins</th>
                <th className="px-3 py-2.5 text-center">Live Hits</th>
                <th className="px-3 py-2.5 text-center">High-Risk</th>
                <th className="px-3 py-2.5 text-center">Failed Auth</th>
                <th className="px-3 py-2.5">First → Last Active (IST)</th>
                <th className="px-3 py-2.5">IP &amp; System / Workstation Name</th>
                {canFilterOthers && <th className="px-3 py-2.5 text-right">Inspect</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffSummary.map((st) => (
                <tr key={st.userId} className={st.highRiskToday > 0 || st.multiDeviceFlag || st.failedLoginsToday > 0 ? "bg-rose-50/35" : ""}>
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-slate-900">{st.name}</div>
                    <div className="text-[11px] text-slate-500">{st.role} · {st.email}</div>
                  </td>
                  <td className="px-3 py-2.5 text-center font-bold text-indigo-700">{st.loginsToday}</td>
                  <td className="px-3 py-2.5 text-center font-semibold text-slate-800">{st.actionsToday}</td>
                  <td className="px-3 py-2.5 text-center">
                    {st.highRiskToday > 0 ? (
                      <Badge variant="rose">{st.highRiskToday} alert</Badge>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {st.failedLoginsToday > 0 ? (
                      <Badge variant="amber">{st.failedLoginsToday} fail</Badge>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                    {fmtIstTime(st.firstActivityAt)} → {fmtIstTime(st.lastActivityAt)}
                  </td>
                  <td className="max-w-xs px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {st.multiDeviceFlag && (
                        <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          MULTI-IP / PC SWITCH
                        </span>
                      )}
                      {st.ips.length === 0 && st.systems.length === 0 ? (
                        <span className="text-[11px] text-slate-400">No session on {summaryDate || "today"}</span>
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
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setActorIdFilter(st.userId);
                          setPage(1);
                        }}
                        className="rounded border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        View Logs
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Master Surveillance Filter Bar */}
      <div data-tour="audit-filters" className="mb-4 space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setRiskFilter(riskFilter === "HIGH" ? "ALL" : "HIGH");
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                riskFilter === "HIGH"
                  ? "border-rose-600 bg-rose-600 text-white"
                  : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
              }`}
            >
              High-Risk &amp; Fraud Watch ({stats.highRiskCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setOpFilter(opFilter === "AUTH" ? "ALL" : "AUTH");
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                opFilter === "AUTH"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Logins &amp; Devices
            </button>
            <button
              type="button"
              onClick={() => {
                setOpFilter(opFilter === "DELETE" ? "ALL" : "DELETE");
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                opFilter === "DELETE"
                  ? "border-amber-600 bg-amber-600 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Voids / Reversals / Deletes
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search action, receipt, student, IP, PC..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs"
            />
          </div>
          {canFilterOthers && (
            <select
              aria-label="Filter by Staff Person"
              value={actorIdFilter}
              onChange={(e) => {
                setActorIdFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Staff Users</option>
              {actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.role})
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Filter by Risk Level"
            value={riskFilter}
            onChange={(e) => {
              setRiskFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="ALL">All Risk Levels</option>
            <option value="HIGH">HIGH (Reversal / Void / Delete / Switch)</option>
            <option value="WATCH">WATCH (Approvals / After-Hours / Failed Auth)</option>
            <option value="NORMAL">NORMAL</option>
          </select>
          <select
            aria-label="Filter by Operation"
            value={opFilter}
            onChange={(e) => {
              setOpFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="ALL">All Operations</option>
            <option value="CREATE">CREATE (Entries)</option>
            <option value="UPDATE">UPDATE (Edits)</option>
            <option value="DELETE">DELETE / VOID</option>
            <option value="AUTH">AUTH (Logins / Lockouts)</option>
            <option value="EXPORT">EXPORT / BACKUP</option>
            <option value="SYSTEM">SYSTEM JOBS</option>
          </select>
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
            placeholder="Filter IP (e.g. 192.168)"
            value={ipFilter}
            onChange={(e) => {
              setIpFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
          />
          <input
            type="text"
            placeholder="Filter System/PC (e.g. Chrome, Term)"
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
      </div>

      {/* Audit Entries */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Shield className="h-4 w-4 text-indigo-600" />
            Immutable Surveillance Entries ({total})
          </div>
          <span className="text-[11px] text-slate-500">
            Page {page} / {pages}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading activity logs…</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No activity events match your current filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => (
              <div
                key={log.id}
                className={`flex flex-col gap-1.5 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                  log.riskLevel === "HIGH" ? "bg-rose-50/40" : log.riskLevel === "WATCH" ? "bg-amber-50/30" : ""
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {log.riskLevel && log.riskLevel !== "NORMAL" && (
                      <Badge variant={log.riskLevel === "HIGH" ? "rose" : "amber"}>
                        {log.riskLevel} RISK
                      </Badge>
                    )}
                    {log.operation && (
                      <Badge
                        variant={
                          log.operation === "DELETE"
                            ? "rose"
                            : log.operation === "CREATE"
                            ? "emerald"
                            : log.operation === "AUTH"
                            ? "amber"
                            : "slate"
                        }
                      >
                        {log.operation}
                      </Badge>
                    )}
                    <Badge variant="indigo">{log.action}</Badge>
                    <Badge variant="slate">{log.entity}</Badge>
                    <span className="font-semibold text-slate-900">{log.actorName}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {log.actorRole}
                    </span>
                    {log.ipAddress && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        IP {log.ipAddress}
                      </span>
                    )}
                    {log.systemName && (
                      <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800">
                        <Monitor className="h-2.5 w-2.5" /> {log.systemName}
                      </span>
                    )}
                  </div>
                  <p className="break-words text-slate-600">{log.details}</p>
                  {log.changesSummary && (
                    <p className="rounded bg-amber-50/80 px-2 py-1 font-mono text-[11px] text-amber-900">
                      Diff: {log.changesSummary}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-slate-500">
                  {(log.beforeData || log.afterData) && (
                    <button
                      type="button"
                      onClick={() => setInspectLog(log)}
                      className="rounded border border-slate-200 px-2 py-0.5 font-sans text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      Diff JSON
                    </button>
                  )}
                  <span>
                    {new Date(log.createdAt).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "medium",
                      timeZone: "Asia/Kolkata",
                    })}
                  </span>
                </div>
              </div>
            ))}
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

      {inspectLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {inspectLog.action} · {inspectLog.entity}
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
                <div className="mb-1 font-bold uppercase text-rose-700">Before Snapshot</div>
                <pre className="max-h-60 overflow-auto rounded-lg bg-rose-50/60 p-2.5 font-mono text-slate-800">
                  {inspectLog.beforeData ? JSON.stringify(JSON.parse(inspectLog.beforeData), null, 2) : "(none)"}
                </pre>
              </div>
              <div>
                <div className="mb-1 font-bold uppercase text-emerald-700">After Snapshot</div>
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
