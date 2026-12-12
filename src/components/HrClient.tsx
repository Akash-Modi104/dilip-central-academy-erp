"use client";

import { ListSearch, matchesSearch } from "./ListSearch";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  CheckCircle2,
  XCircle,
  IndianRupee,
  Calendar,
  Download,
  ExternalLink,
  X,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { Pagination, paginateSlice } from "./Pagination";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { downloadPayslipPdf, downloadPdfTable, inrPdf } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Teacher {
  id: string;
  employeeId: string;
  department: string;
  designation: string;
  qualification: string;
  baseSalary?: number;
  daAllowance?: number;
  hraAllowance?: number;
  clBalance: number;
  slBalance: number;
  elBalance?: number;
  status: string;
  user: { name: string; email: string; phone: string | null };
}

interface LeaveRow {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  createdAt?: string;
  teacher: { user: { name: string } };
  substitute?: { user: { name: string } } | null;
}

interface PayrollRow {
  id: string;
  month: string;
  baseSalary: number;
  daAllowance: number;
  hraAllowance: number;
  epfDeduction: number;
  professionalTax: number;
  tdsDeduction: number;
  lopDeduction?: number;
  netPay: number;
  status: string;
  paidAt?: string | null;
  createdAt?: string;
  teacher: {
    employeeId: string;
    designation?: string;
    department?: string;
    bankAccount?: string | null;
    ifscCode?: string | null;
    panNumber?: string | null;
    clBalance?: number;
    slBalance?: number;
    user: { name: string };
  };
}

export function HrClient({ user }: { user: SessionUser }) {
  const [schoolName, setSchoolName] = useState("Dilip Central Academy");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [payrolls, setPayrolls] = useState<PayrollRow[]>([]);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"staff" | "leave" | null>(null);
  const [monthInput, setMonthInput] = useState(
    new Date().toISOString().slice(0, 7)
  );
  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    department: "Mathematics & CS",
    designation: "TGT",
    qualification: "M.Sc., B.Ed.",
    baseSalary: 35000,
  });
  const [staffPage, setStaffPage] = useState(1);
  const [q, setQ] = useState("");
  const [leavePage, setLeavePage] = useState(1);
  const [payrollPage, setPayrollPage] = useState(1);
  const [leaveForm, setLeaveForm] = useState({
    teacherId: "",
    leaveType: "CL",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    substituteId: "",
    reason: "",
  });

  const canPayroll = user.role === "ADMIN" || user.role === "ACCOUNTANT";

  async function load() {
    const res = await fetch("/api/hr");
    const data = await res.json();
    if (data.schoolConfig?.schoolName) {
      setSchoolName(data.schoolConfig.schoolName);
    }
    setTeachers(data.teachers || []);
    setLeaves(data.leaves || []);
    setPayrolls(data.payrolls || []);
    if (!leaveForm.teacherId && data.teachers?.[0]) {
      setLeaveForm((p) => ({ ...p, teacherId: data.teachers[0].id }));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addStaff(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_staff", ...staffForm }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to create staff account.");
      return;
    }
    setModal(null);
    if (data.tempPassword) {
      window.alert(
        `Staff account created for ${data.teacher?.user?.name || "the teacher"}.\n\nSign-in email: ${data.teacher?.user?.email}\nTemporary password: ${data.tempPassword}\n\nNote it down now — it is shown only once. They must set their own password at first sign-in.`
      );
    }
    void load();
  }

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_leave", ...leaveForm }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to submit leave request.");
      return;
    }
    setModal(null);
    setLeaveForm({ ...leaveForm, reason: "" });
    void load();
  }

  async function reviewLeave(id: string, status: string) {
    setError("");
    const res = await fetch("/api/hr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review_leave", id, status }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update leave status.");
      return;
    }
    void load();
  }

  async function generatePayroll() {
    await fetch("/api/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate_payroll", month: monthInput }),
    });
    void load();
  }

  async function payPayroll(id: string) {
    await fetch("/api/hr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pay_payroll", id }),
    });
    void load();
  }

  const teachersShown = teachers.filter((t) => matchesSearch(t, q));
  const leavesShown = leaves.filter((l) => matchesSearch(l, q));
  const payrollsShown = payrolls.filter((p) => matchesSearch(p, q));

  return (
    <AppShell
      user={user}
      title="Staff HR & Jharkhand Statutory Payroll"
      subtitle="Faculty directory, substitute teachers, EPF/Jharkhand PT/TDS & NEFT salary sheet"
      actions={
        <div className="flex flex-wrap gap-2">
          {canPayroll && (
            <>
              <a
                href="/api/hr?format=neft_csv"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                NEFT CSV
              </a>
              <button
                type="button"
                onClick={() =>
                  downloadPdfTable({
                    filename: "Staff_Payroll_Report.pdf",
                    title: "STAFF PAYROLL & STATUTORY DEDUCTIONS REPORT",
                    columns: ["Staff", "Month", "Basic", "EPF", "PT+TDS", "Net Pay", "Status"],
                    rows: payrolls.map((p) => [
                      p.teacher.user.name,
                      p.month,
                      inrPdf(p.baseSalary),
                      inrPdf(p.epfDeduction),
                      inrPdf(p.professionalTax + p.tdsDeduction),
                      inrPdf(p.netPay),
                      p.status,
                    ]),
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Payroll PDF
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setModal("leave")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Calendar className="h-3.5 w-3.5" />
            Request Leave
          </button>
          {user.role === "ADMIN" && (
            <button
              type="button"
              onClick={() => setModal("staff")}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Faculty
            </button>
          )}
        </div>
      }
    >
      <ListSearch value={q} onChange={(v) => { setQ(v); setStaffPage(1); setLeavePage(1); setPayrollPage(1); }} placeholder="Search staff, leave or payslips — name, employee ID, department, month…" count={teachersShown.length} total={teachers.length} className="mb-4" />
      <div className="space-y-6">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Faculty Directory &amp; Leave Balance
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Emp ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Dept / Designation</th>
                  {user.role !== "PRINCIPAL" && <th className="px-4 py-3">Gross (Basic+DA+HRA)</th>}
                  <th className="px-4 py-3">CL / SL / EL</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Dossier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginateSlice(teachersShown, staffPage, 10).rows.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {t.employeeId}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{t.user.name}</div>
                      <div className="text-xs text-slate-500">{t.user.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800">{t.department}</div>
                      <div className="text-xs text-slate-500">{t.designation}</div>
                    </td>
                    {user.role !== "PRINCIPAL" && (
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {formatCurrency((t.baseSalary || 0) + (t.daAllowance || 0) + (t.hraAllowance || 0))}
                      </td>
                    )}
                    <td className="px-4 py-3 text-xs text-slate-600">
                      CL {t.clBalance} · SL {t.slBalance} · EL {t.elBalance ?? 15}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(t.status)}>{t.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/profiles?type=TEACHER&id=${t.id}`}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                      >
                        360° <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-3">
            <Pagination page={staffPage} total={teachersShown.length} pageSize={10} onChange={setStaffPage} label="faculty members" />
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">
              Leave &amp; Substitute Arrangement ({leaves.length})
            </h2>
            <div className="space-y-3">
              {paginateSlice(leavesShown, leavePage, 8).rows.map((l) => (
                <div key={l.id} className="rounded-lg border border-slate-200 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {l.teacher.user.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {l.leaveType} · {formatDate(l.startDate)} – {formatDate(l.endDate)}
                        {l.createdAt ? ` · Applied ${formatDateTime(l.createdAt)}` : ""}
                      </div>
                      {l.substitute && (
                        <div className="text-[11px] font-medium text-indigo-600">
                          Substitute: {l.substitute.user.name}
                        </div>
                      )}
                    </div>
                    <Badge variant={statusVariant(l.status)}>{l.status}</Badge>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">{l.reason}</p>
                  {(user.role === "ADMIN" || user.role === "PRINCIPAL") && l.status === "PENDING" && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void reviewLeave(l.id, "APPROVED")}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void reviewLeave(l.id, "REJECTED")}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <Pagination page={leavePage} total={leavesShown.length} pageSize={8} onChange={setLeavePage} label="leaves" />
          </div>

          {user.role !== "PRINCIPAL" && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Payroll Ledger (EPF / PT / TDS)
              </h2>
              {canPayroll && (
                <div className="flex items-center gap-2">
                  <input
                    type="month"
                    value={monthInput}
                    onChange={(e) => setMonthInput(e.target.value)}
                    className="rounded-md border border-slate-200 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void generatePayroll()}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                  >
                    <IndianRupee className="h-3.5 w-3.5" /> Run Payroll
                  </button>
                </div>
              )}
            </div>
            <div className="space-y-3">
              {paginateSlice(payrollsShown, payrollPage, 10).rows.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {p.teacher.user.name}{" "}
                      <span className="font-mono text-xs text-slate-400">
                        ({p.month})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Basic {formatCurrency(p.baseSalary)} + DA/HRA{" "}
                      {formatCurrency(p.daAllowance + p.hraAllowance)} − EPF{" "}
                      {formatCurrency(p.epfDeduction)} − PT{" "}
                      {formatCurrency(p.professionalTax)} − TDS{" "}
                      {formatCurrency(p.tdsDeduction)}
                      {p.lopDeduction && p.lopDeduction > 0
                        ? ` − LOP ${formatCurrency(p.lopDeduction)}`
                        : ""}
                      {p.paidAt
                        ? ` · Paid ${formatDateTime(p.paidAt)}`
                        : p.createdAt
                        ? ` · Generated ${formatDateTime(p.createdAt)}`
                        : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="text-sm font-bold text-slate-900">
                        {formatCurrency(p.netPay)}
                      </div>
                      <Badge variant={statusVariant(p.status)}>{p.status}</Badge>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadPayslipPdf({
                          schoolName,
                          employeeId: p.teacher.employeeId,
                          staffName: p.teacher.user.name,
                          designation: p.teacher.designation,
                          department: p.teacher.department,
                          bankAccount: p.teacher.bankAccount,
                          ifscCode: p.teacher.ifscCode,
                          panNumber: p.teacher.panNumber,
                          clBalance: p.teacher.clBalance,
                          slBalance: p.teacher.slBalance,
                          month: p.month,
                          basic: p.baseSalary,
                          da: p.daAllowance,
                          hra: p.hraAllowance,
                          epf: p.epfDeduction,
                          pt: p.professionalTax,
                          tds: p.tdsDeduction,
                          lop: p.lopDeduction || 0,
                          netPay: p.netPay,
                          status: p.status,
                        })
                      }
                      title="Download Salary Payslip PDF"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Payslip
                    </button>
                    {canPayroll && p.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => void payPayroll(p.id)}
                        className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Disburse
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <Pagination page={payrollPage} total={payrollsShown.length} pageSize={10} onChange={setPayrollPage} label="payslips" />
          </div>
          )}
        </div>
      </div>

      {modal === "staff" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Add Faculty Member</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={addStaff} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                <input
                  required
                  placeholder="Full Name"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Staff Email *</label>
                <input
                  type="email"
                  required
                  placeholder="Email"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Department *</label>
                  <input
                    required
                    placeholder="Department"
                    value={staffForm.department}
                    onChange={(e) =>
                      setStaffForm({ ...staffForm, department: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Designation *</label>
                  <input
                    required
                    placeholder="Designation"
                    value={staffForm.designation}
                    onChange={(e) =>
                      setStaffForm({ ...staffForm, designation: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Basic Salary (₹) *</label>
                <input
                  type="number"
                  required
                  placeholder="Basic Salary (₹)"
                  value={staffForm.baseSalary}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, baseSalary: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Create Staff Account
              </button>
            </form>
          </div>
        </div>
      )}

      {modal === "leave" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Submit Leave Request</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={submitLeave} className="space-y-3">
              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}
              {user.role !== "TEACHER" && teachers.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Faculty Member *</label>
                  <select
                    value={leaveForm.teacherId}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, teacherId: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.user.name} (CL:{t.clBalance} / SL:{t.slBalance} / EL:{t.elBalance ?? 15})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Leave Type *</label>
                <select
                  value={leaveForm.leaveType}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, leaveType: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="CL">Casual Leave (CL)</option>
                  <option value="SL">Sick Leave (SL)</option>
                  <option value="EL">Earned Leave (EL)</option>
                  <option value="LOP">Loss of Pay (LOP)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">From Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.startDate}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, startDate: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">To Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.endDate}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, endDate: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Substitute Faculty (Optional)</label>
                <select
                  value={leaveForm.substituteId}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, substituteId: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select Substitute Teacher (Optional)</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.user.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Leave Reason *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Reason for leave..."
                  value={leaveForm.reason}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, reason: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Submit Request
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
