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
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { formatDate } from "@/lib/format";
import { downloadPdfTable } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface AuditRow {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entity: string;
  details: string;
  createdAt: string;
}

export function AuditClient({ user }: { user: SessionUser }) {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [entities, setEntities] = useState<string[]>([]);
  const [schoolName, setSchoolName] = useState("Dilip Central Academy");
  const [stats, setStats] = useState({ totalFiltered: 0, todayCount: 0, securityCount: 0 });
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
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
    });
    if (debounced) params.set("search", debounced);
    if (entityFilter !== "ALL") params.set("entity", entityFilter);
    if (roleFilter !== "ALL") params.set("role", roleFilter);

    const res = await fetch(`/api/audit?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setLogs(data.logs || []);
      setTotal(data.total || 0);
      setPages(data.pages || 1);
      setEntities(data.entities || []);
      setSchoolName(data.schoolName || "Dilip Central Academy");
      if (data.stats) setStats(data.stats);
    }
    setLoading(false);
  }, [page, debounced, entityFilter, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const csvHref = `/api/audit?format=csv${debounced ? `&search=${encodeURIComponent(debounced)}` : ""}${
    entityFilter !== "ALL" ? `&entity=${encodeURIComponent(entityFilter)}` : ""
  }${roleFilter !== "ALL" ? `&role=${encodeURIComponent(roleFilter)}` : ""}`;

  return (
    <AppShell
      user={user}
      title="Audit & Security Logs"
      subtitle="Immutable trail of logins, password resets, student edits, fee receipts, backups & staff actions"
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" />
            School Settings
          </Link>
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
                filename: "Audit_Trail_Report.pdf",
                schoolName,
                title: "SECURITY & SYSTEM AUDIT LOG REPORT",
                meta: [
                  `Scope: ${user.role === "ADMIN" ? "Full System (Financial + Academic + Security)" : "Academic & Campus Security"}`,
                  `Matching Events: ${total}`,
                ],
                columns: ["Date", "Actor", "Role", "Module", "Action", "Details"],
                rows: logs.map((l) => [
                  formatDate(l.createdAt),
                  l.actorName,
                  l.actorRole,
                  l.entity,
                  l.action,
                  l.details,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Audit PDF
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
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Auth &amp; Security Events
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-700">{stats.securityCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Lock className="h-3.5 w-3.5 text-emerald-600" />
            Visibility Scope
          </div>
          <div className="mt-1 text-xs font-semibold text-slate-800">
            {user.role === "ADMIN" ? "Owner (All Modules)" : "Principal (Non-Money Modules)"}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div data-tour="audit-filters" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search actor, action, invoice, student, receipt, backup..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => {
            setEntityFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">All Modules</option>
          {entities.map((ent) => (
            <option key={ent} value={ent}>
              {ent}
            </option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">All Roles</option>
          <option value="ADMIN">ADMIN</option>
          <option value="PRINCIPAL">PRINCIPAL</option>
          {user.role === "ADMIN" && <option value="ACCOUNTANT">ACCOUNTANT</option>}
          <option value="TEACHER">TEACHER</option>
          <option value="LIBRARIAN">LIBRARIAN</option>
        </select>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Audit Entries */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Shield className="h-4 w-4 text-indigo-600" />
            Immutable Audit Entries ({total})
          </div>
          <span className="text-[11px] text-slate-500">
            Page {page} / {pages}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading audit logs…</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No audit events match your current filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-1.5 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="indigo">{log.action}</Badge>
                    <Badge variant="slate">{log.entity}</Badge>
                    <span className="font-semibold text-slate-900">{log.actorName}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {log.actorRole}
                    </span>
                  </div>
                  <p className="break-words text-slate-600">{log.details}</p>
                </div>
                <div className="shrink-0 font-mono text-[11px] text-slate-400">
                  {new Date(log.createdAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Asia/Kolkata",
                  })}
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
    </AppShell>
  );
}
