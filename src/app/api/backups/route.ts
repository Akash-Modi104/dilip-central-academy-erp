import { consumePermit } from "@/lib/destructive-confirmation";
import { withLock } from "@/lib/lock";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, parseJsonBody, requireSession } from "@/lib/api-utils";
import { todayISO } from "@/lib/format";
import { buildZipBuffer, toCsv } from "@/lib/zip";
import { mailConfigured, sendMail } from "@/lib/mailer";
import { resolveBackupRoot, resolveDbFilePath } from "@/lib/system-paths";

interface BackupFileEntry {
  name: string;
  tier: "daily" | "weekly" | "monthly";
  type: "DB" | "EXPORT_ZIP";
  sizeBytes: number;
  createdAt: string;
  sha256?: string;
}

function listBackups(root: string): BackupFileEntry[] {
  const entries: BackupFileEntry[] = [];
  for (const tier of ["daily", "weekly", "monthly"] as const) {
    const dir = path.join(root, tier);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".sqlite.gz") && !name.endsWith(".zip") && !name.endsWith(".db.gz")) {
        continue;
      }
      const fullPath = path.join(dir, name);
      const stat = fs.statSync(fullPath);
      const shaFile = `${fullPath}.sha256`;
      const sha256 = fs.existsSync(shaFile)
        ? fs.readFileSync(shaFile, "utf8").trim().split(/\s+/)[0]
        : undefined;
      entries.push({
        name,
        tier,
        type: name.endsWith(".zip") ? "EXPORT_ZIP" : "DB",
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        sha256,
      });
    }
  }
  entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return entries;
}

function pruneDir(dir: string, keepCount: number) {
  if (!fs.existsSync(dir)) return;
  const groups = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sqlite.gz") || f.endsWith(".zip") || f.endsWith(".db.gz"))
    .map((f) => ({ name: f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  for (const old of groups.slice(keepCount)) {
    const target = path.join(dir, old.name);
    fs.rmSync(target, { force: true });
    fs.rmSync(`${target}.sha256`, { force: true });
  }
}

async function generateAllExportZip() {
  const [
    schoolConfig,
    classrooms,
    subjects,
    transportRoutes,
    students,
    admissions,
    attendance,
    exams,
    grades,
    feeStructures,
    invoices,
    payments,
    expenses,
    feeReminders,
    certificates,
    libraryBooks,
    libraryIssues,
    gatePasses,
    holidays,
    teachers,
    staffLeaves,
    payrollRecords,
    homeworks,
    announcements,
    auditLogs,
    schoolDocuments,
  ] = await Promise.all([
    prisma.schoolConfig.findUnique({ where: { id: "default" } }),
    prisma.classroom.findMany({ orderBy: { name: "asc" } }),
    prisma.subject.findMany({ orderBy: { code: "asc" } }),
    prisma.transportRoute.findMany({ orderBy: { routeCode: "asc" } }),
    prisma.studentProfile.findMany({
      include: { movements: true,
        user: { select: { name: true, email: true, phone: true } },
        classroom: { select: { name: true } },
        transportRoute: { select: { routeCode: true, routeName: true, monthlyFee: true } },
      },
      orderBy: { admissionNo: "asc" },
    }),
    prisma.admissionApplication.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.attendance.findMany({
      include: {
        student: { select: { admissionNo: true, user: { select: { name: true } } } },
        classroom: { select: { name: true } },
      },
      orderBy: { date: "desc" },
    }),
    prisma.exam.findMany({
      include: { classroom: { select: { name: true } }, subject: { select: { name: true } } },
      orderBy: { examDate: "desc" },
    }),
    prisma.grade.findMany({
      include: {
        student: { select: { admissionNo: true, user: { select: { name: true } } } },
        exam: { select: { title: true, term: true, maxMarks: true, subject: { select: { name: true } } } },
      },
    }),
    prisma.feeStructure.findMany(),
    prisma.invoice.findMany({
      include: {
        student: { select: { admissionNo: true, user: { select: { name: true } } } },
        items: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({
      include: {
        invoice: { select: { invoiceNo: true, student: { select: { admissionNo: true } } } },
      },
      orderBy: { paidAt: "desc" },
    }),
    prisma.expenseRecord.findMany({ orderBy: { expenseDate: "desc" } }),
    prisma.feeReminder.findMany({ orderBy: { sentAt: "desc" } }),
    prisma.certificate.findMany({
      include: { student: { select: { admissionNo: true, user: { select: { name: true } } } } },
      orderBy: { issuedAt: "desc" },
    }),
    prisma.libraryBook.findMany({ orderBy: { accessionNo: "asc" } }),
    prisma.libraryIssue.findMany({
      include: {
        book: { select: { accessionNo: true, title: true } },
        student: { select: { admissionNo: true, user: { select: { name: true } } } },
      },
      orderBy: { issuedDate: "desc" },
    }),
    prisma.gatePass.findMany({
      include: { student: { select: { admissionNo: true, user: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.holiday.findMany({ orderBy: { date: "asc" } }),
    prisma.teacherProfile.findMany({
      include: { user: { select: { name: true, email: true, phone: true } } },
      orderBy: { employeeId: "asc" },
    }),
    prisma.staffLeave.findMany({
      include: {
        teacher: { select: { employeeId: true, user: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payrollRecord.findMany({
      include: { teacher: { select: { employeeId: true, user: { select: { name: true } } } } },
      orderBy: { month: "desc" },
    }),
    prisma.homework.findMany({
      include: { submissions: true, classroom: { select: { name: true } }, subject: { select: { name: true } } },
      orderBy: { dueDate: "desc" },
    }),
    prisma.announcement.findMany({ orderBy: { publishedAt: "desc" } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.schoolDocument.findMany({ orderBy: { createdAt: "desc" } }),
  ]);

  const snapshot = {
    exportedAt: new Date().toISOString(),
    schoolConfig,
    counts: {
      students: students.length,
      classrooms: classrooms.length,
      invoices: invoices.length,
      payments: payments.length,
      expenses: expenses.length,
      attendance: attendance.length,
      exams: exams.length,
      grades: grades.length,
      teachers: teachers.length,
      payrollRecords: payrollRecords.length,
      admissions: admissions.length,
      certificates: certificates.length,
      libraryBooks: libraryBooks.length,
      libraryIssues: libraryIssues.length,
      gatePasses: gatePasses.length,
      auditLogs: auditLogs.length,
      schoolDocuments: schoolDocuments.length,
    },
    data: {
      schoolConfig,
      classrooms,
      subjects,
      transportRoutes,
      students,
      admissions,
      attendance,
      exams,
      grades,
      feeStructures,
      invoices,
      payments,
      expenses,
      feeReminders,
      certificates,
      libraryBooks,
      libraryIssues,
      gatePasses,
      holidays,
      teachers,
      staffLeaves,
      payrollRecords,
      homeworks,
      announcements,
      auditLogs,
      schoolDocuments,
    },
  };

  const entries = [
    {
      name: "01_students_udise_registry.csv",
      content: toCsv(
        [
          "AdmissionNo",
          "RollNo",
          "Name",
          "Email",
          "Class",
          "Category",
          "UDISE_PEN",
          "APAAR_ID",
          "FatherName",
          "MotherName",
          "GuardianPhone",
          "BusRoute",
          "RTE_Quota",
          "SiblingDiscountPct",
          "AdvanceCredit",
          "Status",
        ],
        students.map((s) => [
          s.admissionNo,
          s.rollNumber,
          s.user.name,
          s.user.email,
          s.classroom?.name || "",
          s.category,
          s.udisePen,
          s.apaarId,
          s.fatherName,
          s.motherName,
          s.guardianPhone,
          s.transportRoute ? `${s.transportRoute.routeCode} (${s.transportRoute.routeName})` : "None",
          s.rteQuota ? "YES" : "NO",
          s.siblingDiscount,
          s.advanceCredit,
          s.enrollmentStatus,
        ])
      ),
    },
    {
      name: "01_student_history.csv",
      content: toCsv(["AdmissionNo","Session","Event","From","To","RecordedDate","ActorId"],
        students.flatMap(s=>s.movements.map(m=>[s.admissionNo,m.session,m.kind,m.fromClass,m.toClass,m.movedAt.toISOString(),m.actorId]))),
    },
    {
      name: "02_fee_invoices_and_dues.csv",
      content: toCsv(
        [
          "InvoiceNo",
          "AdmissionNo",
          "StudentName",
          "Title",
          "Category",
          "BillingMonth",
          "GrossAmount",
          "Discount",
          "LateFine",
          "PaidAmount",
          "DueDate",
          "Status",
          "LineItems",
        ],
        invoices.map((inv) => [
          inv.invoiceNo,
          inv.student.admissionNo,
          inv.student.user.name,
          inv.title,
          inv.category,
          inv.billingMonth || "",
          inv.amount,
          inv.discount,
          inv.lateFine,
          inv.paidAmount,
          inv.dueDate,
          inv.status,
          inv.items.map((it) => `${it.head}:${it.amount}`).join(" | "),
        ])
      ),
    },
    {
      name: "03_fee_payments_and_receipts.csv",
      content: toCsv(
        ["ReceiptNo", "InvoiceNo", "AdmissionNo", "Amount", "Method", "Reference", "ChequeStatus", "PaidAt"],
        payments.map((p) => [
          p.receiptNo,
          p.invoice.invoiceNo,
          p.invoice.student.admissionNo,
          p.amount,
          p.method,
          p.reference || "",
          p.chequeStatus || "",
          p.paidAt.toISOString(),
        ])
      ),
    },
    {
      name: "04_expenses_ledger.csv",
      content: toCsv(
        ["Date", "Title", "Category", "Amount", "PaidTo", "Method", "Notes"],
        expenses.map((ex) => [ex.expenseDate, ex.title, ex.category, ex.amount, ex.paidTo, ex.method, ex.notes || ""])
      ),
    },
    {
      name: "05_attendance_register.csv",
      content: toCsv(
        ["Date", "Class", "AdmissionNo", "StudentName", "Status", "Remarks", "PhoneFollowUpFlag"],
        attendance.map((a) => [
          a.date,
          a.classroom.name,
          a.student.admissionNo,
          a.student.user.name,
          a.status,
          a.remarks || "",
          a.alertSent ? "YES" : "NO",
        ])
      ),
    },
    {
      name: "06_exams_and_grades.csv",
      content: toCsv(
        ["Exam", "Term", "Subject", "AdmissionNo", "StudentName", "Marks", "Grace", "Max", "Absent", "Grade", "Division"],
        grades.map((g) => [
          g.exam.title,
          g.exam.term,
          g.exam.subject.name,
          g.student.admissionNo,
          g.student.user.name,
          g.marksObtained,
          g.graceMarks,
          g.exam.maxMarks,
          g.isAbsent ? "AB" : "NO",
          g.letterGrade,
          g.division || "",
        ])
      ),
    },
    {
      name: "07_admissions_pipeline.csv",
      content: toCsv(
        ["Applicant", "Email", "Class", "Category", "Guardian", "Phone", "Score", "Status", "CreatedAt"],
        admissions.map((ad) => [
          ad.applicantName,
          ad.email,
          ad.applyingGrade,
          ad.category,
          ad.guardianName,
          ad.guardianPhone,
          ad.entranceScore ?? "",
          ad.status,
          ad.createdAt.toISOString(),
        ])
      ),
    },
    {
      name: "08_staff_and_payroll.csv",
      content: toCsv(
        ["EmpID", "Name", "Month", "Basic", "DA", "HRA", "EPF", "PT", "TDS", "LOP", "NetPay", "Status"],
        payrollRecords.map((p) => [
          p.teacher.employeeId,
          p.teacher.user.name,
          p.month,
          p.baseSalary,
          p.daAllowance,
          p.hraAllowance,
          p.epfDeduction,
          p.professionalTax,
          p.tdsDeduction,
          p.lopDeduction,
          p.netPay,
          p.status,
        ])
      ),
    },
    {
      name: "09_transport_routes.csv",
      content: toCsv(
        ["RouteCode", "RouteName", "Vehicle", "Driver", "Phone", "Stops", "MonthlyFee", "Capacity"],
        transportRoutes.map((r) => [
          r.routeCode,
          r.routeName,
          r.vehicleNumber,
          r.driverName,
          r.driverPhone,
          r.stops,
          r.monthlyFee,
          r.capacity,
        ])
      ),
    },
    {
      name: "10_certificates_and_tc.csv",
      content: toCsv(
        ["CertNo", "Type", "AdmissionNo", "StudentName", "Reason", "Conduct", "FeeCleared", "IssuedBy", "IssuedAt"],
        certificates.map((c) => [
          c.certificateNo,
          c.type,
          c.student.admissionNo,
          c.student.user.name,
          c.reason || "",
          c.conduct,
          c.feeCleared ? "YES" : "NO",
          c.issuedByName,
          c.issuedAt.toISOString(),
        ])
      ),
    },
    {
      name: "11_library_circulation.csv",
      content: toCsv(
        ["AccessionNo", "BookTitle", "AdmissionNo", "StudentName", "IssuedDate", "DueDate", "ReturnDate", "Fine", "Status"],
        libraryIssues.map((li) => [
          li.book.accessionNo,
          li.book.title,
          li.student.admissionNo,
          li.student.user.name,
          li.issuedDate,
          li.dueDate,
          li.returnDate || "",
          li.fineAmount,
          li.status,
        ])
      ),
    },
    {
      name: "12_front_office_gate_passes.csv",
      content: toCsv(
        ["PassNo", "Type", "Visitor", "Phone", "Student", "Purpose", "InTime", "OutTime", "ApprovedBy", "CreatedAt"],
        gatePasses.map((gp) => [
          gp.passNo,
          gp.passType,
          gp.visitorName,
          gp.visitorPhone,
          gp.student ? `${gp.student.user.name} (${gp.student.admissionNo})` : "",
          gp.purpose,
          gp.inTime || "",
          gp.outTime || "",
          gp.approvedBy,
          gp.createdAt.toISOString(),
        ])
      ),
    },
    {
      name: "13_audit_trail.csv",
      content: toCsv(
        ["Timestamp", "Actor", "Role", "Action", "Entity", "EntityID", "Details"],
        auditLogs.map((al) => [
          al.createdAt.toISOString(),
          al.actorName,
          al.actorRole,
          al.action,
          al.entity,
          al.entityId || "",
          al.details,
        ])
      ),
    },
    {
      name: "full_snapshot.json",
      content: JSON.stringify(snapshot, null, 2),
    },
    {
      name: "MANIFEST.txt",
      content: [
        `${schoolConfig?.schoolName || "Dilip Central Academy"} — Full ERP Data Export`,
        `UDISE: ${schoolConfig?.udiseCode || "20241204507"} | Session: ${schoolConfig?.academicSession || "2026-27"}`,
        `Exported At (UTC): ${snapshot.exportedAt}`,
        `Record Counts: ${JSON.stringify(snapshot.counts)}`,
      ].join("\n"),
    },
  ];

  const buffer = buildZipBuffer(entries);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const stamp = todayISO();
  const filename = `DilipCentralAcademy_FullExport_${stamp}.zip`;
  return { buffer, filename, sha256, counts: snapshot.counts };
}

let snapshotMutex: Promise<void> = Promise.resolve();

async function createAtomicDbSnapshotGzip() {
  const prev = snapshotMutex;
  let release!: () => void;
  snapshotMutex = new Promise<void>((res) => {
    release = res;
  });
  await prev;
  try {
    const root = resolveBackupRoot();
    fs.mkdirSync(root, { recursive: true });
    const tmpDb = path.join(root, `tmp-snapshot-${Date.now()}-${crypto.randomUUID()}.sqlite`);
    const integrityRows = await prisma.$queryRawUnsafe<Array<{ integrity_check: string }>>(
      "PRAGMA integrity_check"
    );
    const integrityOk =
      integrityRows.length === 1 && integrityRows[0]?.integrity_check === "ok";

    const safeSqlPath = tmpDb.replace(/'/g, "''");
    await prisma.$executeRawUnsafe(`VACUUM INTO '${safeSqlPath}'`);
    const rawBytes = fs.readFileSync(tmpDb);
    fs.rmSync(tmpDb, { force: true });

    const gzBuffer = zlib.gzipSync(rawBytes, { level: 9 });
    const sha256 = crypto.createHash("sha256").update(gzBuffer).digest("hex");
    const stamp = todayISO();
    const filename = `DilipCentralAcademy_DB_${stamp}.sqlite.gz`;
    return { gzBuffer, sha256, integrityOk, filename };
  } finally {
    release();
  }
}

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const download = request.nextUrl.searchParams.get("download") || "";

    if (download === "all_zip") {
      const { buffer, filename, sha256 } = await generateAllExportZip();
      await recordAudit(
        session,
        "DATA_EXPORT_ALL",
        "Backup",
        filename,
        `Downloaded full all-module CSV/JSON ZIP (${buffer.length} bytes, sha256:${sha256.slice(0, 12)}).`
      );
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "X-Backup-SHA256": sha256,
        },
      });
    }

    if (download === "db_gz") {
      const { gzBuffer, filename, sha256, integrityOk } =
        await createAtomicDbSnapshotGzip();
      await recordAudit(
        session,
        "DB_BACKUP_DOWNLOADED",
        "Backup",
        filename,
        `Downloaded verified SQLite snapshot (${gzBuffer.length} bytes, integrity:${integrityOk ? "OK" : "WARN"}).`
      );
      return new NextResponse(new Uint8Array(gzBuffer), {
        status: 200,
        headers: {
          "Content-Type": "application/gzip",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "X-Backup-SHA256": sha256,
          "X-SQLite-Integrity": integrityOk ? "ok" : "warn",
        },
      });
    }

    if (download === "server") {
      const tier = request.nextUrl.searchParams.get("tier") || "daily";
      const file = request.nextUrl.searchParams.get("file") || "";
      if (
        !["daily", "weekly", "monthly"].includes(tier) ||
        !/^[a-zA-Z0-9._-]+$/.test(file)
      ) {
        return jsonError("Invalid backup tier or filename.", 400);
      }
      const root = resolveBackupRoot();
      const fullPath = path.join(root, tier, file);
      if (!fs.existsSync(fullPath)) {
        return jsonError("Requested backup file not found.", 404);
      }
      const bytes = fs.readFileSync(fullPath);
      const contentType = file.endsWith(".zip")
        ? "application/zip"
        : "application/gzip";
      await recordAudit(
        session,
        "SERVER_BACKUP_FILE_DOWNLOADED",
        "Backup",
        file,
        `Downloaded archived server backup ${tier}/${file} (${bytes.length} bytes).`,
        { operation: "EXPORT", riskLevel: "HIGH" }
      );
      return new NextResponse(new Uint8Array(bytes), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": `attachment; filename="${file}"`,
        },
      });
    }

    const root = resolveBackupRoot();
    const backups = listBackups(root);
    return jsonOk({
      backupRoot: root,
      retentionPolicy: "14 daily · 8 weekly · 12 monthly",
      scheduleUtc: "Daily 18:00 UTC (11:30 PM IST)",
      cloudSyncRemote: process.env.BACKUP_RCLONE_REMOTE || null,
      backups,
    });
  } catch (err) {
    console.error("GET /api/backups error:", err);
    return jsonError("Failed to process data export / backup.", 500);
  }
}

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "restore_server") {
      const tier = String(body.tier || "daily");
      const file = String(body.file || "");
      if (
        !["daily", "weekly", "monthly"].includes(tier) ||
        !/^[a-zA-Z0-9._-]+\.(sqlite|db)\.gz$/.test(file)
      ) {
        return jsonError("Select a valid compressed SQLite (.sqlite.gz) backup file.", 400);
      }

      const root = resolveBackupRoot();
      const fullPath = path.join(root, tier, file);
      if (!fs.existsSync(fullPath)) {
        return jsonError("Selected backup file does not exist.", 404);
      }

      const gzBytes = fs.readFileSync(fullPath);
      const shaFile = `${fullPath}.sha256`;
      if (fs.existsSync(shaFile)) {
        const expected = fs.readFileSync(shaFile, "utf8").trim().split(/\s+/)[0];
        const actual = crypto.createHash("sha256").update(gzBytes).digest("hex");
        if (expected && expected !== actual) {
          await recordAudit(session, "BACKUP_RESTORE_FAILED", "Backup", file, `Aborted restore of ${tier}/${file}: SHA-256 checksum mismatch.`, { operation: "AUTH", riskLevel: "HIGH" });
          return jsonError("Backup SHA-256 checksum mismatch; restore aborted.", 400);
        }
      }

      const restoredRaw = zlib.gunzipSync(gzBytes);
      if (restoredRaw.subarray(0, 15).toString("utf8") !== "SQLite format 3") {
        return jsonError("Decompressed file is not a valid SQLite database.", 400);
      }

      const tmpVerify = path.join(root, `tmp-restore-${Date.now()}.sqlite`);
      fs.writeFileSync(tmpVerify, restoredRaw, { mode: 0o600 });
      try {
        const attachSql = tmpVerify.replace(/'/g, "''");
        await prisma.$executeRawUnsafe(`ATTACH DATABASE '${attachSql}' AS verify_restore`);
        const chk = await prisma.$queryRawUnsafe<Array<{ integrity_check: string }>>(
          "PRAGMA verify_restore.integrity_check"
        );
        await prisma.$executeRawUnsafe("DETACH DATABASE verify_restore");
        if (!chk.length || chk[0].integrity_check !== "ok") {
          fs.rmSync(tmpVerify, { force: true });
          await recordAudit(session, "BACKUP_RESTORE_FAILED", "Backup", file, `Aborted restore of ${tier}/${file}: failed SQLite integrity check.`, { operation: "AUTH", riskLevel: "HIGH" });
          return jsonError("Backup failed SQLite integrity_check; restore aborted.", 400);
        }
        // Automatically sync older backup schema to current schema.prisma BEFORE swapping over active DB
        const prismaCli = path.join(process.cwd(), "node_modules/prisma/build/index.js");
        if (fs.existsSync(prismaCli)) {
          execFileSync(process.execPath, [prismaCli, "db", "push", "--skip-generate"], {
            env: { ...process.env, DATABASE_URL: `file:${tmpVerify}` },
            stdio: "pipe",
          });
        }
      } catch (e) {
        fs.rmSync(tmpVerify, { force: true });
        throw e;
      }

      // Preserve recent AuditLog trail across backup restore so post-snapshot actions remain auditable
      const preAuditRows = await prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 2500,
      });

      if (!consumePermit(body.confirmationToken, session.id, "restore:" + tier + "/" + file)) return jsonError("Confirmation expired or missing. Review and confirm again.", 409);
      // Take safety pre-restore snapshot before replacing active database
      const preSnap = await createAtomicDbSnapshotGzip();
      if (!preSnap.integrityOk) return jsonError("Safety backup integrity check failed. Restore cancelled.", 409);
      const preName = `pre-restore-${Date.now()}.sqlite.gz`;
      const prePath = path.join(root, "daily", preName);
      fs.writeFileSync(prePath, preSnap.gzBuffer, { mode: 0o600 });

      const targetDb = resolveDbFilePath();
      await prisma.$disconnect();
      for (const sidecar of [`${targetDb}-wal`, `${targetDb}-shm`, `${targetDb}-journal`]) {
        fs.rmSync(sidecar, { force: true });
      }
      fs.copyFileSync(tmpVerify, targetDb);
      fs.rmSync(tmpVerify, { force: true });
      await prisma.$connect();

      const restoredAuditIds = new Set(
        (await prisma.auditLog.findMany({ select: { id: true } })).map((r) => r.id)
      );
      const missingAuditRows = preAuditRows.filter((r) => !restoredAuditIds.has(r.id));
      if (missingAuditRows.length > 0) {
        const validUserIds = new Set((await prisma.user.findMany({ select: { id: true } })).map((u) => u.id));
        await prisma.$transaction(
          missingAuditRows.map((r) =>
            prisma.auditLog.create({
              data: {
                id: r.id,
                actorId: r.actorId && validUserIds.has(r.actorId) ? r.actorId : null,
                actorName: r.actorName,
                actorRole: r.actorRole,
                operation: r.operation,
                action: r.action,
                entity: r.entity,
                entityId: r.entityId,
                details: r.details,
                beforeData: r.beforeData,
                afterData: r.afterData,
                changesSummary: r.changesSummary,
                ipAddress: r.ipAddress,
                userAgent: r.userAgent,
                systemName: r.systemName,
                riskLevel: r.riskLevel,
                path: r.path,
                createdAt: r.createdAt,
              },
            })
          )
        );
      }

      await recordAudit(
        session,
        "DATABASE_RESTORED",
        "Backup",
        file,
        `Restored SQLite database from ${tier}/${file} (pre-restore safety copy: ${preName}; preserved ${missingAuditRows.length} recent audit entries).`,
        {
          operation: "SYSTEM",
          before: { preRestoreSnapshot: preName },
          after: { restoredFrom: `${tier}/${file}`, preservedAuditRows: missingAuditRows.length },
        }
      );

      return jsonOk({
        ok: true,
        restoredFrom: `${tier}/${file}`,
        safetyCopy: preName,
        backups: listBackups(root),
      });
    }

    if (action === "email_backup") {
      if (!mailConfigured()) {
        return jsonError(
          "Off-server email backup needs free SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) set in /etc/school-erp.env.",
          400
        );
      }
      const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
      const recipient = (cfg?.email && /@/.test(cfg.email) ? cfg.email : session.email).trim();
      const [dbSnap, zipSnap] = await Promise.all([
        createAtomicDbSnapshotGzip(),
        generateAllExportZip(),
      ]);
      const dateStamp = todayISO();
      const ok = await sendMail(
        recipient,
        `[${cfg?.schoolName || "Dilip Central Academy"}] Verified Daily Off-Server Backup — ${dateStamp}`,
        `Attached is the verified SQLite database snapshot (${Math.round(dbSnap.gzBuffer.length / 1024)} KB) and 15-file CSV/JSON archive (${Math.round(zipSnap.buffer.length / 1024)} KB).\nSQLite integrity check: ${dbSnap.integrityOk ? "OK" : "CHECK"}\nSHA-256 (DB): ${dbSnap.sha256}`,
        undefined,
        [
          {
            filename: `school-erp-${dateStamp}.sqlite.gz`,
            content: dbSnap.gzBuffer,
            contentType: "application/gzip",
          },
          {
            filename: `school-erp-export-${dateStamp}.zip`,
            content: zipSnap.buffer,
            contentType: "application/zip",
          },
        ]
      );
      if (!ok) return jsonError("Failed to send backup email. Check SMTP settings.", 500);
      await recordAudit(
        session,
        "BACKUP_EMAILED",
        "Backup",
        recipient,
        `Emailed verified DB.gz + Export ZIP off-server copy to ${recipient}.`
      );
      return jsonOk({ ok: true, recipient });
    }

    if (action !== "run_now") {
      return jsonError("Unsupported backup action.", 400);
    }

    const root = resolveBackupRoot();
    const dailyDir = path.join(root, "daily");
    const weeklyDir = path.join(root, "weekly");
    const monthlyDir = path.join(root, "monthly");
    fs.mkdirSync(dailyDir, { recursive: true });
    fs.mkdirSync(weeklyDir, { recursive: true });
    fs.mkdirSync(monthlyDir, { recursive: true });

    const now = new Date();
    const dateStamp = todayISO();
    const timeStamp = `${dateStamp}_${String(now.getUTCHours()).padStart(2, "0")}${String(
      now.getUTCMinutes()
    ).padStart(2, "0")}${String(now.getUTCSeconds()).padStart(2, "0")}`;

    const [dbSnap, zipSnap] = await Promise.all([
      createAtomicDbSnapshotGzip(),
      generateAllExportZip(),
    ]);

    const dbName = `school-erp-${timeStamp}.sqlite.gz`;
    const zipName = `school-erp-export-${timeStamp}.zip`;
    const dbPath = path.join(dailyDir, dbName);
    const zipPath = path.join(dailyDir, zipName);

    fs.writeFileSync(dbPath, dbSnap.gzBuffer, { mode: 0o600 });
    fs.writeFileSync(`${dbPath}.sha256`, `${dbSnap.sha256}  ${dbName}\n`, { mode: 0o600 });
    fs.writeFileSync(zipPath, zipSnap.buffer, { mode: 0o600 });
    fs.writeFileSync(`${zipPath}.sha256`, `${zipSnap.sha256}  ${zipName}\n`, { mode: 0o600 });

    if (now.getUTCDay() === 0) {
      fs.copyFileSync(dbPath, path.join(weeklyDir, dbName));
    }
    if (now.getUTCDate() === 1) {
      fs.copyFileSync(dbPath, path.join(monthlyDir, dbName));
    }

    pruneDir(dailyDir, 28); // 14 DB + 14 ZIP
    pruneDir(weeklyDir, 8);
    pruneDir(monthlyDir, 12);

    await recordAudit(
      session,
      "SERVER_BACKUP_CREATED",
      "Backup",
      dbName,
      `Verified backup saved (${dbSnap.gzBuffer.length}B DB.gz + ${zipSnap.buffer.length}B Export.zip, integrity:${dbSnap.integrityOk ? "OK" : "WARN"}).`
    );

    let emailedTo: string | null = null;
    if (mailConfigured()) {
      const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
      const recipient = (cfg?.email && /@/.test(cfg.email) ? cfg.email : session.email).trim();
      const sent = await sendMail(
        recipient,
        `[${cfg?.schoolName || "Dilip Central Academy"}] Nightly Off-Server Backup — ${dateStamp}`,
        `Verified DB snapshot (${dbName}) and 15-file ZIP (${zipName}) attached.`,
        undefined,
        [
          { filename: dbName, content: dbSnap.gzBuffer, contentType: "application/gzip" },
          { filename: zipName, content: zipSnap.buffer, contentType: "application/zip" },
        ]
      );
      if (sent) emailedTo = recipient;
    }

    return jsonOk(
      {
        ok: true,
        integrityOk: dbSnap.integrityOk,
        dbFile: dbName,
        zipFile: zipName,
        emailedTo,
        backups: listBackups(root),
      },
      201
    );
  } catch (err) {
    console.error("POST /api/backups error:", err);
    return jsonError("Failed to create server backup.", 500);
  }
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));
