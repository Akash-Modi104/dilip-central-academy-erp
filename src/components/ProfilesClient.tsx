"use client";

import { StudentJourney, journeyRows } from "./StudentJourney";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Briefcase,
  Bus,
  CalendarCheck,
  CreditCard,
  Download,
  ExternalLink,
  FileBadge2,
  FolderCheck,
  GraduationCap,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { Pagination, paginateSlice } from "./Pagination";
import { DocumentUploadModal } from "./DocumentUploadModal";
import { CUSTOM_DOCUMENT_CODE, computeChecklistSummary, type DocumentScope } from "@/lib/documents";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { downloadPdfTable, inrPdf } from "@/lib/download";
import type { SessionUser, UserRole } from "@/lib/auth";

/* eslint-disable @typescript-eslint/no-explicit-any */
type ProfileTab = "STUDENT" | "TEACHER" | "PRINCIPAL";

const ROLE_SCOPE_SUMMARY: Record<UserRole, { label: string; scope: string; tone: string }> = {
  ADMIN: {
    label: "Owner / Admin — Full 360° Access",
    scope: "Unrestricted view of all Students, Teachers, and Principals including bio, statutory IDs, academics, fee ledgers, payroll, and audit history.",
    tone: "border-indigo-200 bg-indigo-50/70 text-indigo-900",
  },
  PRINCIPAL: {
    label: "Principal — Academic, Operational & Governance Access",
    scope: "Full academic, attendance, exam, leave, and governance records. Financial fee ledgers, teacher salaries, and bank/PAN details are hidden by role policy.",
    tone: "border-sky-200 bg-sky-50/70 text-sky-900",
  },
  ACCOUNTANT: {
    label: "Accountant — Finance, Fee Ledgers & HR Payroll Access",
    scope: "Full fee ledgers, caution deposits, transport fees, teacher salaries, and payroll records. Academic exam scorecards and internal audit trails are hidden.",
    tone: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
  },
  TEACHER: {
    label: "Teacher — Assigned Classes & Own HR Scope",
    scope: "Can view full academic/attendance dossiers ONLY for students in your assigned classes, view faculty directory, and view your own leaves/payslips (peer salaries & fees hidden).",
    tone: "border-amber-200 bg-amber-50/70 text-amber-900",
  },
  LIBRARIAN: {
    label: "Librarian — Directory & Library Circulation Scope",
    scope: "Can look up student book loans, fines, and school faculty/leadership directory. Financial ledgers, exam marks, and staff salaries are hidden.",
    tone: "border-slate-200 bg-slate-50 text-slate-800",
  },
  STUDENT: {
    label: "Student — Self Profile & Faculty Directory",
    scope: "Shows your own 360° record plus Teacher and Principal contact directory. Other students' records and staff HR data are blocked.",
    tone: "border-slate-200 bg-slate-50 text-slate-800",
  },
  PARENT: {
    label: "Parent — Linked Children & Faculty Directory",
    scope: "Shows 360° profiles for your linked children plus Teacher and Principal contact directory. Unrelated students and staff HR data are blocked.",
    tone: "border-slate-200 bg-slate-50 text-slate-800",
  },
};

export function ProfilesClient({ user }: { user: SessionUser }) {
  const [tab, setTab] = useState<ProfileTab>("STUDENT");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [dirLoading, setDirLoading] = useState(true);
  const [directory, setDirectory] = useState<{
    schoolConfig?: { schoolName: string; principalName: string; academicSession: string } | null;
    classrooms: Array<{ id: string; name: string }>;
    departments: string[];
    counts: { students: number; teachers: number; principals: number };
    students: any[];
    teachers: any[];
    principals: any[];
  }>({
    classrooms: [],
    departments: [],
    counts: { students: 0, teachers: 0, principals: 0 },
    students: [],
    teachers: [],
    principals: [],
  });

  const [selectedKey, setSelectedKey] = useState<{ type: ProfileTab; id: string } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detail, setDetail] = useState<{
    type: ProfileTab;
    permissions: Record<string, boolean>;
    profile: any;
  } | null>(null);
  const [subSection, setSubSection] = useState<string>("overview");
  const [mobilePane, setMobilePane] = useState<"list" | "detail">("list");

  const loadDirectory = useCallback(async () => {
    setDirLoading(true);
    const params = new URLSearchParams();
    if (classFilter !== "ALL") params.set("classroomId", classFilter);
    if (deptFilter !== "ALL") params.set("department", deptFilter);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    const res = await fetch(`/api/profiles?${params.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setDirectory({
        schoolConfig: d.schoolConfig || null,
        classrooms: d.classrooms || [],
        departments: d.departments || [],
        counts: d.counts || { students: 0, teachers: 0, principals: 0 },
        students: d.students || [],
        teachers: d.teachers || [],
        principals: d.principals || [],
      });
    }
    setDirLoading(false);
  }, [classFilter, deptFilter, statusFilter]);

  const detailRequest = React.useRef(0);
  const loadProfileDetail = useCallback(async (pType: ProfileTab, id: string, openMobile = false) => {
    const requestId = ++detailRequest.current;
    setDetail(null);
    setSelectedKey({ type: pType, id });
    if (openMobile) {
      setMobilePane("detail");
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
    setDetailLoading(true);
    setDetailError("");
    setSubSection("overview");
    try {
      const res = await fetch(`/api/profiles?type=${encodeURIComponent(pType)}&id=${encodeURIComponent(id)}`);
      const d = await res.json();
      if (requestId !== detailRequest.current) return;
      if (!res.ok) {
        setDetailError(d.error || "Access denied or profile unavailable.");
        setDetail(null);
      } else {
        setDetail(d);
      }
    } catch {
      if (requestId !== detailRequest.current) return;
      setDetailError("Network error while loading profile details.");
      setDetail(null);
    } finally {
      if (requestId === detailRequest.current) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  // Honor deep link /profiles?type=STUDENT|TEACHER|PRINCIPAL&id=...
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const t = (sp.get("type") || "").toUpperCase() as ProfileTab;
    const id = sp.get("id") || "";
    if (["STUDENT", "TEACHER", "PRINCIPAL"].includes(t)) {
      setTab(t);
      if (id) void loadProfileDetail(t, id, true);
    }
  }, [loadProfileDetail]);

  const listForTab =
    tab === "STUDENT"
      ? directory.students
      : tab === "TEACHER"
      ? directory.teachers
      : directory.principals;

  const filteredList = listForTab.filter((row) => matchesSearch(row, search));
  const pagedList = paginateSlice(filteredList, page, 12);

  // Auto-select first visible item when nothing selected on active tab
  useEffect(() => {
    if (dirLoading) return;
    if (selectedKey && selectedKey.type === tab) return;
    const first = filteredList[0];
    if (first?.id) {
      void loadProfileDetail(tab, first.id);
    } else {
      setDetail(null);
      setDetailError("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, dirLoading, directory.students.length, directory.teachers.length, directory.principals.length]);

  const scopeInfo = ROLE_SCOPE_SUMMARY[user.role];

  function exportSelectedProfilePdf() {
    if (!detail?.profile) return;
    const p = detail.profile;
    const rows: string[][] = [];
    if (detail.type === "STUDENT") {
      rows.push(["Name", p.name], ["Admission No", p.admissionNo], ["Class / Section", p.classroom?.name || "—"], ["Enrollment Status", p.enrollmentStatus], ["Fee Category", p.studentType], ["DOB / Gender", `${p.dateOfBirth || "—"} / ${p.gender || "—"}`], ["Father", `${p.fatherName || "—"} (${p.fatherPhone || "—"})`], ["Mother", `${p.motherName || "—"} (${p.motherPhone || "—"})`], ["Transport", p.transport ? `${p.transport.routeCode} · ${p.transport.routeName}` : "Not assigned"], ["Attendance", p.attSummary?.ratePct != null ? `${p.attSummary.ratePct}% (${p.attSummary.present}P / ${p.attSummary.absent}A)` : "No records"]);
      if (detail.permissions.canSeeAcademics) for (const e of journeyRows(p))
        rows.push([formatDate(e.movedAt)+" "+e.session, e.title+" · "+e.detail.replace("→","to")+(e.paper?" (Paper register)":"")]);
      if (detail.permissions.canSeeAcademics) rows.push(["Avg Exam Score", p.avgScorePct != null ? `${p.avgScorePct}% (${(p.grades || []).length} exams)` : "—"]);
      if (detail.permissions.canSeeMoney && p.feeSummary) {
        rows.push(["Net Billed Fees", inrPdf(p.feeSummary.totalBilled)], ["Paid in System", inrPdf(p.feeSummary.systemPaid)], ["Outstanding Due", inrPdf(p.feeSummary.totalOutstanding)], ["Advance Wallet", inrPdf(p.feeSummary.advanceCredit)]);
      }
      void downloadPdfTable({
        filename: `Student_360_${p.admissionNo}.pdf`,
        schoolName: directory.schoolConfig?.schoolName || "Dilip Central Academy",
        title: `STUDENT 360° PROFILE — ${p.name} (${p.admissionNo})`,
        meta: [`Generated for Role: ${user.role}`],
        columns: ["Field", "Details"],
        rows,
        colWeights: [1.5, 3.5],
      });
    } else if (detail.type === "TEACHER") {
      rows.push(["Name", p.name], ["Employee ID", p.employeeId], ["Department / Designation", `${p.department} · ${p.designation}`], ["Qualification", p.qualification], ["Status", p.status], ["Joining Date & Time", formatDateTime(p.joiningDate)], ["Homeroom Class", (p.homeroomClasses || []).map((c: any) => c.name).join(", ") || "None"], ["Subjects", (p.classSubjects || []).map((s: any) => `${s.classroomName}: ${s.subjectName}`).join("; ") || "None"]);
      if (detail.permissions.canSeeLeaves && p.leaveBalances) {
        rows.push(["Leave Balances", `CL ${p.leaveBalances.clBalance} | SL ${p.leaveBalances.slBalance} | EL ${p.leaveBalances.elBalance}`]);
      }
      if (detail.permissions.canSeeSalary && p.compensation) {
        rows.push(["Gross Monthly Pay", inrPdf(p.compensation.grossMonthly)], ["Bank / IFSC", `${p.compensation.bankAccount || "—"} (${p.compensation.ifscCode || "—"})`]);
      }
      void downloadPdfTable({
        filename: `Faculty_360_${p.employeeId}.pdf`,
        schoolName: directory.schoolConfig?.schoolName || "Dilip Central Academy",
        title: `FACULTY 360° PROFILE — ${p.name} (${p.employeeId})`,
        meta: [`Generated for Role: ${user.role}`],
        columns: ["Field", "Details"],
        rows,
        colWeights: [1.5, 3.5],
      });
    } else {
      rows.push(["Principal Name", p.name], ["School Head Record", p.officialHeadName || p.name], ["School", p.school?.schoolName || "—"], ["Board / UDISE", `${p.school?.board || "—"} · UDISE ${p.school?.udiseCode || "—"}`], ["Email / Phone", `${p.email || "—"} · ${p.phone || "—"}`]);
      if (detail.permissions.canSeeGovernance && p.governanceStats) {
        rows.push(["Active Students / Staff", `${p.governanceStats.activeStudents} students · ${p.governanceStats.activeTeachers} teachers`], ["Certificates Issued", String(p.governanceStats.certificatesSigned)], ["Leaves Reviewed", String(p.governanceStats.leavesReviewed)]);
      }
      void downloadPdfTable({
        filename: `Principal_360_${p.name.replace(/\s+/g, "_")}.pdf`,
        schoolName: directory.schoolConfig?.schoolName || "Dilip Central Academy",
        title: `PRINCIPAL 360° PROFILE — ${p.name}`,
        meta: [`Generated for Role: ${user.role}`],
        columns: ["Field", "Details"],
        rows,
        colWeights: [1.5, 3.5],
      });
    }
  }

  return (
    <AppShell
      user={user}
      title="360° People Profiles"
      subtitle="Unified Student, Teacher & Principal records with strict Role-Based Access Control"
      actions={
        detail?.profile ? (
          <button
            type="button"
            onClick={exportSelectedProfilePdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Profile PDF
          </button>
        ) : undefined
      }
    >
      {/* ROLE-BASED ACCESS POLICY BANNER */}
      <div className={`mb-4 flex flex-wrap items-start justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${scopeInfo.tone}`}>
        <div className="flex items-start gap-2.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-bold">{scopeInfo.label}</div>
            <p className="mt-0.5 opacity-90">{scopeInfo.scope}</p>
          </div>
        </div>
        <Badge variant="slate">Role: {user.role}</Badge>
      </div>

      {/* ROLE CATEGORY TABS & FILTERS */}
      <div className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
            {(
              [
                ["STUDENT", `Students (${directory.counts.students})`, GraduationCap],
                ["TEACHER", `Teachers (${directory.counts.teachers})`, Users],
                ["PRINCIPAL", `Principals (${directory.counts.principals})`, UserCheck],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setTab(k);
                  setPage(1);
                  setSearch("");
                  setStatusFilter("ALL");
                  setMobilePane("list");
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  tab === k
                    ? "bg-[#6d1832] text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {tab === "STUDENT" && directory.classrooms.length > 0 && (
              <select
                aria-label="Filter Class"
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-auto"
              >
                <option value="ALL">All Classes</option>
                {directory.classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            {tab === "TEACHER" && directory.departments.length > 0 && (
              <select
                aria-label="Filter Department"
                value={deptFilter}
                onChange={(e) => {
                  setDeptFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-auto"
              >
                <option value="ALL">All Departments</option>
                {directory.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
            {tab !== "PRINCIPAL" && (
              <select
                aria-label="Filter Status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-auto"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                {tab === "STUDENT" ? (
                  <>
                    <option value="GRADUATED">GRADUATED</option>
                    <option value="TC_ISSUED">TC_ISSUED</option>
                    <option value="WITHDRAWN">WITHDRAWN</option>
                  </>
                ) : (
                  <>
                    <option value="ON_LEAVE">ON_LEAVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </>
                )}
              </select>
            )}
          </div>
        </div>

        <ListSearch
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder={
            tab === "STUDENT"
              ? "Search student by name, admission no, roll no, class, father name or phone..."
              : tab === "TEACHER"
              ? "Search teacher by name, employee ID, department, designation or qualification..."
              : "Search principal by name or email..."
          }
          count={filteredList.length}
          total={listForTab.length}
        />
      </div>

      {/* MASTER-DETAIL 360° WORKSPACE */}
      <div className="grid gap-4 lg:gap-5 lg:grid-cols-[340px_1fr]">
        {/* DIRECTORY LIST */}
        <div
          className={`${
            mobilePane === "list" ? "block" : "hidden lg:block"
          } min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-xs`}
        >
          <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold text-slate-600">
            <span>
              {tab === "STUDENT" ? "Student Directory" : tab === "TEACHER" ? "Faculty Directory" : "School Principals"} ({filteredList.length})
            </span>
            <span className="text-[10px] font-medium text-indigo-600 lg:hidden">Tap to open 360°</span>
          </div>

          {dirLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">Loading directory…</div>
          ) : pagedList.rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              No {tab.toLowerCase()} records match your filter.
            </div>
          ) : (
            <div className="space-y-1.5">
              {pagedList.rows.map((item: any) => {
                const isSelected = selectedKey?.type === tab && selectedKey?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-profile-row={item.id}
                    onClick={() => void loadProfileDetail(tab, item.id, true)}
                    className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                      isSelected
                        ? "border-indigo-500 bg-indigo-50/70 shadow-xs"
                        : "border-slate-100 bg-slate-50/50 hover:border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900">
                        {item.name}
                        {item.isSelf && <span className="ml-1.5 text-[10px] font-semibold text-indigo-700">(You)</span>}
                      </div>
                      {tab === "STUDENT" ? (
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">
                          {item.admissionNo} · {item.className}
                        </div>
                      ) : tab === "TEACHER" ? (
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">
                          {item.employeeId} · {item.department}
                        </div>
                      ) : (
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">{item.email}</div>
                      )}
                    </div>
                    <Badge
                      variant={
                        tab === "PRINCIPAL"
                          ? item.isActive
                            ? "emerald"
                            : "rose"
                          : statusVariant(tab === "STUDENT" ? item.enrollmentStatus : item.status)
                      }
                    >
                      {tab === "PRINCIPAL" ? (item.isActive ? "ACTIVE" : "DISABLED") : tab === "STUDENT" ? item.enrollmentStatus : item.status}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-2">
            <Pagination page={page} total={filteredList.length} pageSize={12} onChange={setPage} label="records" />
          </div>
        </div>

        {/* 360° PROFILE DETAIL PANEL */}
        <div className={`min-w-0 ${mobilePane === "detail" ? "block" : "hidden lg:block"}`}>
          <div className="mb-3 flex items-center justify-between gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {tab === "STUDENT" ? "Students" : tab === "TEACHER" ? "Teachers" : "Principals"} List
            </button>
            {detail?.profile && (
              <button
                type="button"
                onClick={exportSelectedProfilePdf}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs"
              >
                <Download className="h-3.5 w-3.5" /> PDF
              </button>
            )}
          </div>
          {detailLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              Loading 360° profile…
            </div>
          ) : detailError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
              {detailError}
            </div>
          ) : !detail?.profile ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-xs text-slate-500">
              Select a student, teacher, or principal from the directory to view their complete profile.
            </div>
          ) : detail.type === "STUDENT" ? (
            <Student360View
              profile={detail.profile}
              permissions={detail.permissions}
              role={user.role}
              subSection={subSection}
              setSubSection={setSubSection}
              onRefresh={() => void loadProfileDetail("STUDENT", detail.profile.id)}
            />
          ) : detail.type === "TEACHER" ? (
            <Teacher360View
              profile={detail.profile}
              permissions={detail.permissions}
              role={user.role}
              subSection={subSection}
              setSubSection={setSubSection}
              onRefresh={() => void loadProfileDetail("TEACHER", detail.profile.id)}
            />
          ) : (
            <Principal360View
              profile={detail.profile}
              permissions={detail.permissions}
              role={user.role}
              subSection={subSection}
              setSubSection={setSubSection}
              onRefresh={() => void loadProfileDetail("PRINCIPAL", detail.profile.id)}
            />
          )}
        </div>
      </div>
    </AppShell>
  );
}

function KV({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 break-words text-xs font-semibold text-slate-900">{value || "—"}</div>
    </div>
  );
}

function ProfileDocumentsSection({
  scope,
  targetId,
  documents,
  canUpload,
  role,
  onUploaded,
}: {
  scope: DocumentScope;
  targetId: string;
  documents: any[];
  canUpload: boolean;
  role: UserRole;
  onUploaded: () => void;
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const summary = computeChecklistSummary(scope, documents);
  const vaultUrl =
    scope === "STUDENT"
      ? `/documents?scope=STUDENT&studentId=${targetId}`
      : scope === "TEACHER"
      ? `/documents?scope=TEACHER&teacherId=${targetId}`
      : `/documents?scope=PRINCIPAL&principalUserId=${targetId}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <FolderCheck className="h-4 w-4 text-indigo-600" />
            Uploaded Documents ({documents.length})
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Predefined coverage: {summary.uploadedSlots}/{summary.totalPredefined} optional Indian/Jharkhand/CBSE templates · {summary.customCount} custom extra
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={vaultUrl}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Checklist &amp; Vault <ExternalLink className="h-3 w-3" />
          </Link>
          {canUpload && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22]"
            >
              <Upload className="h-3.5 w-3.5" /> Upload / Extra Doc
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2 text-xs">
        {documents.map((d: any) => (
          <div
            key={d.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-900">{d.title}</span>
                <Badge variant={statusVariant(d.verificationStatus)}>{d.verificationStatus}</Badge>
                {d.templateCode === CUSTOM_DOCUMENT_CODE && <Badge variant="sky">Extra</Badge>}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {d.fileName} ({Math.max(1, Math.round(d.fileSize / 1024))} KB)
                {d.documentNo ? ` · Ref: ${d.documentNo}` : ""}
                {` · Uploaded ${formatDateTime(d.createdAt)} by ${d.uploadedByName}`}
                {d.verifiedAt && d.verifiedByName ? ` · Verified ${formatDateTime(d.verifiedAt)} by ${d.verifiedByName}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <a
                href={`/api/documents/${d.id}/file`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                Open
              </a>
              <a
                href={`/api/documents/${d.id}/file?download=1`}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                Download
              </a>
            </div>
          </div>
        ))}
        {documents.length === 0 && (
          <p className="py-4 text-center text-slate-400">
            No documents uploaded yet. Use &quot;Upload / Extra Doc&quot; or open the full Indian/Jharkhand/CBSE checklist above.
          </p>
        )}
      </div>

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={onUploaded}
        userRole={role}
        defaultScope={scope}
        defaultStudentId={scope === "STUDENT" ? targetId : undefined}
        defaultTeacherId={scope === "TEACHER" ? targetId : undefined}
        defaultPrincipalUserId={scope === "PRINCIPAL" ? targetId : undefined}
        lockedScopeAndTarget
      />
    </div>
  );
}

function Student360View({
  profile: p,
  permissions,
  role,
  subSection,
  setSubSection,
  onRefresh,
}: {
  profile: any;
  permissions: Record<string, boolean>;
  role: UserRole;
  subSection: string;
  setSubSection: (v: string) => void;
  onRefresh: () => void;
}) {
  const sections: Array<[string, string]> = [
    ["overview", "Personal & Guardians"],
    ...(role !== "LIBRARIAN" ? ([["academics", `Attendance (${p.attSummary?.ratePct ?? "—"}%) & Exams`]] as Array<[string, string]>) : []),
    ["campus", `Certificates (${(p.certificates || []).length}) · Library (${(p.libraryIssues || []).length}) · Gate`],
    ...(permissions.canSeeDocuments ? ([["documents", `Documents (${(p.documents || []).length})`]] as Array<[string, string]>) : []),
    ...(permissions.canSeeMoney && p.feeSummary ? ([["fees", `Fees & Receipts (Due ${formatCurrency(p.feeSummary.totalOutstanding)})`]] as Array<[string, string]>) : []),
    ...(permissions.canSeeAudit ? ([["audit", `Audit Trail (${(p.auditLogs || []).length})`]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
            {p.photoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.photoDataUrl} alt={p.name} className="h-12 w-12 shrink-0 rounded-full border border-slate-200 object-cover sm:h-14 sm:w-14" />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-base font-bold text-indigo-700 sm:h-14 sm:w-14 sm:text-lg">
                {String(p.name || "S").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="break-words text-base font-bold text-slate-900 sm:text-lg">{p.name}</h2>
                <Badge variant={statusVariant(p.enrollmentStatus)}>{p.enrollmentStatus}</Badge>
                <Badge variant="indigo">{p.studentType.replace(/_/g, " ")}</Badge>
                {p.rteQuota && <Badge variant="emerald">RTE Quota</Badge>}
              </div>
              <div className="mt-0.5 break-words text-xs text-slate-500">
                Adm No: <strong className="font-mono text-slate-800">{p.admissionNo}</strong>
                {p.rollNumber ? ` · Roll ${p.rollNumber}` : ""}
                {p.classroom ? ` · ${p.classroom.name}` : ""}
                {p.classroom?.classTeacherName ? ` (Class Teacher: ${p.classroom.classTeacherName})` : ""}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(role === "ADMIN" || role === "ACCOUNTANT") && (
              <Link href="/fees" className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22]">
                <CreditCard className="h-3.5 w-3.5" /> Collect Fees <ExternalLink className="h-3 w-3" />
              </Link>
            )}
            {(role === "ADMIN" || role === "PRINCIPAL") && (
              <Link href="/certificates" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <FileBadge2 className="h-3.5 w-3.5" /> Issue Certificate
              </Link>
            )}
          </div>
        </div>

        <div className="no-scrollbar -mx-1 mt-4 flex gap-1.5 overflow-x-auto border-t border-slate-100 px-1 pt-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
          {sections.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubSection(k)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                subSection === k ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subSection === "overview" && (
        <div className="space-y-4">
          {permissions.canSeeAcademics && <StudentJourney key={p.id} student={p} owner={role==="ADMIN"} reload={onRefresh}/>}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Bio, Identity &amp; Statutory Details</h3>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <KV label="Date of Birth" value={p.dateOfBirth ? formatDate(p.dateOfBirth) : "—"} />
              <KV label="Gender & Blood Group" value={`${p.gender || "—"} · ${p.bloodGroup || "—"}`} />
              <KV label="Nationality & House" value={`${p.nationality || "Indian"} · ${p.houseName || "—"}`} />
              <KV label="Student Email" value={p.email} />
              <KV label="Admission Date" value={p.admissionDate ? formatDate(p.admissionDate) : "—"} />
              <KV label="Previous School" value={p.previousSchool} />
              {permissions.canSeeSensitiveIds && (
                <>
                  <KV label="UDISE+ PEN" value={p.udisePen} />
                  <KV label="APAAR ID" value={p.apaarId} />
                  <KV label="Aadhaar (Masked)" value={p.aadhaarMasked} />
                  <KV label="Category / Religion" value={`${p.category || "—"} / ${p.religion || "—"}`} />
                  <KV label="e-Kalyan ID / Board Reg" value={`${p.ekalyanId || "—"} / ${p.boardRegNo || "—"}`} />
                  <KV label="Verified Documents" value={p.documentsChecked} />
                </>
              )}
              <KV label="Address" value={p.address} />
              {role !== "LIBRARIAN" && <KV label="Medical Notes" value={p.medicalNotes} />}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Parents, Guardians &amp; Transport</h3>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <KV label="Father Name & Occupation" value={`${p.fatherName || "—"}${p.fatherOccupation ? ` (${p.fatherOccupation})` : ""}`} />
              {role !== "LIBRARIAN" && <KV label="Father Phone" value={p.fatherPhone} />}
              <KV label="Mother Name" value={p.motherName} />
              {role !== "LIBRARIAN" && <KV label="Mother Phone" value={p.motherPhone} />}
              <KV label="Primary Guardian" value={`${p.guardianName || "—"}${p.guardianPhone ? ` · ${p.guardianPhone}` : ""}`} />
              {role !== "LIBRARIAN" && <KV label="Emergency Contact" value={p.emergencyContact} />}
              <KV label="Family Group ID" value={p.familyGroupId} />
              <KV
                label="Bus / Transport Route"
                value={
                  p.transport ? (
                    <span className="inline-flex items-center gap-1">
                      <Bus className="h-3.5 w-3.5 text-amber-600" />
                      {p.transport.routeCode} ({p.transport.routeName})
                      {p.transport.monthlyFee != null ? ` · ${formatCurrency(p.transport.monthlyFee)}/mo` : ""}
                    </span>
                  ) : (
                    "Self / No School Bus"
                  )
                }
              />
              {p.transport && (
                <KV label="Vehicle & Driver" value={`${p.transport.vehicleNumber} · ${p.transport.driverName} (${p.transport.driverPhone})`} />
              )}
            </div>
          </div>
        </div>
      )}

      {subSection === "academics" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <CalendarCheck className="h-4 w-4 text-emerald-600" /> Attendance Summary (Last 30 entries)
              </h3>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant="emerald">Present: {p.attSummary?.present || 0}</Badge>
                <Badge variant="rose">Absent: {p.attSummary?.absent || 0}</Badge>
                <Badge variant="amber">Late: {p.attSummary?.late || 0}</Badge>
                <Badge variant="indigo">Rate: {p.attSummary?.ratePct != null ? `${p.attSummary.ratePct}%` : "N/A"}</Badge>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(p.attendances || []).map((a: any) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{formatDate(a.date)}</div>
                        {a.createdAt ? <div className="text-[10px] text-slate-400">Marked {formatDateTime(a.createdAt)}</div> : null}
                      </td>
                      <td className="px-3 py-2">{a.classroomName}</td>
                      <td className="px-3 py-2"><Badge variant={statusVariant(a.status)}>{a.status}</Badge></td>
                      <td className="px-3 py-2 text-slate-500">{a.remarks || "—"}</td>
                    </tr>
                  ))}
                  {(p.attendances || []).length === 0 && (
                    <tr><td colSpan={4} className="py-6 text-center text-slate-400">No attendance marked yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {permissions.canSeeAcademics && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Award className="h-4 w-4 text-indigo-600" /> Exam Marks &amp; Grades
                </h3>
                {p.avgScorePct != null && <Badge variant="indigo">Avg: {p.avgScorePct}%</Badge>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Exam / Term</th>
                      <th className="px-3 py-2">Subject</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Marks</th>
                      <th className="px-3 py-2">Grade / Div</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(p.grades || []).map((g: any) => (
                      <tr key={g.id}>
                        <td className="px-3 py-2 font-medium">{g.examTitle} <span className="text-slate-400">({g.term})</span></td>
                        <td className="px-3 py-2">{g.subjectName}</td>
                        <td className="px-3 py-2">
                          <div>{formatDate(g.examDate)}</div>
                          {g.updatedAt ? <div className="text-[10px] text-slate-400">Saved {formatDateTime(g.updatedAt)}</div> : null}
                        </td>
                        <td className="px-3 py-2 font-semibold">{g.isAbsent ? "ABSENT" : `${g.marksObtained}${g.graceMarks ? `+${g.graceMarks}` : ""} / ${g.maxMarks}`}</td>
                        <td className="px-3 py-2"><Badge variant="indigo">{g.letterGrade}</Badge> {g.division ? `· ${g.division}` : ""}</td>
                      </tr>
                    ))}
                    {(p.grades || []).length === 0 && (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-400">No exam grades recorded yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {subSection === "campus" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Library Loans ({(p.libraryIssues || []).length})</h3>
            <div className="space-y-2 text-xs">
              {(p.libraryIssues || []).map((li: any) => (
                <div key={li.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div>
                    <div className="font-semibold text-slate-900">{li.title}</div>
                    <div className="text-[11px] text-slate-500">{li.accessionNo} · Due {formatDate(li.dueDate)}</div>
                  </div>
                  <div className="text-right">
                    <Badge variant={statusVariant(li.status)}>{li.status}</Badge>
                    {li.fineAmount != null && li.fineAmount > 0 && <div className="mt-0.5 text-[10px] font-semibold text-rose-700">Fine {formatCurrency(li.fineAmount)}</div>}
                  </div>
                </div>
              ))}
              {(p.libraryIssues || []).length === 0 && <p className="text-xs text-slate-400">No library books issued.</p>}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Certificates ({(p.certificates || []).length}) &amp; Gate Passes ({(p.gatePasses || []).length})</h3>
            <div className="space-y-2 text-xs">
              {(p.certificates || []).map((c: any) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div>
                    <div className="font-mono font-semibold text-indigo-700">{c.certificateNo} · {c.type}</div>
                    <div className="text-[11px] text-slate-500">{formatDateTime(c.issuedAt)} · By {c.issuedByName}</div>
                  </div>
                  <Badge variant={c.status === "REVOKED" ? "rose" : "emerald"}>{c.status}</Badge>
                </div>
              ))}
              {(p.gatePasses || []).map((gp: any) => (
                <div key={gp.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div>
                    <div className="font-semibold text-slate-800">{gp.passNo} · {gp.visitorName}</div>
                    <div className="text-[11px] text-slate-500">{gp.purpose} · {formatDateTime(gp.createdAt)}{gp.inTime ? ` · In ${gp.inTime}` : ""}{gp.outTime ? ` · Out ${gp.outTime}` : ""}</div>
                  </div>
                  <Badge variant={gp.outTime ? "slate" : "amber"}>{gp.outTime ? "Checked Out" : "Inside"}</Badge>
                </div>
              ))}
              {(p.certificates || []).length === 0 && (p.gatePasses || []).length === 0 && (
                <p className="text-xs text-slate-400">No certificates or gate passes recorded.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {subSection === "fees" && permissions.canSeeMoney && p.feeSummary && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KV label="Total Net Billed" value={formatCurrency(p.feeSummary.totalBilled)} />
            <KV label="Paid in System" value={formatCurrency(p.feeSummary.systemPaid)} />
            <KV label="Outstanding Balance" value={<span className="text-amber-700">{formatCurrency(p.feeSummary.totalOutstanding)}</span>} />
            <KV label="Advance Wallet / Caution" value={`${formatCurrency(p.feeSummary.advanceCredit)} / ${formatCurrency(p.feeSummary.cautionHeld)}`} />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Recent Payment Receipts ({(p.feeSummary.payments || []).length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Date &amp; Time</th>
                    <th className="px-3 py-2">Receipt</th>
                    <th className="px-3 py-2">Invoice</th>
                    <th className="px-3 py-2">Mode / Ref</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(p.feeSummary.payments || []).map((pay: any) => (
                    <tr key={pay.id}>
                      <td className="px-3 py-2">{formatDateTime(pay.paidAt)}</td>
                      <td className="px-3 py-2 font-mono font-semibold">{pay.receiptNo}</td>
                      <td className="px-3 py-2">{pay.invoiceTitle}</td>
                      <td className="px-3 py-2">{pay.method}{pay.reference ? ` (${pay.reference})` : ""}</td>
                      <td className="px-3 py-2 text-right font-bold">{formatCurrency(pay.amount + (pay.advanceCredited || 0))}</td>
                      <td className="px-3 py-2"><Badge variant={pay.status === "REVERSED" ? "rose" : "emerald"}>{pay.status}</Badge></td>
                    </tr>
                  ))}
                  {(p.feeSummary.payments || []).length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-400">No payments recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subSection === "documents" && permissions.canSeeDocuments && (
        <ProfileDocumentsSection
          scope="STUDENT"
          targetId={p.id}
          documents={p.documents || []}
          canUpload={Boolean(permissions.canUploadDocuments)}
          role={role}
          onUploaded={onRefresh}
        />
      )}

      {subSection === "audit" && permissions.canSeeAudit && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Recent Profile Audit Events</h3>
          <div className="space-y-2 text-xs">
            {(p.auditLogs || []).map((l: any) => (
              <div key={l.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <div className="flex flex-wrap justify-between gap-1 font-semibold text-slate-800">
                  <span>{l.action}</span>
                  <span className="text-[11px] font-normal text-slate-500">{formatDateTime(l.createdAt)}</span>
                </div>
                <div className="mt-0.5 text-slate-600">{l.details}</div>
              </div>
            ))}
            {(p.auditLogs || []).length === 0 && <p className="text-xs text-slate-400">No recent audit events.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function Teacher360View({
  profile: t,
  permissions,
  role,
  subSection,
  setSubSection,
  onRefresh,
}: {
  profile: any;
  permissions: Record<string, boolean>;
  role: UserRole;
  subSection: string;
  setSubSection: (v: string) => void;
  onRefresh: () => void;
}) {
  const sections: Array<[string, string]> = [
    ["overview", "Faculty Bio & Classes"],
    ["timetable", `Timetable (${(t.timetableSlots || []).length}) & Homework`],
    ...(permissions.canSeeDocuments ? ([["documents", `Documents (${(t.documents || []).length})`]] as Array<[string, string]>) : []),
    ...(permissions.canSeeLeaves ? ([["leaves", `Leaves (${(t.leaves || []).length})`]] as Array<[string, string]>) : []),
    ...(permissions.canSeeSalary && t.compensation ? ([["payroll", "Salary & Payslips"]] as Array<[string, string]>) : []),
    ...(permissions.canSeeAudit ? ([["audit", `Audit Trail (${(t.auditLogs || []).length})`]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-100 text-base font-bold text-amber-800 sm:h-14 sm:w-14 sm:text-lg">
              {String(t.name || "T").slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="break-words text-base font-bold text-slate-900 sm:text-lg">{t.name}</h2>
                <Badge variant={statusVariant(t.status)}>{t.status}</Badge>
                <Badge variant="indigo">{t.department}</Badge>
              </div>
              <div className="mt-0.5 break-words text-xs text-slate-500">
                Emp ID: <strong className="font-mono text-slate-800">{t.employeeId}</strong> · {t.designation} · {t.qualification}
              </div>
              {permissions.canSeeContact && (
                <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-500">
                  {t.email && <span className="inline-flex items-center gap-1 break-all"><Mail className="h-3 w-3 shrink-0" /> {t.email}</span>}
                  {t.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3 shrink-0" /> {t.phone}</span>}
                </div>
              )}
            </div>
          </div>

          {["ADMIN", "PRINCIPAL", "ACCOUNTANT"].includes(role) && (
            <Link href="/hr" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Briefcase className="h-3.5 w-3.5" /> Open Staff HR <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>

        <div className="no-scrollbar -mx-1 mt-4 flex gap-1.5 overflow-x-auto border-t border-slate-100 px-1 pt-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
          {sections.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubSection(k)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                subSection === k ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subSection === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <KV label="Employee ID" value={t.employeeId} />
            <KV label="Department & Role" value={`${t.department} · ${t.designation}`} />
            <KV label="Qualification" value={t.qualification} />
            <KV label="Joining Date & Time" value={formatDateTime(t.joiningDate)} />
            <KV label="Account Status" value={t.isActive ? "Active Login" : "Disabled"} />
            {t.lastLoginAt && <KV label="Last Sign-In" value={formatDateTime(t.lastLoginAt)} />}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Homeroom Classes ({(t.homeroomClasses || []).length})</h3>
              <div className="space-y-2 text-xs">
                {(t.homeroomClasses || []).map((c: any) => (
                  <div key={c.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <span className="font-semibold text-slate-900">{c.name} {c.roomNumber ? `(Room ${c.roomNumber})` : ""}</span>
                    <Badge variant="indigo">{c.studentCount} students</Badge>
                  </div>
                ))}
                {(t.homeroomClasses || []).length === 0 && <p className="text-slate-400">Not assigned as homeroom class teacher.</p>}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Subject Allocations ({(t.classSubjects || []).length})</h3>
              <div className="space-y-2 text-xs">
                {(t.classSubjects || []).map((cs: any) => (
                  <div key={cs.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <span className="font-semibold text-slate-900">{cs.subjectName} ({cs.subjectCode})</span>
                    <Badge variant="slate">{cs.classroomName}</Badge>
                  </div>
                ))}
                {(t.classSubjects || []).length === 0 && <p className="text-slate-400">No subject allocations yet.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {subSection === "timetable" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <BookOpen className="h-4 w-4 text-indigo-600" /> Weekly Timetable
            </h3>
            <div className="space-y-2 text-xs">
              {(t.timetableSlots || []).map((s: any) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div>
                    <div className="font-semibold text-slate-900">{s.dayOfWeek} · {s.startTime}–{s.endTime}</div>
                    <div className="text-[11px] text-slate-500">{s.subjectName}</div>
                  </div>
                  <Badge variant="indigo">{s.classroomName}</Badge>
                </div>
              ))}
              {(t.timetableSlots || []).length === 0 && <p className="text-slate-400">No timetable periods scheduled.</p>}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Recent Homework Posted</h3>
            <div className="space-y-2 text-xs">
              {(t.homeworks || []).map((h: any) => (
                <div key={h.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{h.title}</span>
                    <Badge variant="amber">Due {formatDate(h.dueDate)}</Badge>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {h.classroomName} · {h.subjectName}
                    {h.createdAt ? ` · Posted ${formatDateTime(h.createdAt)}` : ""}
                  </div>
                </div>
              ))}
              {(t.homeworks || []).length === 0 && <p className="text-slate-400">No homework posted yet.</p>}
            </div>
          </div>
        </div>
      )}

      {subSection === "leaves" && permissions.canSeeLeaves && (
        <div className="space-y-4">
          {t.leaveBalances && (
            <div className="grid gap-3 sm:grid-cols-3">
              <KV label="Casual Leave (CL)" value={`${t.leaveBalances.clBalance} days`} />
              <KV label="Sick Leave (SL)" value={`${t.leaveBalances.slBalance} days`} />
              <KV label="Earned Leave (EL)" value={`${t.leaveBalances.elBalance} days`} />
            </div>
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Leave History</h3>
            <div className="space-y-2 text-xs">
              {(t.leaves || []).map((l: any) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {l.leaveType} · {formatDate(l.startDate)} – {formatDate(l.endDate)}
                      {l.createdAt ? <span className="ml-1.5 text-[10px] font-normal text-slate-400">(Applied {formatDateTime(l.createdAt)})</span> : null}
                    </div>
                    <div className="text-[11px] text-slate-500">{l.reason}{l.substituteName ? ` · Sub: ${l.substituteName}` : ""}</div>
                  </div>
                  <Badge variant={statusVariant(l.status)}>{l.status}</Badge>
                </div>
              ))}
              {(t.leaves || []).length === 0 && <p className="text-slate-400">No leave requests recorded.</p>}
            </div>
          </div>
        </div>
      )}

      {subSection === "payroll" && permissions.canSeeSalary && t.compensation && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KV label="Gross Monthly Pay" value={formatCurrency(t.compensation.grossMonthly)} />
            <KV label="Base / DA / HRA" value={`${formatCurrency(t.compensation.baseSalary)} / ${formatCurrency(t.compensation.daAllowance)} / ${formatCurrency(t.compensation.hraAllowance)}`} />
            <KV label="Bank A/c & IFSC" value={`${t.compensation.bankAccount || "—"} (${t.compensation.ifscCode || "—"})`} />
            <KV label="PAN Number" value={t.compensation.panNumber} />
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Payslip History</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Month</th>
                    <th className="px-3 py-2">Gross + Allow</th>
                    <th className="px-3 py-2">Deductions</th>
                    <th className="px-3 py-2 text-right">Net Pay</th>
                    <th className="px-3 py-2">Status &amp; Paid At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(t.compensation.payrolls || []).map((pr: any) => (
                    <tr key={pr.id}>
                      <td className="px-3 py-2 font-mono font-semibold">{pr.month}</td>
                      <td className="px-3 py-2">{formatCurrency(pr.baseSalary + pr.allowances)}</td>
                      <td className="px-3 py-2 text-rose-700">−{formatCurrency(pr.deductions)}</td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700">{formatCurrency(pr.netPay)}</td>
                      <td className="px-3 py-2">
                        <Badge variant={statusVariant(pr.status)}>{pr.status}</Badge>{" "}
                        {pr.paidAt ? <span className="text-[11px] text-slate-500">{formatDateTime(pr.paidAt)}</span> : null}
                      </td>
                    </tr>
                  ))}
                  {(t.compensation.payrolls || []).length === 0 && (
                    <tr><td colSpan={5} className="py-6 text-center text-slate-400">No payroll slips generated yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subSection === "documents" && permissions.canSeeDocuments && (
        <ProfileDocumentsSection
          scope="TEACHER"
          targetId={t.id}
          documents={t.documents || []}
          canUpload={Boolean(permissions.canUploadDocuments)}
          role={role}
          onUploaded={onRefresh}
        />
      )}

      {subSection === "audit" && permissions.canSeeAudit && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Recent Actions by {t.name}</h3>
          <div className="space-y-2 text-xs">
            {(t.auditLogs || []).map((l: any) => (
              <div key={l.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <div className="flex flex-wrap justify-between gap-1 font-semibold text-slate-800">
                  <span>{l.action} ({l.entity})</span>
                  <span className="text-[11px] font-normal text-slate-500">{formatDateTime(l.createdAt)}</span>
                </div>
                <div className="mt-0.5 text-slate-600">{l.details}</div>
              </div>
            ))}
            {(t.auditLogs || []).length === 0 && <p className="text-slate-400">No recent audit logs.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function Principal360View({
  profile: pr,
  permissions,
  role,
  subSection,
  setSubSection,
  onRefresh,
}: {
  profile: any;
  permissions: Record<string, boolean>;
  role: UserRole;
  subSection: string;
  setSubSection: (v: string) => void;
  onRefresh: () => void;
}) {
  const sections: Array<[string, string]> = [
    ["overview", "Leadership & School"],
    ["governance", `Circulars (${(pr.announcements || []).length})${permissions.canSeeGovernance ? ` & Certificates (${(pr.certificatesIssued || []).length})` : ""}`],
    ...(permissions.canSeeDocuments ? ([["documents", `Documents (${(pr.documents || []).length})`]] as Array<[string, string]>) : []),
    ...(permissions.canSeeAudit ? ([["audit", `Activity Trail (${(pr.auditLogs || []).length})`]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-100 text-base font-bold text-[#6d1832] sm:h-14 sm:w-14 sm:text-lg">
              {String(pr.name || "P").slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="break-words text-base font-bold text-slate-900 sm:text-lg">{pr.name}</h2>
                <Badge variant={pr.isActive ? "emerald" : "rose"}>{pr.isActive ? "ACTIVE PRINCIPAL" : "DISABLED"}</Badge>
                {permissions.canSeeSignatureStatus && (
                  <Badge variant={pr.signatureConfigured ? "indigo" : "amber"}>
                    {pr.signatureConfigured ? "Digital Signature Active" : "Signature Not Set"}
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 break-words text-xs text-slate-500">
                {pr.school?.schoolName || "School Leadership"} · Session {pr.school?.academicSession || "2026-27"}
              </div>
              <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-500">
                {pr.email && <span className="inline-flex items-center gap-1 break-all"><Mail className="h-3 w-3 shrink-0" /> {pr.email}</span>}
                {pr.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3 shrink-0" /> {pr.phone}</span>}
              </div>
            </div>
          </div>

          {["ADMIN", "PRINCIPAL"].includes(role) && (
            <Link href="/settings" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <ShieldCheck className="h-3.5 w-3.5" /> School &amp; Signature Settings
            </Link>
          )}
        </div>

        <div className="no-scrollbar -mx-1 mt-4 flex gap-1.5 overflow-x-auto border-t border-slate-100 px-1 pt-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
          {sections.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubSection(k)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                subSection === k ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subSection === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <KV label="Principal Name" value={pr.name} />
            <KV label="Official Head Name (Certs)" value={pr.officialHeadName} />
            <KV label="School & Board" value={`${pr.school?.schoolName || "—"} (${pr.school?.board || "—"})`} />
            <KV label="UDISE & Affiliation" value={`${pr.school?.udiseCode || "—"}${pr.school?.affiliationNo ? ` · Aff: ${pr.school.affiliationNo}` : ""}`} />
            <KV label="Account Created" value={formatDateTime(pr.createdAt)} />
            {pr.lastLoginAt && <KV label="Last Sign-In" value={formatDateTime(pr.lastLoginAt)} />}
            <KV label="Campus Address" value={pr.school?.address} />
          </div>

          {permissions.canSeeGovernance && pr.governanceStats && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KV label="Active Students" value={pr.governanceStats.activeStudents} />
              <KV label="Active Faculty" value={`${pr.governanceStats.activeTeachers} across ${pr.governanceStats.classrooms} classes`} />
              <KV label="Leaves Reviewed" value={pr.governanceStats.leavesReviewed} />
              <KV label="Certificates Signed" value={pr.governanceStats.certificatesSigned} />
            </div>
          )}
        </div>
      )}

      {subSection === "governance" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Published Announcements</h3>
            <div className="space-y-2 text-xs">
              {(pr.announcements || []).map((a: any) => (
                <div key={a.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{a.title}</span>
                    <Badge variant={statusVariant(a.priority)}>{a.priority}</Badge>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">Audience: {a.audience} · {formatDateTime(a.publishedAt)}</div>
                </div>
              ))}
              {(pr.announcements || []).length === 0 && <p className="text-slate-400">No announcements published by this account.</p>}
            </div>
          </div>

          {permissions.canSeeGovernance && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Certificates Issued Under Authority</h3>
              <div className="space-y-2 text-xs">
                {(pr.certificatesIssued || []).map((c: any) => (
                  <div key={c.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <div>
                      <div className="font-mono font-semibold text-indigo-700">{c.certificateNo} · {c.type}</div>
                      <div className="text-[11px] text-slate-500">{c.studentName} ({c.admissionNo}) · {formatDateTime(c.issuedAt)}</div>
                    </div>
                    <Badge variant={c.status === "REVOKED" ? "rose" : "emerald"}>{c.status}</Badge>
                  </div>
                ))}
                {(pr.certificatesIssued || []).length === 0 && <p className="text-slate-400">No certificates issued yet.</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {subSection === "documents" && permissions.canSeeDocuments && (
        <ProfileDocumentsSection
          scope="PRINCIPAL"
          targetId={pr.id}
          documents={pr.documents || []}
          canUpload={Boolean(permissions.canUploadDocuments)}
          role={role}
          onUploaded={onRefresh}
        />
      )}

      {subSection === "audit" && permissions.canSeeAudit && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Recent Governance Actions</h3>
          <div className="space-y-2 text-xs">
            {(pr.auditLogs || []).map((l: any) => (
              <div key={l.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <div className="flex flex-wrap justify-between gap-1 font-semibold text-slate-800">
                  <span>{l.action} ({l.entity})</span>
                  <span className="text-[11px] font-normal text-slate-500">{formatDateTime(l.createdAt)}</span>
                </div>
                <div className="mt-0.5 text-slate-600">{l.details}</div>
              </div>
            ))}
            {(pr.auditLogs || []).length === 0 && <p className="text-slate-400">No recent governance activity recorded.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
