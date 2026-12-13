"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, ShieldCheck, Plus, Download, Trash2, X } from "lucide-react";
import { AppShell } from "./AppShell";
import { StudentPicker } from "./StudentPicker";
import { Badge } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { Pagination, paginateSlice } from "./Pagination";
import { SearchableSelect } from "./SearchableSelect";
import { formatDate, formatDateTime } from "@/lib/format";
import { downloadPdfTable } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Holiday {
  id: string;
  date: string;
  title: string;
  type: string;
  description: string | null;
}

interface GatePass {
  id: string;
  passNo: string;
  passType: string;
  visitorName: string;
  visitorPhone: string;
  purpose: string;
  approvedBy: string;
  inTime: string | null;
  outTime: string | null;
  createdAt?: string;
  student?: { user: { name: string }; classroom: { name: string } | null } | null;
}

export function FrontOfficeClient({ user }: { user: SessionUser }) {
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [gatePasses, setGatePasses] = useState<GatePass[]>([]);
  const [students, setStudents] = useState<
    Array<{
      id: string;
      admissionNo?: string;
      user: { name: string };
      classroom?: { name: string } | null;
    }>
  >([]);
  const [modal, setModal] = useState<"holiday" | "pass" | null>(null);
  const [formError, setFormError] = useState("");
  const [holPage, setHolPage] = useState(1);
  const [passPage, setPassPage] = useState(1);
  const [q, setQ] = useState("");
  const [holidayForm, setHolidayForm] = useState({
    date: "",
    title: "",
    type: "STATE_HOLIDAY",
    description: "",
  });
  const [passForm, setPassForm] = useState({
    passType: "STUDENT_EARLY_LEAVE",
    studentId: "",
    visitorName: "",
    visitorPhone: "+91 ",
    purpose: "",
  });

  const isStaff = user.role === "PRINCIPAL" || user.role === "ADMIN" || user.role === "TEACHER";

  async function load() {
    const res = await fetch("/api/front-office");
    const data = await res.json();
    setHolidays(data.holidays || []);
    setGatePasses(data.gatePasses || []);
    setStudents(data.students || []);
    if (!passForm.studentId && data.students?.[0]) {
      setPassForm((p) => ({ ...p, studentId: data.students[0].id }));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitHoliday(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const res = await fetch("/api/front-office", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_holiday", ...holidayForm }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setModal(null);
      setHolidayForm({ date: "", title: "", type: "STATE_HOLIDAY", description: "" });
      void load();
    } else {
      setFormError(d.error || "Failed to add holiday.");
    }
  }

  async function submitPass(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const res = await fetch("/api/front-office", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_gate_pass", ...passForm }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setModal(null);
      setPassForm({ ...passForm, visitorName: "", purpose: "" });
      void load();
    } else {
      setFormError(d.error || "Failed to issue gate pass.");
    }
  }

  async function checkoutPass(id: string) {
    await fetch("/api/front-office", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    void load();
  }

  async function removeHoliday(id: string) {
    await fetch(`/api/front-office?id=${id}`, { method: "DELETE" });
    void load();
  }

  return (
    <AppShell
      user={user}
      title="Front Office, Gate Pass & Jharkhand Holidays"
      subtitle="State/National holiday calendar, visitor register & student early-leave gate passes"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "School_Holidays_GatePass_Report.pdf",
                title: "JHARKHAND HOLIDAYS & FRONT OFFICE REGISTER",
                columns: ["Date", "Holiday / Event", "Type", "Description"],
                rows: holidays.map((h) => [
                  formatDate(h.date),
                  h.title,
                  h.type,
                  h.description || "—",
                ]),
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Report PDF
          </button>
          {isStaff && (
            <>
              <button
                type="button"
                onClick={() => {
                  setFormError("");
                  setModal("pass");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Issue Gate Pass
              </button>
              {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                <button
                  type="button"
                  onClick={() => {
                    setFormError("");
                    setModal("holiday");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Holiday
                </button>
              )}
            </>
          )}
        </div>
      }
    >
      <ListSearch
        value={q}
        onChange={(v) => {
          setQ(v);
          setHolPage(1);
          setPassPage(1);
        }}
        placeholder="Search holidays or gate passes (visitor, student, pass no, reason...)"
        count={holidays.filter((h) => matchesSearch(h, q)).length + gatePasses.filter((gp) => matchesSearch(gp, q)).length}
        total={holidays.length + gatePasses.length}
        className="mb-4"
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Jharkhand &amp; National Holidays ({holidays.filter((h) => matchesSearch(h, q)).length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {paginateSlice(holidays.filter((h) => matchesSearch(h, q)), holPage, 8).rows.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">{h.title}</div>
                  <div className="text-xs text-slate-500">
                    {formatDate(h.date)} · {h.description || h.type}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="sky">{h.type.replace("_", " ")}</Badge>
                  {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                    <button
                      type="button"
                      onClick={() => void removeHoliday(h.id)}
                      title="Delete holiday"
                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Pagination page={holPage} total={holidays.filter((h) => matchesSearch(h, q)).length} pageSize={8} onChange={setHolPage} label="holidays" />
        </div>

        {isStaff && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Visitor &amp; Early Leave Gate Passes ({gatePasses.filter((gp) => matchesSearch(gp, q)).length})
            </h2>
            <div className="space-y-3">
              {paginateSlice(gatePasses.filter((gp) => matchesSearch(gp, q)), passPage, 8).rows.map((gp) => (
                <div
                  key={gp.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-indigo-700">
                      {gp.passNo}
                    </span>
                    <Badge variant="amber">{gp.passType.replace("_", " ")}</Badge>
                  </div>
                  <div className="mt-1 font-semibold text-slate-900">
                    {gp.visitorName} ({gp.visitorPhone})
                    {gp.student ? ` · Student: ${gp.student.user.name}` : ""}
                  </div>
                  <p className="mt-1 text-slate-600">{gp.purpose}</p>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {gp.createdAt ? `${formatDateTime(gp.createdAt)} · ` : ""}
                      Approved by {gp.approvedBy} · In: {gp.inTime || "—"} · Out:{" "}
                      {gp.outTime || "Inside Campus"}
                    </span>
                    {!gp.outTime && (
                      <button
                        type="button"
                        onClick={() => void checkoutPass(gp.id)}
                        className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                      >
                        Mark Out
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <Pagination page={passPage} total={gatePasses.filter((item) => matchesSearch(item, q)).length} pageSize={8} onChange={setPassPage} label="gate passes" />
          </div>
        )}
      </div>

      {modal === "holiday" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Add School Holiday</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={submitHoliday} className="space-y-3">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Holiday Date *</label>
                <input
                  type="date"
                  required
                  value={holidayForm.date}
                  onChange={(e) =>
                    setHolidayForm({ ...holidayForm, date: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Holiday / Event Title *</label>
                <input
                  required
                  placeholder="Holiday Title (e.g. Sohrai / Diwali)"
                  value={holidayForm.title}
                  onChange={(e) =>
                    setHolidayForm({ ...holidayForm, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Holiday Category *</label>
                <select
                  value={holidayForm.type}
                  onChange={(e) =>
                    setHolidayForm({ ...holidayForm, type: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="STATE_HOLIDAY">Jharkhand State Holiday</option>
                  <option value="NATIONAL">National Holiday</option>
                  <option value="VACATION">Summer / Winter Vacation</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Save Holiday
              </button>
            </form>
          </div>
        </div>
      )}

      {modal === "pass" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Issue Gate Pass</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={submitPass} className="space-y-3">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Pass Type *</label>
                <select
                  value={passForm.passType}
                  onChange={(e) =>
                    setPassForm({ ...passForm, passType: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="STUDENT_EARLY_LEAVE">Student Early Leave</option>
                  <option value="VISITOR">Campus Visitor Pass</option>
                </select>
              </div>
              {passForm.passType === "STUDENT_EARLY_LEAVE" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Student *</label>
                  <StudentPicker activeOnly value={passForm.studentId} onChange={(val) => setPassForm({ ...passForm, studentId: val })} />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Guardian / Visitor Name *</label>
                <input
                  required
                  placeholder="Guardian / Visitor Name"
                  value={passForm.visitorName}
                  onChange={(e) =>
                    setPassForm({ ...passForm, visitorName: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Visitor Contact Phone *</label>
                <input
                  required
                  placeholder="Phone (+91)"
                  value={passForm.visitorPhone}
                  onChange={(e) =>
                    setPassForm({ ...passForm, visitorPhone: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Purpose of Visit / Leave *</label>
                <input
                  required
                  placeholder="Purpose"
                  value={passForm.purpose}
                  onChange={(e) =>
                    setPassForm({ ...passForm, purpose: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Issue Gate Pass
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
