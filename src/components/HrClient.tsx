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
  Eye,
  Pencil,
  ShieldCheck,
  X,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { Pagination, paginateSlice } from "./Pagination";
import {
  PersonCreateDocumentsPicker,
  PersonDocumentsSection,
  type PendingAttachmentDocument,
} from "./StudentDocumentsSection";
import { formatCurrency, formatDate, formatDateTime, todayISO } from "@/lib/format";
import { downloadPayslipPdf, downloadPdfTable, inrPdf } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Teacher {
  id: string;
  userId?: string;
  employeeId: string;
  department: string;
  designation: string;
  qualification: string;
  joiningDate?: string;
  baseSalary?: number;
  daAllowance?: number;
  hraAllowance?: number;
  bankAccount?: string | null;
  ifscCode?: string | null;
  panNumber?: string | null;
  clBalance: number;
  slBalance: number;
  elBalance?: number;
  status: string;
  user: { name: string; email: string; phone: string | null; isActive?: boolean };
}

interface StaffUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  lastLoginAt?: string | null;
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
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [payrolls, setPayrolls] = useState<PayrollRow[]>([]);
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"staff" | "office" | "leave" | null>(null);
  const [viewTeacher, setViewTeacher] = useState<Teacher | null>(null);
  const [editTeacher, setEditTeacher] = useState<Teacher | null>(null);
  const [viewOfficeUser, setViewOfficeUser] = useState<StaffUser | null>(null);
  const [editOfficeUser, setEditOfficeUser] = useState<StaffUser | null>(null);
  const [monthInput, setMonthInput] = useState(
    todayISO().slice(0, 7)
  );
  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    phone: "",
    department: "Mathematics & CS",
    designation: "TGT",
    qualification: "M.Sc., B.Ed.",
    baseSalary: 35000 as number | string,
    daAllowance: 5950 as number | string,
    hraAllowance: 5250 as number | string,
    bankAccount: "",
    ifscCode: "",
    panNumber: "",
  });
  const [pendingStaffDocs, setPendingStaffDocs] = useState<PendingAttachmentDocument[]>([]);
  const [editTeacherForm, setEditTeacherForm] = useState({
    name: "",
    phone: "",
    department: "",
    designation: "",
    qualification: "",
    status: "ACTIVE",
    clBalance: 12 as number | string,
    slBalance: 10 as number | string,
    elBalance: 15 as number | string,
    baseSalary: 35000 as number | string,
    daAllowance: 0 as number | string,
    hraAllowance: 0 as number | string,
    bankAccount: "",
    ifscCode: "",
    panNumber: "",
    isActive: true,
  });
  const [officeForm, setOfficeForm] = useState({
    name: "",
    email: "",
    phone: "",
    role: "ACCOUNTANT",
  });
  const [editOfficeForm, setEditOfficeForm] = useState({
    name: "",
    phone: "",
    role: "ACCOUNTANT",
    isActive: true,
  });
  const [staffPage, setStaffPage] = useState(1);
  const [q, setQ] = useState("");
  const [leavePage, setLeavePage] = useState(1);
  const [payrollPage, setPayrollPage] = useState(1);
  const [leaveForm, setLeaveForm] = useState({
    teacherId: "",
    leaveType: "CL",
    startDate: todayISO(),
    endDate: todayISO(),
    substituteId: "",
    reason: "",
  });

  const canPayroll = user.role === "ADMIN" || user.role === "ACCOUNTANT";
  const canEditTeachers = user.role === "ADMIN" || user.role === "PRINCIPAL";
  const canSeeOfficeStaff = user.role === "ADMIN" || user.role === "PRINCIPAL";

  async function load() {
    const res = await fetch("/api/hr");
    const data = await res.json();
    if (data.schoolConfig?.schoolName) {
      setSchoolName(data.schoolConfig.schoolName);
    }
    setTeachers(data.teachers || []);
    setStaffUsers(data.staffUsers || []);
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

  function openEditTeacherModal(t: Teacher) {
    setError("");
    setEditTeacher(t);
    setEditTeacherForm({
      name: t.user.name,
      phone: t.user.phone || "",
      department: t.department,
      designation: t.designation,
      qualification: t.qualification,
      status: t.status,
      clBalance: t.clBalance,
      slBalance: t.slBalance,
      elBalance: t.elBalance ?? 15,
      baseSalary: t.baseSalary ?? 35000,
      daAllowance: t.daAllowance ?? 0,
      hraAllowance: t.hraAllowance ?? 0,
      bankAccount: t.bankAccount || "",
      ifscCode: t.ifscCode || "",
      panNumber: t.panNumber || "",
      isActive: t.user.isActive !== false,
    });
  }

  function openEditOfficeModal(u: StaffUser) {
    setError("");
    setEditOfficeUser(u);
    setEditOfficeForm({
      name: u.name,
      phone: u.phone || "",
      role: u.role,
      isActive: u.isActive,
    });
  }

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
    let uploadedCount = 0;
    if (data.teacher?.id && pendingStaffDocs.length > 0) {
      for (const pd of pendingStaffDocs) {
        const fd = new FormData();
        fd.set("scope", "TEACHER");
        fd.set("templateCode", pd.templateCode);
        fd.set("teacherId", data.teacher.id);
        if (pd.title) fd.set("title", pd.title);
        if (pd.documentNo) fd.set("documentNo", pd.documentNo);
        if (pd.issuedBy) fd.set("issuedBy", pd.issuedBy);
        fd.set("file", pd.file);
        const upRes = await fetch("/api/documents", { method: "POST", body: fd });
        if (upRes.ok) uploadedCount++;
      }
    }
    setModal(null);
    setPendingStaffDocs([]);
    setBanner(`Created faculty profile for ${data.teacher?.user?.name || staffForm.name}${uploadedCount > 0 ? ` with ${uploadedCount} document(s)` : ""}.`);
    if (data.tempPassword) {
      window.alert(
        `Staff account created for ${data.teacher?.user?.name || "the teacher"}.\n\nSign-in email: ${data.teacher?.user?.email}\nTemporary password: ${data.tempPassword}\n\nNote it down now — it is shown only once. They must set their own password at first sign-in.`
      );
    }
    void load();
  }

  async function saveEditTeacher(e: React.FormEvent) {
    e.preventDefault();
    if (!editTeacher) return;
    setError("");
    const payload: Record<string, unknown> = {
      action: "edit_staff",
      id: editTeacher.id,
      name: editTeacherForm.name,
      phone: editTeacherForm.phone,
      department: editTeacherForm.department,
      designation: editTeacherForm.designation,
      qualification: editTeacherForm.qualification,
      status: editTeacherForm.status,
      clBalance: editTeacherForm.clBalance,
      slBalance: editTeacherForm.slBalance,
      elBalance: editTeacherForm.elBalance,
    };
    if (user.role === "ADMIN") {
      payload.baseSalary = editTeacherForm.baseSalary;
      payload.daAllowance = editTeacherForm.daAllowance;
      payload.hraAllowance = editTeacherForm.hraAllowance;
      payload.bankAccount = editTeacherForm.bankAccount;
      payload.ifscCode = editTeacherForm.ifscCode;
      payload.panNumber = editTeacherForm.panNumber;
      payload.isActive = editTeacherForm.isActive;
    }
    const res = await fetch("/api/hr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update faculty profile.");
      return;
    }
    setEditTeacher(null);
    setBanner(`Updated faculty record for ${editTeacherForm.name} (${editTeacher.employeeId}).`);
    void load();
  }

  async function addOfficeUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_office_user", ...officeForm }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to create office staff account.");
      return;
    }
    setModal(null);
    setOfficeForm({ name: "", email: "", phone: "", role: "ACCOUNTANT" });
    setBanner(`Created ${data.staffUser?.role} account for ${data.staffUser?.name}.`);
    if (data.tempPassword) {
      window.alert(
        `Office account created for ${data.staffUser?.name} (${data.staffUser?.role}).\n\nEmail: ${data.staffUser?.email}\nTemporary password: ${data.tempPassword}\n\nNote it down now — shown only once.`
      );
    }
    void load();
  }

  async function saveEditOfficeUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editOfficeUser) return;
    setError("");
    const res = await fetch("/api/hr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "edit_office_user",
        userId: editOfficeUser.id,
        ...editOfficeForm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update staff account.");
      return;
    }
    setEditOfficeUser(null);
    setBanner(`Updated office staff account for ${editOfficeForm.name}.`);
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
            <>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setModal("office");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Office Staff
              </button>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setModal("staff");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Faculty
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" />
          <span>
            {user.role === "ADMIN"
              ? "Owner / Admin: Create, view & edit all teachers and office staff (details, salaries, banking, leave balances & documents)."
              : user.role === "PRINCIPAL"
              ? "Principal: View faculty, edit department/designation/qualification/status/leave balances, review leaves & verify documents (salaries & office roles hidden/locked)."
              : user.role === "ACCOUNTANT"
              ? "Accountant: Run & disburse payroll, view KYC/bank details & upload staff financial KYC documents (edits locked to Admin/Principal)."
              : "Teacher: View your own dossier, payslips, leave history & upload your own faculty certificates."}
          </span>
        </div>
        <Badge variant="slate">Role: {user.role}</Badge>
      </div>
      {banner && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner("")}><X className="h-4 w-4" /></button>
        </div>
      )}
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
                  <th className="px-4 py-3 text-right">Actions &amp; Docs</th>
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
                      <div className="text-xs text-slate-600">{t.qualification}</div>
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
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewTeacher(t)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </button>
                        {canEditTeachers && (
                          <button
                            type="button"
                            onClick={() => openEditTeacherModal(t)}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                        )}
                        <Link
                          href={`/profiles?type=TEACHER&id=${t.id}`}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                        >
                          360° <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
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

        {canSeeOfficeStaff && staffUsers.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  School Leadership &amp; Non-Teaching Staff ({staffUsers.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Principal, Accountant, Librarian &amp; Admin staff accounts ({user.role === "ADMIN" ? "Edit role, phone, status & Principal docs" : "View directory & Principal docs"})
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Name &amp; Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions &amp; Docs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffUsers
                    .filter((u) => matchesSearch(u, q))
                    .map((su) => (
                      <tr key={su.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{su.name}</div>
                          <div className="text-xs text-slate-500">{su.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={su.role === "ADMIN" ? "indigo" : su.role === "PRINCIPAL" ? "sky" : "slate"}>{su.role}</Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{su.phone || "—"}</td>
                        <td className="px-4 py-3">
                          <Badge variant={su.isActive ? "emerald" : "rose"}>{su.isActive ? "ACTIVE" : "DISABLED"}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {su.role === "PRINCIPAL" && (
                              <button
                                type="button"
                                onClick={() => setViewOfficeUser(su)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Eye className="h-3.5 w-3.5" /> View &amp; Docs
                              </button>
                            )}
                            {user.role === "ADMIN" && (
                              <button
                                type="button"
                                onClick={() => openEditOfficeModal(su)}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold">Add Faculty Member</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
            <form onSubmit={addStaff} className="mt-4 grid gap-3 sm:grid-cols-2">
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
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
                <input
                  placeholder="+91 9835..."
                  value={staffForm.phone}
                  onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Qualification *</label>
                <input
                  required
                  placeholder="M.Sc., B.Ed., JTET/CTET"
                  value={staffForm.qualification}
                  onChange={(e) => setStaffForm({ ...staffForm, qualification: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Department *</label>
                <input
                  required
                  placeholder="Department"
                  value={staffForm.department}
                  onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Designation *</label>
                <input
                  required
                  placeholder="Designation (PRT / TGT / PGT)"
                  value={staffForm.designation}
                  onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Basic Salary (₹) *</label>
                <input
                  type="number" required min={1} max={10000000} step="0.01" value={staffForm.baseSalary}
                  onChange={(e) => setStaffForm({ ...staffForm, baseSalary: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">DA (₹)</label>
                  <input
                    type="number" required min={0} max={10000000} step="0.01" value={staffForm.daAllowance}
                    onChange={(e) => setStaffForm({ ...staffForm, daAllowance: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">HRA (₹)</label>
                  <input
                    type="number" required min={0} max={10000000} step="0.01" value={staffForm.hraAllowance}
                    onChange={(e) => setStaffForm({ ...staffForm, hraAllowance: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Bank Account</label>
                <input
                  placeholder="Account No."
                  value={staffForm.bankAccount}
                  onChange={(e) => setStaffForm({ ...staffForm, bankAccount: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">IFSC</label>
                  <input
                    placeholder="SBIN0001234"
                    value={staffForm.ifscCode}
                    onChange={(e) => setStaffForm({ ...staffForm, ifscCode: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">PAN Number</label>
                  <input
                    placeholder="ABCDE1234F"
                    value={staffForm.panNumber}
                    onChange={(e) => setStaffForm({ ...staffForm, panNumber: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <PersonCreateDocumentsPicker
                scope="TEACHER"
                userRole={user.role}
                pendingDocs={pendingStaffDocs}
                setPendingDocs={setPendingStaffDocs}
              />
              <button
                type="submit"
                className="sm:col-span-2 w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Create Staff Account
              </button>
            </form>
          </div>
        </div>
      )}

      {modal === "office" && user.role === "ADMIN" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold">Add Non-Teaching / Leadership Staff</h3>
              <button type="button" onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
            <form onSubmit={addOfficeUser} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                <input required placeholder="Full Name" value={officeForm.name} onChange={(e) => setOfficeForm({ ...officeForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Email *</label>
                <input type="email" required placeholder="Email" value={officeForm.email} onChange={(e) => setOfficeForm({ ...officeForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
                  <input placeholder="+91 9835..." value={officeForm.phone} onChange={(e) => setOfficeForm({ ...officeForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Role *</label>
                  <select value={officeForm.role} onChange={(e) => setOfficeForm({ ...officeForm, role: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="PRINCIPAL">PRINCIPAL</option>
                    <option value="ACCOUNTANT">ACCOUNTANT</option>
                    <option value="LIBRARIAN">LIBRARIAN</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
              </div>
              <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white">Create Office Staff Account</button>
            </form>
          </div>
        </div>
      )}

      {viewTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{viewTeacher.user.name}</h3>
                <p className="font-mono text-xs text-slate-500">
                  {viewTeacher.employeeId} · {viewTeacher.department} · {viewTeacher.designation}
                </p>
              </div>
              <button type="button" onClick={() => setViewTeacher(null)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Email &amp; Phone</dt><dd className="font-medium">{viewTeacher.user.email} · {viewTeacher.user.phone || "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Qualification &amp; Joining</dt><dd className="font-medium">{viewTeacher.qualification}{viewTeacher.joiningDate ? ` · ${formatDateTime(viewTeacher.joiningDate)}` : ""}</dd></div>
              <div><dt className="text-xs text-slate-500">Leaves (CL / SL / EL)</dt><dd className="font-medium">CL {viewTeacher.clBalance} · SL {viewTeacher.slBalance} · EL {viewTeacher.elBalance ?? 15}</dd></div>
              <div><dt className="text-xs text-slate-500">Status</dt><dd><Badge variant={statusVariant(viewTeacher.status)}>{viewTeacher.status}</Badge></dd></div>
              {user.role !== "PRINCIPAL" && (
                <>
                  <div><dt className="text-xs text-slate-500">Monthly Salary (Basic + DA + HRA)</dt><dd className="font-semibold text-emerald-700">{formatCurrency((viewTeacher.baseSalary || 0) + (viewTeacher.daAllowance || 0) + (viewTeacher.hraAllowance || 0))}</dd></div>
                  <div><dt className="text-xs text-slate-500">Bank A/c · IFSC · PAN</dt><dd className="font-mono text-xs">{viewTeacher.bankAccount || "—"} · {viewTeacher.ifscCode || "—"} · {viewTeacher.panNumber || "—"}</dd></div>
                </>
              )}
              <PersonDocumentsSection scope="TEACHER" targetId={viewTeacher.id} userRole={user.role} />
            </dl>
          </div>
        </div>
      )}

      {editTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit Faculty Details — {editTeacher.employeeId}</h3>
                <p className="text-xs text-slate-500">{editTeacher.user.email}</p>
              </div>
              <button type="button" onClick={() => setEditTeacher(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
            <form onSubmit={saveEditTeacher} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                <input required value={editTeacherForm.name} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
                <input value={editTeacherForm.phone} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Department *</label>
                <input required value={editTeacherForm.department} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, department: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Designation *</label>
                <input required value={editTeacherForm.designation} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, designation: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Qualification *</label>
                <input required value={editTeacherForm.qualification} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, qualification: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Employment Status</label>
                <select value={editTeacherForm.status} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, status: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="ON_LEAVE">ON_LEAVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
              <div className="sm:col-span-2 grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">CL Balance</label>
                  <input type="number" required min={0} max={90} value={editTeacherForm.clBalance} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, clBalance: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">SL Balance</label>
                  <input type="number" required min={0} max={90} value={editTeacherForm.slBalance} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, slBalance: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">EL Balance</label>
                  <input type="number" required min={0} max={90} value={editTeacherForm.elBalance} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, elBalance: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </div>
              {user.role === "ADMIN" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Basic Salary (₹)</label>
                    <input type="number" required min={1} max={10000000} step="0.01" value={editTeacherForm.baseSalary} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, baseSalary: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">DA (₹)</label>
                      <input type="number" required min={0} max={10000000} step="0.01" value={editTeacherForm.daAllowance} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, daAllowance: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">HRA (₹)</label>
                      <input type="number" required min={0} max={10000000} step="0.01" value={editTeacherForm.hraAllowance} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, hraAllowance: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Bank Account</label>
                    <input value={editTeacherForm.bankAccount} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, bankAccount: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">IFSC</label>
                      <input value={editTeacherForm.ifscCode} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, ifscCode: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">PAN Number</label>
                      <input value={editTeacherForm.panNumber} onChange={(e) => setEditTeacherForm({ ...editTeacherForm, panNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                  </div>
                </>
              )}
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditTeacher(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">Save Faculty Changes</button>
              </div>
            </form>
            <PersonDocumentsSection scope="TEACHER" targetId={editTeacher.id} userRole={user.role} />
          </div>
        </div>
      )}

      {viewOfficeUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{viewOfficeUser.name}</h3>
                <p className="text-xs text-slate-500">{viewOfficeUser.role} · {viewOfficeUser.email}</p>
              </div>
              <button type="button" onClick={() => setViewOfficeUser(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <PersonDocumentsSection scope="PRINCIPAL" targetId={viewOfficeUser.id} userRole={user.role} />
          </div>
        </div>
      )}

      {editOfficeUser && user.role === "ADMIN" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Edit Office Staff — {editOfficeUser.email}</h3>
              <button type="button" onClick={() => setEditOfficeUser(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
            <form onSubmit={saveEditOfficeUser} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                <input required value={editOfficeForm.name} onChange={(e) => setEditOfficeForm({ ...editOfficeForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
                  <input value={editOfficeForm.phone} onChange={(e) => setEditOfficeForm({ ...editOfficeForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Role</label>
                  <select value={editOfficeForm.role} onChange={(e) => setEditOfficeForm({ ...editOfficeForm, role: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="PRINCIPAL">PRINCIPAL</option>
                    <option value="ACCOUNTANT">ACCOUNTANT</option>
                    <option value="LIBRARIAN">LIBRARIAN</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input type="checkbox" checked={editOfficeForm.isActive} onChange={(e) => setEditOfficeForm({ ...editOfficeForm, isActive: e.target.checked })} />
                Active Login Account
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditOfficeUser(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">Save Staff Account</button>
              </div>
            </form>
            {editOfficeUser.role === "PRINCIPAL" && (
              <PersonDocumentsSection scope="PRINCIPAL" targetId={editOfficeUser.id} userRole={user.role} />
            )}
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
