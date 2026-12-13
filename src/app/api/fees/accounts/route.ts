import { withLock } from "@/lib/lock";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatDateTime, invoiceNetPayable, todayISO } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";
import { COUNTED_PAYMENT, nextSeriesNo, r2 } from "@/lib/fee-ledger";
import { docYear } from "@/lib/sequence";
import { isISODate, parseMoney } from "@/lib/money";
import { whatsappLink } from "@/lib/messaging";
import { sortByClassName } from "@/lib/validation";
import { withCurrentFeeReminderMessage } from "@/lib/fee-reminders";

const IST = "+05:30";
const dayStart = (d: string) => new Date(`${d}T00:00:00.000${IST}`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999${IST}`);
const istDate = (dt: Date) => new Date(dt.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const isCash = (m: string) => m === "CASH";
const BANK_MODES = new Set(["UPI", "BANK_TRANSFER", "NEFT", "CARD", "ONLINE", "CHEQUE", "DD"]);
const demandSlipSchoolFields = { schoolName: true, address: true, phone: true, email: true } as const;

/** Financial year (Apr–Mar) containing a date: returns [from, to] as YYYY-MM-DD */
function fyRange(d: string): [string, string] {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return [`${start}-04-01`, `${start + 1}-03-31`];
}
const validDate = (v: string | null) => (v && isISODate(v) ? v : null);

/** Split a payment across the invoice's fee heads in proportion (for head-wise income). */
function splitByHead(amount: number, items: { category: string; amount: number }[], fallback: string) {
  const total = items.reduce((t, i) => t + i.amount, 0);
  if (!items.length || total <= 0) return { [fallback]: amount };
  const out: Record<string, number> = {};
  let given = 0;
  items.forEach((it, idx) => {
    // last line takes the rounding remainder so the parts always add up to the payment exactly
    const part = idx === items.length - 1 ? r2(amount - given) : r2((amount * it.amount) / total);
    given = r2(given + part);
    out[it.category] = r2((out[it.category] || 0) + part);
  });
  return out;
}

async function cashInHandBefore(date: string): Promise<number> {
  const before = dayStart(date);
  const [cashIn, cashExp, cashDeposited, cashRefunds] = await Promise.all([
    prisma.payment.aggregate({ where: { ...COUNTED_PAYMENT, method: "CASH", paidAt: { lt: before } }, _sum: { amount: true, advanceCredited: true } }),
    prisma.expenseRecord.aggregate({ where: { method: "CASH", expenseDate: { lt: date } }, _sum: { amount: true } }),
    prisma.bankDeposit.aggregate({ where: { depositDate: { lt: date } }, _sum: { cashAmount: true } }),
    prisma.refund.aggregate({ where: { method: "CASH", kind: "WALLET_REFUND", createdAt: { lt: before } }, _sum: { amount: true } }),
  ]);
  return r2(
    (cashIn._sum?.amount || 0) + (cashIn._sum?.advanceCredited || 0) -
      (cashExp._sum.amount || 0) - (cashDeposited._sum.cashAmount || 0) - (cashRefunds._sum.amount || 0)
  );
}

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;
  const q = request.nextUrl.searchParams;
  const view = q.get("view") || "daybook";
  const today = todayISO();

  try {
    if (view === "daybook") {
      const date = validDate(q.get("date")) || today;
      const [payments, expenses, refunds, deposits, opening] = await Promise.all([
        prisma.payment.findMany({
          where: { ...COUNTED_PAYMENT, method: { not: "PAPER_RECORD" }, paidAt: { gte: dayStart(date), lte: dayEnd(date) } },
          include: { invoice: { select: { invoiceNo: true, title: true, student: { select: { admissionNo: true, user: { select: { name: true } } } } } } },
          orderBy: { paidAt: "asc" },
        }),
        prisma.expenseRecord.findMany({ where: { expenseDate: date }, orderBy: { createdAt: "asc" } }),
        prisma.refund.findMany({ where: { kind: "WALLET_REFUND", createdAt: { gte: dayStart(date), lte: dayEnd(date) } } }),
        prisma.bankDeposit.findMany({ where: { depositDate: date } }),
        cashInHandBefore(date),
      ]);
      const byMode: Record<string, number> = {};
      for (const p of payments) {
        if (p.method === "ADVANCE_CREDIT") continue; // wallet use, no new money
        byMode[p.method] = r2((byMode[p.method] || 0) + p.amount + p.advanceCredited);
      }
      const cashIn = byMode.CASH || 0;
      const cashOut = r2(
        expenses.filter((e) => isCash(e.method)).reduce((t, e) => t + e.amount, 0) +
          refunds.filter((r) => isCash(r.method)).reduce((t, r) => t + r.amount, 0) +
          deposits.reduce((t, d) => t + d.cashAmount, 0)
      );
      return jsonOk({
        date,
        openingCash: opening,
        closingCash: r2(opening + cashIn - cashOut),
        receiptsByMode: byMode,
        totalReceipts: r2(Object.values(byMode).reduce((t, v) => t + v, 0)),
        totalExpenses: r2(expenses.reduce((t, e) => t + e.amount, 0)),
        totalRefunds: r2(refunds.reduce((t, r) => t + r.amount, 0)),
        payments: payments.map((p) => ({
          receiptNo: p.receiptNo, time: p.paidAt, method: p.method, amount: r2(p.amount + p.advanceCredited),
          student: p.invoice.student.user.name, admissionNo: p.invoice.student.admissionNo, invoiceNo: p.invoice.invoiceNo, reference: p.reference,
        })),
        expenses,
        refunds,
        deposits,
      });
    }

    if (view === "ledger" || view === "income") {
      const [defFrom, defTo] = fyRange(today);
      const rawFrom = q.get("from");
      const rawTo = q.get("to");
      if ((rawFrom && !isISODate(rawFrom)) || (rawTo && !isISODate(rawTo))) {
        return jsonError("Invalid from/to date format (YYYY-MM-DD required).", 400);
      }
      const from = rawFrom || defFrom;
      const to = rawTo || defTo;
      if (from > to) {
        return jsonError("Start date (from) cannot be after end date (to).", 400);
      }
      const [payments, expenses, refunds] = await Promise.all([
        prisma.payment.findMany({
          where: { ...COUNTED_PAYMENT, method: { not: "PAPER_RECORD" }, paidAt: { gte: dayStart(from), lte: dayEnd(to) } },
          include: { invoice: { select: { category: true, items: { select: { category: true, amount: true } } } } },
        }),
        prisma.expenseRecord.findMany({ where: { expenseDate: { gte: from, lte: to } } }),
        prisma.refund.findMany({ where: { kind: "WALLET_REFUND", createdAt: { gte: dayStart(from), lte: dayEnd(to) } } }),
      ]);
      const incomeByHead: Record<string, number> = {};
      const months: Record<string, { income: number; expense: number; refunds: number }> = {};
      const m = (k: string) => (months[k] ||= { income: 0, expense: 0, refunds: 0 });
      let advancesReceived = 0;
      let advancesApplied = 0;
      for (const p of payments) {
        for (const [head, amt] of Object.entries(splitByHead(p.amount, p.invoice.items, p.invoice.category))) {
          incomeByHead[head] = r2((incomeByHead[head] || 0) + amt);
        }
        if (p.method === "ADVANCE_CREDIT") {
          advancesApplied = r2(advancesApplied + p.amount);
        } else {
          advancesReceived = r2(advancesReceived + p.advanceCredited);
        }
        const mk = istDate(p.paidAt).slice(0, 7);
        m(mk).income = r2(m(mk).income + p.amount);
      }
      const expenseByCategory: Record<string, number> = {};
      for (const e of expenses) {
        expenseByCategory[e.category] = r2((expenseByCategory[e.category] || 0) + e.amount);
        m(e.expenseDate.slice(0, 7)).expense = r2(m(e.expenseDate.slice(0, 7)).expense + e.amount);
      }
      for (const r of refunds) {
        const mk = istDate(r.createdAt).slice(0, 7);
        m(mk).refunds = r2(m(mk).refunds + r.amount);
      }
      const totalIncome = r2(Object.values(incomeByHead).reduce((t, v) => t + v, 0));
      const totalExpense = r2(Object.values(expenseByCategory).reduce((t, v) => t + v, 0));
      const totalRefunds = r2(refunds.reduce((t, r) => t + r.amount, 0));
      return jsonOk({
        from, to, incomeByHead, advancesReceived, advancesApplied, expenseByCategory,
        months: Object.entries(months).sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v, net: r2(v.income - v.expense - v.refunds) })),
        totalIncome, totalExpense, totalRefunds, surplus: r2(totalIncome - totalExpense - totalRefunds),
      });
    }

    if (view === "ageing") {
      const [school, invoices] = await Promise.all([
        prisma.schoolConfig.findUnique({ where: { id: "default" }, select: demandSlipSchoolFields }),
        prisma.invoice.findMany({
          where: { status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
          include: { student: { include: { user: { select: { name: true } }, classroom: { select: { name: true } } } } },
        }),
      ]);
      const rows = new Map<string, { studentId: string; name: string; admissionNo: string; className: string; phone: string | null; notDue: number; d0_30: number; d31_60: number; d61_90: number; d90: number; total: number; oldestDue: string }>();
      for (const inv of invoices) {
        const bal = r2(invoiceNetPayable(inv) - inv.paidAmount);
        if (bal <= 0) continue;
        const r = rows.get(inv.studentId) || {
          studentId: inv.studentId, name: inv.student.user.name, admissionNo: inv.student.admissionNo,
          className: inv.student.classroom?.name || "—", phone: inv.student.guardianPhone,
          notDue: 0, d0_30: 0, d31_60: 0, d61_90: 0, d90: 0, total: 0, oldestDue: inv.dueDate,
        };
        const late = Math.floor((new Date(today).getTime() - new Date(inv.dueDate).getTime()) / 86400000);
        if (late <= 0) r.notDue = r2(r.notDue + bal);
        else if (late <= 30) r.d0_30 = r2(r.d0_30 + bal);
        else if (late <= 60) r.d31_60 = r2(r.d31_60 + bal);
        else if (late <= 90) r.d61_90 = r2(r.d61_90 + bal);
        else r.d90 = r2(r.d90 + bal);
        r.total = r2(r.total + bal);
        if (inv.dueDate < r.oldestDue) r.oldestDue = inv.dueDate;
        rows.set(inv.studentId, r);
      }
      const list = [...rows.values()].sort((a, b) => b.d90 - a.d90 || b.total - a.total);
      const sum = (k: "notDue" | "d0_30" | "d31_60" | "d61_90" | "d90" | "total") => r2(list.reduce((t, r) => t + r[k], 0));
      return jsonOk({
        school, asOf: today, rows: list,
        totals: { notDue: sum("notDue"), d0_30: sum("d0_30"), d31_60: sum("d31_60"), d61_90: sum("d61_90"), d90: sum("d90"), total: sum("total") },
      });
    }

    if (view === "deposits") {
      const [deposits, undeposited] = await Promise.all([
        prisma.bankDeposit.findMany({ orderBy: { depositDate: "desc" }, take: 100 }),
        prisma.payment.aggregate({ where: { ...COUNTED_PAYMENT, method: "CASH", depositId: null }, _sum: { amount: true, advanceCredited: true }, _count: { _all: true } }),
      ]);
      return jsonOk({
        deposits,
        undepositedCash: r2((undeposited._sum?.amount || 0) + (undeposited._sum?.advanceCredited || 0)),
        undepositedCount: undeposited._count?._all ?? 0,
        cashInHand: await cashInHandBefore(new Date(new Date(today).getTime() + 86400000).toISOString().slice(0, 10)),
      });
    }

    if (view === "approvals") {
      const approvals = await prisma.feeApproval.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { invoice: { select: { invoiceNo: true, title: true, amount: true, discount: true, lateFine: true, student: { select: { user: { select: { name: true } }, admissionNo: true } } } } },
      });
      return jsonOk({ approvals });
    }

    if (view === "refunds") {
      const [refunds, wallets] = await Promise.all([
        prisma.refund.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
        prisma.studentProfile.findMany({
          where: { advanceCredit: { gt: 0 } },
          select: { id: true, admissionNo: true, advanceCredit: true, enrollmentStatus: true, user: { select: { name: true } }, classroom: { select: { name: true } } },
          orderBy: { advanceCredit: "desc" },
        }),
      ]);
      return jsonOk({ refunds, wallets });
    }

    if (view === "reminders") {
      const since = new Date(Date.now() - 7 * 86400000);
      const reminders = await prisma.feeReminder.findMany({
        where: { sentAt: { gte: since } },
        include: { invoice: { select: { invoiceNo: true, status: true } }, student: { select: { user: { select: { name: true } } } } },
        orderBy: { sentAt: "desc" },
        take: 300,
      });
      return jsonOk({
        reminders: reminders.map((r) => ({
          id: r.id, sentAt: r.sentAt, student: r.student.user.name, invoiceNo: r.invoice.invoiceNo, invoiceStatus: r.invoice.status,
          recipient: r.recipient, deliveryStatus: r.deliveryStatus, deliveryNote: r.deliveryNote,
          whatsapp: r.deliveryStatus === "TO_SEND" ? whatsappLink(r.phone, withCurrentFeeReminderMessage(r).message) : null,
        })),
      });
    }

    if (view === "statement") {
      const studentId = q.get("studentId") || "";
      const [defFrom, defTo] = fyRange(today);
      const from = validDate(q.get("from")) || defFrom;
      const to = validDate(q.get("to")) || defTo;
      const student = await prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { name: true } }, classroom: { select: { name: true } } },
      });
      if (!student) return jsonError("Student not found.", 404);
      const [invoices, refunds, cfg] = await Promise.all([
        prisma.invoice.findMany({
          where: { studentId, status: { not: "VOID" }, dueDate: { gte: from, lte: to } },
          include: { payments: { where: COUNTED_PAYMENT }, items: true },
          orderBy: { dueDate: "asc" },
        }),
        prisma.refund.findMany({ where: { studentId, createdAt: { gte: dayStart(from), lte: dayEnd(to) } } }),
        prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      ]);
      const tuitionPaid = r2(invoices.reduce((t, inv) => {
        const paid = inv.payments.filter((p) => p.method !== "ADVANCE_CREDIT").reduce((a, p) => a + p.amount, 0);
        const split = splitByHead(paid, inv.items, inv.category);
        return t + (split.TUITION || 0);
      }, 0));
      await recordAudit(
        session,
        "STUDENT_STATEMENT_VIEWED",
        "Invoice",
        studentId,
        `Viewed Annual Ledger Statement for ${student.user.name} (${student.admissionNo}, ${from} to ${to}).`,
        { operation: "VIEW" }
      );
      return jsonOk({
        school: cfg ? { name: cfg.schoolName, address: cfg.address, session: cfg.academicSession } : null,
        student: { name: student.user.name, admissionNo: student.admissionNo, className: student.classroom?.name || "—", fatherName: student.fatherName },
        from, to,
        invoices: invoices.map((inv) => ({
          invoiceNo: inv.invoiceNo, title: inv.title, dueDate: inv.dueDate, createdAt: inv.createdAt, net: invoiceNetPayable(inv), paid: inv.paidAmount,
          balance: r2(invoiceNetPayable(inv) - inv.paidAmount),
          receipts: inv.payments.map((p) => `${p.receiptNo} (${formatDateTime(p.paidAt)}, ${p.method}, Rs.${p.amount})`).join("; "),
        })),
        refunds,
        totals: {
          billed: r2(invoices.reduce((t, i) => t + invoiceNetPayable(i), 0)),
          paid: r2(invoices.reduce((t, i) => t + i.paidAmount, 0)),
          tuitionPaid,
          balance: r2(invoices.reduce((t, i) => t + invoiceNetPayable(i) - i.paidAmount, 0)),
        },
      });
    }

    if (view === "tally") {
      const [defFrom] = fyRange(today);
      const from = validDate(q.get("from")) || defFrom;
      const to = validDate(q.get("to")) || today;
      const [payments, expenses, refunds] = await Promise.all([
        prisma.payment.findMany({
          where: { ...COUNTED_PAYMENT, method: { not: "PAPER_RECORD" }, paidAt: { gte: dayStart(from), lte: dayEnd(to) } },
          include: { invoice: { select: { invoiceNo: true, category: true, items: { select: { category: true, amount: true } }, student: { select: { admissionNo: true, user: { select: { name: true } } } } } } },
          orderBy: { paidAt: "asc" },
        }),
        prisma.expenseRecord.findMany({ where: { expenseDate: { gte: from, lte: to } }, orderBy: { expenseDate: "asc" } }),
        prisma.refund.findMany({ where: { kind: "WALLET_REFUND", createdAt: { gte: dayStart(from), lte: dayEnd(to) } } }),
      ]);
      const xml = buildTallyXml(payments, expenses, refunds);
      await recordAudit(
        session,
        "TALLY_XML_EXPORTED",
        "Invoice",
        null,
        `Exported Tally XML Vouchers (${from} to ${to}: ${payments.length} receipts, ${expenses.length} expenses, ${refunds.length} refunds).`,
        { operation: "EXPORT" }
      );
      return new NextResponse(xml, {
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Content-Disposition": `attachment; filename="tally-vouchers-${from}-to-${to}.xml"`,
        },
      });
    }

    if (view === "analytics") {
      const [defFrom, defTo] = fyRange(today);
      const from = validDate(q.get("from")) || defFrom;
      const to = validDate(q.get("to")) || defTo;
      const startMonth = from.slice(0, 7);
      const endMonth = to.slice(0, 7);

      const [
        school,
        allInvoices,
        periodPayments,
        allExpenses,
        payrolls,
        periodRefunds,
        undeposited,
        pendingApprovals,
        bouncedPayments,
        walletsSum,
        classrooms,
        cashNow,
      ] = await Promise.all([
        prisma.schoolConfig.findUnique({ where: { id: "default" }, select: demandSlipSchoolFields }),
        prisma.invoice.findMany({
          where: { status: { not: "VOID" } },
          select: {
            id: true,
            studentId: true,
            amount: true,
            discount: true,
            lateFine: true,
            paidAmount: true,
            dueDate: true,
            status: true,
            category: true,
            payments: { where: { status: "ACTIVE", method: "PAPER_RECORD" }, select: { amount: true } },
            student: {
              select: {
                admissionNo: true,
                classroomId: true,
                rteQuota: true,
                guardianPhone: true,
                user: { select: { name: true } },
                classroom: { select: { id: true, name: true } },
              },
            },
          },
        }),
        prisma.payment.findMany({
          where: { ...COUNTED_PAYMENT, method: { not: "PAPER_RECORD" }, paidAt: { gte: dayStart(from), lte: dayEnd(to) } },
          include: {
            invoice: {
              select: {
                category: true,
                items: { select: { category: true, amount: true } },
              },
            },
          },
          orderBy: { paidAt: "asc" },
        }),
        prisma.expenseRecord.findMany({ where: { expenseDate: { gte: from, lte: to } } }),
        prisma.payrollRecord.findMany({ where: { month: { gte: startMonth, lte: endMonth } } }),
        prisma.refund.findMany({ where: { kind: "WALLET_REFUND", createdAt: { gte: dayStart(from), lte: dayEnd(to) } } }),
        prisma.payment.aggregate({
          where: { ...COUNTED_PAYMENT, method: "CASH", depositId: null },
          _sum: { amount: true, advanceCredited: true },
          _count: { _all: true },
        }),
        prisma.feeApproval.findMany({ where: { status: "PENDING" }, select: { amount: true } }),
        prisma.payment.findMany({
          where: { chequeStatus: "BOUNCED", status: "REVERSED" },
          select: { amount: true },
        }),
        prisma.studentProfile.aggregate({ _sum: { advanceCredit: true } }),
        prisma.classroom.findMany({ include: { _count: { select: { students: true } } } }).then(sortByClassName),
        cashInHandBefore(new Date(new Date(today).getTime() + 86400000).toISOString().slice(0, 10)),
      ]);

      let grossBilled = 0;
      let totalConcessions = 0;
      let rteWaivers = 0;
      let lateFines = 0;
      let netCollectible = 0;
      let totalInvoicePaid = 0;
      let paperTotal = 0; // paid before this system (paper register), kept out of "collected"
      let overdueBalance = 0;
      let overdueCount = 0;

      const classAgg = new Map<string, { billed: number; collected: number; pending: number }>();
      const defMap = new Map<string, { studentId: string; name: string; admissionNo: string; className: string; phone: string | null; oldestDue: string; overdue: number; total: number; d90: number }>();
      const slabs = {
        notDue: { amount: 0, students: new Set<string>() },
        d0_30: { amount: 0, students: new Set<string>() },
        d31_60: { amount: 0, students: new Set<string>() },
        d61_90: { amount: 0, students: new Set<string>() },
        d90: { amount: 0, students: new Set<string>() },
      };

      for (const inv of allInvoices) {
        const net = invoiceNetPayable(inv);
        const bal = Math.max(0, r2(net - inv.paidAmount));
        grossBilled = r2(grossBilled + inv.amount);
        totalConcessions = r2(totalConcessions + inv.discount);
        if (inv.student.rteQuota) rteWaivers = r2(rteWaivers + inv.discount);
        lateFines = r2(lateFines + inv.lateFine);
        netCollectible = r2(netCollectible + net);
        totalInvoicePaid = r2(totalInvoicePaid + inv.paidAmount);

        const cName = inv.student.classroom?.name || "Unassigned";
        const ca = classAgg.get(cName) || { billed: 0, collected: 0, pending: 0 };
        ca.billed = r2(ca.billed + net);
        const paperPart = r2(inv.payments.reduce((t, p) => t + p.amount, 0));
        paperTotal = r2(paperTotal + paperPart);
        ca.collected = r2(ca.collected + Math.max(0, Math.min(net, inv.paidAmount) - paperPart));
        ca.pending = r2(ca.pending + bal);
        classAgg.set(cName, ca);

        if (bal > 0) {
          const late = Math.floor((new Date(today).getTime() - new Date(inv.dueDate).getTime()) / 86400000);
          if (late <= 0) {
            slabs.notDue.amount = r2(slabs.notDue.amount + bal);
            slabs.notDue.students.add(inv.studentId);
          } else {
            overdueBalance = r2(overdueBalance + bal);
            overdueCount += 1;
            if (late <= 30) {
              slabs.d0_30.amount = r2(slabs.d0_30.amount + bal);
              slabs.d0_30.students.add(inv.studentId);
            } else if (late <= 60) {
              slabs.d31_60.amount = r2(slabs.d31_60.amount + bal);
              slabs.d31_60.students.add(inv.studentId);
            } else if (late <= 90) {
              slabs.d61_90.amount = r2(slabs.d61_90.amount + bal);
              slabs.d61_90.students.add(inv.studentId);
            } else {
              slabs.d90.amount = r2(slabs.d90.amount + bal);
              slabs.d90.students.add(inv.studentId);
            }
          }
          const dRow = defMap.get(inv.studentId) || {
            studentId: inv.studentId,
            name: inv.student.user.name,
            admissionNo: inv.student.admissionNo,
            className: cName,
            phone: inv.student.guardianPhone,
            oldestDue: inv.dueDate,
            overdue: 0,
            total: 0,
            d90: 0,
          };
          if (late > 0) dRow.overdue = r2(dRow.overdue + bal);
          if (late > 90) dRow.d90 = r2(dRow.d90 + bal);
          dRow.total = r2(dRow.total + bal);
          if (inv.dueDate < dRow.oldestDue) dRow.oldestDue = inv.dueDate;
          defMap.set(inv.studentId, dRow);
        }
      }

      const modeMap = new Map<string, { amount: number; count: number }>();
      const headMap = new Map<string, number>();
      const monthMap = new Map<string, { feeIncome: number; expenses: number; payroll: number; refunds: number }>();
      const getMonth = (mk: string) => {
        const cur = monthMap.get(mk) || { feeIncome: 0, expenses: 0, payroll: 0, refunds: 0 };
        monthMap.set(mk, cur);
        return cur;
      };

      const dailyMap = new Map<string, { amount: number; count: number }>();
      const baseMs = new Date(`${today}T00:00:00Z`).getTime();
      for (let i = 13; i >= 0; i--) {
        const ds = new Date(baseMs - i * 86400000).toISOString().slice(0, 10);
        dailyMap.set(ds, { amount: 0, count: 0 });
      }

      let periodCollected = 0;
      let digitalAmount = 0;
      for (const p of periodPayments) {
        const collectedCash = p.method === "ADVANCE_CREDIT" ? p.amount : r2(p.amount + p.advanceCredited);
        periodCollected = r2(periodCollected + p.amount);
        if (["UPI", "BANK_TRANSFER", "CARD", "NEFT", "ONLINE"].includes(p.method)) {
          digitalAmount = r2(digitalAmount + collectedCash);
        }
        const mm = modeMap.get(p.method) || { amount: 0, count: 0 };
        mm.amount = r2(mm.amount + collectedCash);
        mm.count += 1;
        modeMap.set(p.method, mm);

        for (const [hd, amt] of Object.entries(splitByHead(p.amount, p.invoice.items, p.invoice.category))) {
          headMap.set(hd, r2((headMap.get(hd) || 0) + amt));
        }

        const pDate = istDate(p.paidAt);
        getMonth(pDate.slice(0, 7)).feeIncome = r2(getMonth(pDate.slice(0, 7)).feeIncome + p.amount);
        const dBucket = dailyMap.get(pDate);
        if (dBucket) {
          dBucket.amount = r2(dBucket.amount + collectedCash);
          dBucket.count += 1;
        }
      }

      const expCatMap = new Map<string, number>();
      let totalExpenses = 0;
      for (const e of allExpenses) {
        totalExpenses = r2(totalExpenses + e.amount);
        expCatMap.set(e.category, r2((expCatMap.get(e.category) || 0) + e.amount));
        getMonth(e.expenseDate.slice(0, 7)).expenses = r2(getMonth(e.expenseDate.slice(0, 7)).expenses + e.amount);
      }

      let payrollDisbursed = 0;
      let payrollPending = 0;
      for (const pr of payrolls) {
        if (pr.status === "PAID") {
          payrollDisbursed = r2(payrollDisbursed + pr.netPay);
          getMonth(pr.month).payroll = r2(getMonth(pr.month).payroll + pr.netPay);
        } else {
          payrollPending = r2(payrollPending + pr.netPay);
        }
      }

      let walletRefunds = 0;
      for (const rf of periodRefunds) {
        walletRefunds = r2(walletRefunds + rf.amount);
        const mk = istDate(rf.createdAt).slice(0, 7);
        getMonth(mk).refunds = r2(getMonth(mk).refunds + rf.amount);
      }

      const totalCashReceived = [...modeMap.values()].reduce((s, x) => r2(s + x.amount), 0);
      const netSurplus = r2(periodCollected - totalExpenses - payrollDisbursed - walletRefunds);
      const collectionRatePct = netCollectible > 0 ? Math.round((totalInvoicePaid / netCollectible) * 1000) / 10 : 0;
      const surplusMarginPct = periodCollected > 0 ? Math.round((netSurplus / periodCollected) * 1000) / 10 : 0;
      const digitalPct = totalCashReceived > 0 ? Math.round((digitalAmount / totalCashReceived) * 1000) / 10 : 0;
      const receiptCount = periodPayments.length;

      const byClassroom = classrooms.map((c) => {
        const stats = classAgg.get(c.name) || { billed: 0, collected: 0, pending: 0 };
        const pct = stats.billed > 0 ? Math.round((stats.collected / stats.billed) * 1000) / 10 : 100;
        return {
          className: c.name,
          studentCount: c._count.students,
          billed: stats.billed,
          collected: stats.collected,
          pending: stats.pending,
          collectionPct: pct,
        };
      });

      const topDefaulters = [...defMap.values()]
        .filter((d) => d.total > 0)
        .sort((a, b) => b.overdue - a.overdue || b.total - a.total)
        .slice(0, 12)
        .map((d) => ({
          ...d,
          whatsapp: whatsappLink(
            d.phone,
            `Dear Parent, kindly clear pending fee dues of Rs. ${d.total.toLocaleString("en-IN")} for ${d.name} (${d.admissionNo}, ${d.className}) at Dilip Central Academy. Thank you.`
          ),
        }));

      return jsonOk({
        from,
        to,
        school,
        asOf: today,
        kpis: {
          grossBilled,
          totalConcessions,
          rteWaivers,
          lateFines,
          netCollectible,
          totalCollected: periodCollected,
          paperRecorded: paperTotal,
          collectionRatePct,
          outstandingBalance: Math.max(0, r2(netCollectible - totalInvoicePaid)),
          overdueBalance,
          overdueCount,
          totalExpenses,
          payrollDisbursed,
          payrollPending,
          walletRefunds,
          netSurplus,
          surplusMarginPct,
          cashInHand: cashNow,
          undepositedCash: r2((undeposited._sum?.amount || 0) + (undeposited._sum?.advanceCredited || 0)),
          undepositedCount: undeposited._count?._all ?? 0,
          activeAdvanceWallets: r2(walletsSum._sum?.advanceCredit || 0),
          pendingApprovalCount: pendingApprovals.length,
          pendingApprovalAmount: r2(pendingApprovals.reduce((s, a) => s + a.amount, 0)),
          bouncedChequeCount: bouncedPayments.length,
          bouncedChequeAmount: r2(bouncedPayments.reduce((s, b) => s + b.amount, 0)),
          receiptCount,
          avgReceiptAmount: receiptCount > 0 ? r2(totalCashReceived / receiptCount) : 0,
          digitalAmount,
          digitalPct,
        },
        monthlyCashflow: [...monthMap.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, v]) => ({
            month,
            ...v,
            netCashflow: r2(v.feeIncome - v.expenses - v.payroll - v.refunds),
          })),
        dailyTrend: [...dailyMap.entries()].map(([ds, v]) => ({
          date: ds,
          label: `${ds.slice(8, 10)}/${ds.slice(5, 7)}`,
          amount: v.amount,
          count: v.count,
        })),
        byPaymentMode: [...modeMap.entries()]
          .sort((a, b) => b[1].amount - a[1].amount)
          .map(([mode, v]) => ({
            mode,
            amount: v.amount,
            count: v.count,
            sharePct: totalCashReceived > 0 ? Math.round((v.amount / totalCashReceived) * 1000) / 10 : 0,
          })),
        incomeByHead: [...headMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([head, amount]) => ({
            head,
            amount,
            sharePct: periodCollected > 0 ? Math.round((amount / periodCollected) * 1000) / 10 : 0,
          })),
        expenseByCategory: [...expCatMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([category, amount]) => ({
            category,
            amount,
            sharePct: totalExpenses > 0 ? Math.round((amount / totalExpenses) * 1000) / 10 : 0,
          })),
        byClassroom,
        ageingSlabs: [
          { key: "notDue", label: "Not Due Yet", amount: slabs.notDue.amount, studentCount: slabs.notDue.students.size },
          { key: "d0_30", label: "0–30 Days Overdue", amount: slabs.d0_30.amount, studentCount: slabs.d0_30.students.size },
          { key: "d31_60", label: "31–60 Days Overdue", amount: slabs.d31_60.amount, studentCount: slabs.d31_60.students.size },
          { key: "d61_90", label: "61–90 Days Overdue", amount: slabs.d61_90.amount, studentCount: slabs.d61_90.students.size },
          { key: "d90", label: "90+ Days High Risk", amount: slabs.d90.amount, studentCount: slabs.d90.students.size },
        ],
        topDefaulters,
      });
    }

    return jsonError("Unknown report.", 400);
  } catch (err) {
    if (err instanceof SyntaxError) return jsonError("The request was not valid. Refresh the page and try again.", 400);
    console.error("GET /api/fees/accounts error:", err);
    return jsonError("Failed to build the report.", 500);
  }
}

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;
  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    // Pay back money held in a student's advance wallet (withdrawal, TC, excess paid)
    if (action === "refund_wallet") {
      const studentId = String(body.studentId || "");
      const amount = parseMoney(body.amount);
      const method = String(body.method || "CASH").toUpperCase();
      const reason = String(body.reason || "").trim().slice(0, 300);
      if (amount === null) return jsonError("Refund amount must be a positive amount up to ₹1,00,00,000.", 400);
      if (!["CASH", "BANK_TRANSFER", "UPI"].includes(method)) return jsonError("Refund mode must be Cash, Bank transfer or UPI.", 400);
      if (reason.length < 3) return jsonError("A reason is required for a refund.", 400);
      const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
      const limit = cfg?.concessionApprovalLimit ?? 500;
      if (session.role === "ACCOUNTANT") {
        const since = dayStart(todayISO());
        const todayRefunds = await prisma.refund.aggregate({
          where: { studentId, kind: "WALLET_REFUND", createdAt: { gte: since } },
          _sum: { amount: true },
        });
        if (r2((todayRefunds._sum.amount || 0) + amount) > limit) {
          await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Refund", studentId, `Blocked ACCOUNTANT refund Rs.${amount} exceeding daily limit Rs.${limit}.`, { operation: "AUTH", riskLevel: "HIGH" });
          return jsonError(`Cumulative refunds above Rs.${limit} for a student must be approved by the Owner / Admin.`, 403);
        }
      }
      const existing = await prisma.refund.findMany({ where: { refundNo: { startsWith: `REF-${docYear()}-` } }, select: { refundNo: true } });
      const refundNo = nextSeriesNo(existing.map((e) => e.refundNo), `REF-${docYear()}-`);
      const done = await prisma.$transaction(async (tx) => {
        const dec = await tx.studentProfile.updateMany({
          where: { id: studentId, advanceCredit: { gte: amount } },
          data: { advanceCredit: { decrement: amount } },
        });
        if (dec.count !== 1) return null;
        return tx.refund.create({
          data: {
            refundNo, studentId, amount, method, reason, kind: "WALLET_REFUND",
            reference: body.reference ? String(body.reference).slice(0, 80) : null,
            createdById: session.id, createdBy: session.name,
          },
        });
      });
      if (!done) return jsonError("The student's advance balance is less than this amount.", 400);
      await recordAudit(
        session,
        "REFUND_ISSUED",
        "Refund",
        done.id,
        `Refund ${refundNo}: Rs.${amount} by ${method} — ${reason}`,
        { operation: "UPDATE", after: { refundNo, studentId, amount, method, reason } }
      );
      return jsonOk({ refund: done }, 201);
    }

    // Put all undeposited cash (and optional cheques) collected up to a date on one bank deposit slip
    if (action === "create_deposit") {
      const uptoDate = validDate(String(body.uptoDate || "")) || todayISO();
      const depositDate = isISODate(body.depositDate) ? String(body.depositDate) : todayISO();
      const bankName = String(body.bankName || "").trim().slice(0, 120);
      if (!bankName) return jsonError("Bank name is required.", 400);
      const existing = await prisma.bankDeposit.findMany({ where: { depositNo: { startsWith: `DEP-${docYear()}-` } }, select: { depositNo: true } });
      const depositNo = nextSeriesNo(existing.map((e) => e.depositNo), `DEP-${docYear()}-`);
      const dep = await prisma.$transaction(async (tx) => {
        const pays = await tx.payment.findMany({
          where: {
            ...COUNTED_PAYMENT,
            method: { in: ["CASH", "CHEQUE", "DD"] },
            depositId: null,
            paidAt: { lte: dayEnd(uptoDate) },
            OR: [{ pdcDate: null }, { pdcDate: { lte: uptoDate } }],
          },
          select: { id: true, method: true, amount: true, advanceCredited: true },
        });
        if (pays.length === 0) return null;
        const cashAmount = r2(pays.filter((p) => p.method === "CASH").reduce((t, p) => t + p.amount + p.advanceCredited, 0));
        const chequeAmount = r2(pays.filter((p) => p.method !== "CASH").reduce((t, p) => t + p.amount + p.advanceCredited, 0));
        const d = await tx.bankDeposit.create({
          data: {
            depositNo, depositDate, bankName, reference: body.reference ? String(body.reference).slice(0, 80) : null,
            cashAmount, chequeAmount, createdById: session.id, createdBy: session.name,
          },
        });
        await tx.payment.updateMany({ where: { id: { in: pays.map((p) => p.id) } }, data: { depositId: d.id } });
        return d;
      });
      if (!dep) return jsonError("No undeposited cash or cheque receipts up to that date.", 400);
      await recordAudit(
        session,
        "BANK_DEPOSIT_CREATED",
        "BankDeposit",
        dep.id,
        `Deposit ${depositNo}: Cash Rs.${dep.cashAmount}${dep.chequeAmount ? `, Cheques Rs.${dep.chequeAmount}` : ""} to ${bankName}.`,
        { operation: "CREATE", after: { depositNo, bankName, cashAmount: dep.cashAmount, chequeAmount: dep.chequeAmount, depositDate } }
      );
      return jsonOk({ deposit: dep }, 201);
    }

    if (action === "delete_deposit") {
      const id = String(body.id || "");
      const dep = await prisma.bankDeposit.findUnique({ where: { id } });
      if (!dep) return jsonError("Deposit slip not found.", 404);
      if (dep.reconciled) {
        return jsonError("Cannot undo a bank-reconciled deposit slip. Uncheck reconciliation first.", 409);
      }
      const unlinked = await prisma.$transaction(async (tx) => {
        const u = await tx.payment.updateMany({ where: { depositId: id }, data: { depositId: null } });
        await tx.bankDeposit.delete({ where: { id } });
        return u.count;
      });
      await recordAudit(
        session,
        "BANK_DEPOSIT_DELETED",
        "BankDeposit",
        id,
        `Cancelled deposit slip ${dep.depositNo}; released ${unlinked} receipt(s).`,
        { operation: "DELETE", before: { depositNo: dep.depositNo, bankName: dep.bankName, cashAmount: dep.cashAmount, chequeAmount: dep.chequeAmount }, after: { deleted: true, releasedReceipts: unlinked } }
      );
      return jsonOk({ ok: true, releasedReceipts: unlinked });
    }

    if (action === "reconcile_deposit") {
      if (typeof body.reconciled !== "boolean") return jsonError("Select the reconciliation status.", 400);
      const id = String(body.id || "");
      const existingDep = await prisma.bankDeposit.findUnique({ where: { id } });
      if (!existingDep) return jsonError("Deposit slip not found.", 404);
      const dep = await prisma.bankDeposit.update({ where: { id }, data: { reconciled: Boolean(body.reconciled) } });
      await recordAudit(
        session,
        "BANK_DEPOSIT_RECONCILED",
        "BankDeposit",
        id,
        `${dep.depositNo} marked ${dep.reconciled ? "seen in bank statement" : "not yet in bank statement"}.`,
        { operation: "UPDATE", before: { depositNo: existingDep.depositNo, reconciled: existingDep.reconciled }, after: { depositNo: dep.depositNo, reconciled: dep.reconciled } }
      );
      return jsonOk({ deposit: dep });
    }

    return jsonError("Unknown action.", 400);
  } catch (err) {
    if (err instanceof SyntaxError) return jsonError("The request was not valid. Refresh the page and try again.", 400);
    console.error("POST /api/fees/accounts error:", err);
    return jsonError("Action failed.", 500);
  }
}

// ---------- Tally XML (Receipt / Payment / Journal vouchers) ----------
const HEAD_LEDGER: Record<string, string> = {
  TUITION: "Tuition Fee", TRANSPORT: "Transport Fee", LAB: "Lab Fee", LIBRARY: "Library Fee", EXAM: "Exam Fee",
  ANNUAL: "Annual & Session Fee", SPORTS: "Sports & Activity Fee", BOOKS: "Books & Stationery",
  COMPUTER: "Computer Fee", ACTIVITY: "Activity Fund", HOSTEL: "Hostel Fee",
  UNIFORM: "Uniform Sales", ADMISSION: "Admission Fee", FINE: "Late Fine", OTHER: "Other Fee Income",
};
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tdate = (d: string) => d.replace(/-/g, "");
const amt = (n: number) => r2(n).toFixed(2);
const entry = (ledger: string, debit: boolean, amount: number) =>
  `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${esc(ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${debit ? "-" : ""}${amt(amount)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
const voucher = (type: string, date: string, no: string, narration: string, entries: string[]) =>
  `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${type}" ACTION="Create"><DATE>${tdate(date)}</DATE><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME><VOUCHERNUMBER>${esc(no)}</VOUCHERNUMBER><NARRATION>${esc(narration)}</NARRATION>${entries.join("")}</VOUCHER></TALLYMESSAGE>`;
const moneyLedger = (method: string) => (method === "CASH" ? "Cash" : BANK_MODES.has(method) ? "Bank Account" : "Bank Account");

function buildTallyXml(
  payments: Array<{ receiptNo: string; paidAt: Date; method: string; amount: number; advanceCredited: number; reference: string | null; invoice: { invoiceNo: string; category: string; items: { category: string; amount: number }[]; student: { admissionNo: string; user: { name: string } } } }>,
  expenses: Array<{ title: string; category: string; amount: number; method: string; expenseDate: string; paidTo: string; id: string }>,
  refunds: Array<{ refundNo: string; amount: number; method: string; reason: string; createdAt: Date }>
): string {
  const msgs: string[] = [];
  for (const p of payments) {
    const date = istDate(p.paidAt);
    const who = `${p.invoice.student.user.name} (${p.invoice.student.admissionNo}), ${p.invoice.invoiceNo}`;
    const credits = Object.entries(splitByHead(p.amount, p.invoice.items, p.invoice.category))
      .filter(([, v]) => v > 0)
      .map(([head, v]) => entry(HEAD_LEDGER[head] || `${head} Fee`, false, v));
    if (p.method === "ADVANCE_CREDIT") {
      // wallet money applied to fees: Journal Dr Student Advances, Cr income
      msgs.push(voucher("Journal", date, p.receiptNo, `Advance adjusted: ${who}`, [entry("Student Advances", true, p.amount), ...credits]));
      continue;
    }
    const total = r2(p.amount + p.advanceCredited);
    const extra = p.advanceCredited > 0 ? [entry("Student Advances", false, p.advanceCredited)] : [];
    msgs.push(voucher("Receipt", date, p.receiptNo, `Fee received: ${who}${p.reference ? ` Ref ${p.reference}` : ""}`, [entry(moneyLedger(p.method), true, total), ...credits, ...extra]));
  }
  for (const e of expenses) {
    msgs.push(voucher("Payment", e.expenseDate, `EXP-${e.id.slice(-6)}`, `${e.title} — paid to ${e.paidTo}`, [entry(`${e.category.replace(/_/g, " ")} Expenses`, true, e.amount), entry(moneyLedger(e.method), false, e.amount)]));
  }
  for (const r of refunds) {
    msgs.push(voucher("Payment", istDate(r.createdAt), r.refundNo, `Refund: ${r.reason}`, [entry("Student Advances", true, r.amount), entry(moneyLedger(r.method), false, r.amount)]));
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>${msgs.join("\n")}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>\n`;
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));
