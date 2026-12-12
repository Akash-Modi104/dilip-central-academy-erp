"use client";

import React, { useEffect, useState } from "react";
import { Plus, CheckCircle2, XCircle, GraduationCap, Download, X } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { Pagination, paginateSlice } from "./Pagination";
import { SearchableSelect } from "./SearchableSelect";
import { ListSearch, matchesSearch } from "./ListSearch";
import { formatDateTime, todayISO } from "@/lib/format";
import { getSessionMonthOptions } from "@/lib/money";
import { downloadPdfTable } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Application {
  id: string;
  applicationNo?: string | null;
  applicantName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  applyingGrade: string;
  fatherName: string | null;
  motherName: string | null;
  guardianName: string;
  guardianPhone: string;
  category: string;
  entranceScore: number | null;
  previousSchool: string | null;
  notes: string | null;
  status: string;
  createdAt: string;
}

const INDIAN_CLASSES = [
  "Nursery",
  "LKG",
  "UKG",
  "Class I",
  "Class II",
  "Class III",
  "Class IV",
  "Class V",
  "Class VI",
  "Class VII",
  "Class VIII",
  "Class IX",
  "Class X",
  "Class XI",
  "Class XII",
];

interface Classroom {
  id: string;
  name: string;
}

export function AdmissionsClient({ user }: { user: SessionUser }) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [appPage, setAppPage] = useState(1);
  const [q, setQ] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [enrollTarget, setEnrollTarget] = useState<Application | null>(null);
  const [selectedClassroom, setSelectedClassroom] = useState("");
  const [enrollFeeStartMonth, setEnrollFeeStartMonth] = useState("");
  const [enrollFeePaidTill, setEnrollFeePaidTill] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    applicantName: "",
    email: "",
    phone: "",
    dateOfBirth: "2011-08-15",
    gender: "Female",
    applyingGrade: "Class IX",
    fatherName: "",
    motherName: "",
    guardianName: "",
    guardianPhone: "",
    category: "GENERAL",
    previousSchool: "",
    notes: "",
  });

  async function load() {
    setLoading(true);
    const res = await fetch("/api/admissions");
    const data = await res.json();
    setApplications(data.applications || []);
    setClassrooms(data.classrooms || []);
    if (data.classrooms?.[0]) {
      setSelectedClassroom(data.classrooms[0].id);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/admissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to submit application.");
      return;
    }
    setShowCreate(false);
    setForm({
      applicantName: "",
      email: "",
      phone: "",
      dateOfBirth: "2011-08-15",
      gender: "Female",
      applyingGrade: "Class IX",
      fatherName: "",
      motherName: "",
      guardianName: "",
      guardianPhone: "",
      category: "GENERAL",
      previousSchool: "",
      notes: "",
    });
    void load();
  }

  async function updateStatus(
    id: string,
    status: string,
    classroomId?: string,
    entranceScore?: number,
    feeStartMonth?: string,
    feePaidTillMonth?: string
  ) {
    setError("");
    const res = await fetch(`/api/admissions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        classroomId,
        entranceScore,
        ...(feeStartMonth ? { feeStartMonth } : {}),
        ...(feePaidTillMonth ? { feePaidTillMonth } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Action failed.");
      return;
    }
    setEnrollTarget(null);
    void load();
  }

  return (
    <AppShell
      user={user}
      title="Admissions Pipeline"
      subtitle="Review prospective student applications and convert approved applicants into enrolled students"
      actions={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "Admissions_Report.pdf",
                title: "ADMISSIONS PIPELINE REPORT",
                columns: ["Applicant", "Class", "Guardian", "Phone", "Submitted", "Status"],
                rows: applications.map((a) => [
                  a.applicantName,
                  a.applyingGrade,
                  a.guardianName,
                  a.guardianPhone,
                  formatDateTime(a.createdAt),
                  a.status,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Report PDF
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Application
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <ListSearch
        value={q}
        onChange={(v) => {
          setQ(v);
          setAppPage(1);
        }}
        placeholder="Search applicant name, application no, class, phone, email or status..."
        count={applications.filter((a) => matchesSearch(a, q)).length}
        total={applications.length}
        className="mb-4"
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <div className="col-span-full py-10 text-center text-sm text-slate-500">
            Loading applications...
          </div>
        ) : (
          paginateSlice(applications.filter((a) => matchesSearch(a, q)), appPage, 9).rows.map((app) => (
            <div
              key={app.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {app.applicantName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {app.applicationNo ? <span className="font-mono text-indigo-700">{app.applicationNo} · </span> : null}
                      Applying for {app.applyingGrade} · {app.gender}
                    </p>
                  </div>
                  <Badge variant={statusVariant(app.status)}>{app.status}</Badge>
                </div>

                <dl className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <dt className="text-slate-400">Email</dt>
                    <dd className="font-medium text-slate-800">{app.email}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-400">Guardian</dt>
                    <dd className="font-medium text-slate-800">
                      {app.guardianName} ({app.guardianPhone})
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-400">Previous School</dt>
                    <dd className="font-medium text-slate-800">
                      {app.previousSchool || "—"}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-400">Category / Test</dt>
                    <dd className="font-medium text-slate-800">
                      {app.category || "GENERAL"}
                      {app.entranceScore !== null && app.entranceScore !== undefined
                        ? ` · Score: ${app.entranceScore}%`
                        : ""}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-400">Submitted</dt>
                    <dd>{formatDateTime(app.createdAt)}</dd>
                  </div>
                </dl>

                {app.notes && (
                  <p className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                    {app.notes}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                {(app.status === "PENDING" || app.status === "TEST_SCHEDULED") && (
                  <>
                    {app.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => void updateStatus(app.id, "TEST_SCHEDULED")}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Schedule Test
                      </button>
                    )}
                    {app.status === "TEST_SCHEDULED" && (
                      <button
                        type="button"
                        onClick={() => {
                          const raw = window.prompt(
                            `Enter Entrance Test Score (%) for ${app.applicantName}:`,
                            String(app.entranceScore ?? 78)
                          );
                          if (raw !== null && raw.trim() !== "") {
                            void updateStatus(app.id, "TEST_SCHEDULED", undefined, Number(raw));
                          }
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Record Score
                      </button>
                    )}
                    {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                      <>
                        <button
                          type="button"
                          onClick={() => void updateStatus(app.id, "APPROVED")}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateStatus(app.id, "REJECTED")}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </>
                    )}
                  </>
                )}
                {app.status === "APPROVED" && (user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                  <button
                    type="button"
                    onClick={() => setEnrollTarget(app)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <GraduationCap className="h-4 w-4" />
                    Enroll Student into Classroom
                  </button>
                )}
                {app.status === "ENROLLED" && (
                  <span className="text-xs font-medium text-emerald-700">
                    ✓ Converted to active student profile
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
      <Pagination page={appPage} total={applications.filter((a) => matchesSearch(a, q)).length} pageSize={9} onChange={setAppPage} label="applications" />

      {/* Enroll Confirmation Modal */}
      {enrollTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Enroll {enrollTarget.applicantName}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              This creates a Student user account and assigns an admission number.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Assign Classroom
                </label>
                <SearchableSelect
                  value={selectedClassroom}
                  onChange={(val) => setSelectedClassroom(val)}
                  placeholder="Select Classroom..."
                  searchPlaceholder="Search Nursery - Class X..."
                  options={classrooms.map((c) => ({
                    value: c.id,
                    label: c.name,
                  }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Fees Applicable From (Joining Month)
                </label>
                <select
                  value={enrollFeeStartMonth}
                  onChange={(e) => setEnrollFeeStartMonth(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Ask at first fee collection</option>
                  {getSessionMonthOptions().map((m) => (
                    <option key={m.ym} value={m.ym}>{m.longLabel}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Fee Already Paid Till (if paid offline)
                </label>
                <select
                  value={enrollFeePaidTill}
                  onChange={(e) => setEnrollFeePaidTill(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Ask at first fee payment</option>
                  <option value="NOT_PAID">Not Paid Yet</option>
                  {getSessionMonthOptions().filter((m) => m.ym <= todayISO().slice(0, 7)).map((m) => (
                    <option key={m.ym} value={m.ym}>Paid Till {m.longLabel}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEnrollTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  void updateStatus(enrollTarget.id, "ENROLLED", selectedClassroom, undefined, enrollFeeStartMonth, enrollFeePaidTill)
                }
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Confirm Enrollment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Application Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                New Admission Application
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-slate-700">Applicant Name *</label>
                <input
                  required
                  value={form.applicantName}
                  onChange={(e) => setForm({ ...form, applicantName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Email *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Applying Class</label>
                <select
                  value={form.applyingGrade}
                  onChange={(e) => setForm({ ...form, applyingGrade: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {INDIAN_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Gender &amp; Category</label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="rounded-lg border border-slate-300 px-2 py-2 text-sm"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="rounded-lg border border-slate-300 px-2 py-2 text-sm"
                  >
                    <option value="GENERAL">General</option>
                    <option value="OBC">OBC</option>
                    <option value="BC-I">BC-I</option>
                    <option value="BC-II">BC-II</option>
                    <option value="SC">SC</option>
                    <option value="ST">ST</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Father / Guardian Name *</label>
                <input
                  required
                  value={form.guardianName}
                  onChange={(e) =>
                    setForm({ ...form, guardianName: e.target.value, fatherName: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Mother&apos;s Name</label>
                <input
                  value={form.motherName}
                  onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Guardian Phone</label>
                <input
                  value={form.guardianPhone}
                  onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-slate-700">Previous School</label>
                <input
                  value={form.previousSchool}
                  onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-slate-700">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Submit Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
