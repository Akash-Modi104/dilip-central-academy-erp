import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonNoStore, parseJsonBody, requireSession } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { mailConfigured } from "@/lib/mailer";
import { resolveBackupRoot, resolveDbFilePath } from "@/lib/system-paths";

export interface EndpointSpec {
  id: string;
  module: string;
  label: string;
  method: "GET";
  url: string;
}

const API_PROBES: EndpointSpec[] = [
  { id: "auth-me", module: "Authentication", label: "Current Session (/api/auth/me)", method: "GET", url: "/api/auth/me" },
  { id: "dashboard", module: "Overview", label: "Dashboard KPIs (/api/dashboard)", method: "GET", url: "/api/dashboard" },
  { id: "students", module: "Students", label: "Student Registry (/api/students)", method: "GET", url: "/api/students?page=1&pageSize=10" },
  { id: "student-search", module: "Students", label: "Fast Student Lookup (/api/students/search)", method: "GET", url: "/api/students/search?q=a" },
  { id: "admissions", module: "Admissions", label: "Admissions Pipeline (/api/admissions)", method: "GET", url: "/api/admissions" },
  { id: "public-apply", module: "Admissions", label: "Public Application Schema (/api/public/apply)", method: "GET", url: "/api/public/apply" },
  { id: "academics", module: "Academics", label: "Classrooms & Timetable (/api/academics)", method: "GET", url: "/api/academics" },
  { id: "attendance", module: "Attendance", label: "Attendance Register (/api/attendance)", method: "GET", url: "/api/attendance" },
  { id: "homework", module: "Homework", label: "Homework Diary (/api/homework)", method: "GET", url: "/api/homework" },
  { id: "exams", module: "Exams", label: "Exams & Marksheet Data (/api/exams)", method: "GET", url: "/api/exams" },
  { id: "fees", module: "Finance", label: "Fees & Structures (/api/fees)", method: "GET", url: "/api/fees" },
  { id: "fees-accounts", module: "Finance", label: "Accounts Analytics (/api/fees/accounts?view=analytics)", method: "GET", url: "/api/fees/accounts?view=analytics" },
  { id: "fees-daybook", module: "Finance", label: "Cash Day Book (/api/fees/accounts?view=daybook)", method: "GET", url: "/api/fees/accounts?view=daybook" },
  { id: "fees-ageing", module: "Finance", label: "Dues Ageing Slabs (/api/fees/accounts?view=ageing)", method: "GET", url: "/api/fees/accounts?view=ageing" },
  { id: "fees-enterprise", module: "Finance", label: "Caution, Store & PDC (/api/fees/enterprise)", method: "GET", url: "/api/fees/enterprise" },
  { id: "fees-setup", module: "Finance", label: "4-Step Fee Setup (/api/fees/setup)", method: "GET", url: "/api/fees/setup" },
  { id: "fees-reminders", module: "Finance", label: "Fee Reminders Log (/api/fees/reminders)", method: "GET", url: "/api/fees/reminders" },
  { id: "certificates", module: "Operations", label: "Certificates & TC (/api/certificates)", method: "GET", url: "/api/certificates" },
  { id: "transport", module: "Operations", label: "Transport Routes (/api/transport)", method: "GET", url: "/api/transport" },
  { id: "library", module: "Operations", label: "Library Catalog (/api/library)", method: "GET", url: "/api/library" },
  { id: "front-office", module: "Operations", label: "Front Office & Holidays (/api/front-office)", method: "GET", url: "/api/front-office" },
  { id: "hr", module: "Staff HR", label: "HR, Leave & Payroll (/api/hr)", method: "GET", url: "/api/hr" },
  { id: "announcements", module: "Comms", label: "Notice Board (/api/announcements)", method: "GET", url: "/api/announcements" },
  { id: "migration", module: "Migration", label: "Register OCR & Import History (/api/migration)", method: "GET", url: "/api/migration" },
  { id: "audit", module: "Security", label: "Activity & Audit Engine (/api/audit)", method: "GET", url: "/api/audit?pageSize=5" },
  { id: "backups", module: "Backups", label: "Server Backups Inventory (/api/backups)", method: "GET", url: "/api/backups" },
  { id: "settings", module: "Settings", label: "School Config & Staff (/api/settings)", method: "GET", url: "/api/settings" },
];

export async function GET() {
  const { session, errorResponse } = await requireSession(["ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const dbT0 = performance.now();
    await prisma.$queryRawUnsafe("SELECT 1");
    const dbLatencyMs = Math.round((performance.now() - dbT0) * 10) / 10;

    const [
      quickCheckRows,
      journalModeRows,
      studentCount,
      classroomCount,
      invoiceCount,
      paymentCount,
      auditLogCount,
      staffCount,
      recentJobs,
      recentHealthAudit,
    ] = await Promise.all([
      prisma.$queryRawUnsafe<Array<{ quick_check: string }>>("PRAGMA quick_check"),
      prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>("PRAGMA journal_mode"),
      prisma.studentProfile.count(),
      prisma.classroom.count(),
      prisma.invoice.count(),
      prisma.payment.count(),
      prisma.auditLog.count(),
      prisma.user.count({
        where: { isActive: true, role: { in: ["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER", "LIBRARIAN"] } },
      }),
      prisma.jobRun.findMany({
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.auditLog.findFirst({
        where: { action: "SYSTEM_HEALTH_CHECKED" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, actorName: true, details: true },
      }),
    ]);

    const dbFile = resolveDbFilePath();
    const dbSizeBytes = fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0;

    const backupRoot = resolveBackupRoot();
    let newestBackupAt: string | null = null;
    let backupCount = 0;
    for (const tier of ["daily", "weekly", "monthly"]) {
      const dir = path.join(backupRoot, tier);
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith(".sqlite.gz") && !name.endsWith(".zip")) continue;
        backupCount++;
        const st = fs.statSync(path.join(dir, name));
        const iso = st.mtime.toISOString();
        if (!newestBackupAt || iso > newestBackupAt) newestBackupAt = iso;
      }
    }

    const mem = process.memoryUsage();
    const sqliteIntegrityOk = quickCheckRows?.[0]?.quick_check === "ok";
    const authSecretOk =
      process.env.NODE_ENV !== "production" ||
      (typeof process.env.AUTH_SECRET === "string" && process.env.AUTH_SECRET.length >= 16);

    await recordAudit(
      session,
      "HEALTH_STATUS_VIEWED",
      "SystemHealth",
      null,
      `Viewed Admin API & System Health console (DB ${dbLatencyMs}ms, integrity=${sqliteIntegrityOk ? "ok" : "warn"}).`,
      { operation: "VIEW" }
    );

    return jsonNoStore({
      status: sqliteIntegrityOk && authSecretOk ? "HEALTHY" : "DEGRADED",
      checkedAt: new Date().toISOString(),
      database: {
        engine: "SQLite",
        file: path.basename(dbFile),
        sizeKb: Math.round(dbSizeBytes / 1024),
        latencyMs: dbLatencyMs,
        integrity: sqliteIntegrityOk ? "ok" : String(quickCheckRows?.[0]?.quick_check || "warn"),
        journalMode: String(journalModeRows?.[0]?.journal_mode || "unknown"),
      },
      runtime: {
        nodeVersion: process.version,
        platform: `${process.platform} (${process.arch})`,
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
        authSecretConfigured: authSecretOk,
        smtpConfigured: mailConfigured(),
      },
      backups: {
        root: backupRoot,
        snapshotCount: backupCount,
        newestBackupAt,
      },
      counts: {
        students: studentCount,
        classrooms: classroomCount,
        invoices: invoiceCount,
        payments: paymentCount,
        auditLogs: auditLogCount,
        activeStaff: staffCount,
      },
      recentJobs,
      lastProbeAudit: recentHealthAudit,
      endpoints: API_PROBES,
    });
  } catch (err) {
    console.error("GET /api/health error:", err);
    return jsonError("Failed to inspect system health.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    const total = Number(body.total || 0);
    const passed = Number(body.passed || 0);
    const failed = Number(body.failed || 0);
    const avgMs = Number(body.avgMs || 0);

    await recordAudit(
      session,
      "SYSTEM_HEALTH_CHECKED",
      "SystemHealth",
      null,
      `Ran Admin API Health check across ${total} endpoint(s): ${passed} passed, ${failed} failed (avg ${avgMs}ms).`,
      {
        operation: "SYSTEM",
        riskLevel: failed > 0 ? "HIGH" : "NORMAL",
        after: { total, passed, failed, avgMs },
      }
    );

    return jsonNoStore({ ok: true });
  } catch (err) {
    console.error("POST /api/health error:", err);
    return jsonError("Failed to record health check.", 500);
  }
}
