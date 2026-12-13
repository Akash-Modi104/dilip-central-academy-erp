"use client";

import { normalizeIndianMobile } from "@/lib/validation";
import React, { useEffect, useState } from "react";
import { Bus, Plus, IndianRupee, Download, Search, X } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { formatCurrency } from "@/lib/format";
import { downloadPdfTable, inrPdf } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Route {
  id: string;
  routeCode: string;
  routeName: string;
  vehicleNumber: string;
  driverName: string;
  driverPhone: string;
  stops: string;
  monthlyFee: number;
  capacity: number;
  riderCount: number;
  students: Array<{
    id: string;
    user: { name: string };
    classroom: { name: string } | null;
  }>;
}

interface StudentOption {
  id: string;
  admissionNo: string;
  transportRouteId: string | null;
  user: { name: string };
  classroom: { name: string } | null;
}

export function TransportClient({ user }: { user: SessionUser }) {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [search, setSearch] = useState("");
  const [routeSearch, setRouteSearch] = useState("");
  const [routeFilter, setRouteFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const PER_PAGE = 30;
  const [showCreate, setShowCreate] = useState(false);
  const [toast, setToast] = useState("");
  const [form, setForm] = useState({
    routeCode: "BUS-R3",
    routeName: "",
    vehicleNumber: "JH-24-",
    driverName: "",
    driverPhone: "+91 ",
    stops: "",
    monthlyFee: 1200 as number | string,
  });

  const [total, setTotal] = useState(0);
  const [activeTotal, setActiveTotal] = useState(0);
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const filteredStudents = students;

  const isStaff = user.role === "PRINCIPAL" || user.role === "ADMIN" || user.role === "ACCOUNTANT";

  async function load() {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PER_PAGE), routeId: routeFilter });
    if (debounced) params.set("q", debounced);
    const res = await fetch(`/api/transport?${params.toString()}`);
    const data = await res.json();
    setRoutes(data.routes || []);
    setStudents(data.students || []);
    setTotal(data.total || 0);
    setActiveTotal(data.activeTotal || 0);
  }

  async function assignStudentRoute(studentId: string, transportRouteId: string) {
    const res = await fetch("/api/transport", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "assign_student",
        studentId,
        transportRouteId: transportRouteId || null,
      }),
    });
    if (res.ok) {
      setToast("Bus route updated. Future monthly fees will include this route's fee.");
    } else {
      const d = await res.json().catch(() => ({}));
      setToast(d.error || "Could not change the bus route.");
    }
    void load();
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, routeFilter, debounced]);

  const [routeError, setRouteError] = useState("");
  async function createRoute(e: React.FormEvent) {
    e.preventDefault();
    if (!normalizeIndianMobile(form.driverPhone)) return setRouteError("Enter a valid 10-digit driver mobile number.");
    setRouteError("");
    const res = await fetch("/api/transport", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_route", ...form }),
    });
    if (res.ok) {
      setShowCreate(false);
      void load();
    } else {
      const data = await res.json().catch(() => ({}));
      setRouteError(data.error || "Could not save route.");
    }
  }

  const [billMonth, setBillMonth] = useState(
    new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" })
  );

  async function billAllTransport() {
    const res = await fetch("/api/transport", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "bill_transport", monthLabel: billMonth.trim() || "Current Month" }),
    });
    const data = await res.json();
    if (res.ok) {
      setToast(`Generated ${data.count} monthly bus fee invoices (${billMonth}) in Fees Ledger.`);
    } else {
      setToast(data.error || "Failed to generate monthly bus fees.");
    }
  }

  return (
    <AppShell
      user={user}
      title="School Bus & Transport"
      subtitle="Mandu & Ramgarh bus routes, JH-24 vehicle tracking, driver contacts & auto monthly billing"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "Transport_Routes_Report.pdf",
                title: "SCHOOL BUS ROUTES & RIDERS REPORT",
                columns: ["Code", "Route", "Vehicle", "Driver", "Fee", "Riders"],
                rows: routes.map((r) => [
                  r.routeCode,
                  r.routeName,
                  r.vehicleNumber,
                  r.driverName,
                  inrPdf(r.monthlyFee),
                  `${r.riderCount}/${r.capacity}`,
                ]),
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Report PDF
          </button>
          {isStaff && (
            <>
              <input
                aria-label="Bus billing month label"
                value={billMonth}
                onChange={(e) => setBillMonth(e.target.value)}
                placeholder="e.g. Dec 2026"
                className="w-28 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
              />
              <button
                type="button"
                onClick={() => void billAllTransport()}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
              >
                <IndianRupee className="h-3.5 w-3.5" />
                Bill Bus Fees
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Bus Route
              </button>
            </>
          )}
        </div>
      }
    >
      {toast && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {toast}
        </div>
      )}

      <ListSearch
        value={routeSearch}
        onChange={setRouteSearch}
        placeholder="Search bus routes by code, route name, vehicle no, driver or stop..."
        count={routes.filter((r) => matchesSearch(r, routeSearch)).length}
        total={routes.length}
        className="mb-4"
      />
      <div className="grid gap-4 md:grid-cols-2">
        {routes.filter((r) => matchesSearch(r, routeSearch)).map((r) => (
          <div
            key={r.id}
            className="card-hover rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <Bus className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {r.routeCode} — {r.routeName}
                  </h3>
                  <p className="font-mono text-xs text-slate-500">
                    Vehicle: {r.vehicleNumber}
                  </p>
                </div>
              </div>
              <Badge variant="indigo">
                {formatCurrency(r.monthlyFee)}/mo
              </Badge>
            </div>

            <div className="mt-4 space-y-1.5 text-xs text-slate-600">
              <div>
                <strong>Driver:</strong> {r.driverName} ({r.driverPhone})
              </div>
              <div>
                <strong>Stops:</strong> {r.stops}
              </div>
              <div>
                <strong>Assigned Riders ({r.riderCount}/{r.capacity}):</strong>{" "}
                {r.riderCount === 0
                  ? "None"
                  : `${r.students
                      .slice(0, 5)
                      .map((s) => s.user.name)
                      .join(", ")}${
                      r.riderCount > 5
                        ? ` + ${r.riderCount - 5} more`
                        : ""
                    }`}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tag Students to Bus Routes */}
      {isStaff && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Student Transport Route Tagging ({total} matching · Auto-Added to Monthly Fees)
            </h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search student, Adm No, or class..."
                  className="rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <select
                value={routeFilter}
                onChange={(e) => {
                  setRouteFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Students ({activeTotal})</option>
                <option value="NONE">Self / No Bus</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.routeCode} ({r.riderCount}/{r.capacity} riders)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredStudents
              .map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">
                    {s.user.name}
                  </div>
                  <div className="text-slate-500">
                    {s.classroom?.name || "—"} · {s.admissionNo}
                  </div>
                </div>
                <select
                  value={s.transportRouteId || ""}
                  onChange={(e) => void assignStudentRoute(s.id, e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="">No Bus (Self)</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.routeCode} ({formatCurrency(r.monthlyFee)})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {total > PER_PAGE && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <span>
                Showing {(page - 1) * PER_PAGE + 1}–
                {Math.min(page * PER_PAGE, total)} of{" "}
                <strong>{total}</strong> students
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="font-semibold">
                  Page {page} / {Math.ceil(total / PER_PAGE)}
                </span>
                <button
                  type="button"
                  disabled={page >= Math.ceil(total / PER_PAGE)}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Add Transport Route</h3>
              <button onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={createRoute} className="space-y-3">
              {routeError && <p role="alert" className="text-sm text-red-700">{routeError}</p>}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Route Code *</label>
                  <input
                    required
                    placeholder="e.g. BUS-R5"
                    value={form.routeCode}
                    onChange={(e) => setForm({ ...form, routeCode: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Vehicle No (JH) *</label>
                  <input
                    required
                    placeholder="JH-24-ER-..."
                    value={form.vehicleNumber}
                    onChange={(e) =>
                      setForm({ ...form, vehicleNumber: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Route Name *</label>
                <input
                  required
                  placeholder="e.g. Mandu - Barkakana"
                  value={form.routeName}
                  onChange={(e) => setForm({ ...form, routeName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Driver Name *</label>
                  <input
                    required
                    placeholder="Driver Name"
                    value={form.driverName}
                    onChange={(e) =>
                      setForm({ ...form, driverName: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Driver Mobile *</label>
                  <input
                    required
                    type="tel" aria-label="Driver mobile" placeholder="+91 91234-..."
                    value={form.driverPhone}
                    onChange={(e) =>
                      setForm({ ...form, driverPhone: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Pickup Stops *</label>
                <input
                  required
                  placeholder="Stop 1, Stop 2, Stop 3"
                  value={form.stops}
                  onChange={(e) => setForm({ ...form, stops: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Monthly Bus Fee (₹) *</label>
                <input
                  type="number"
                  required
                  min={1} max={50000} step="0.01" placeholder="Monthly Fee (₹)"
                  value={form.monthlyFee}
                  onChange={(e) =>
                    setForm({ ...form, monthlyFee: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Create Route
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
