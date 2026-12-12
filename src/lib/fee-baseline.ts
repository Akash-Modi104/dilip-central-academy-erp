import type { Prisma, PrismaClient } from "@prisma/client";
import { invoiceNetPayable, todayISO } from "./format";
import { buildMonthlyCharge, monthLabel } from "./fee-jobs";
import { changeInvoicePaid, r2 } from "./fee-ledger";
import { getSessionMonthOptions } from "./money";
import { docYear, nextInvoiceNos } from "./sequence";

type Db = PrismaClient | Prisma.TransactionClient;

export type StudentFeeSearchSummary = {
  pendingDue: number;
  overdueDue: number;
  paidTillLabel: string | null;
  feeSetupNeeded: boolean;
  feeStatusCode: "INACTIVE" | "SETUP_NEEDED" | "OVERDUE" | "DUE" | "CLEAR";
  feeStatusSummary: string;
};

/**
 * Computes compact, accurate fee-status badges for up to ~25 student search matches
 * so Fee Collection search dropdowns immediately display enrollment + fee status.
 */
export async function enrichStudentsFeeStatus(
  students: Array<{
    id: string;
    enrollmentStatus: string;
    feeStartMonth?: string | null;
    feeSetupStatus?: string | null;
    advanceCredit?: number;
    studentType?: string | null;
  }>,
  academicSession = "2026-27"
): Promise<Map<string, StudentFeeSearchSummary>> {
  const result = new Map<string, StudentFeeSearchSummary>();
  if (students.length === 0) return result;

  const ids = students.map((s) => s.id);
  const today = todayISO();
  const months = getSessionMonthOptions(academicSession).map((m) => m.ym);

  const invoices = await prismaFindInvoices(ids);
  const byStu = new Map<string, typeof invoices>();
  for (const inv of invoices) {
    if (!byStu.has(inv.studentId)) byStu.set(inv.studentId, []);
    byStu.get(inv.studentId)!.push(inv);
  }

  for (const stu of students) {
    const mine = byStu.get(stu.id) || [];
    let pendingDue = 0;
    let overdueDue = 0;
    let hasAnyPayment = false;
    const paidMonths = new Set<string>();

    for (const inv of mine) {
      if (inv._count.payments > 0 || inv.paidAmount > 0) hasAnyPayment = true;
      const net = invoiceNetPayable(inv);
      const bal = r2(Math.max(0, net - inv.paidAmount));
      if (["UNPAID", "PARTIAL", "OVERDUE"].includes(inv.status) && bal > 0) {
        pendingDue = r2(pendingDue + bal);
        if (inv.dueDate < today) overdueDue = r2(overdueDue + bal);
      }
      if (
        inv.category === "TUITION" &&
        inv.billingMonth &&
        months.includes(inv.billingMonth) &&
        (inv.status === "PAID" || inv.status === "WAIVED" || bal <= 0)
      ) {
        paidMonths.add(inv.billingMonth);
      }
    }

    const startMonth =
      stu.feeStartMonth && months.includes(stu.feeStartMonth) ? stu.feeStartMonth : months[0];
    let lastContiguous: string | null = null;
    for (const ym of months) {
      if (ym < startMonth) continue;
      if (paidMonths.has(ym)) lastContiguous = ym;
      else break;
    }
    const sortedPaid = Array.from(paidMonths).sort();
    const latestPaidYm = lastContiguous || (sortedPaid.length > 0 ? sortedPaid[sortedPaid.length - 1] : null);
    const paidTillLabel = latestPaidYm ? `Paid till ${monthLabel(latestPaidYm)}` : null;

    const feeSetupNeeded =
      !stu.feeSetupStatus && !hasAnyPayment && stu.enrollmentStatus === "ACTIVE";

    let feeStatusCode: StudentFeeSearchSummary["feeStatusCode"] = "CLEAR";
    let feeStatusSummary = "";
    if (stu.enrollmentStatus !== "ACTIVE") {
      feeStatusCode = "INACTIVE";
      feeStatusSummary = `${stu.enrollmentStatus.replace(/_/g, " ")}${pendingDue > 0 ? ` · ₹${pendingDue.toLocaleString("en-IN")} due` : ""}`;
    } else if (overdueDue > 0) {
      feeStatusCode = "OVERDUE";
      feeStatusSummary = `₹${overdueDue.toLocaleString("en-IN")} Overdue${paidTillLabel ? ` · ${paidTillLabel}` : ""}`;
    } else if (pendingDue > 0) {
      feeStatusCode = "DUE";
      feeStatusSummary = `₹${pendingDue.toLocaleString("en-IN")} Due${paidTillLabel ? ` · ${paidTillLabel}` : ""}`;
    } else if (feeSetupNeeded) {
      feeStatusCode = "SETUP_NEEDED";
      feeStatusSummary =
        stu.studentType === "NEW_ADMISSION"
          ? "New admission — fee setup needed"
          : "First-time — set paid-till month";
    } else if (paidTillLabel) {
      feeStatusCode = "CLEAR";
      feeStatusSummary = `All Clear · ${paidTillLabel}`;
    } else if (stu.feeStartMonth && months.includes(stu.feeStartMonth) && stu.feeStartMonth !== months[0]) {
      feeStatusCode = "CLEAR";
      feeStatusSummary = `Fees start ${monthLabel(stu.feeStartMonth)}`;
    } else {
      feeStatusCode = "CLEAR";
      feeStatusSummary = (stu.advanceCredit || 0) > 0 ? `Clear · Advance ₹${r2(stu.advanceCredit || 0)}` : "No dues billed";
    }

    result.set(stu.id, {
      pendingDue,
      overdueDue,
      paidTillLabel,
      feeSetupNeeded,
      feeStatusCode,
      feeStatusSummary,
    });
  }
  return result;
}

async function prismaFindInvoices(studentIds: string[]) {
  const { prisma } = await import("./prisma");
  return prisma.invoice.findMany({
    where: { studentId: { in: studentIds }, status: { not: "VOID" } },
    select: {
      studentId: true,
      category: true,
      billingMonth: true,
      amount: true,
      discount: true,
      lateFine: true,
      paidAmount: true,
      dueDate: true,
      status: true,
      _count: { select: { payments: { where: { status: "ACTIVE" } } } },
    },
  });
}

function paidAtForMonth(ym: string) {
  const d = `${ym}-10`;
  const today = todayISO();
  return new Date(`${d < today ? d : today}T12:00:00+05:30`);
}

export class FeeBaselineError extends Error {}

/**
 * Applies optional initial "fee paid till month" and/or joining `feeStartMonth`
 * cleanly inside an existing Prisma transaction when a student is added/enrolled.
 */
export async function applyStudentFeeBaseline(
  tx: Db,
  params: {
    studentId: string;
    actorId: string;
    feePaidTillMonth?: string | null;
    feeStartMonth?: string | null;
    academicSession?: string;
    paperRef?: string | null;
  }
): Promise<{ feeStartMonth: string | null; feeSetupStatus: string | null; markedMonths: string[] }> {
  const cfg = await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { academicSession: true } });
  const session = params.academicSession || cfg?.academicSession || "2026-27";
  const months = getSessionMonthOptions(session).map((m) => m.ym);
  const thisMonth = todayISO().slice(0, 7);

  const rawPaidTill = params.feePaidTillMonth ? String(params.feePaidTillMonth).trim() : "";
  const rawStart = params.feeStartMonth ? String(params.feeStartMonth).trim() : "";

  if (rawStart && !months.includes(rawStart)) {
    throw new FeeBaselineError("Fees start month must be inside the current academic session.");
  }

  // Blank or explicit ASK_FIRST_TIME leaves feeSetupStatus=null so Fee Counter prompts on first visit.
  if (!rawPaidTill || rawPaidTill === "ASK_FIRST_TIME") {
    if (rawStart) {
      await tx.studentProfile.update({
        where: { id: params.studentId },
        data: { feeStartMonth: rawStart },
      });
    }
    return { feeStartMonth: rawStart || null, feeSetupStatus: null, markedMonths: [] };
  }

  const startMonth = rawStart || months[0];

  if (rawPaidTill === "NOT_PAID") {
    await tx.studentProfile.update({
      where: { id: params.studentId },
      data: { feeStartMonth: startMonth, feeSetupStatus: "DONE" },
    });
    return { feeStartMonth: startMonth, feeSetupStatus: "DONE", markedMonths: [] };
  }

  if (!months.includes(rawPaidTill)) {
    throw new FeeBaselineError("Paid-till month must be inside the current academic session.");
  }
  if (rawPaidTill > thisMonth) {
    throw new FeeBaselineError("Only months up to the current month can be marked already paid on paper; collect future months at the Fee Counter.");
  }
  if (rawPaidTill < startMonth) {
    throw new FeeBaselineError("Paid-till month cannot be earlier than the fees start month.");
  }

  const student = await tx.studentProfile.findUniqueOrThrow({
    where: { id: params.studentId },
    include: { classroom: true, transportRoute: true },
  });
  const structures = await tx.feeStructure.findMany();
  const toMark = months.filter((ym) => ym >= startMonth && ym <= rawPaidTill);

  // Check if at least the first month can be priced via classroom fee structure
  const canPriceMonths = toMark.some((ym) => buildMonthlyCharge(student, structures, ym) !== null);
  const markedMonths: string[] = [];

  if (canPriceMonths) {
    const year = docYear();
    const prevPapers = await tx.payment.findMany({
      where: { receiptNo: { startsWith: `PAPER-${year}-` } },
      select: { receiptNo: true },
    });
    let seq = prevPapers.reduce((m, r) => Math.max(m, parseInt(r.receiptNo.split("-").pop() || "0", 10) || 0), 0);
    const invNos = await nextInvoiceNos(toMark.length, undefined, tx);
    let k = 0;

    for (const ym of toMark) {
      const existingInv = await tx.invoice.findFirst({
        where: { studentId: student.id, category: "TUITION", billingMonth: ym, status: { not: "VOID" } },
      });
      if (existingInv) continue;

      const charge = buildMonthlyCharge(student, structures, ym);
      if (!charge) continue;

      const inv = await tx.invoice.create({
        data: {
          invoiceNo: invNos[k++],
          studentId: student.id,
          title: charge.title,
          category: "TUITION",
          billingMonth: ym,
          amount: charge.gross,
          discount: charge.discount,
          dueDate: charge.dueDate,
          status: charge.net <= 0 ? "WAIVED" : "UNPAID",
          items: { create: charge.heads },
        },
      });
      if (charge.net > 0) {
        seq++;
        await tx.payment.create({
          data: {
            receiptNo: `PAPER-${year}-${String(seq).padStart(4, "0")}`,
            invoiceId: inv.id,
            amount: charge.net,
            method: "PAPER_RECORD",
            reference: params.paperRef ? String(params.paperRef).slice(0, 40) : "ENROLLMENT_BASELINE",
            paidAt: paidAtForMonth(ym),
            recordedById: params.actorId,
          },
        });
        await changeInvoicePaid(tx, inv, charge.net);
      }
      markedMonths.push(monthLabel(ym));
    }

    await tx.studentProfile.update({
      where: { id: student.id },
      data: { feeStartMonth: startMonth, feeSetupStatus: "DONE" },
    });
    return { feeStartMonth: startMonth, feeSetupStatus: "DONE", markedMonths };
  }

  // Fallback when classroom doesn't have a monthly structure yet: advance feeStartMonth past rawPaidTill
  const idx = months.indexOf(rawPaidTill);
  const nextBillableMonth = idx >= 0 && idx + 1 < months.length ? months[idx + 1] : rawPaidTill;
  await tx.studentProfile.update({
    where: { id: student.id },
    data: { feeStartMonth: nextBillableMonth, feeSetupStatus: "DONE" },
  });
  return { feeStartMonth: nextBillableMonth, feeSetupStatus: "DONE", markedMonths };
}
