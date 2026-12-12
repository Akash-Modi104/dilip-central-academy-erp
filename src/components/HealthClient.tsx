"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  Lock,
  Mail,
  Play,
  RefreshCw,
  Server,
  XCircle,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { downloadPdfTable } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface EndpointSpec {
  id: string;
  module: string;
  label: string;
  method: "GET";
  url: string;
}

interface ProbeResult {
  id: string;
  status: number;
  ok: boolean;
  ms: number;
  error?: string;
}

interface HealthPayload {
  status: "HEALTHY" | "DEGRADED";
  checkedAt: string;
  database: {
    engine: string;
    file: string;
    sizeKb: number;
    latencyMs: number;
    integrity: string;
    journalMode: string;
  };
  runtime: {
    nodeVersion: string;
    platform: string;
    uptimeSeconds: number;
    memoryRssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    authSecretConfigured: boolean;
    smtpConfigured: boolean;
  };
  backups: {
    root: string;
    snapshotCount: number;
    newestBackupAt: string | null;
  };
  counts: {
    students: number;
    classrooms: number;
    invoices: number;
    payments: number;
    auditLogs: number;
    activeStaff: number;
  };
  recentJobs: Array<{ id: string; job: string; runKey: string; result: string; createdAt: string }>;
  lastProbeAudit?: { createdAt: string; actorName: string; details: string } | null;
  endpoints: EndpointSpec[];
}

function fmtUptime(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${secs % 60}s`;
}

export function HealthClient({ user }: { user: SessionUser }) {
  const [data, setData] = useState<HealthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [probes, setProbes] = useState<Record<string, ProbeResult>>({});
  const [epSearch, setEpSearch] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || `Failed to load system health (${res.status}).`);
      } else {
        setData(await res.json());
      }
    } catch {
      setError("Network error while checking system health.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAllProbes() {
    if (!data?.endpoints?.length) return;
    setProbing(true);
    const out: Record<string, ProbeResult> = {};
    // Batch slightly to inspect real response times cleanly without overwhelming browser connections
    const list = data.endpoints;
    for (let i = 0; i < list.length; i += 6) {
      const slice = list.slice(i, i + 6);
      await Promise.all(
        slice.map(async (ep) => {
          const t0 = performance.now();
          try {
            const res = await fetch(ep.url, { cache: "no-store", credentials: "same-origin" });
            const ms = Math.round(performance.now() - t0);
            out[ep.id] = {
              id: ep.id,
              status: res.status,
              ok: res.ok,
              ms,
              error: res.ok ? undefined : `HTTP ${res.status}`,
            };
          } catch (e) {
            const ms = Math.round(performance.now() - t0);
            out[ep.id] = {
              id: ep.id,
              status: 0,
              ok: false,
              ms,
              error: e instanceof Error ? e.message : "Network error",
            };
          }
        })
      );
      setProbes({ ...out });
    }

    const vals = Object.values(out);
    const passed = vals.filter((p) => p.ok).length;
    const failed = vals.length - passed;
    const avgMs = vals.length ? Math.round(vals.reduce((s, p) => s + p.ms, 0) / vals.length) : 0;
    await fetch("/api/health", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ total: vals.length, passed, failed, avgMs }),
    }).catch(() => {});
    setProbing(false);
  }

  const probeList = Object.values(probes);
  const passedProbes = probeList.filter((p) => p.ok).length;
  const failedProbes = probeList.filter((p) => !p.ok).length;
  const avgLatency = probeList.length
    ? Math.round(probeList.reduce((s, p) => s + p.ms, 0) / probeList.length)
    : null;

  const overallOk =
    data?.status === "HEALTHY" && failedProbes === 0;

  return (
    <AppShell
      user={user}
      title="API & System Health"
      subtitle="Owner / Admin real-time diagnostics across database, storage, backups, runtime & all API endpoints"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading || probing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Infra
          </button>
          <button
            type="button"
            disabled={!data || probing}
            onClick={() => void runAllProbes()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {probing ? "Testing APIs..." : `Run Live API Check (${data?.endpoints.length || 0})`}
          </button>
          {data && (
            <button
              type="button"
              onClick={() =>
                void downloadPdfTable({
                  filename: "API_System_Health_Report.pdf",
                  title: "API & SYSTEM HEALTH DIAGNOSTICS",
                  meta: [
                    `Checked: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
                    `DB: ${data.database.integrity} (${data.database.latencyMs}ms, ${data.database.sizeKb} KB) | Backups: ${data.backups.snapshotCount}`,
                  ],
                  columns: ["Module", "Endpoint", "Method", "Status", "Latency"],
                  rows: data.endpoints.map((ep) => {
                    const pr = probes[ep.id];
                    return [
                      ep.module,
                      ep.url,
                      ep.method,
                      pr ? (pr.ok ? `OK (${pr.status})` : `FAIL (${pr.status})`) : "Not Tested Yet",
                      pr ? `${pr.ms} ms` : "—",
                    ];
                  }),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Health PDF
            </button>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Inspecting database, server storage, and runtime metrics…
        </div>
      ) : data ? (
        <div className="space-y-5">
          {/* Overall Status Hero */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 shadow-xs ${
              overallOk
                ? "border-emerald-200 bg-emerald-50/70"
                : "border-rose-200 bg-rose-50/70"
            }`}
          >
            <div className="flex items-center gap-3">
              {overallOk ? (
                <CheckCircle2 className="h-7 w-7 text-emerald-600" />
              ) : (
                <XCircle className="h-7 w-7 text-rose-600" />
              )}
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {overallOk ? "All Systems Operational" : "Attention Needed — Check Failed Probes"}
                </div>
                <div className="text-xs text-slate-600">
                  SQLite integrity: <strong>{data.database.integrity.toUpperCase()}</strong> ({data.database.latencyMs} ms) ·
                  Mode: <strong>{data.database.journalMode.toUpperCase()}</strong> ·
                  {probeList.length > 0
                    ? ` Live Probes: ${passedProbes}/${probeList.length} OK (avg ${avgLatency} ms)`
                    : " Click 'Run Live API Check' to ping all endpoints"}
                </div>
              </div>
            </div>
            <Badge variant={overallOk ? "emerald" : "rose"}>
              {overallOk ? "HEALTHY" : "DEGRADED"}
            </Badge>
          </div>

          {/* 4 Infra Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Database className="h-4 w-4 text-indigo-600" />
                Database Engine
              </div>
              <div className="mt-2 text-lg font-bold text-slate-900">
                {data.database.latencyMs} ms{" "}
                <span className="text-xs font-normal text-slate-500">({data.database.sizeKb} KB)</span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {data.counts.students} students · {data.counts.invoices} invoices · {data.counts.auditLogs} logs
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Server className="h-4 w-4 text-emerald-600" />
                Node Runtime
              </div>
              <div className="mt-2 text-lg font-bold text-slate-900">
                {fmtUptime(data.runtime.uptimeSeconds)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {data.runtime.nodeVersion} · Heap {data.runtime.heapUsedMb}/{data.runtime.heapTotalMb} MB · RSS {data.runtime.memoryRssMb} MB
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <HardDrive className="h-4 w-4 text-amber-600" />
                Backup Storage
              </div>
              <div className="mt-2 text-lg font-bold text-slate-900">
                {data.backups.snapshotCount} Snapshots
              </div>
              <div className="mt-1 truncate text-[11px] text-slate-500">
                {data.backups.newestBackupAt
                  ? `Latest: ${new Date(data.backups.newestBackupAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`
                  : "No snapshots yet"}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Lock className="h-4 w-4 text-indigo-600" />
                Security &amp; Mail
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge variant={data.runtime.authSecretConfigured ? "emerald" : "rose"}>
                  {data.runtime.authSecretConfigured ? "Session Secret OK" : "Secret Weak"}
                </Badge>
                <Badge variant={data.runtime.smtpConfigured ? "emerald" : "slate"}>
                  <Mail className="mr-1 inline h-3 w-3" />
                  {data.runtime.smtpConfigured ? "SMTP Ready" : "SMTP Off"}
                </Badge>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500">
                {data.counts.activeStaff} active staff accounts
              </div>
            </div>
          </div>

          {/* Endpoint Matrix */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-indigo-600" />
                <h2 className="text-xs font-semibold text-slate-900">
                  API Endpoints Matrix ({data.endpoints.length})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ListSearch
                  value={epSearch}
                  onChange={setEpSearch}
                  placeholder="Filter endpoints by module, label or URL..."
                  count={data.endpoints.filter((ep) => matchesSearch(ep, epSearch)).length}
                  total={data.endpoints.length}
                  className="w-full sm:w-64"
                />
                {probeList.length > 0 && (
                  <div className="flex gap-2 text-xs">
                    <Badge variant="emerald">{passedProbes} Passed</Badge>
                    {failedProbes > 0 && <Badge variant="rose">{failedProbes} Failed</Badge>}
                  </div>
                )}
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {data.endpoints.filter((ep) => matchesSearch(ep, epSearch)).map((ep) => {
                const pr = probes[ep.id];
                return (
                  <div
                    key={ep.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="slate">{ep.module}</Badge>
                        <span className="font-semibold text-slate-900">{ep.label}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {ep.method} {ep.url}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {pr ? (
                        <>
                          <span className="font-mono text-[11px] text-slate-500">{pr.ms} ms</span>
                          <Badge variant={pr.ok ? "emerald" : "rose"}>
                            {pr.ok ? `OK · ${pr.status}` : pr.error || `FAIL · ${pr.status}`}
                          </Badge>
                        </>
                      ) : (
                        <Badge variant="slate">Ready</Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Cron Jobs */}
          {data.recentJobs.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="mb-2 text-xs font-semibold text-slate-800">Recent Automated Jobs</h2>
              <div className="space-y-1.5 text-xs text-slate-600">
                {data.recentJobs.map((j) => (
                  <div key={j.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                    <span>
                      <strong>{j.job}</strong> ({j.runKey})
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(j.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </AppShell>
  );
}
