"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Save, AlertTriangle, Bell, Download, Send } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { SearchableSelect } from "./SearchableSelect";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import { downloadCSV, downloadPdfTable } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface RosterRow {
  studentId: string;
  admissionNo: string;
  rollNumber: string | null;
  name: string;
  guardianPhone: string | null;
  status: string;
  remarks: string;
  alertSent: boolean;
  marked: boolean;
  attendancePct: number;
}

interface HistoryRow {
  id: string;
  date: string;
  status: string;
  remarks: string | null;
  createdAt?: string;
  classroom: { name: string };
  student?: { user: { name: string } };
}

const STATUSES = ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "EXCUSED"];

export function AttendanceClient({ user }: { user: SessionUser }) {
  const [mode, setMode] = useState<"register" | "history">("register");
  const [date, setDate] = useState(todayISO());
  const [holiday, setHoliday] = useState<{ title: string; type: string } | null>(
    null
  );
  const [classroomId, setClassroomId] = useState("");
  const [classrooms, setClassrooms] = useState<Array<{ id: string; name: string }>>([]);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [sendAbsentAlerts, setSendAbsentAlerts] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [q, setQ] = useState("");

  const [problem, setProblem] = useState("");
  const requestId = React.useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
    const params = new URLSearchParams({ date });
    if (classroomId) params.set("classroomId", classroomId);
    const res = await fetch(`/api/attendance?${params.toString()}`);
    const data = await res.json();
    if (id !== requestId.current) return;
    if (!res.ok) throw new Error();
    setProblem("");
    setMode(data.mode);
    setHoliday(data.holiday || null);
    if (data.mode === "register") {
      setClassrooms(data.classrooms || []);
      if (!classroomId && data.classroomId) setClassroomId(data.classroomId);
      setRoster(data.roster || []);
    } else {
      setHistory(data.records || []);
    }
    } catch {
      if (id === requestId.current) setProblem("Could not load register. Check your connection and retry.");
    }
  }, [date, classroomId]);

  useEffect(() => {
    void load();
  }, [load]);

  function setStudentStatus(studentId: string, status: string) {
    setRoster((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, status } : r))
    );
  }

  function setStudentRemarks(studentId: string, remarks: string) {
    setRoster((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, remarks } : r))
    );
  }

  async function saveAttendance() {
    setSaving(true);
    setProblem("");
    try {
    setToast("");
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        classroomId,
        date,
        sendAbsentAlerts,
        entries: roster.map((r) => ({
          studentId: r.studentId,
          status: r.status,
          remarks: r.remarks,
        })),
      }),
    });
    const data = await res.json();
    if (!res.ok) return setProblem(data.error || "Attendance not saved.");
    if (res.ok) {
      setToast(
        `Attendance updated for ${formatDate(date)}${
          data.followUpCount > 0
            ? ` · ${data.followUpCount} follow-ups flagged. No messages sent.`
            : ""
        }.`
      );
      await load();
    }
    } catch {
      setProblem("Connection interrupted. Your entries are still here. Verify saved attendance before retrying.");
    } finally { setSaving(false); }
  }

  const counts = STATUSES.reduce<Record<string, number>>((acc, s) => {
    acc[s] = roster.filter((r) => r.status === s).length;
    return acc;
  }, {});
  const isAlreadyMarked = roster.some((r) => r.marked);

  return (
    <AppShell
      user={user}
      title="Attendance Tracking & Update"
      subtitle="Daily roll call, half-day, Jharkhand holiday check & parent absence alerts"
      actions={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (mode === "register") {
                downloadCSV(
                  `Attendance_${date}.csv`,
                  ["Roll/Adm", "Student", "Overall%", "Status", "Remarks"],
                  roster.map((r) => [
                    r.rollNumber || r.admissionNo,
                    r.name,
                    `${r.attendancePct}%`,
                    r.status,
                    r.remarks,
                  ])
                );
              } else {
                downloadCSV(
                  "Attendance_History.csv",
                  ["Date", "Student", "Classroom", "Status", "Remarks"],
                  history.map((h) => [
                    h.date,
                    h.student?.user.name || user.name,
                    h.classroom.name,
                    h.status,
                    h.remarks || "",
                  ])
                );
              }
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode === "register") {
                downloadPdfTable({
                  filename: `Attendance_Report_${date}.pdf`,
                  title: `DAILY ATTENDANCE REGISTER (${formatDate(date)})`,
                  meta: [
                    `Present: ${counts.PRESENT || 0} | Absent: ${counts.ABSENT || 0} | Late: ${counts.LATE || 0} | Half-Day: ${counts.HALF_DAY || 0}`,
                  ],
                  columns: ["Roll/Adm", "Student", "Overall%", "Status", "Remarks"],
                  rows: roster.map((r) => [
                    r.rollNumber || r.admissionNo,
                    r.name,
                    `${r.attendancePct}%`,
                    r.status,
                    r.remarks || "—",
                  ]),
                });
              } else {
                downloadPdfTable({
                  filename: "Attendance_History_Report.pdf",
                  title: "STUDENT ATTENDANCE HISTORY REPORT",
                  columns: ["Date", "Student", "Classroom", "Status", "Remarks"],
                  rows: history.map((h) => [
                    formatDate(h.date),
                    h.student?.user.name || user.name,
                    h.classroom.name,
                    h.status,
                    h.remarks || "—",
                  ]),
                });
              }
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> PDF Report
          </button>
        </div>
      }
    >
      {problem && <div role="alert" className="mb-3 rounded bg-rose-50 p-3 text-sm text-rose-800">
        {problem} <button className="underline" onClick={() => { if (!roster.length || window.confirm("Reload saved attendance and replace unsaved changes?")) void load(); }}>Reload register</button>
      </div>}
      {toast && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          <Check className="h-4 w-4" />
          {toast}
        </div>
      )}

      {holiday && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Holiday Notice ({formatDate(date)}): <strong>{holiday.title}</strong> (
            {holiday.type.replace("_", " ")}).
          </span>
        </div>
      )}

      {mode === "register" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
              <SearchableSelect
                className="w-full sm:w-56"
                value={classroomId}
                onChange={(val) => { if (!saving && val !== classroomId) { setRoster([]); setToast(""); setClassroomId(val); } }}
                placeholder="Select Classroom..."
                searchPlaceholder="Search Nursery - Class X..."
                options={classrooms.map((c) => ({
                  value: c.id,
                  label: c.name,
                }))}
              />
              <input
                type="date"
                value={date}
                disabled={saving}
                max={todayISO()}
                onChange={(e) => { if (e.target.value) { setRoster([]); setToast(""); setDate(e.target.value); } }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 sm:w-auto"
              />
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={sendAbsentAlerts}
                  onChange={(e) => setSendAbsentAlerts(e.target.checked)}
                />
                <Bell className="h-3.5 w-3.5 text-amber-600" />
                Flag absent pupils for phone follow-up
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isAlreadyMarked ? "emerald" : "amber"}>
                {isAlreadyMarked ? "Marked — Updating Mode" : "Unmarked Date"}
              </Badge>
              <button
                type="button"
                onClick={() =>
                  setRoster((prev) =>
                    prev.map((r) => ({ ...r, status: "PRESENT" }))
                  )
                }
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Mark All Present
              </button>
              <button
                type="button"
                disabled={saving || roster.length === 0}
                onClick={() => void saveAttendance()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving
                  ? "Saving..."
                  : isAlreadyMarked
                  ? "Update Attendance"
                  : "Save Attendance"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge variant="emerald">Present: {counts.PRESENT || 0}</Badge>
              <Badge variant="rose">Absent: {counts.ABSENT || 0}</Badge>
              <Badge variant="amber">Late: {counts.LATE || 0}</Badge>
              <Badge variant="indigo">Half Day: {counts.HALF_DAY || 0}</Badge>
              <Badge variant="sky">Excused: {counts.EXCUSED || 0}</Badge>
            </div>
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Filter student by name, roll no or adm no..."
              count={roster.filter((r) => matchesSearch(r, q)).length}
              total={roster.length}
              className="w-full sm:w-72"
            />
          </div>

          {roster.some((r) => r.status === "ABSENT") && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-rose-900">
                  Today&apos;s Absentee Parent WhatsApp Alerts ({roster.filter((r) => r.status === "ABSENT").length})
                </span>
                <span className="text-[11px] text-rose-700">
                  1-click WhatsApp messages for parents (zero SMS cost)
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {roster
                  .filter((r) => r.status === "ABSENT")
                  .map((r) => {
                    const digits = String(r.guardianPhone || "").replace(/\D/g, "");
                    const ten = digits.length >= 10 ? digits.slice(-10) : "";
                    const waUrl = /^[6-9]\d{9}$/.test(ten)
                      ? `https://wa.me/91${ten}?text=${encodeURIComponent(
                          `Dilip Central Academy: Dear Parent, your ward ${r.name} (${r.admissionNo}) was marked ABSENT today (${formatDate(date)}). Kindly inform the school office if needed.`
                        )}`
                      : null;
                    return (
                      <div
                        key={r.studentId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">{r.name}</div>
                          <div className="text-[10px] text-slate-500">{r.rollNumber || r.admissionNo}</div>
                        </div>
                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <Send className="h-3 w-3" /> Alert
                          </a>
                        ) : (
                          <span className="text-[10px] text-slate-400">No phone</span>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Roll / Adm</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Overall %</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roster.filter((row) => matchesSearch(row, q)).map((row) => (
                  <tr key={row.studentId}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {row.rollNumber || row.admissionNo}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.name}</div>
                      {row.alertSent && row.status === "ABSENT" && (
                        <div className="text-[11px] font-medium text-amber-700">
                          Follow up · {row.guardianPhone ? <a href={`tel:${row.guardianPhone.replace(/[^+0-9]/g, "")}`} className="underline">{row.guardianPhone}</a> : "Ask office for contact"}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={row.attendancePct < 75 ? "rose" : "emerald"}>
                        {row.attendancePct}%
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {STATUSES.map((st) => {
                          const active = row.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStudentStatus(row.studentId, st)}
                              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                                active
                                  ? st === "PRESENT"
                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                    : st === "ABSENT"
                                    ? "border-rose-600 bg-rose-600 text-white"
                                    : st === "LATE"
                                    ? "border-amber-500 bg-amber-500 text-white"
                                    : st === "HALF_DAY"
                                    ? "border-indigo-600 bg-indigo-600 text-white"
                                    : "border-sky-600 bg-sky-600 text-white"
                                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              {st.replace("_", " ")}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        value={row.remarks}
                        onChange={(e) =>
                          setStudentRemarks(row.studentId, e.target.value)
                        }
                        placeholder="Note..."
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1 text-xs"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <ListSearch
            value={q}
            onChange={setQ}
            placeholder="Search attendance history by date, student, class or status..."
            count={history.filter((rec) => matchesSearch(rec, q)).length}
            total={history.length}
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                {user.role === "PARENT" && <th className="px-4 py-3">Student</th>}
                <th className="px-4 py-3">Classroom</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.filter((rec) => matchesSearch(rec, q)).map((rec) => (
                <tr key={rec.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    <div>{formatDate(rec.date)}</div>
                    {rec.createdAt && (
                      <div className="text-[11px] font-normal text-slate-400">
                        Marked {formatDateTime(rec.createdAt)}
                      </div>
                    )}
                  </td>
                  {user.role === "PARENT" && (
                    <td className="px-4 py-3 text-slate-700">
                      {rec.student?.user.name}
                    </td>
                  )}
                  <td className="px-4 py-3 text-slate-600">
                    {rec.classroom.name}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={statusVariant(rec.status)}>
                      {rec.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {rec.remarks || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </AppShell>
  );
}
