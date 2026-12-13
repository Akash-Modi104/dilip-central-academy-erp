import { decimal, whole } from "@/lib/form-values";
import { withLock } from "@/lib/lock";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { paperRecordedTotal } from "@/lib/fee-card";
import { parseMoney, isISODate, isYearMonth, FEE_CATEGORIES, EXPENSE_CATEGORIES, PAY_METHODS, STRUCTURE_FREQUENCIES, STRUCTURE_APPLICABLE_TO, GST_RATES } from "@/lib/money";
import { docYear, lastInvoiceSeq, lastReceiptSeq, nextAdmissionNos, nextInvoiceNos } from "@/lib/sequence";
import { invoiceNetPayable, todayISO } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { sortByClassName } from "@/lib/validation";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";
import { runLateFines, runMonthlyInvoices, runReminders } from "@/lib/fee-jobs";
import { StaleInvoiceError, invoiceStatus, nextSeriesNo, r2 } from "@/lib/fee-ledger";
import { withCurrentFeeReminderMessage } from "@/lib/fee-reminders";

interface LineItemInput {
  head: string;
  category?: string;
  amount: number;
  gstRate?: number;
  gstAmount?: number;
  catalogItemId?: string | null;
}

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")([
    "ADMIN",
    "ACCOUNTANT",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const format = request.nextUrl.searchParams.get("format") || "";
    const today = todayISO();
    const todayStart = new Date(`${today}T00:00:00.000+05:30`);
    const cfgForSession = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
    const sessionYear = parseInt(String(cfgForSession?.academicSession || today.slice(0, 4)).slice(0, 4), 10) || Number(today.slice(0, 4));
    const sessionStart = new Date(`${sessionYear}-04-01T00:00:00.000+05:30`);

    const [
      schoolConfig,
      feeStructures,
      invoices,
      reminders,
      expenses,
      students,
      classrooms,
      todayPayments,
      todayReversedPayments,
      todayRefunds,
      todayDeposits,
    ] = await Promise.all([
      prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      prisma.feeStructure.findMany({ orderBy: { title: "asc" } }),
      prisma.invoice.findMany({
        // This session's invoices + any older ones still unpaid (keeps the page fast as years pass)
        where: {
          OR: [
            { createdAt: { gte: sessionStart } },
            { status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
          ],
        },
        include: {
          student: {
            include: {
              user: { select: { name: true, email: true } },
              classroom: true,
              transportRoute: true,
            },
          },
          items: true,
          payments: { orderBy: { paidAt: "desc" } },
          reminders: { orderBy: { sentAt: "desc" }, take: 1 },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.feeReminder.findMany({
        include: {
          invoice: { select: { invoiceNo: true, title: true } },
          student: { include: { user: { select: { name: true } } } },
        },
        orderBy: { sentAt: "desc" },
        take: 40,
      }),
      prisma.expenseRecord.findMany({ orderBy: { expenseDate: "desc" } }),
      Promise.resolve([]), // students are searched per request now (see /api/students/search)

      prisma.classroom.findMany({ orderBy: { name: "asc" } }).then(sortByClassName),
      prisma.payment.findMany({
        where: {
          paidAt: { gte: todayStart },
          status: "ACTIVE",
          OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }],
        },
        include: {
          invoice: {
            select: {
              invoiceNo: true,
              student: { select: { user: { select: { name: true } } } },
            },
          },
        },
        orderBy: { paidAt: "desc" },
      }),
      prisma.payment.findMany({
        where: { status: "REVERSED", reversedAt: { gte: todayStart } },
        select: { amount: true, advanceCredited: true },
      }),
      prisma.refund.findMany({
        where: { kind: "WALLET_REFUND", createdAt: { gte: todayStart } },
        select: { amount: true, method: true },
      }),
      prisma.bankDeposit.findMany({
        where: { depositDate: today },
        select: { cashAmount: true },
      }),
    ]);

    if (format === "csv") {
      const header = [
        "InvoiceNo",
        "AdmissionNo",
        "Student",
        "Class",
        "BillingMonth",
        "Title",
        "GrossAmount",
        "Discount",
        "LateFine",
        "NetPayable",
        "PaidAmount",
        "Balance",
        "DueDate",
        "Status",
      ].join(",");
      const rows = invoices.map((inv) => {
        const net = inv.status === "VOID" ? 0 : invoiceNetPayable(inv);
        const bal = inv.status === "VOID" ? 0 : Math.max(0, net - inv.paidAmount);
        return [
          inv.invoiceNo,
          inv.student.admissionNo,
          `"${inv.student.user.name.replace(/"/g, '""')}"`,
          `"${inv.student.classroom?.name || ""}"`,
          inv.billingMonth || "",
          `"${inv.title.replace(/"/g, '""')}"`,
          inv.amount,
          inv.discount,
          inv.lateFine,
          net,
          inv.paidAmount,
          bal,
          inv.dueDate,
          inv.status,
        ].join(",");
      });
      await recordAudit(
        session,
        "FEE_LEDGER_CSV_EXPORTED",
        "Invoice",
        null,
        `Exported Fee Collection & Defaulters CSV (${rows.length} invoice row(s)).`,
        { operation: "EXPORT" }
      );
      return new NextResponse([header, ...rows].join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="fee-collection-ledger.csv"',
        },
      });
    }

    const activeInvoices = invoices.filter((inv) => inv.status !== "VOID");
    const grossBilled = r2(activeInvoices.reduce((s, inv) => s + inv.amount, 0));
    const totalConcessions = r2(activeInvoices.reduce((s, inv) => s + inv.discount, 0));
    const totalLateFines = r2(activeInvoices.reduce((s, inv) => s + inv.lateFine, 0));
    const totalBilled = activeInvoices.reduce(
      (s, inv) => s + invoiceNetPayable(inv),
      0
    );
    // "Collected" = money received through this system. Paper-register entries are shown separately.
    const paperRecorded = await paperRecordedTotal();
    const totalCollected = r2(activeInvoices.reduce((s, inv) => s + inv.paidAmount, 0) - paperRecorded);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

    const counterPayments = todayPayments.filter((p) => p.method !== "ADVANCE_CREDIT" && p.method !== "PAPER_RECORD");
    const byMethod = counterPayments.reduce<Record<string, number>>((acc, p) => {
      acc[p.method] = r2((acc[p.method] || 0) + p.amount + (p.advanceCredited || 0));
      return acc;
    }, {});
    const cashInToday = byMethod.CASH || 0;
    const digitalInToday = r2(
      (byMethod.UPI || 0) + (byMethod.BANK_TRANSFER || 0) + (byMethod.CHEQUE || 0) + (byMethod.DD || 0) + (byMethod.CARD || 0)
    );
    const todayExpensesList = expenses.filter((e) => e.expenseDate === today);
    const totalExpensesToday = r2(todayExpensesList.reduce((s, e) => s + e.amount, 0));
    const cashExpensesToday = r2(todayExpensesList.filter((e) => e.method === "CASH").reduce((s, e) => s + e.amount, 0));
    const totalRefundsToday = r2(todayRefunds.reduce((s, r) => s + r.amount, 0));
    const cashRefundsToday = r2(todayRefunds.filter((r) => r.method === "CASH").reduce((s, r) => s + r.amount, 0));
    const cashDepositedToday = r2(todayDeposits.reduce((s, d) => s + d.cashAmount, 0));
    const netCashInDrawerToday = r2(cashInToday - cashExpensesToday - cashRefundsToday - cashDepositedToday);
    const reversedTodayCount = todayReversedPayments.length;
    const reversedTodayAmount = r2(todayReversedPayments.reduce((s, p) => s + p.amount + (p.advanceCredited || 0), 0));

    // Head-wise breakdown across active non-waived invoices (net of 100% RTE waivers, incl. late fines)
    const headTotals: Record<string, { billed: number; count: number }> = {};
    for (const inv of activeInvoices) {
      const net = invoiceNetPayable(inv);
      if (net <= 0) continue;
      if (inv.items.length > 0) {
        for (const it of inv.items) {
          const cat = it.category || "OTHER";
          if (!headTotals[cat]) headTotals[cat] = { billed: 0, count: 0 };
          headTotals[cat].billed = r2(headTotals[cat].billed + it.amount);
          headTotals[cat].count += 1;
        }
      } else {
        const cat = inv.category || "OTHER";
        if (!headTotals[cat]) headTotals[cat] = { billed: 0, count: 0 };
        headTotals[cat].billed = r2(headTotals[cat].billed + inv.amount);
        headTotals[cat].count += 1;
      }
      if (inv.lateFine > 0) {
        if (!headTotals.FINE) headTotals.FINE = { billed: 0, count: 0 };
        headTotals.FINE.billed = r2(headTotals.FINE.billed + inv.lateFine);
        headTotals.FINE.count += 1;
      }
    }

    // Class-wise collection breakdown
    const classTotals: Record<
      string,
      { className: string; billed: number; collected: number; pending: number; invoiceCount: number }
    > = {};
    for (const inv of activeInvoices) {
      const cName = inv.student.classroom?.name || "Unassigned";
      if (!classTotals[cName]) {
        classTotals[cName] = {
          className: cName,
          billed: 0,
          collected: 0,
          pending: 0,
          invoiceCount: 0,
        };
      }
      const net = invoiceNetPayable(inv);
      classTotals[cName].billed += net;
      classTotals[cName].collected += inv.paidAmount;
      classTotals[cName].pending += Math.max(0, net - inv.paidAmount);
      classTotals[cName].invoiceCount += 1;
    }

    return jsonOk({
      schoolConfig,
      feeStructures,
      reminders: reminders.map(withCurrentFeeReminderMessage),
      expenses,
      classrooms,
      analytics: {
        headWise: Object.entries(headTotals).map(([category, v]) => ({
          category,
          ...v,
        })),
        classWise: Object.values(classTotals),
      },
      dailyCollection: {
        date: today,
        total: r2(counterPayments.reduce((s, p) => s + p.amount + (p.advanceCredited || 0), 0)),
        count: counterPayments.length,
        byMethod,
        cashInToday,
        digitalInToday,
        totalExpensesToday,
        expensesTodayCount: todayExpensesList.length,
        cashExpensesToday,
        totalRefundsToday,
        cashRefundsToday,
        cashDepositedToday,
        netCashInDrawerToday,
        reversedTodayCount,
        reversedTodayAmount,
        payments: counterPayments.map((p) => ({
          ...p,
          amount: r2(p.amount + (p.advanceCredited || 0)),
        })),
      },
      summary: {
        grossBilled,
        totalConcessions,
        totalLateFines,
        activeInvoiceCount: activeInvoices.length,
        totalBilled,
        totalCollected,
        paperRecorded,
        outstanding: Math.max(0, r2(totalBilled - totalCollected - paperRecorded)),
        dueCount: invoices.filter((inv) => ["UNPAID", "PARTIAL", "OVERDUE"].includes(inv.status) && invoiceNetPayable(inv) - inv.paidAmount > 0.005).length,
        totalExpenses,
        expenseCount: expenses.length,
      },
    });
  } catch (err) {
    if (err instanceof SyntaxError) return jsonError("The request was not valid. Refresh the page and try again.", 400);
    console.error("GET /api/fees error:", err);
    return jsonError("Failed to fetch fee records.", 500);
  }
}

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")([
    "ADMIN",
    "ACCOUNTANT",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "create_invoice");

    if (action === "create_expense") {
      const title = String(body.title || "").trim().slice(0, 120);
      const amount = parseMoney(body.amount);
      const paidTo = String(body.paidTo || "").trim().slice(0, 120);
      const category = String(body.category || "OTHER").toUpperCase();
      const method = String(body.method || "UPI").toUpperCase();
      const expenseDate =
        body.expenseDate === undefined ? todayISO() : String(body.expenseDate || "").trim();
      if (!title || !paidTo || amount === null) {
        return jsonError("Title, payee, and valid positive amount (up to ₹1,00,00,000) are required.", 400);
      }
      if (!isISODate(expenseDate)) {
        return jsonError("Expense date must be a valid YYYY-MM-DD date.", 400);
      }
      if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) {
        return jsonError("Unsupported expense category.", 400);
      }
      if (!(PAY_METHODS as readonly string[]).includes(method)) {
        return jsonError("Unsupported payment method.", 400);
      }
      if (session.role === "ACCOUNTANT") {
        const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
        const expLimit = cfg?.accountantExpenseLimit ?? 5000;
        if (amount > expLimit) {
          await recordAudit(session, "PERMISSION_LIMIT_DENIED", "ExpenseRecord", null, `Blocked ACCOUNTANT expense "${title}" (Rs.${amount}) above limit Rs.${expLimit}.`, { operation: "AUTH", riskLevel: "HIGH" });
          return jsonError(`Accountant limit: expenses above ₹${expLimit} require Owner / Admin approval.`, 403);
        }
      }
      const expense = await prisma.expenseRecord.create({
        data: {
          title,
          category,
          amount,
          paidTo,
          method,
          expenseDate,
          notes: body.notes ? String(body.notes).slice(0, 300) : null,
        },
      });
      await recordAudit(
        session,
        "EXPENSE_RECORDED",
        "ExpenseRecord",
        expense.id,
        `Recorded expense "${title}" for Rs.${amount} paid to ${paidTo}.`,
        { operation: "CREATE", after: { title, category, amount, paidTo, method, expenseDate } }
      );
      return jsonOk({ expense }, 201);
    }

    if (action === "delete_expense") {
      if (session.role !== "ADMIN") {
        return jsonError("Only the Owner / Admin can delete recorded expenses.", 403);
      }
      const id = String(body.id || "");
      const existing = await prisma.expenseRecord.findUnique({ where: { id } });
      if (!existing) return jsonError("Expense record not found.", 404);
      await prisma.expenseRecord.delete({ where: { id } });
      await recordAudit(
        session,
        "EXPENSE_DELETED",
        "ExpenseRecord",
        id,
        `Deleted expense "${existing.title}" (Rs.${existing.amount} to ${existing.paidTo}).`,
        { operation: "DELETE", before: { title: existing.title, category: existing.category, amount: existing.amount, paidTo: existing.paidTo, expenseDate: existing.expenseDate } }
      );
      return jsonOk({ ok: true });
    }

    if (action === "create_structure") {
      if (session.role !== "ADMIN") {
        return jsonError("Only Owner / Admin can create master fee structures.", 403);
      }
      const title = String(body.title || "").trim().slice(0, 120);
      const gradeLevel = String(body.gradeLevel || "All").trim();
      const category = String(body.category || "TUITION").toUpperCase();
      const amount = parseMoney(body.amount);
      const frequency = String(body.frequency || "MONTHLY").toUpperCase();
      const includeTransport = body.includeTransport !== false;
      const dueDay = whole(body.dueDay, 10);
      if (!(dueDay >= 1 && dueDay <= 28)) return jsonError("Due day must be a whole day from 1 to 28.", 400);
      const applicableTo = String(body.applicableTo || "ALL").toUpperCase();
      const gstRate = whole(body.gstRate, 0);
      if (!title || amount === null) {
        return jsonError("Valid fee title and positive amount (up to ₹1,00,00,000) are required.", 400);
      }
      if (!(FEE_CATEGORIES as readonly string[]).includes(category)) {
        return jsonError("Unknown fee category.", 400);
      }
      if (!(STRUCTURE_FREQUENCIES as readonly string[]).includes(frequency)) {
        return jsonError("Frequency must be MONTHLY, QUARTERLY, ANNUAL, or ONE_TIME.", 400);
      }
      if (!(STRUCTURE_APPLICABLE_TO as readonly string[]).includes(applicableTo)) {
        return jsonError("Invalid student template applicability.", 400);
      }
      if (!(GST_RATES as readonly number[]).includes(gstRate)) {
        return jsonError("GST rate must be 0, 5, 12, or 18%.", 400);
      }
      const structure = await prisma.feeStructure.create({
        data: {
          title,
          gradeLevel,
          category,
          amount,
          frequency,
          includeTransport,
          dueDay,
          applicableTo,
          gstRate,
        },
      });
      await recordAudit(
        session,
        "FEE_STRUCTURE_CREATED",
        "FeeStructure",
        structure.id,
        `Added fee structure "${title}" (Rs.${amount}, ${frequency}, for ${applicableTo}${gstRate ? `, GST ${gstRate}%` : ""}).`,
        { operation: "CREATE", after: { title, gradeLevel, category, amount, frequency, applicableTo, gstRate } }
      );
      return jsonOk({ feeStructure: structure }, 201);
    }

    if (action === "update_structure") {
      if (session.role !== "ADMIN") {
        return jsonError("Only Owner / Admin can modify master fee structures.", 403);
      }
      const id = String(body.id || "");
      const title = String(body.title || "").trim().slice(0, 120);
      const category = String(body.category || "TUITION").toUpperCase();
      const frequency = String(body.frequency || "MONTHLY").toUpperCase();
      const amount = parseMoney(body.amount);
      const dueDay = whole(body.dueDay, 10);
      if (!(dueDay >= 1 && dueDay <= 28)) return jsonError("Due day must be a whole day from 1 to 28.", 400);
      const applicableTo = String(body.applicableTo || "ALL").toUpperCase();
      const gstRate = whole(body.gstRate, 0);
      if (!id || !title || amount === null) {
        return jsonError("Valid structure ID, title, and positive amount are required.", 400);
      }
      if (!(FEE_CATEGORIES as readonly string[]).includes(category)) {
        return jsonError("Unknown fee category.", 400);
      }
      if (!(STRUCTURE_FREQUENCIES as readonly string[]).includes(frequency)) {
        return jsonError("Frequency must be MONTHLY, QUARTERLY, ANNUAL, or ONE_TIME.", 400);
      }
      if (!(STRUCTURE_APPLICABLE_TO as readonly string[]).includes(applicableTo)) {
        return jsonError("Invalid student template applicability.", 400);
      }
      if (!(GST_RATES as readonly number[]).includes(gstRate)) {
        return jsonError("GST rate must be 0, 5, 12, or 18%.", 400);
      }
      const exists = await prisma.feeStructure.findUnique({ where: { id } });
      if (!exists) return jsonError("Fee structure not found.", 404);
      const structure = await prisma.feeStructure.update({
        where: { id },
        data: {
          title,
          gradeLevel: String(body.gradeLevel || "All").trim(),
          category,
          amount,
          frequency,
          includeTransport: Boolean(body.includeTransport),
          dueDay,
          applicableTo,
          gstRate,
        },
      });
      await recordAudit(
        session,
        "FEE_STRUCTURE_UPDATED",
        "FeeStructure",
        id,
        `Updated fee structure "${title}" (Rs.${amount}, ${frequency}, ${applicableTo}).`,
        { operation: "UPDATE", before: { ...exists }, after: { ...structure } }
      );
      return jsonOk({ feeStructure: structure });
    }

    if (action === "delete_structure") {
      if (session.role !== "ADMIN") {
        return jsonError("Only Owner / Admin can delete master fee structures.", 403);
      }
      const id = String(body.id || "");
      if (!id) return jsonError("Structure ID is required.", 400);
      const ex = await prisma.feeStructure.findUnique({ where: { id } });
      if (!ex) return jsonError("Fee structure not found.", 404);
      await prisma.feeStructure.delete({ where: { id } });
      await recordAudit(
        session,
        "FEE_STRUCTURE_DELETED",
        "FeeStructure",
        id,
        `Deleted fee structure "${ex.title}" (${ex.gradeLevel}, Rs.${ex.amount}).`,
        { operation: "DELETE", before: { ...ex } }
      );
      return jsonOk({ ok: true });
    }

    if (action === "update_student_concession") {
      if (session.role === "ACCOUNTANT") {
        return jsonError("Only the Owner / Admin can change student RTE or sibling discount profiles.", 403);
      }
      const studentId = String(body.studentId || "");
      const siblingDiscount = decimal(body.siblingDiscount, 0);
      if (!(siblingDiscount >= 0 && siblingDiscount <= 100)) return jsonError("Discount must be between 0 and 100%.", 400);
      const rteQuota = Boolean(body.rteQuota);
      const studentType = body.studentType ? String(body.studentType).toUpperCase() : undefined;
      if (studentType && !["NEW_ADMISSION", "EXISTING", "STAFF_WARD", "HOSTELLER", "DAY_SCHOLAR"].includes(studentType)) {
        return jsonError("Invalid student fee category type.", 400);
      }
      if (!studentId) return jsonError("Student ID is required.", 400);
      const concessionReason = String(body.reason || "").trim();
      if (concessionReason.length < 3) return jsonError("A reason is required for every concession.", 400);
      const beforeStu = await prisma.studentProfile.findUnique({ where: { id: studentId }, select: { siblingDiscount: true, rteQuota: true, studentType: true } });
      const stu = await prisma.studentProfile.update({
        where: { id: studentId },
        data: { siblingDiscount, rteQuota, ...(studentType ? { studentType } : {}) },
      });
      await recordAudit(
        session,
        "STUDENT_CONCESSION_UPDATED",
        "StudentProfile",
        studentId,
        `Updated concession: RTE=${rteQuota}, Discount=${siblingDiscount}%${studentType ? `, Type=${studentType}` : ""}. Reason: ${concessionReason}`,
        { operation: "UPDATE", before: beforeStu, after: { siblingDiscount, rteQuota, studentType: stu.studentType } }
      );
      return jsonOk({ student: stu });
    }

    // "Run now" buttons for the automatic jobs (work even when the nightly switch is off)
    if (action === "auto_apply_late_fines") {
      const r = await runLateFines();
      await recordAudit(session, "LATE_FINES_SYNCED", "Invoice", null,
        `Late fines (${r.mode}) updated on ${r.updated} of ${r.checked} overdue invoices.`);
      return jsonOk({ ok: true, count: r.checked, updatedCount: r.updated });
    }
    if (action === "run_monthly_invoices") {
      const billingMonth = String(body.billingMonth || todayISO().slice(0, 7));
      if (!isYearMonth(billingMonth)) return jsonError("Billing month must be valid YYYY-MM (01–12).", 400);
      const r = await runMonthlyInvoices(billingMonth);
      await recordAudit(session, "MONTHLY_INVOICES_RUN", "Invoice", null, `Monthly invoices for ${billingMonth}: ${r.created} created, ${r.alreadyBilled} already billed, ${r.noFeeStructure} with no fee structure${r.gradesWithoutStructure.length ? ` (${r.gradesWithoutStructure.join(", ")})` : ""}.`);
      return jsonOk({ ok: true, ...r });
    }
    if (action === "run_reminders") {
      const r = await runReminders(session.id);
      await recordAudit(
        session,
        "FEE_REMINDERS_PREPARED",
        "FeeReminder",
        null,
        `Prepared fee reminders: ${r.emailed} emailed, ${r.toSend} queued for WhatsApp.`
      );
      return jsonOk({ ok: true, ...r });
    }

    if (action === "generate_annual_fees") {
      const targetScope = String(body.targetScope || "CLASSROOM"); // STUDENT | CLASSROOM | ALL_SCHOOL
      const classroomId = String(body.classroomId || "");
      const studentId = String(body.studentId || "");
      const academicSession = String(body.academicSession || "2026-27").trim().slice(0, 20);
      const dueDate =
        body.dueDate === undefined ? todayISO() : String(body.dueDate || "").trim();
      const applySiblingDiscount = Boolean(body.applySiblingDiscount);
      const rawHeads = Array.isArray(body.heads) ? body.heads : [];
      const heads: LineItemInput[] = [];
      for (const h of rawHeads as Array<{ head?: unknown; category?: unknown; amount?: unknown }>) {
        const headName = String(h.head || "").trim().slice(0, 120);
        const cat = String(h.category || "ANNUAL").toUpperCase();
        const amt = parseMoney(h.amount);
        if (!headName || amt === null) {
          return jsonError(`Each Annual Fee head must have a name and positive amount up to ₹1,00,00,000.`, 400);
        }
        if (!(FEE_CATEGORIES as readonly string[]).includes(cat)) {
          return jsonError(`Unknown fee category "${cat}" on Annual head.`, 400);
        }
        heads.push({ head: headName, category: cat, amount: amt });
      }

      if (!academicSession) {
        return jsonError("Academic session (e.g. 2026-27) is required.", 400);
      }
      if (!isISODate(dueDate)) {
        return jsonError("Due date must be a valid YYYY-MM-DD date.", 400);
      }
      if (heads.length === 0) {
        return jsonError("At least one positive Annual Fee head is required.", 400);
      }

      const studentWhere: Record<string, unknown> = { enrollmentStatus: "ACTIVE" };
      if (targetScope === "STUDENT") {
        if (!studentId) return jsonError("Student ID is required.", 400);
        studentWhere.id = studentId;
      } else if (targetScope === "CLASSROOM") {
        if (!classroomId) return jsonError("Classroom ID is required.", 400);
        studentWhere.classroomId = classroomId;
      }

      const students = await prisma.studentProfile.findMany({
        where: studentWhere,
        select: { id: true, rteQuota: true, siblingDiscount: true },
      });
      if (students.length === 0) {
        return jsonError("No active students found for selected annual fee scope.", 400);
      }

      const existingAnnual = await prisma.invoice.findMany({
        where: {
          studentId: { in: students.map((s) => s.id) },
          category: "ANNUAL",
          billingMonth: academicSession,
          status: { not: "VOID" },
        },
        select: { studentId: true },
      });
      const dupSet = new Set(existingAnnual.map((e) => e.studentId));
      const eligible = students.filter((s) => !dupSet.has(s.id));
      const skippedCount = students.length - eligible.length;

      if (eligible.length === 0) {
        return jsonError(
          `Duplicate check: all ${students.length} selected student(s) are already billed Annual Fees for Session ${academicSession}.`,
          409
        );
      }

      const gross = r2(heads.reduce((s, h) => s + h.amount, 0));
      const invRows = await prisma.$transaction(async (tx) => {
        const annualNos = await nextInvoiceNos(eligible.length, "INV-ANN-", tx);
        const rowsToInsert = eligible.map((stu, idx) => {
          const disc = stu.rteQuota
            ? gross
            : applySiblingDiscount && stu.siblingDiscount > 0
            ? r2((gross * stu.siblingDiscount) / 100)
            : 0;
          const net = r2(Math.max(0, gross - disc));
          return {
            invoiceNo: annualNos[idx],
            studentId: stu.id,
            title: `Annual & Session Charges (${academicSession})${
              stu.rteQuota ? " (RTE Waiver)" : ""
            }`,
            category: "ANNUAL",
            billingMonth: academicSession,
            amount: gross,
            discount: disc,
            paidAmount: 0,
            dueDate,
            status: net === 0 ? "WAIVED" : invoiceStatus({ amount: gross, discount: disc, lateFine: 0, paidAmount: 0, dueDate, status: "UNPAID" }),
          };
        });

        for (let i = 0; i < rowsToInsert.length; i += 100) {
          await tx.invoice.createMany({ data: rowsToInsert.slice(i, i + 100) });
        }
        const createdInvs = await tx.invoice.findMany({
          where: { invoiceNo: { in: rowsToInsert.map((r) => r.invoiceNo) } },
          select: { id: true },
        });
        const itemData = createdInvs.flatMap((iv) =>
          heads.map((h) => ({
            invoiceId: iv.id,
            head: h.head,
            category: h.category || "ANNUAL",
            amount: h.amount,
          }))
        );
        for (let i = 0; i < itemData.length; i += 100) {
          await tx.invoiceItem.createMany({ data: itemData.slice(i, i + 100) });
        }
        return rowsToInsert;
      });

      await recordAudit(
        session,
        "ANNUAL_FEES_BILLED",
        "Invoice",
        classroomId || studentId || "ALL_SCHOOL",
        `Generated ${invRows.length} Annual Fee invoices (Rs.${gross}/student) for Session ${academicSession} (${skippedCount} skipped duplicate).`
      );
      return jsonOk(
        { count: invRows.length, skippedCount, grossPerStudent: gross },
        201
      );
    }

    if (action === "generate_class_invoices") {
      const classroomId = String(body.classroomId || "");
      const title = String(body.title || "").trim().slice(0, 120);
      const category = String(body.category || "TUITION").toUpperCase();
      const billingMonth = body.billingMonth ? String(body.billingMonth).trim() : null;
      const dueDate = String(body.dueDate || "");
      const includeTaggedTransport = body.includeTaggedTransport !== false;
      const transportMonths = whole(body.transportMonths, 1);
      if (!(transportMonths >= 1 && transportMonths <= 12)) return jsonError("Transport months must be a whole number from 1 to 12.", 400);

      const rawItemsInput =
        Array.isArray(body.items) && body.items.length > 0
          ? body.items
          : [{ head: title, category, amount: body.amount }];

      if (!classroomId || !title || !dueDate) {
        return jsonError("Classroom, title, and due date are required.", 400);
      }
      if (!isISODate(dueDate)) {
        return jsonError("Due date must be a valid YYYY-MM-DD date.", 400);
      }
      if (billingMonth && !isYearMonth(billingMonth)) {
        return jsonError("Billing month must be valid YYYY-MM (01–12).", 400);
      }
      if (!(FEE_CATEGORIES as readonly string[]).includes(category)) {
        return jsonError("Unknown fee category.", 400);
      }

      const rawItems: LineItemInput[] = [];
      for (const it of rawItemsInput as Array<{ head?: unknown; category?: unknown; amount?: unknown }>) {
        const amt = parseMoney(it.amount);
        const itCat = String(it.category || category).toUpperCase();
        const itHead = String(it.head || title).trim().slice(0, 120);
        if (!itHead || amt === null) {
          return jsonError(`Amount for "${itHead || title}" must be a positive number up to ₹1,00,00,000.`, 400);
        }
        if (!(FEE_CATEGORIES as readonly string[]).includes(itCat)) {
          return jsonError(`Unknown fee category "${itCat}" on a line item.`, 400);
        }
        rawItems.push({ head: itHead, category: itCat, amount: amt });
      }
      const baseAmount = r2(rawItems.reduce((s, it) => s + it.amount, 0));
      if (baseAmount <= 0) {
        return jsonError("Total fee amount must be positive.", 400);
      }

      const students = await prisma.studentProfile.findMany({
        where: { classroomId, enrollmentStatus: "ACTIVE" },
        include: { transportRoute: true },
      });
      if (students.length === 0) {
        return jsonError(
          "No active students found in the selected classroom.",
          400
        );
      }

      // Duplicate billing check for billingMonth + category
      const existingMonthly = billingMonth
        ? await prisma.invoice.findMany({
            where: {
              studentId: { in: students.map((s) => s.id) },
              billingMonth,
              category,
              status: { not: "VOID" },
            },
            select: { studentId: true },
          })
        : [];
      const alreadyBilledSet = new Set(existingMonthly.map((e) => e.studentId));
      const eligibleStudents = students.filter(
        (s) => !alreadyBilledSet.has(s.id)
      );
      const skippedCount = students.length - eligibleStudents.length;

      if (eligibleStudents.length === 0) {
        return jsonError(
          `Duplicate check: all ${students.length} students in this class are already billed for ${billingMonth} (${category}).`,
          409
        );
      }

      const monthlyNos = await nextInvoiceNos(eligibleStudents.length);
      let transportAddedCount = 0;

      await prisma.$transaction(
        eligibleStudents.map((stu, idx) => {
          const lineItems: LineItemInput[] = rawItems.map((it) => ({
            head: String(it.head),
            category: String(it.category || category),
            amount: Number(it.amount),
          }));

          let transportAmt = 0;
          if (includeTaggedTransport && stu.transportRoute) {
            transportAmt = stu.transportRoute.monthlyFee * transportMonths;
            transportAddedCount++;
            lineItems.push({
              head: `Transport Fee — ${stu.transportRoute.routeCode} (${stu.transportRoute.routeName})${transportMonths > 1 ? ` x${transportMonths}m` : ""}`,
              category: "TRANSPORT",
              amount: transportAmt,
            });
          }

          const gross = baseAmount + transportAmt;
          const disc = stu.rteQuota
            ? gross
            : stu.siblingDiscount > 0
            ? Math.round((baseAmount * stu.siblingDiscount) / 100)
            : 0;
          const net = Math.max(0, gross - disc);

          const suffixParts: string[] = [];
          if (stu.transportRoute && includeTaggedTransport) {
            suffixParts.push(stu.transportRoute.routeCode);
          }
          if (stu.rteQuota) suffixParts.push("RTE Waiver");
          else if (disc > 0)
            suffixParts.push(`${stu.siblingDiscount}% Sibling Disc.`);

          const finalTitle =
            suffixParts.length > 0
              ? `${title} (${suffixParts.join(", ")})`
              : title;

          return prisma.invoice.create({
            data: {
              invoiceNo: monthlyNos[idx],
              studentId: stu.id,
              title: finalTitle,
              category,
              billingMonth,
              amount: gross,
              discount: disc,
              paidAmount: 0,
              dueDate,
              status: net === 0 ? "WAIVED" : "UNPAID",
              items: { create: lineItems },
            },
          });
        })
      );

      await recordAudit(
        session,
        "BULK_INVOICE_GENERATED",
        "Invoice",
        classroomId,
        `Generated ${eligibleStudents.length} itemized invoices for "${title}" (${transportAddedCount} with tagged bus fee, ${skippedCount} skipped duplicate).`
      );
      return jsonOk(
        {
          count: eligibleStudents.length,
          skippedCount,
          transportAddedCount,
        },
        201
      );
    }

    // Single student invoice (with duplicate guard, RTE check, tagged transport, advance credit)
    const studentId = String(body.studentId || "");
    const title = String(body.title || "").trim();
    const category = String(body.category || "TUITION");
    const billingMonth = body.billingMonth ? String(body.billingMonth).trim() : null;
    if (billingMonth && !isYearMonth(billingMonth)) {
      return jsonError("Billing month must be valid YYYY-MM (01–12).", 400);
    }
    const dueDate = String(body.dueDate || "");
    const includeTaggedTransport = Boolean(body.includeTaggedTransport);
    const applyAdvanceCredit = Boolean(body.applyAdvanceCredit);
    const allowDuplicate = Boolean(body.allowDuplicate);
    const rawPayer = body.payerType === undefined ? "PARENT" : String(body.payerType).toUpperCase();
    if (rawPayer !== "PARENT" && rawPayer !== "SPONSOR") {
      return jsonError("Payer type must be PARENT or SPONSOR.", 400);
    }
    const payerType = rawPayer;
    const sponsorName = payerType === "SPONSOR" ? String(body.sponsorName || "").trim().slice(0, 120) || null : null;
    if (payerType === "SPONSOR" && !sponsorName) {
      return jsonError("Sponsor / Scholarship funder name is required when billed to Sponsor.", 400);
    }

    const rawItems: LineItemInput[] =
      Array.isArray(body.items) && body.items.length > 0
        ? body.items
        : [{ head: title, category, amount: decimal(body.amount) }];

    if (!studentId || !title || !dueDate) {
      return jsonError("Student, title, and due date are required.", 400);
    }
    if (!isISODate(dueDate)) return jsonError("Due date is not a valid date.", 400);
    if (title.length > 120) return jsonError("Title is too long (max 120 characters).", 400);
    if (!(FEE_CATEGORIES as readonly string[]).includes(category)) return jsonError("Unknown fee category.", 400);
    for (const it of rawItems) {
      const amt = parseMoney(it.amount);
      if (amt === null) return jsonError(`Amount for "${String(it.head || title)}" must be a positive number up to ₹1,00,00,000.`, 400);
      if (it.category && !(FEE_CATEGORIES as readonly string[]).includes(String(it.category))) return jsonError("Unknown fee category on a line.", 400);
      it.amount = amt;
    }
    if (Array.isArray(body.items) && body.items.length > 0 && body.amount !== undefined && body.amount !== null && body.amount !== "") {
      const stated = parseMoney(body.amount);
      const sum = Math.round(rawItems.reduce((t, i) => t + Number(i.amount), 0) * 100) / 100;
      if (stated === null || Math.abs(stated - sum) > 0.005) return jsonError(`Lines add up to ₹${sum} but the total says ₹${body.amount}.`, 400);
    }

    if (billingMonth && !allowDuplicate) {
      const dup = await prisma.invoice.findFirst({
        where: {
          studentId,
          billingMonth,
          category,
          status: { not: "VOID" },
        },
      });
      if (dup) {
        return jsonError(
          `Duplicate billing guard: ${dup.invoiceNo} already exists for ${billingMonth} (${category}).`,
          409
        );
      }
    }

    const student = await prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: { transportRoute: true, user: { select: { name: true } } },
    });
    if (!student) return jsonError("Student not found.", 404);
    if (student.enrollmentStatus !== "ACTIVE") return jsonError(`This student is ${student.enrollmentStatus.toLowerCase()}; new invoices can't be raised.`, 400);
    if (!allowDuplicate) {
      const recent = await prisma.invoice.findFirst({
        where: { studentId, title, status: { not: "VOID" }, createdAt: { gte: new Date(Date.now() - 120000) } },
      });
      if (recent) return jsonError(`${recent.invoiceNo} "${title}" was just created for this student. Not creating it twice.`, 409);
    }

    const lineItems: LineItemInput[] = rawItems
      .filter((it) => Number(it.amount) > 0)
      .map((it) => {
        const rate = (GST_RATES as readonly number[]).includes(Number(it.gstRate || 0)) ? Number(it.gstRate || 0) : 0;
        const base = Number(it.amount);
        const gstAmt = rate > 0 ? r2((base * rate) / 100) : 0;
        return {
          head: String(it.head || title) + (rate > 0 ? ` (+${rate}% GST)` : ""),
          category: String(it.category || category),
          amount: r2(base + gstAmt),
          gstRate: rate,
          gstAmount: gstAmt,
        };
      });

    if (includeTaggedTransport && student.transportRoute) {
      lineItems.push({
        head: `Transport Fee — ${student.transportRoute.routeCode} (${student.transportRoute.routeName})`,
        category: "TRANSPORT",
        amount: student.transportRoute.monthlyFee,
      });
    }

    const gross = Math.round(lineItems.reduce((s, it) => s + it.amount, 0) * 100) / 100;
    if (gross <= 0) {
      return jsonError("Total invoice amount must be greater than zero.", 400);
    }

    let discount = body.discount !== undefined ? parseMoney(body.discount, { allowZero: true }) ?? -1 : 0;
    if (discount < 0) return jsonError("Discount must be a positive amount.", 400);
    if (discount > gross) {
      return jsonError("Discount cannot exceed gross invoice amount.", 400);
    }
    if (student.rteQuota && discount === 0) {
      discount = gross; // RTE 25% auto waiver protection
    }

    const net = Math.max(0, gross - discount);
    const creditUsed =
      applyAdvanceCredit && student.advanceCredit > 0
        ? Math.min(student.advanceCredit, net)
        : 0;

    const invoice = await prisma.$transaction(async (tx) => {
      const [singleNo] = await nextInvoiceNos(1, undefined, tx);
      const created = await tx.invoice.create({
        data: {
          invoiceNo: singleNo,
          studentId,
          title:
            includeTaggedTransport && student.transportRoute
              ? `${title} + ${student.transportRoute.routeCode}`
              : title,
          category,
          billingMonth,
          amount: gross,
          discount,
          paidAmount: creditUsed,
          dueDate,
          payerType,
          sponsorName,
          status:
            net === 0
              ? "WAIVED"
              : creditUsed >= net
              ? "PAID"
              : creditUsed > 0
              ? "PARTIAL"
              : "UNPAID",
          items: { create: lineItems },
        },
        include: {
          student: { include: { user: { select: { name: true } } } },
          items: true,
        },
      });

      if (creditUsed > 0) {
        const payCount = (await lastReceiptSeq(tx)) + 1;
        await tx.payment.create({
          data: {
            receiptNo: `RCPT-${docYear()}-${payCount}`,
            invoiceId: created.id,
            amount: creditUsed,
            method: "ADVANCE_CREDIT",
            reference: `WALLET-${created.invoiceNo}`,
            recordedById: session.id,
          },
        });
        await tx.studentProfile.update({
          where: { id: studentId },
          data: { advanceCredit: student.advanceCredit - creditUsed },
        });
      }

      return created;
    });

    await recordAudit(
      session,
      "INVOICE_CREATED",
      "Invoice",
      invoice.id,
      `Created ${invoice.invoiceNo} for ${student.user.name} (Rs.${gross}).`
    );

    return jsonOk({ invoice }, 201);
  } catch (err) {
    if (err instanceof SyntaxError) return jsonError("The request was not valid. Refresh the page and try again.", 400);
    console.error("POST /api/fees error:", err);
    return jsonError("Failed to create fee invoice.", 500);
  }
}

async function PATCH_(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")([
    "ADMIN",
    "ACCOUNTANT",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const invoiceId = String(body.invoiceId || "");
    const action = String(body.action || "");

    const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
    const approvalLimit = cfg?.concessionApprovalLimit ?? 500;
    const accountantExpenseLimit = cfg?.accountantExpenseLimit ?? 5000;

    // Owner / Admin decides a pending discount / waiver request
    if (action === "decide_approval") {
      if (session.role !== "ADMIN") return jsonError("Only the Owner / Admin can approve or reject fee concessions.", 403);
      const approvalId = String(body.approvalId || "");
      if (typeof body.approve !== "boolean") return jsonError("Select approve or reject.", 400);
      const approve = body.approve;
      const req = await prisma.feeApproval.findUnique({ where: { id: approvalId }, include: { invoice: true } });
      if (!req || req.status !== "PENDING") return jsonError("Request not found or already decided.", 404);
      if (approve) {
        const err = await applyConcession(req.invoice, req.type, req.amount, session.name);
        if (err) return jsonError(err, 400);
      }
      await prisma.feeApproval.update({
        where: { id: approvalId },
        data: { status: approve ? "APPROVED" : "REJECTED", decidedById: session.id, decidedBy: session.name, decidedAt: new Date() },
      });
      await recordAudit(
        session,
        approve ? "CONCESSION_APPROVED" : "CONCESSION_REJECTED",
        "Invoice",
        req.invoiceId,
        `${approve ? "Approved" : "Rejected"} ${req.type} of Rs.${req.amount} on ${req.invoice.invoiceNo} requested by ${req.requestedBy}: ${req.reason}`,
        {
          operation: approve ? "UPDATE" : "DELETE",
          before: { approvalStatus: "PENDING", discount: req.invoice.discount, lateFine: req.invoice.lateFine },
          after: { approvalStatus: approve ? "APPROVED" : "REJECTED", type: req.type, amount: req.amount, reason: req.reason },
        }
      );
      return jsonOk({ ok: true });
    }

    if (action === "reverse_credit_note") {
      if (session.role !== "ADMIN") {
        return jsonError("Only the Owner / Admin can reverse a credit note.", 403);
      }
      const cnReason = String(body.reason || "").trim();
      const refundId = String(body.refundId || "");
      const cn = await prisma.refund.findUnique({ where: { id: refundId } });
      if (!cn || cn.kind !== "CREDIT_NOTE" || !cn.invoiceId) {
        return jsonError("Credit note not found.", 404);
      }
      if (cnReason.length < 5) {
        return jsonError("Give a reason for reversing this credit note (min 5 characters).", 400);
      }
      const targetInv = await prisma.invoice.findUnique({
        where: { id: cn.invoiceId },
        include: { payments: { where: { status: "ACTIVE" } } },
      });
      if (!targetInv) return jsonError("Linked invoice not found.", 404);

      const newDiscount = r2(Math.max(0, targetInv.discount - cn.amount));
      const newNet = invoiceNetPayable({ ...targetInv, discount: newDiscount });
      const activePaid = r2(targetInv.payments.reduce((s, p) => s + p.amount, 0));
      const restorePaid = r2(Math.min(activePaid, newNet));
      const pullFromWallet = r2(Math.max(0, restorePaid - targetInv.paidAmount));

      await prisma.$transaction(async (tx) => {
        if (pullFromWallet > 0) {
          const dec = await tx.studentProfile.updateMany({
            where: { id: targetInv.studentId, advanceCredit: { gte: pullFromWallet } },
            data: { advanceCredit: { decrement: pullFromWallet } },
          });
          if (dec.count !== 1) throw new Error("WALLET_USED_FOR_CN");
        }
        const upd = await tx.invoice.updateMany({
          where: { id: targetInv.id, discount: targetInv.discount, paidAmount: targetInv.paidAmount },
          data: {
            discount: newDiscount,
            paidAmount: restorePaid,
            status: invoiceStatus({ ...targetInv, discount: newDiscount, paidAmount: restorePaid }),
          },
        });
        if (upd.count !== 1) throw new StaleInvoiceError(targetInv.invoiceNo);
        await tx.refund.delete({ where: { id: refundId } });
      });

      await recordAudit(
        session,
        "CREDIT_NOTE_REVERSED",
        "Invoice",
        targetInv.id,
        `Reversed credit note ${cn.refundNo} (Rs.${cn.amount}) on ${targetInv.invoiceNo}: ${cnReason}`,
        {
          operation: "DELETE",
          before: { discount: targetInv.discount, paidAmount: targetInv.paidAmount, status: targetInv.status },
          after: { discount: newDiscount, paidAmount: restorePaid, pullFromWallet },
        }
      );
      return jsonOk({ ok: true, restoredPaid: restorePaid, pulledFromWallet: pullFromWallet });
    }

    const inv = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv) return jsonError("Invoice not found.", 404);
    if (inv.status === "VOID") {
      return jsonError("Cannot modify a voided invoice.", 400);
    }
    const reason = String(body.reason || "").trim();

    if (action === "waive_fine" || action === "apply_discount") {
      const type = action === "waive_fine" ? "WAIVE_FINE" : "DISCOUNT";
      const amount = type === "WAIVE_FINE" ? inv.lateFine : (parseMoney(body.discount, { allowZero: true }) ?? NaN);
      if (type === "DISCOUNT" && (typeof body.discount === "boolean" || body.discount === "" || body.discount === null)) return jsonError("Enter a discount amount.", 400);
      if (type === "WAIVE_FINE" && inv.lateFine <= 0) return jsonError("This invoice has no late fine to waive.", 400);
      if (type === "DISCOUNT" && (!Number.isFinite(amount) || amount < 0)) return jsonError("Discount cannot be negative.", 400);
      if (reason.length < 3) return jsonError("A reason is required for every concession or waiver.", 400);
      // Accountant cumulative concession above limit -> goes to Owner / Admin for approval
      let needsPrincipalApproval = false;
      if (session.role === "ACCOUNTANT") {
        if (type === "WAIVE_FINE") {
          needsPrincipalApproval = amount > approvalLimit;
        } else {
          const approved = await prisma.feeApproval.findMany({
            where: { invoiceId, type: "DISCOUNT", status: "APPROVED" },
            select: { amount: true },
          });
          const approvedCeiling = approved.reduce((m, r) => Math.max(m, r.amount), 0);
          needsPrincipalApproval = amount > inv.discount && amount > Math.max(approvalLimit, approvedCeiling);
        }
      }
      if (needsPrincipalApproval) {
        const pending = await prisma.feeApproval.findFirst({ where: { invoiceId, status: "PENDING" } });
        if (pending) return jsonError("A concession request for this invoice is already waiting for approval.", 409);
        await prisma.feeApproval.create({
          data: { invoiceId, type, amount, reason, requestedById: session.id, requestedBy: session.name },
        });
        await recordAudit(session, "CONCESSION_REQUESTED", "Invoice", invoiceId, `Requested ${type} Rs.${amount} on ${inv.invoiceNo}: ${reason}`);
        return jsonOk({ pendingApproval: true, message: `Sent to the Owner / Admin for approval (above the Rs.${approvalLimit} limit).` }, 202);
      }
      const err = await applyConcession(inv, type, amount, session.name);
      if (err) return jsonError(err, 400);
      await recordAudit(
        session,
        type === "WAIVE_FINE" ? "FINE_WAIVED" : "DISCOUNT_APPLIED",
        "Invoice",
        invoiceId,
        `${type === "WAIVE_FINE" ? "Waived late fine" : "Set concession to"} Rs.${amount} on ${inv.invoiceNo}: ${reason}`,
        {
          operation: "UPDATE",
          before: { discount: inv.discount, lateFine: inv.lateFine, status: inv.status },
          after: { discount: type === "DISCOUNT" ? amount : inv.discount, lateFine: type === "WAIVE_FINE" ? 0 : inv.lateFine, reason },
        }
      );
      return jsonOk({ invoice: await prisma.invoice.findUnique({ where: { id: invoiceId } }) });
    }

    if (action === "add_fine") {
      const fine = parseMoney(body.lateFine) ?? NaN;
      if (!Number.isFinite(fine) || fine <= 0) {
        return jsonError("Late fine must be a positive amount.", 400);
      }
      if (inv.status === "PAID" || inv.status === "WAIVED") {
        return jsonError("Cannot add late fine to an already settled invoice.", 400);
      }
      if (reason.length < 3) return jsonError("Give a reason for the fine.", 400);
      const lateFine = r2(inv.lateFine + fine);
      if (lateFine > inv.amount) return jsonError(`Total fine (₹${lateFine}) can't be more than the invoice amount (₹${inv.amount}).`, 400);
      const updated = await prisma.invoice.update({
        where: { id: invoiceId },
        data: { lateFine, fineWaived: false, status: invoiceStatus({ ...inv, lateFine }) },
      });
      await recordAudit(
        session,
        "FINE_APPLIED",
        "Invoice",
        invoiceId,
        `Added Rs.${fine} late fine to ${inv.invoiceNo}.`,
        {
          operation: "UPDATE",
          before: { lateFine: inv.lateFine, status: inv.status },
          after: { lateFine: updated.lateFine, status: updated.status, reason },
        }
      );
      return jsonOk({ invoice: updated });
    }

    if (action === "void_invoice") {
      if (inv.paidAmount > 0) {
        return jsonError(
          "Cannot void an invoice that has payments recorded. Reverse payments first.",
          400
        );
      }
      if (session.role === "ACCOUNTANT" && invoiceNetPayable(inv) > accountantExpenseLimit) {
        await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Invoice", invoiceId, `Blocked ACCOUNTANT void of ${inv.invoiceNo} (Rs.${invoiceNetPayable(inv)}) above limit Rs.${accountantExpenseLimit}.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError(`Accountant limit: voiding invoices above ₹${accountantExpenseLimit} requires Owner / Admin approval.`, 403);
      }
      if (reason.length < 5) return jsonError("Give a reason for cancelling this invoice (min 5 characters).", 400);
      const voidReason = reason;
      const updated = await prisma.invoice.update({
        where: { id: invoiceId },
        data: { status: "VOID", voidReason, voidedAt: new Date() },
      });
      await recordAudit(
        session,
        "INVOICE_VOIDED",
        "Invoice",
        invoiceId,
        `Voided ${inv.invoiceNo}: ${voidReason}`,
        {
          operation: "DELETE",
          before: { invoiceNo: inv.invoiceNo, amount: inv.amount, status: inv.status },
          after: { status: "VOID", voidReason },
        }
      );
      return jsonOk({ invoice: updated });
    }

    if (action === "update_due_date") {
      const dueDate = String(body.dueDate || "");
      if (!isISODate(dueDate)) return jsonError("A valid due date is required.", 400);
      if (inv.status === "VOID") return jsonError("Cannot change a voided invoice.", 400);
      const updated = await prisma.invoice.update({
        where: { id: invoiceId },
        data: { dueDate, status: invoiceStatus({ ...inv, dueDate }) },
      });
      await recordAudit(
        session,
        "DUE_DATE_CHANGED",
        "Invoice",
        invoiceId,
        `Changed due date of ${inv.invoiceNo} from ${inv.dueDate} to ${dueDate}${reason ? `: ${reason}` : ""}.`,
        {
          operation: "UPDATE",
          before: { dueDate: inv.dueDate, status: inv.status },
          after: { dueDate, status: updated.status },
        }
      );
      return jsonOk({ invoice: updated });
    }

    // Split an unpaid invoice into instalments (the original is voided and linked)
    if (action === "split_instalments") {
      const parts: Array<{ amount: number; dueDate: string }> = Array.isArray(body.parts)
        ? body.parts.map((p: { amount: unknown; dueDate: unknown }) => ({ amount: r2(Number(p.amount)), dueDate: String(p.dueDate || "") }))
        : [];
      if (invoiceNetPayable(inv) <= 0) return jsonError("This invoice has nothing to pay (fully waived), so it can't be split.", 400);
      if (inv.paidAmount > 0) return jsonError("Only an invoice with no payment yet can be split. Collect the part-payment first, then split the balance via a new invoice.", 400);
      if (parts.length < 2 || parts.length > 12) return jsonError("Give 2 to 12 instalments.", 400);
      if (parts.some((p) => !(p.amount > 0) || !isISODate(p.dueDate))) {
        return jsonError("Each instalment needs a positive amount and a valid YYYY-MM-DD due date.", 400);
      }
      const net = invoiceNetPayable(inv);
      const total = r2(parts.reduce((t, p) => t + p.amount, 0));
      if (Math.abs(total - net) > 0.01) return jsonError(`Instalments add up to Rs.${total}, but the invoice is Rs.${net}.`, 400);

      const nos = await nextInvoiceNos(parts.length);
      await prisma.$transaction(async (tx) => {
        const fresh = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
        if (fresh.paidAmount > 0 || fresh.status === "VOID") throw new StaleInvoiceError(fresh.invoiceNo);
        for (let i = 0; i < parts.length; i++) {
          await tx.invoice.create({
            data: {
              invoiceNo: nos[i],
              studentId: inv.studentId,
              title: `${inv.title} — Instalment ${i + 1}/${parts.length}`,
              category: inv.category,
              billingMonth: inv.billingMonth,
              amount: parts[i].amount,
              dueDate: parts[i].dueDate,
              status: invoiceStatus({ amount: parts[i].amount, discount: 0, lateFine: 0, paidAmount: 0, dueDate: parts[i].dueDate, status: "UNPAID" }),
              parentInvoiceId: inv.id,
              items: { create: [{ head: `Instalment ${i + 1} of ${inv.invoiceNo}`, category: inv.category, amount: parts[i].amount }] },
            },
          });
        }
        await tx.invoice.update({
          where: { id: inv.id },
          data: { status: "VOID", voidReason: `Split into ${parts.length} instalments (${nos.join(", ")})`, voidedAt: new Date() },
        });
      });
      await recordAudit(
        session,
        "INVOICE_SPLIT",
        "Invoice",
        invoiceId,
        `Split ${inv.invoiceNo} (Rs.${net}) into ${parts.length} instalments: ${nos.join(", ")}.`,
        {
          operation: "UPDATE",
          before: { invoiceNo: inv.invoiceNo, status: inv.status, netPayable: net },
          after: { status: "VOID", instalments: nos },
        }
      );
      return jsonOk({ ok: true, invoiceNos: nos });
    }

    // Credit note: reduce what a (partly) paid invoice should have cost; anything already overpaid goes to the advance wallet
    if (action === "credit_note") {
      const amount = parseMoney(body.amount) ?? NaN;
      if (!(amount > 0)) return jsonError("Credit note amount must be positive.", 400);
      if (reason.length < 3) return jsonError("A reason is required for a credit note.", 400);
      if (inv.paidAmount <= 0) return jsonError("Use a discount for an unpaid invoice; credit notes are for paid invoices.", 400);
      const net = invoiceNetPayable(inv);
      if (amount > net) return jsonError(`Credit note cannot exceed the invoice amount (Rs.${net}).`, 400);
      if (session.role === "ACCOUNTANT") {
        const prevCns = await prisma.refund.aggregate({
          where: { invoiceId, kind: "CREDIT_NOTE" },
          _sum: { amount: true },
        });
        const cumulativeCn = r2((prevCns._sum.amount || 0) + amount);
        if (cumulativeCn > approvalLimit) {
          await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Invoice", invoiceId, `Blocked ACCOUNTANT credit note Rs.${amount} on ${inv.invoiceNo} exceeding limit Rs.${approvalLimit}.`, { operation: "AUTH", riskLevel: "HIGH" });
          return jsonError(`Cumulative credit notes above Rs.${approvalLimit} on an invoice must be issued by the Owner / Admin.`, 403);
        }
      }
      const newDiscount = r2(inv.discount + amount);
      const newNet = invoiceNetPayable({ ...inv, discount: newDiscount });
      const overpaid = r2(Math.max(0, inv.paidAmount - newNet));
      const existing = await prisma.refund.findMany({ where: { refundNo: { startsWith: `CN-${docYear()}-` } }, select: { refundNo: true } });
      const cnNo = nextSeriesNo(existing.map((e) => e.refundNo), `CN-${docYear()}-`);
      await prisma.$transaction(async (tx) => {
        const res = await tx.invoice.updateMany({
          where: { id: inv.id, paidAmount: inv.paidAmount, discount: inv.discount },
          data: {
            discount: newDiscount,
            paidAmount: r2(inv.paidAmount - overpaid),
            status: invoiceStatus({ ...inv, discount: newDiscount, paidAmount: r2(inv.paidAmount - overpaid) }),
          },
        });
        if (res.count !== 1) throw new StaleInvoiceError(inv.invoiceNo);
        if (overpaid > 0) {
          await tx.studentProfile.update({ where: { id: inv.studentId }, data: { advanceCredit: { increment: overpaid } } });
        }
        await tx.refund.create({
          data: {
            refundNo: cnNo, studentId: inv.studentId, invoiceId: inv.id, amount, method: "ADJUSTMENT",
            reason, kind: "CREDIT_NOTE", createdById: session.id, createdBy: session.name,
          },
        });
      });
      await recordAudit(
        session,
        "CREDIT_NOTE_ISSUED",
        "Invoice",
        invoiceId,
        `Credit note ${cnNo} Rs.${amount} on ${inv.invoiceNo}${overpaid > 0 ? ` (Rs.${overpaid} moved to advance wallet)` : ""}: ${reason}`,
        {
          operation: "UPDATE",
          before: { discount: inv.discount, paidAmount: inv.paidAmount, status: inv.status },
          after: { creditNoteNo: cnNo, discount: newDiscount, movedToWallet: overpaid, reason },
        }
      );
      return jsonOk({ ok: true, creditNoteNo: cnNo, movedToWallet: overpaid });
    }

    return jsonError("Unknown fee update action.", 400);
  } catch (err) {
    if (err instanceof SyntaxError) return jsonError("The request was not valid. Refresh the page and try again.", 400);
    if (err instanceof StaleInvoiceError) return jsonError(err.message, 409);
    if (err instanceof Error && err.message === "WALLET_USED_FOR_CN") {
      return jsonError("The advance wallet balance created by this credit note has already been spent or refunded.", 409);
    }
    console.error("PATCH /api/fees error:", err);
    return jsonError("Failed to update invoice.", 500);
  }
}


/** Apply an approved discount or fine waiver to an invoice. Returns an error message, or null. */
async function applyConcession(
  inv: { id: string; invoiceNo: string; amount: number; discount: number; lateFine: number; paidAmount: number; dueDate: string; status: string },
  type: string,
  amount: number,
  byName: string
): Promise<string | null> {
  void byName;
  if (inv.status === "VOID") return "This invoice has been voided.";
  if (type === "WAIVE_FINE") {
    const updated = { ...inv, lateFine: 0 };
    if (inv.paidAmount > invoiceNetPayable(updated) + 0.005) {
      return "This invoice was already paid including the fine. Issue a credit note instead, so the extra goes to the advance wallet.";
    }
    const res = await prisma.invoice.updateMany({
      where: { id: inv.id, lateFine: inv.lateFine, paidAmount: inv.paidAmount },
      data: { lateFine: 0, fineWaived: true, status: invoiceStatus(updated) },
    });
    return res.count === 1 ? null : "The invoice changed while saving. Refresh and try again.";
  }
  // DISCOUNT: amount is the new total concession on the invoice
  if (amount > inv.amount + inv.lateFine) return "Discount cannot exceed the invoice amount.";
  const updated = { ...inv, discount: amount };
  if (invoiceNetPayable(updated) < inv.paidAmount - 0.005) {
    return `Rs.${inv.paidAmount} is already paid, so the payable amount can't go below that. Issue a credit note instead.`;
  }
  const res = await prisma.invoice.updateMany({
    where: { id: inv.id, discount: inv.discount, paidAmount: inv.paidAmount },
    data: { discount: amount, status: invoiceStatus(updated) },
  });
  return res.count === 1 ? null : "The invoice changed while saving. Refresh and try again.";
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));

export const PATCH = (request: NextRequest) => withLock(() => PATCH_(request));
