import { registerError } from "@/lib/register-check";
import { createHash } from "node:crypto";
import { safetyBackup } from "@/lib/safety-backup";
import { recordPlacement } from "@/lib/student-history";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { withLock } from "@/lib/lock";
import { jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";
import { docYear, nextAdmissionNos, nextInvoiceNos, lastReceiptSeq } from "@/lib/sequence";
import { invoiceStatus, nextSeriesNo, r2 } from "@/lib/fee-ledger";
import { isISODate, isYearMonth, parseMoney } from "@/lib/money";
import { hashPassword } from "@/lib/password";
import { generateTempPassword } from "@/lib/security";
import { normalizeIndianMobile, sortByClassName } from "@/lib/validation";
import { todayISO } from "@/lib/format";
import { busCapacityError, classCapacityError } from "@/lib/capacity";
import { recordAudit } from "@/lib/audit";

const VALID_TYPES = ["STUDENTS", "OPENING_DUES", "FEE_MEMOS", "LIBRARY_BOOKS"] as const;
const MONEY_MIGRATION_TYPES = ["OPENING_DUES", "FEE_MEMOS"];

export async function GET() {
  const { session, errorResponse } = await forModule("migration")(["ADMIN", "ACCOUNTANT", "PRINCIPAL"]);
  if (errorResponse) return errorResponse;

  try {
    const [batches, classrooms, transportRoutes, counts] = await Promise.all([
      prisma.registerScanBatch.findMany({
        where: session.role === "PRINCIPAL" ? { registerType: { notIn: MONEY_MIGRATION_TYPES } } : {},
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.classroom.findMany({ orderBy: { name: "asc" } }).then(sortByClassName),
      prisma.transportRoute.findMany({ orderBy: { routeCode: "asc" } }),
      Promise.all([
        prisma.studentProfile.count({ where: { enrollmentStatus: "ACTIVE" } }),
        prisma.libraryBook.count(),
        session.role === "PRINCIPAL"
          ? Promise.resolve(0)
          : prisma.invoice.count({ where: { status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } } }),
        session.role === "PRINCIPAL"
          ? Promise.resolve(0)
          : prisma.cautionDeposit.count({ where: { status: "HELD" } }),
      ]),
    ]);

    return jsonOk({
      batches,
      classrooms,
      transportRoutes,
      stats: {
        activeStudents: counts[0],
        libraryBooks: counts[1],
        openInvoices: counts[2],
        heldCautionDeposits: counts[3],
      },
    });
  } catch (err) {
    console.error("GET /api/migration error:", err);
    return jsonError("Failed to fetch register migration workspace.", 500);
  }
}

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await forModule("migration")(["ADMIN", "ACCOUNTANT", "PRINCIPAL"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    const registerType = String(body.registerType || "").toUpperCase();
    const title = String(body.title || "").trim().slice(0, 140) || `${registerType} Register Scan`;
    const extractedText = String(body.extractedText || "").slice(0, 20000);
    const notes = body.notes ? String(body.notes).trim().slice(0, 400) : null;
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const sourceImageDataUrl = String(body.sourceImageDataUrl || "").trim();

    if (!(VALID_TYPES as readonly string[]).includes(registerType)) {
      return jsonError("Invalid register type. Choose Students, Opening Dues, Fee Memos, or Library Books.", 400);
    }
    if (MONEY_MIGRATION_TYPES.includes(registerType) && session.role === "PRINCIPAL") {
      return jsonError("Fee & Ledger migrations are handled by Owner / Admin or Accountant.", 403);
    }
    if (registerType === "STUDENTS" && session.role === "ACCOUNTANT") {
      return jsonError("Student admission register import requires Owner / Admin or Principal.", 403);
    }
    if (registerType === "LIBRARY_BOOKS" && session.role === "ACCOUNTANT") {
      return jsonError("Library accession register import requires Owner / Admin or Principal.", 403);
    }
    if (rows.length === 0 || rows.length > 250) {
      return jsonError("Provide between 1 and 250 verified register rows per import batch.", 400);
    }
    if (
      sourceImageDataUrl &&
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{10,480000}$/.test(sourceImageDataUrl)
    ) {
      return jsonError("Scanned register image preview must be a valid PNG/JPEG under ~350 KB.", 400);
    }

    const requestHash = createHash("sha256").update(JSON.stringify({ registerType, rows })).digest("hex");
    const previous = await prisma.registerScanBatch.findUnique({ where: { requestHash } });
    if (previous) return jsonError("This exact batch was already imported as " + previous.batchNo + ". Check Previous imports before retrying.", 409);
    await safetyBackup("register-import");

    const prefix = `MIG-${docYear()}-`;
    const existingBatches = await prisma.registerScanBatch.findMany({
      where: { batchNo: { startsWith: prefix } },
      select: { batchNo: true },
    });
    const batchNo = nextSeriesNo(existingBatches.map((b) => b.batchNo), prefix);

    const classrooms = await prisma.classroom.findMany();
    const classByNorm = new Map(
      classrooms.map((c) => [c.name.toLowerCase().replace(/[^a-z0-9]/g, ""), c])
    );
    const routes = await prisma.transportRoute.findMany();
    const routeByCode = new Map(routes.map((r) => [r.routeCode.toUpperCase(), r]));

    const findClassroom = (raw: string) => {
      const n = String(raw || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!n) return null;
      return classByNorm.get(n) || null;
    };

    const today = todayISO();
    const skipped: Array<{ row: number; reason: string }> = [];
    let importedCount = 0;

    const batch = await prisma.$transaction(
      async (tx) => {
        if (registerType === "STUDENTS") {
          const allStu = await tx.studentProfile.findMany({ select: { admissionNo: true } });
          const usedAdm = new Set(allStu.map((s) => s.admissionNo.toUpperCase()));
          const autoNos = await nextAdmissionNos(rows.length, undefined, tx);
          let autoIdx = 0;

          for (let i = 0; i < rows.length; i++) {
            const rawRow = rows[i];
            if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) {
              skipped.push({ row: i + 1, reason: "Invalid row format" });
              continue;
            }
            const r = rawRow as Record<string, unknown>;
            const name = String(r.name || "").trim().slice(0, 80);
            if (name.length < 2) {
              skipped.push({ row: i + 1, reason: "Missing student name" });
              continue;
            }
            const rawAdm = String(r.admissionNo || "").trim().toUpperCase();
            if (rawAdm && usedAdm.has(rawAdm)) {
              skipped.push({ row: i + 1, reason: `Admission No ${rawAdm} already exists` });
              continue;
            }
            const admissionNo = rawAdm || autoNos[autoIdx++];
            usedAdm.add(admissionNo);
            const email = `${admissionNo.toLowerCase().replace(/[^a-z0-9-]/g, "")}@dca-mandu.edu.in`;
            const existingEmail = await tx.user.findUnique({ where: { email }, select: { id: true } });
            if (existingEmail) {
              skipped.push({ row: i + 1, reason: `User email for ${admissionNo} already exists` });
              continue;
            }
            const cls = findClassroom(String(r.className || ""));
            if (!cls) {
              skipped.push({ row: i + 1, reason: "Class and section not found. Use the exact class name." }); continue;
            }
            if (r.phone && !normalizeIndianMobile(String(r.phone))) {
              skipped.push({ row: i + 1, reason: "Invalid guardian mobile number" }); continue;
            }
            if (r.busRouteCode && !routeByCode.has(String(r.busRouteCode).trim().toUpperCase())) {
              skipped.push({ row: i + 1, reason: "Bus route not found" }); continue;
            }
            const phoneNorm = r.phone ? normalizeIndianMobile(String(r.phone)) || String(r.phone).slice(0, 20) : null;
            const route = r.busRouteCode ? routeByCode.get(String(r.busRouteCode).trim().toUpperCase()) : null;
            const hasDueField = r.openingDue !== undefined && r.openingDue !== null && String(r.openingDue).trim() !== "";
            const parsedDue = hasDueField ? parseMoney(r.openingDue, { allowZero: true }) : 0;
            if (parsedDue === null) {
              skipped.push({ row: i + 1, reason: "Invalid or negative openingDue amount" });
              continue;
            }
            if (cls) {
              const clsCapErr = await classCapacityError(cls.id, undefined, tx);
              if (clsCapErr) {
                skipped.push({ row: i + 1, reason: clsCapErr });
                continue;
              }
            }
            if (route) {
              const busCapErr = await busCapacityError(route.id, undefined, tx);
              if (busCapErr) {
                skipped.push({ row: i + 1, reason: busCapErr });
                continue;
              }
            }
            const openingDue = parsedDue;

            const user = await tx.user.create({
              data: {
                email,
                name,
                role: "STUDENT",
                phone: phoneNorm,
                passwordHash: hashPassword(generateTempPassword()),
                mustChangePassword: true,
              },
            });
            const stu = await tx.studentProfile.create({
              data: {
                userId: user.id,
                admissionNo,
                fatherName: r.fatherName ? String(r.fatherName).trim().slice(0, 80) : null,
                guardianName: r.fatherName ? String(r.fatherName).trim().slice(0, 80) : null,
                guardianPhone: phoneNorm,
                gender: String(r.gender || "Male").slice(0, 20),
                category: String(r.category || "GENERAL").toUpperCase().slice(0, 20),
                classroomId: cls?.id || null,
                transportRouteId: route?.id || null,
                studentType: "EXISTING",
                enrollmentStatus: "ACTIVE",
              },
            });
            await recordPlacement(tx, session.id, stu, "IMPORTED");
            if (openingDue > 0) {
              const [invNo] = await nextInvoiceNos(1, `INV-MIG-`, tx);
              await tx.invoice.create({
                data: {
                  invoiceNo: invNo,
                  studentId: stu.id,
                  title: `Opening Paper Register Arrears (${batchNo})`,
                  category: "OTHER",
                  billingMonth: today.slice(0, 7),
                  amount: openingDue,
                  paidAmount: 0,
                  dueDate: today,
                  status: "UNPAID",
                  items: {
                    create: [{ head: `Migrated Arrears (${title})`, category: "OTHER", amount: openingDue }],
                  },
                },
              });
            }
            importedCount++;
          }
        } else if (registerType === "OPENING_DUES" || registerType === "FEE_MEMOS") {
          const allStudents = await tx.studentProfile.findMany({
            include: { user: { select: { name: true } } },
          });
          const byAdm = new Map(allStudents.map((s) => [s.admissionNo.toUpperCase(), s]));
          const byName = new Map<string, (typeof allStudents)[number] | "AMBIGUOUS">();
          for (const s of allStudents) {
            const k = s.user.name.trim().toLowerCase();
            byName.set(k, byName.has(k) ? "AMBIGUOUS" : s);
          }
          let invNos = await nextInvoiceNos(rows.length, `INV-MIG-`, tx);
          let invIdx = 0;
          let paySeq = await lastReceiptSeq(tx);

          for (let i = 0; i < rows.length; i++) {
            const rawRow = rows[i];
            if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) {
              skipped.push({ row: i + 1, reason: "Invalid row format" });
              continue;
            }
            const r = rawRow as Record<string, unknown>;
            const admKey = String(r.admissionNo || "").trim().toUpperCase();
            const nameKey = String(r.studentName || "").trim().toLowerCase();
            const matchedByName = nameKey ? byName.get(nameKey) : undefined;
            const stu = admKey ? byAdm.get(admKey) : matchedByName && matchedByName !== "AMBIGUOUS" ? matchedByName : undefined;
            if (!stu) {
              skipped.push({
                row: i + 1,
                reason: matchedByName === "AMBIGUOUS" ? `Ambiguous student name "${r.studentName}" — specify Admission No.` : `Student not found (${admKey || r.studentName || "blank"})`,
              });
              continue;
            }
            const reason = registerError(registerType, r);
            if (reason) { skipped.push({ row: i + 1, reason }); continue; }
            const amt = parseMoney(r.amount);
            const paidAmt = parseMoney(r.paidAmount ?? 0, { allowZero: true });
            if (amt === null || paidAmt === null || paidAmt > amt) {
              skipped.push({ row: i + 1, reason: "Invalid billed or paid amount" });
              continue;
            }

            const memoNo = String(r.memoNo || "").trim().toUpperCase();
            if (registerType === "FEE_MEMOS" && !memoNo) {
              skipped.push({ row: i + 1, reason: "Original paper memo number is required" }); continue;
            }
            if (registerType === "FEE_MEMOS" && memoNo) {
              const dupMemo = await tx.payment.findFirst({ where: { reference: `MEMO-${memoNo}` }, select: { id: true } });
              if (dupMemo) {
                skipped.push({ row: i + 1, reason: `Paper Memo ${memoNo} already imported` });
                continue;
              }
            }

            if ((r.date && !isISODate(r.date)) || (r.dueDate && !isISODate(r.dueDate)) || (r.billingMonth && !isYearMonth(r.billingMonth))) {
              skipped.push({ row: i + 1, reason: "Invalid date or billing month" }); continue;
            }
            const rowDate = isISODate(r.date) ? String(r.date) : isISODate(r.dueDate) ? String(r.dueDate) : today;
            const billingMonth = isYearMonth(r.billingMonth) ? String(r.billingMonth) : rowDate.slice(0, 7);
            const rowTitle = String(r.title || (registerType === "FEE_MEMOS" ? `Paper Fee Memo ${memoNo || i + 1}` : "Opening Paper Register Arrears")).slice(0, 120);
            const method = String(r.method ?? "CASH").trim().toUpperCase();

            const inv = await tx.invoice.create({
              data: {
                invoiceNo: invNos[invIdx++] || `INV-MIG-${Date.now()}-${i}`,
                studentId: stu.id,
                title: rowTitle,
                category: registerType === "FEE_MEMOS" ? "TUITION" : "OTHER",
                billingMonth,
                amount: amt,
                paidAmount: paidAmt,
                dueDate: rowDate,
                status: invoiceStatus({ amount: amt, discount: 0, lateFine: 0, paidAmount: paidAmt, dueDate: rowDate, status: "UNPAID" }),
                items: {
                  create: [{ head: rowTitle, category: registerType === "FEE_MEMOS" ? "TUITION" : "OTHER", amount: amt }],
                },
              },
            });

            if (paidAmt > 0) {
              paySeq++;
              await tx.payment.create({
                data: {
                  receiptNo: `RCPT-${docYear()}-${paySeq}`,
                  invoiceId: inv.id,
                  amount: paidAmt,
                  method,
                  reference: memoNo ? `MEMO-${memoNo}` : `MIG-${batchNo}-${i + 1}`,
                  paidAt: new Date(`${rowDate}T12:00:00.000+05:30`),
                  recordedById: session.id,
                },
              });
            }
            importedCount++;
          }
          void invNos;
        } else if (registerType === "LIBRARY_BOOKS") {
          const existingBooks = await tx.libraryBook.findMany({ select: { accessionNo: true } });
          const usedAcc = new Set(existingBooks.map((b) => b.accessionNo.toUpperCase()));
          let maxNum = existingBooks.reduce((m, r) => {
            const n = parseInt(r.accessionNo.replace(/^LIB-JH-/i, ""), 10);
            return Number.isFinite(n) && n > m ? n : m;
          }, 1000);

          for (let i = 0; i < rows.length; i++) {
            const rawRow = rows[i];
            if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) {
              skipped.push({ row: i + 1, reason: "Invalid row format" });
              continue;
            }
            const r = rawRow as Record<string, unknown>;
            const bookTitle = String(r.title || "").trim().slice(0, 160);
            const author = String(r.author || "Unknown Author").trim().slice(0, 120);
            const rawCopies = r.totalCopies === undefined || r.totalCopies === "" ? 1 : Number(r.totalCopies);
            if (!Number.isInteger(rawCopies) || rawCopies < 1 || rawCopies > 500) {
              skipped.push({ row: i + 1, reason: "Invalid copy count (must be integer 1–500)" });
              continue;
            }
            const copies = rawCopies;
            if (bookTitle.length < 2) {
              skipped.push({ row: i + 1, reason: "Missing book title" });
              continue;
            }
            let acc = String(r.accessionNo || "").trim().toUpperCase();
            if (acc && usedAcc.has(acc)) {
              skipped.push({ row: i + 1, reason: `Accession ${acc} already exists` });
              continue;
            }
            if (!acc) {
              maxNum++;
              acc = `LIB-JH-${maxNum}`;
            }
            usedAcc.add(acc);
            await tx.libraryBook.create({
              data: {
                accessionNo: acc,
                title: bookTitle,
                author,
                category: String(r.category || "General").slice(0, 60),
                shelf: r.shelf ? String(r.shelf).slice(0, 40) : null,
                totalCopies: copies,
                availableCopies: copies,
              },
            });
            importedCount++;
          }
        }

        return tx.registerScanBatch.create({
          data: {
            batchNo,
            requestHash: importedCount > 0 ? requestHash : null,
            registerType,
            title,
            sourceImageDataUrl,
            extractedText,
            parsedCount: rows.length,
            importedCount,
            skippedCount: skipped.length,
            status: "IMPORTED",
            notes,
            importedById: session.id,
            importedByName: session.name,
          },
        });
      },
      { timeout: 30000 }
    );

    await recordAudit(
      session,
      "REGISTER_MIGRATION_IMPORTED",
      "RegisterScanBatch",
      batch.id,
      `Imported ${importedCount}/${rows.length} row(s) from ${registerType} register "${title}" (${batchNo}${skipped.length ? `, ${skipped.length} skipped` : ""}).`,
      { operation: "CREATE", after: { batchNo, registerType, parsedCount: rows.length, importedCount, skippedCount: skipped.length } }
    );

    return jsonOk({ batch, importedCount, skippedCount: skipped.length, skipped }, 201);
  } catch (err) {
    console.error("POST /api/migration error:", err);
    return jsonError("Failed to import register migration batch.", 500);
  }
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));
