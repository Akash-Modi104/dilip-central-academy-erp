"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  UserCheck,
  IndianRupee,
  Calendar,
  Award,
  Megaphone,
  Briefcase,
  UserPlus,
  BookOpen,
  Library,
  ArrowUpRight,
  NotebookPen,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { KpiBreakdown, type KpiDataRow } from "./KpiBreakdown";
import { Pagination, paginateSlice } from "./Pagination";
import { displayFirstName, formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { canOpen, type ModuleKey } from "@/lib/access";
import type { SessionUser } from "@/lib/auth";

interface DashboardData {
  role: string;
  schoolConfig?: {
    schoolName: string;
    tagline: string;
    board?: string;
    udiseCode: string;
    academicSession: string;
  } | null;
  stats: Record<string, number>;
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    audience: string;
    priority: string;
    publishedAt: string;
    author: { name: string; role: string };
  }>;
  upcomingHolidays?: Array<{
    id: string;
    date: string;
    title: string;
    type: string;
  }>;
  upcomingExams?: Array<{
    id: string;
    title: string;
    examDate: string;
    classroom: { name: string };
    subject: { name: string };
  }>;
  classrooms?: Array<{
    id: string;
    name: string;
    roomNumber: string | null;
    capacity: number;
    _count: { students: number };
  }>;
  todaySlots?: Array<{
    id: string;
    startTime: string;
    endTime: string;
    room: string | null;
    subject: { name: string };
    classroom?: { name: string };
    teacher?: { user: { name: string } };
  }>;
  assignedClasses?: Array<{
    id: string;
    classroom: { id: string; name: string; _count: { students: number } };
    subject: { name: string; code: string };
  }>;
  recentGrades?: Array<{
    id: string;
    marksObtained: number;
    isAbsent: boolean;
    letterGrade: string;
    division?: string | null;
    exam: { title: string; maxMarks: number; subject: { name: string } };
  }>;
  homeworks?: Array<{
    id: string;
    title: string;
    dueDate: string;
    subject: { name: string };
  }>;
  feeReminders?: Array<{
    id: string;
    message: string;
    sentAt: string;
  }>;
  children?: Array<{
    id: string;
    name: string;
    admissionNo: string;
    classroom: string;
    transportRoute?: string | null;
    attendanceRate: number;
    avgScore: number;
    outstanding: number;
  }>;
}

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  accent,
  href,
  formula,
  dataRows,
  forceOpen,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  href?: string;
  formula?: string;
  dataRows?: KpiDataRow[];
  forceOpen?: boolean;
}) {
  const inner = (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-slate-500">
            <span className="truncate">{label}</span>
            {href && <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-indigo-600" />}
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
          {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
        </div>
        <div className={`shrink-0 rounded-lg p-2.5 ${accent}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {formula && (
        <KpiBreakdown formula={formula} rows={dataRows || []} forceOpen={forceOpen} />
      )}
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="group card-hover animate-fade-in-up block rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
      >
        {inner}
      </Link>
    );
  }
  return (
    <div className="card-hover animate-fade-in-up rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {inner}
    </div>
  );
}

export function DashboardClient({ user }: { user: SessionUser }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [classPage, setClassPage] = useState(1);
  const [showDataBehind, setShowDataBehind] = useState(false);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, []);

  const heroMeta: Record<string, { tag: string; headline: string; img: string; ctaHref: string; ctaLabel: string }> = {
    ADMIN: {
      tag: "Owner / Director Overview",
      headline: "Complete financial pulse, admissions, attendance & school governance.",
      img: "/images/finance-desk.jpg",
      ctaHref: "/guide",
      ctaLabel: "ERP User Guide",
    },
    PRINCIPAL: {
      tag: "Academic Leadership Desk",
      headline: "Student strength, daily attendance, examinations, leaves & certificates.",
      img: "/images/academic-hall.jpg",
      ctaHref: "/exams",
      ctaLabel: "Exams & Results",
    },
    ACCOUNTANT: {
      tag: "Fees, Accounts & Payroll Desk",
      headline: "Counter receipts, multi-month billing, day book & statutory payroll.",
      img: "/images/finance-desk.jpg",
      ctaHref: "/fees",
      ctaLabel: "Open Fee Counter",
    },
    TEACHER: {
      tag: "Faculty Teaching Workspace",
      headline: "Today's timetable periods, attendance roll call, homework & marksheets.",
      img: "/images/academic-hall.jpg",
      ctaHref: "/attendance",
      ctaLabel: "Mark Attendance",
    },
    LIBRARIAN: {
      tag: "Library Circulation Desk",
      headline: "Catalog titles, active issues, returns and overdue fine tracking.",
      img: "/images/academic-hall.jpg",
      ctaHref: "/library",
      ctaLabel: "Open Library",
    },
  };
  const primary = heroMeta[data?.role || user.role];
  const hero = primary && canOpen(user, primary.ctaHref.slice(1).split("?")[0] as ModuleKey) ? primary : {
    tag: "Campus Overview",
    headline: "Attendance, academic progress, notices and fee updates.",
    img: "/images/academic-hall.png",
    ctaHref: "/guide",
    ctaLabel: "Help & Guide",
  };

  return (
    <AppShell
      user={user}
      title={`Welcome, ${displayFirstName(user.name)}`}
      subtitle={
        data?.schoolConfig
          ? `${data.schoolConfig.schoolName} · UDISE: ${data.schoolConfig.udiseCode} · Session ${data.schoolConfig.academicSession}`
          : "School Management Overview"
      }
    >
      {loading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Clean Role-Specific Visual Header */}
          <div data-tour="dash-hero" className="animate-fade-in-up overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="grid items-center gap-4 p-5 sm:p-6 md:grid-cols-3">
              <div className="md:col-span-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
                  {hero.tag} · Session {data.schoolConfig?.academicSession || "2026-27"}
                </span>
                <h2 className="mt-2.5 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {data.schoolConfig?.schoolName || "Dilip Central Academy"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  {hero.headline}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={hero.ctaHref}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    {hero.ctaLabel} <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                  {hero.ctaHref !== "/guide" && (
                    <Link
                      href="/guide"
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      User Guide
                    </Link>
                  )}
                </div>
              </div>
              <div className="hidden h-36 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 md:block">
                <img
                  src={hero.img}
                  alt={hero.tag}
                  className="animate-float-slow h-full w-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* KPI Header Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {data.role === "ACCOUNTANT"
                ? "Daily Money KPIs (Today Only)"
                : data.role === "ADMIN"
                ? "Complete School & Financial KPIs"
                : "Key Performance Indicators"}
            </span>
            <button
              type="button"
              onClick={() => setShowDataBehind((v) => !v)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              {showDataBehind ? "Hide data behind all KPIs" : "Show data behind all KPIs"}
            </button>
          </div>

          {/* OWNER / ADMIN — 6 clean clickable KPI cards */}
          {data.role === "ADMIN" && (
            <div data-tour="dash-kpis" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                label="Active Students"
                value={data.stats.totalStudents}
                sub={`${data.stats.classroomCount} classes (${data.stats.seatUtilizationPct ?? 0}% capacity) · ${data.stats.pendingAdmissions} admissions open`}
                icon={Users}
                accent="bg-indigo-50 text-indigo-600"
                href="/students"
                forceOpen={showDataBehind}
                formula="Count(Students where status = ACTIVE); Seat % = Active Students / Sum(Class capacities)"
                dataRows={[
                  { label: "Active Students", value: data.stats.totalStudents },
                  { label: "Total Class Capacity", value: `${data.stats.seatCapacity ?? 0} seats (${data.stats.classroomCount} classes)` },
                  { label: "Pending Admissions", value: data.stats.pendingAdmissions },
                  { label: "Transport Riders", value: data.stats.transportRiders ?? 0 },
                ]}
              />
              <StatCard
                label="Today Attendance"
                value={(data.stats.attendanceRate as number | null) == null ? "Not marked" : `${data.stats.attendanceRate}%`}
                sub={`${data.stats.attendanceMarkedToday}/${data.stats.totalStudents} students · ${data.stats.classesMarkedToday ?? 0}/${data.stats.classroomCount} classes`}
                icon={UserCheck}
                accent="bg-emerald-50 text-emerald-600"
                href="/attendance"
                forceOpen={showDataBehind}
                formula="(Present + Late + Half-Day) / Marked attendance records today × 100"
                dataRows={[
                  { label: "Marked Today", value: `${data.stats.attendanceMarkedToday} of ${data.stats.totalStudents}` },
                  { label: "Present / Late / Half-Day", value: `${data.stats.presentCount ?? 0} (Late ${data.stats.lateCount ?? 0}, Half ${data.stats.halfDayCount ?? 0})` },
                  { label: "Absent Today", value: data.stats.absentCount ?? 0 },
                  { label: "Classes Marked", value: `${data.stats.classesMarkedToday ?? 0} / ${data.stats.classroomCount}` },
                ]}
              />
              <StatCard
                label="Fees Collected"
                value={formatCurrency(data.stats.totalCollected)}
                sub={`${data.stats.collectionRatePct ?? 0}% of ${formatCurrency(data.stats.totalBilled)} billed settled${Number(data.stats.paperRecorded) > 0 ? ` · ${formatCurrency(Number(data.stats.paperRecorded))} on paper register, not counted here` : ""}`}
                icon={IndianRupee}
                accent="bg-sky-50 text-sky-600"
                href="/fees"
                forceOpen={showDataBehind}
                formula="Sum(Non-void invoice paidAmount) − Prior Paper Register entries"
                dataRows={[
                  { label: "Gross Fee Billed", value: formatCurrency(data.stats.grossBilled ?? data.stats.totalBilled) },
                  { label: "Waivers / Concessions", value: `− ${formatCurrency(data.stats.totalConcessions ?? 0)}` },
                  { label: "Late Fines Added", value: `+ ${formatCurrency(data.stats.totalLateFines ?? 0)}` },
                  { label: "Net Billed (${active})".replace("${active}", String(data.stats.activeInvoiceCount ?? 0)), value: formatCurrency(data.stats.totalBilled) },
                  { label: "Paper Register (Sep.)", value: formatCurrency(data.stats.paperRecorded ?? 0) },
                ]}
              />
              <StatCard
                label="Today Fee Counter"
                value={formatCurrency(data.stats.todayCollected ?? 0)}
                sub={`${data.stats.todayTxCount ?? 0} receipts collected today · ${data.stats.pendingFeeApprovals ?? 0} approvals waiting`}
                icon={IndianRupee}
                accent="bg-teal-50 text-teal-600"
                href="/accounts"
                forceOpen={showDataBehind}
                formula="Sum(Active receipts paid today excluding Paper Register & Advance Wallet usage)"
                dataRows={[
                  { label: "Cash Collected Today", value: formatCurrency(data.stats.todayCash ?? 0) },
                  { label: "UPI + Bank + Cheque + Card", value: formatCurrency((data.stats.todayUpi ?? 0) + (data.stats.todayBank ?? 0) + (data.stats.todayCheque ?? 0) + (data.stats.todayCard ?? 0)) },
                  { label: "Net Cash in Drawer Today", value: formatCurrency(data.stats.netCashInDrawerToday ?? 0) },
                  { label: "Reversed Today", value: `${data.stats.todayReversedCount ?? 0} (${formatCurrency(data.stats.todayReversedAmount ?? 0)})` },
                ]}
              />
              <StatCard
                label="Outstanding & Overdue"
                value={formatCurrency(data.stats.outstandingFees)}
                sub={`${data.stats.overdueInvoicesCount ?? 0} overdue (${formatCurrency(data.stats.overdueAmount ?? 0)})`}
                icon={IndianRupee}
                accent="bg-amber-50 text-amber-600"
                href="/fees"
                forceOpen={showDataBehind}
                formula="Max(0, Net Billed − System Collected − Paper Register Settled)"
                dataRows={[
                  { label: "Net Collectible Billed", value: formatCurrency(data.stats.totalBilled) },
                  { label: "Total Settled", value: formatCurrency((data.stats.totalCollected ?? 0) + (data.stats.paperRecorded ?? 0)) },
                  { label: "Past Due-Date Overdue", value: `${data.stats.overdueInvoicesCount ?? 0} invs · ${formatCurrency(data.stats.overdueAmount ?? 0)}` },
                  { label: "Student Advance Wallets", value: formatCurrency(data.stats.advanceWallets ?? 0) },
                ]}
              />
              <StatCard
                label="Net Surplus & Staff"
                value={formatCurrency(data.stats.netSurplus ?? 0)}
                sub={`Exp ${formatCurrency(data.stats.totalExpenses)} · Payroll paid ${formatCurrency(data.stats.payrollPaid ?? 0)} · ${data.stats.pendingLeaves} leaves`}
                icon={Briefcase}
                accent="bg-violet-50 text-violet-600"
                href="/accounts"
                forceOpen={showDataBehind}
                formula="System Collected Fees − Recorded Expenses − Paid Staff Payroll"
                dataRows={[
                  { label: "System Collected (+)", value: formatCurrency(data.stats.totalCollected) },
                  { label: `Expenses (−, ${data.stats.expenseCount ?? 0} entries)`, value: formatCurrency(data.stats.totalExpenses) },
                  { label: "Payroll Paid (−)", value: formatCurrency(data.stats.payrollPaid ?? 0) },
                  { label: "Payroll Pending", value: formatCurrency(data.stats.payrollPending ?? 0) },
                ]}
              />
            </div>
          )}

          {/* PRINCIPAL — 6 clean academic/ops KPI cards (zero money) */}
          {data.role === "PRINCIPAL" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                label="Active Students"
                value={data.stats.totalStudents}
                sub={`${data.stats.classroomCount} classrooms (${data.stats.seatUtilizationPct ?? 0}% capacity)`}
                icon={Users}
                accent="bg-indigo-50 text-indigo-600"
                href="/students"
                forceOpen={showDataBehind}
                formula="Count(Students where enrollmentStatus = ACTIVE) / Classroom capacities"
                dataRows={[
                  { label: "Active Students", value: data.stats.totalStudents },
                  { label: "Classrooms", value: data.stats.classroomCount },
                  { label: "Seat Capacity Usage", value: `${data.stats.seatUtilizationPct ?? 0}%` },
                ]}
              />
              <StatCard
                label="Today Attendance"
                value={(data.stats.attendanceRate as number | null) == null ? "Not marked" : `${data.stats.attendanceRate}%`}
                sub={`${data.stats.attendanceMarkedToday}/${data.stats.totalStudents} students · ${data.stats.classesMarkedToday ?? 0}/${data.stats.classroomCount} classes`}
                icon={UserCheck}
                accent="bg-emerald-50 text-emerald-600"
                href="/attendance"
                forceOpen={showDataBehind}
                formula="(Present + Late + Half-Day) / Total attendance marked today × 100"
                dataRows={[
                  { label: "Students Marked", value: `${data.stats.attendanceMarkedToday} / ${data.stats.totalStudents}` },
                  { label: "Classes Marked", value: `${data.stats.classesMarkedToday ?? 0} / ${data.stats.classroomCount}` },
                ]}
              />
              <StatCard
                label="Faculty & Leave Queue"
                value={`${data.stats.totalTeachers} Staff`}
                sub={`${data.stats.pendingLeaves} pending leave requests`}
                icon={Briefcase}
                accent="bg-sky-50 text-sky-600"
                href="/hr"
                forceOpen={showDataBehind}
                formula="Active Teacher/Staff profiles & StaffLeave records in PENDING state"
                dataRows={[
                  { label: "Active Teachers", value: data.stats.totalTeachers },
                  { label: "Pending Leaves", value: data.stats.pendingLeaves },
                ]}
              />
              <StatCard
                label="Admissions Open"
                value={data.stats.pendingAdmissions}
                sub="Applicants awaiting test or decision"
                icon={UserPlus}
                accent="bg-amber-50 text-amber-600"
                href="/admissions"
                forceOpen={showDataBehind}
                formula="Count(AdmissionApplication where status IN PENDING, TEST_SCHEDULED)"
                dataRows={[
                  { label: "Open Applications", value: data.stats.pendingAdmissions },
                ]}
              />
              <StatCard
                label="Exams & Report Cards"
                value={`${data.stats.upcomingExamsCount ?? 0} / ${data.stats.publishedExamsCount ?? 0}`}
                sub="Scheduled upcoming · Published results"
                icon={Award}
                accent="bg-violet-50 text-violet-600"
                href="/exams"
                forceOpen={showDataBehind}
                formula="Count(Exam by status = SCHEDULED vs status = PUBLISHED)"
                dataRows={[
                  { label: "Scheduled Exams", value: data.stats.upcomingExamsCount ?? 0 },
                  { label: "Published Results", value: data.stats.publishedExamsCount ?? 0 },
                ]}
              />
              <StatCard
                label="Certificates, Library & Gate"
                value={`${data.stats.certificatesCount ?? 0} Certs`}
                sub={`${data.stats.issuedBooks} books out · ${data.stats.openGatePasses ?? 0} open gate passes`}
                icon={BookOpen}
                accent="bg-teal-50 text-teal-600"
                href="/certificates"
                forceOpen={showDataBehind}
                formula="Active Certificate count + Library loans ISSUED/OVERDUE + GatePass with outTime = null"
                dataRows={[
                  { label: "Issued Certificates", value: data.stats.certificatesCount ?? 0 },
                  { label: "Books Checked Out", value: data.stats.issuedBooks ?? 0 },
                  { label: "Open Gate Passes", value: data.stats.openGatePasses ?? 0 },
                ]}
              />
            </div>
          )}

          {/* ACCOUNTANT — 6 Strictly Daily Money KPI cards */}
          {data.role === "ACCOUNTANT" && canOpen(user, "fees") && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                label="Today Total Collection"
                value={formatCurrency(data.stats.todayCollected ?? 0)}
                sub={`${data.stats.todayTxCount ?? 0} counter receipts collected today`}
                icon={IndianRupee}
                accent="bg-teal-50 text-teal-600"
                href="/accounts"
                forceOpen={showDataBehind}
                formula="Sum(Active receipts paid today excluding Paper Register & Advance Wallet)"
                dataRows={[
                  { label: "Today Cash Receipts", value: `${formatCurrency(data.stats.todayCash ?? 0)} (${data.stats.todayCashTxCount ?? 0} txns)` },
                  { label: "Today Digital / Cheque", value: `${formatCurrency(data.stats.todayDigital ?? 0)} (${data.stats.todayDigitalTxCount ?? 0} txns)` },
                  { label: "Total Counter Receipts", value: `${data.stats.todayTxCount ?? 0} txns` },
                ]}
              />
              <StatCard
                label="Today Net Cash in Drawer"
                value={formatCurrency(data.stats.netCashInDrawerToday ?? 0)}
                sub={`Cash In ${formatCurrency(data.stats.todayCash ?? 0)} today`}
                icon={IndianRupee}
                accent="bg-emerald-50 text-emerald-600"
                href="/accounts"
                forceOpen={showDataBehind}
                formula="Today Cash Receipts − Today Cash Expenses − Today Cash Refunds − Today Cash Bank Deposits"
                dataRows={[
                  { label: "Cash Collected Today (+)", value: formatCurrency(data.stats.todayCash ?? 0) },
                  { label: "Cash Expenses Today (−)", value: formatCurrency(data.stats.todayCashExpenses ?? 0) },
                  { label: "Cash Refunds Today (−)", value: formatCurrency(data.stats.todayCashRefunds ?? 0) },
                  { label: "Bank Deposits Today (−)", value: formatCurrency(data.stats.todayCashDeposited ?? 0) },
                ]}
              />
              <StatCard
                label="Today Digital & Cheque"
                value={formatCurrency(data.stats.todayDigital ?? 0)}
                sub={`${data.stats.todayDigitalTxCount ?? 0} digital / cheque receipts today`}
                icon={IndianRupee}
                accent="bg-indigo-50 text-indigo-600"
                href="/fees"
                forceOpen={showDataBehind}
                formula="Today UPI + Today Bank Transfer + Today Cheque/DD + Today Card"
                dataRows={[
                  { label: "UPI Today", value: formatCurrency(data.stats.todayUpi ?? 0) },
                  { label: "Bank Transfer Today", value: formatCurrency(data.stats.todayBank ?? 0) },
                  { label: "Cheque / DD Today", value: formatCurrency(data.stats.todayCheque ?? 0) },
                  { label: "Card Today", value: formatCurrency(data.stats.todayCard ?? 0) },
                ]}
              />
              <StatCard
                label="Today Expenses & Refunds"
                value={formatCurrency((data.stats.todayExpenses ?? 0) + (data.stats.todayRefunds ?? 0))}
                sub={`${data.stats.todayExpensesCount ?? 0} expenses today · Banked ${formatCurrency(data.stats.todayCashDeposited ?? 0)}`}
                icon={IndianRupee}
                accent="bg-amber-50 text-amber-600"
                href="/accounts"
                forceOpen={showDataBehind}
                formula="Sum(Expenses dated today) + Sum(Wallet Refunds created today)"
                dataRows={[
                  { label: `Expenses Today (${data.stats.todayExpensesCount ?? 0})`, value: formatCurrency(data.stats.todayExpenses ?? 0) },
                  { label: "Cash Portion of Expenses", value: formatCurrency(data.stats.todayCashExpenses ?? 0) },
                  { label: "Wallet Refunds Today", value: formatCurrency(data.stats.todayRefunds ?? 0) },
                ]}
              />
              <StatCard
                label="Today Reversals & Queue"
                value={`${data.stats.todayReversedCount ?? 0} rev · ${data.stats.pendingFeeApprovals ?? 0} appr`}
                sub={`Reversed ${formatCurrency(data.stats.todayReversedAmount ?? 0)} today · ${data.stats.pendingPayrolls ?? 0} payrolls pending`}
                icon={Briefcase}
                accent="bg-rose-50 text-rose-600"
                href="/accounts"
                forceOpen={showDataBehind}
                formula="Receipts reversed today (reversedAt >= today 00:00 IST) + Pending Waiver Approvals"
                dataRows={[
                  { label: "Receipts Reversed Today", value: `${data.stats.todayReversedCount ?? 0} (${formatCurrency(data.stats.todayReversedAmount ?? 0)})` },
                  { label: "Pending Owner Approvals", value: data.stats.pendingFeeApprovals ?? 0 },
                  { label: "Pending Payrolls (NEFT)", value: data.stats.pendingPayrolls ?? 0 },
                ]}
              />
              <StatCard
                label="Your Cashier Limits"
                value={`₹${data.stats.concessionLimit ?? 500} / ₹${data.stats.expenseLimit ?? 5000}`}
                sub="Max concession / Max expense, reversal & void"
                icon={Briefcase}
                accent="bg-slate-100 text-slate-700"
                href="/guide"
                forceOpen={showDataBehind}
                formula="Configured per-transaction Accountant authority limits in SchoolConfig"
                dataRows={[
                  { label: "Max Fee Concession / Refund", value: formatCurrency(data.stats.concessionLimit ?? 500) },
                  { label: "Max Expense / Void / Reversal", value: formatCurrency(data.stats.expenseLimit ?? 5000) },
                ]}
              />
            </div>
          )}

          {/* LIBRARIAN */}
          {data.role === "LIBRARIAN" && canOpen(user, "library") && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Book Titles"
                value={data.stats.uniqueTitles}
                sub={`${data.stats.totalCopies} total copies (${data.stats.utilizationPct ?? 0}% issued)`}
                icon={Library}
                accent="bg-indigo-50 text-indigo-600"
                href="/library"
                forceOpen={showDataBehind}
                formula="Count(LibraryBook titles); Issued % = (Total − Available) / Total × 100"
                dataRows={[
                  { label: "Titles in Catalog", value: data.stats.uniqueTitles },
                  { label: "Total Physical Copies", value: data.stats.totalCopies },
                  { label: "Utilization", value: `${data.stats.utilizationPct ?? 0}%` },
                ]}
              />
              <StatCard
                label="Available Copies"
                value={data.stats.availableCopies}
                sub="On shelf for issue"
                icon={BookOpen}
                accent="bg-emerald-50 text-emerald-600"
                href="/library"
                forceOpen={showDataBehind}
                formula="Sum(LibraryBook.availableCopies) across all titles"
                dataRows={[
                  { label: "On Shelf Now", value: data.stats.availableCopies },
                  { label: "Checked Out", value: (data.stats.totalCopies ?? 0) - (data.stats.availableCopies ?? 0) },
                ]}
              />
              <StatCard
                label="Currently Issued"
                value={data.stats.issuedCount}
                sub="Active student loans"
                icon={Users}
                accent="bg-sky-50 text-sky-600"
                href="/library"
                forceOpen={showDataBehind}
                formula="Count(LibraryIssue where status = ISSUED)"
                dataRows={[{ label: "Active Issues", value: data.stats.issuedCount }]}
              />
              <StatCard
                label="Overdue & Fines"
                value={`${data.stats.overdueCount} (${formatCurrency(data.stats.overdueFineAccrued ?? 0)})`}
                sub="₹10/day fine auto-billed"
                icon={Calendar}
                accent="bg-amber-50 text-amber-600"
                href="/library"
                forceOpen={showDataBehind}
                formula="Sum(Max(0, Today − Due Date in days) × ₹10) for OVERDUE loans"
                dataRows={[
                  { label: "Overdue Books", value: data.stats.overdueCount },
                  { label: "Accrued Late Fine", value: formatCurrency(data.stats.overdueFineAccrued ?? 0) },
                ]}
              />
            </div>
          )}

          {/* TEACHER */}
          {data.role === "TEACHER" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Assigned Classes"
                value={data.stats.assignedClassesCount}
                sub={`${data.stats.subjectsCount} subjects · ${data.stats.studentsCount ?? 0} students`}
                icon={BookOpen}
                accent="bg-indigo-50 text-indigo-600"
                href="/attendance"
                forceOpen={showDataBehind}
                formula="Distinct classrooms & subjects assigned to you in TeachingAssignment"
                dataRows={[
                  { label: "Assigned Classes", value: data.stats.assignedClassesCount },
                  { label: "Subjects", value: data.stats.subjectsCount },
                  { label: "Students Taught", value: data.stats.studentsCount ?? 0 },
                ]}
              />
              <StatCard
                label="Classes Today"
                value={data.stats.todayClassesCount}
                sub="Weekly timetable periods"
                icon={Calendar}
                accent="bg-emerald-50 text-emerald-600"
                href="/academics"
                forceOpen={showDataBehind}
                formula="Count(TimetableSlot for current day of week assigned to you)"
                dataRows={[{ label: "Periods Today", value: data.stats.todayClassesCount }]}
              />
              <StatCard
                label="Homework & Exams"
                value={`${data.stats.homeworksCount} / ${data.stats.examsCount ?? 0}`}
                sub="Assignments posted · upcoming exams"
                icon={NotebookPen}
                accent="bg-sky-50 text-sky-600"
                href="/exams"
                forceOpen={showDataBehind}
                formula="Count(Homework posted by you) & Scheduled Exams for your classes"
                dataRows={[
                  { label: "Homeworks Posted", value: data.stats.homeworksCount },
                  { label: "Upcoming Exams", value: data.stats.examsCount ?? 0 },
                ]}
              />
              <StatCard
                label="Pending Leaves"
                value={data.stats.pendingLeavesCount}
                sub="Awaiting Principal approval"
                icon={Briefcase}
                accent="bg-amber-50 text-amber-600"
                href="/hr"
                forceOpen={showDataBehind}
                formula="Count(StaffLeave for your profile where status = PENDING)"
                dataRows={[{ label: "Open Requests", value: data.stats.pendingLeavesCount }]}
              />
            </div>
          )}

          {/* STUDENT */}
          {data.role === "STUDENT" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Attendance Rate"
                value={`${data.stats.attendanceRate}%`}
                sub={data.stats.attendanceRate < 75 ? "Below 75% board norm!" : "Above 75% board norm"}
                icon={UserCheck}
                accent="bg-emerald-50 text-emerald-600"
                href="/attendance"
                forceOpen={showDataBehind}
                formula="(Present + Late + Half-Day days) / Total recorded days × 100"
                dataRows={[{ label: "Calculated Rate", value: `${data.stats.attendanceRate}%` }]}
              />
              <StatCard
                label="Average Score"
                value={`${data.stats.averageScore}%`}
                sub={`${data.stats.publishedGradesCount} published exams`}
                icon={Award}
                accent="bg-indigo-50 text-indigo-600"
                href="/exams"
                forceOpen={showDataBehind}
                formula="Mean(Marks Obtained / Max Marks × 100) across published exams"
                dataRows={[
                  { label: "Published Exams", value: data.stats.publishedGradesCount },
                  { label: "Average Percentage", value: `${data.stats.averageScore}%` },
                ]}
              />
              <StatCard
                label="Homework Due"
                value={data.homeworks?.length ?? 0}
                sub="Classwork & assignments"
                icon={NotebookPen}
                accent="bg-sky-50 text-sky-600"
                href="/homework"
                forceOpen={showDataBehind}
                formula="Count(Homework assigned to your classroom)"
                dataRows={[{ label: "Open Assignments", value: data.homeworks?.length ?? 0 }]}
              />
              <StatCard
                label="Fees Due"
                value={formatCurrency(data.stats.dueAmount)}
                sub="Pay via UPI / Portal"
                icon={IndianRupee}
                accent="bg-amber-50 text-amber-600"
                href="/fees"
                forceOpen={showDataBehind}
                formula="Sum(Net Payable − Paid Amount) across unpaid/partial/overdue invoices"
                dataRows={[{ label: "Net Pending", value: formatCurrency(data.stats.dueAmount) }]}
              />
            </div>
          )}

          {/* PARENT */}
          {data.role === "PARENT" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label="Enrolled Children"
                value={data.stats.childrenCount}
                sub="Linked student profiles"
                icon={Users}
                accent="bg-indigo-50 text-indigo-600"
                href="/students"
                forceOpen={showDataBehind}
                formula="Count(Active StudentProfiles linked to your Guardian record)"
                dataRows={[{ label: "Linked Children", value: data.stats.childrenCount }]}
              />
              <StatCard
                label="Avg Attendance"
                value={`${data.stats.avgAttendance}%`}
                sub="Combined across children"
                icon={UserCheck}
                accent="bg-emerald-50 text-emerald-600"
                href="/attendance"
                forceOpen={showDataBehind}
                formula="Mean of individual attendance percentages across linked children"
                dataRows={[{ label: "Average Rate", value: `${data.stats.avgAttendance}%` }]}
              />
              <StatCard
                label="Outstanding Balance"
                value={formatCurrency(data.stats.totalOutstanding)}
                sub="Across all fee invoices"
                icon={IndianRupee}
                accent="bg-amber-50 text-amber-600"
                href="/fees"
                forceOpen={showDataBehind}
                formula="Sum of unpaid invoice balances across all linked children"
                dataRows={[{ label: "Combined Balance", value: formatCurrency(data.stats.totalOutstanding) }]}
              />
            </div>
          )}

          {/* FEE REMINDER ALERTS */}
          {data.feeReminders && data.feeReminders.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-amber-900">
                  Fee Reminder Messages ({data.feeReminders.length})
                </h2>
                <Link
                  href="/fees"
                  className="text-xs font-semibold text-amber-900 underline"
                >
                  Open Fees &amp; Pay via UPI
                </Link>
              </div>
              <div className="mt-2 space-y-1.5">
                {data.feeReminders.slice(0, 2).map((rem) => (
                  <div
                    key={rem.id}
                    className="rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-700"
                  >
                    {rem.message}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MAIN GRID */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {(data.role === "PRINCIPAL" || data.role === "ADMIN") && data.classrooms && (() => {
                const { rows: pagedRooms } = paginateSlice(data.classrooms, classPage, 8);
                return (
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900">
                      Classroom Capacity &amp; Strength ({data.classrooms.length})
                    </h2>
                    <Link
                      href="/academics"
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      Manage Academics <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {pagedRooms.map((c) => {
                      const pct = Math.min(
                        100,
                        Math.round((c._count.students / c.capacity) * 100)
                      );
                      return (
                        <div
                          key={c.id}
                          className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-900">
                              {c.name}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {c._count.students}/{c.capacity} · {c.roomNumber || "TBA"}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-indigo-600"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <Pagination
                    page={classPage}
                    total={data.classrooms.length}
                    pageSize={8}
                    onChange={setClassPage}
                    label="classes"
                  />
                </div>
                );
              })()}

              {data.role === "STUDENT" && data.recentGrades && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900">
                      Recent JAC / CBSE Results
                    </h2>
                    <Link
                      href="/exams"
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      Full Marksheet <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.recentGrades.map((g) => (
                      <div
                        key={g.id}
                        className="flex items-center justify-between py-3"
                      >
                        <div>
                          <div className="text-sm font-medium text-slate-900">
                            {g.exam.subject.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {g.exam.title}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-800">
                            {g.isAbsent ? "AB" : `${g.marksObtained} / ${g.exam.maxMarks}`}
                          </span>
                          <Badge variant={statusVariant(g.letterGrade)}>
                            {g.letterGrade}
                          </Badge>
                          {g.division && <Badge variant="indigo">{g.division}</Badge>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.role === "PARENT" && data.children && (
                <div className="space-y-4">
                  {data.children.map((child) => (
                    <div
                      key={child.id}
                      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">
                            {child.name}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {child.classroom} · {child.admissionNo}
                            {child.transportRoute ? ` · Bus: ${child.transportRoute}` : ""}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Badge variant="emerald">
                            Attendance: {child.attendanceRate}%
                          </Badge>
                          <Badge variant="indigo">
                            Avg Score: {child.avgScore}%
                          </Badge>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="text-slate-600">
                          Outstanding Fees:{" "}
                          <span className="font-semibold text-slate-900">
                            {formatCurrency(child.outstanding)}
                          </span>
                        </div>
                        <div className="flex gap-3">
                          <Link
                            href="/exams"
                            className="font-medium text-indigo-600 hover:underline"
                          >
                            Report Card
                          </Link>
                          <Link
                            href="/certificates"
                            className="font-medium text-indigo-600 hover:underline"
                          >
                            Certificates
                          </Link>
                          <Link
                            href="/fees"
                            className="font-medium text-indigo-600 hover:underline"
                          >
                            Pay Fees
                          </Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Upcoming Holidays */}
              {data.upcomingHolidays && data.upcomingHolidays.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900">
                      Jharkhand &amp; National Holiday Calendar
                    </h2>
                    <Link
                      href="/front-office"
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      View calendar
                    </Link>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {data.upcomingHolidays.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            {h.title}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {h.type.replace("_", " ")}
                          </div>
                        </div>
                        <Badge variant="sky">{formatDate(h.date)}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Announcements */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Campus Circulars
                  </h2>
                </div>
                <Link
                  href="/announcements"
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  View all
                </Link>
              </div>
              <div className="space-y-4">
                {data.announcements.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={statusVariant(a.priority)}>
                        {a.priority}
                      </Badge>
                      <span className="text-[11px] text-slate-400">
                        {formatDateTime(a.publishedAt)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-slate-900">
                      {a.title}
                    </h3>
                    <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-600">
                      {a.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
