import crypto from "node:crypto";
import { prisma } from "./prisma";
import { invoiceNetPayable, todayISO } from "./format";
import { r2 } from "./fee-ledger";
import { buildMonthlyCharge, monthLabel, resolveStructuresForStudent, type MonthlyCharge } from "./fee-jobs";

/** Payments that are not new money at the counter (wallet use, records copied from the paper register). */
export const NOT_NEW_MONEY = ["ADVANCE_CREDIT", "PAPER_RECORD"];

/** Total copied from the paper register (paid before this system). Kept OUT of "collected". */
export async function paperRecordedTotal(): Promise<number> {
  const agg = await prisma.payment.aggregate({
    where: { status: "ACTIVE", method: "PAPER_RECORD", invoice: { status: { not: "VOID" } } },
    _sum: { amount: true },
  });
  return r2(agg._sum.amount || 0);
}

/**
 * Monthly fees are paid in order. Returns an error if the given invoices pay a month while an
 * earlier month of the same student is still unpaid and not part of the same payment.
 */
export async function monthOrderError(invoiceIds: string[]): Promise<string | null> {
  if (invoiceIds.length === 0) return null;
  const paying = await prisma.invoice.findMany({
    where: { id: { in: invoiceIds }, category: "TUITION", billingMonth: { not: null } },
    select: { studentId: true, billingMonth: true },
  });
  for (const studentId of new Set(paying.map((p) => p.studentId))) {
    const mine = paying.filter((p) => p.studentId === studentId);
    const last = mine.map((p) => p.billingMonth!).sort().pop()!;
    const earlier = await prisma.invoice.findMany({
      where: { studentId, category: "TUITION", billingMonth: { lt: last }, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] }, id: { notIn: invoiceIds } },
      select: { billingMonth: true, amount: true, discount: true, lateFine: true, paidAmount: true },
      orderBy: { billingMonth: "asc" },
    });
    const open = earlier.filter((i) => r2(invoiceNetPayable(i) - i.paidAmount) > 0);
    if (open.length) {
      const { monthLabel } = await import("./fee-jobs");
      return `Pay ${open.map((i) => monthLabel(i.billingMonth!)).join(", ")} first — monthly fees are collected in order.`;
    }
  }
  return null;
}

export type MonthState =
  | "PAID" // fully paid in this system
  | "PAPER" // marked paid from the paper register
  | "WAIVED"
  | "PARTIAL"
  | "OVERDUE"
  | "DUE" // billed, not yet past due date
  | "UPCOMING" // not billed yet, can be paid in advance
  | "NO_FEE" // not billed and no monthly fee set for the class
  | "NOT_JOINED"; // before the student's first fee month

export type CardMonth = {
  ym: string;
  label: string; // "Apr"
  longLabel: string; // "Apr 2026"
  state: MonthState;
  invoiceId: string | null;
  invoiceNo: string | null;
  amount: number; // net payable for the month (bill or quote)
  paid: number;
  balance: number; // what is still to pay for this month
  fine: number;
  discount: number;
  gross?: number;
  dueDate: string | null;
  receipts: string[];
  heads: { head: string; amount: number; category?: string }[];
};

export type CardDue = {
  id: string;
  invoiceNo: string;
  title: string;
  category: string;
  dueDate: string;
  amount: number;
  discount: number;
  fine: number;
  paid: number;
  balance: number;
  overdue: boolean;
  addedToday: boolean; // added today (counter add-on) — can still be removed before payment
  heads: { head: string; amount: number; category?: string }[];
};

/** "2026-27" -> ["2026-04", …, "2027-03"] */
export function sessionMonths(session: string): string[] {
  const y = parseInt(String(session).slice(0, 4), 10) || Number(todayISO().slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((3 + i) % 12) + 1;
    return `${m >= 4 ? y : y + 1}-${String(m).padStart(2, "0")}`;
  });
}

export async function getFeeCard(studentId: string) {
  const [stu, cfg, structures] = await Promise.all([
    prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: { user: { select: { name: true } }, classroom: true, transportRoute: true },
    }),
    prisma.schoolConfig.findUnique({ where: { id: "default" } }),
    prisma.feeStructure.findMany(),
  ]);
  if (!stu) return null;

  const session = cfg?.academicSession || "2026-27";
  const months = sessionMonths(session);
  const today = todayISO();
  const startMonth = stu.feeStartMonth && months.includes(stu.feeStartMonth) ? stu.feeStartMonth : months[0];

  const invoices = await prisma.invoice.findMany({
    where: { studentId, status: { not: "VOID" } },
    include: {
      items: { select: { head: true, amount: true, category: true } },
      payments: { where: { status: "ACTIVE" }, select: { receiptNo: true, amount: true, method: true, paidAt: true, chequeStatus: true } },
    },
    orderBy: { dueDate: "asc" },
  });
  const counted = (ps: (typeof invoices)[number]["payments"]) => ps.filter((p) => p.chequeStatus !== "BOUNCED");

  const monthInv = new Map<string, (typeof invoices)[number]>();
  for (const inv of invoices) {
    if (inv.category === "TUITION" && inv.billingMonth && months.includes(inv.billingMonth) && !monthInv.has(inv.billingMonth)) {
      monthInv.set(inv.billingMonth, inv);
    }
  }

  const quotes = new Map<string, MonthlyCharge | null>();
  const cardMonths: CardMonth[] = months.map((ym) => {
    const base = { ym, label: monthLabel(ym).slice(0, 3), longLabel: monthLabel(ym) };
    const inv = monthInv.get(ym);
    if (inv) {
      const net = r2(invoiceNetPayable(inv));
      const paid = r2(inv.paidAmount);
      const balance = r2(Math.max(0, net - paid));
      const pays = counted(inv.payments);
      let state: MonthState;
      if (inv.status === "WAIVED" || net <= 0) state = "WAIVED";
      else if (balance <= 0) state = pays.length > 0 && pays.every((p) => p.method === "PAPER_RECORD") ? "PAPER" : "PAID";
      else if (inv.dueDate < today) state = "OVERDUE";
      else if (paid > 0) state = "PARTIAL";
      else state = "DUE";
      return {
        ...base, state, invoiceId: inv.id, invoiceNo: inv.invoiceNo, amount: net, paid, balance, fine: inv.lateFine, discount: inv.discount, gross: inv.amount,
        dueDate: inv.dueDate, receipts: pays.map((p) => p.receiptNo), heads: inv.items,
      };
    }
    if (ym < startMonth) {
      return { ...base, state: "NOT_JOINED", invoiceId: null, invoiceNo: null, amount: 0, paid: 0, balance: 0, fine: 0, discount: 0, dueDate: null, receipts: [], heads: [] };
    }
    const q = buildMonthlyCharge(stu, structures, ym);
    quotes.set(ym, q);
    if (!q) return { ...base, state: "NO_FEE", invoiceId: null, invoiceNo: null, amount: 0, paid: 0, balance: 0, fine: 0, discount: 0, dueDate: null, receipts: [], heads: [] };
    return {
      ...base, state: "UPCOMING", invoiceId: null, invoiceNo: null, amount: q.net, paid: 0, balance: q.net, fine: 0, discount: q.discount, gross: q.gross,
      dueDate: q.dueDate, receipts: [], heads: q.heads.map((h) => ({ head: h.head, amount: h.amount, category: h.category })),
    };
  });

  // Everything else that is still owed (annual, exam, bus, old-session months…)
  const monthIds = new Set([...monthInv.values()].map((i) => i.id));
  const otherDues: CardDue[] = invoices
    .filter((inv) => !monthIds.has(inv.id))
    .map((inv) => {
      const balance = r2(Math.max(0, invoiceNetPayable(inv) - inv.paidAmount));
      return {
        id: inv.id, invoiceNo: inv.invoiceNo, title: inv.title, category: inv.category, dueDate: inv.dueDate,
        amount: inv.amount, discount: inv.discount, fine: inv.lateFine, paid: inv.paidAmount, balance,
        overdue: inv.dueDate < today, heads: inv.items,
        addedToday: new Date(inv.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) === today,
      };
    })
    .filter((d) => d.balance > 0);

  const sessionStartDate = `${months[0]}-01`;
  const otherPaid = invoices
    .filter((inv) => !monthIds.has(inv.id) && inv.dueDate >= sessionStartDate)
    .filter((inv) => r2(invoiceNetPayable(inv) - inv.paidAmount) <= 0)
    .map((inv) => ({ id: inv.id, invoiceNo: inv.invoiceNo, title: inv.title, amount: r2(invoiceNetPayable(inv)), paper: counted(inv.payments).some((p) => p.method === "PAPER_RECORD") }));

  const recentReceipts = await prisma.payment.findMany({
    where: { invoice: { studentId }, status: "ACTIVE" },
    orderBy: { paidAt: "desc" },
    take: 5,
    select: { receiptNo: true, amount: true, advanceCredited: true, method: true, paidAt: true, accountantSignatureSnapshot: true, invoice: { select: { title: true } } },
  });
  const anyPayment = await prisma.payment.count({ where: { invoice: { studentId }, status: "ACTIVE" } });

  // Plain numbers for the status line
  const billedMonthDue = cardMonths.filter((m) => ["DUE", "OVERDUE", "PARTIAL"].includes(m.state));
  const dueNowMonths = billedMonthDue.filter((m) => (m.dueDate || "") <= today);
  const dueNowOther = otherDues.filter((d) => d.dueDate <= today);
  const dueNow = r2(dueNowMonths.reduce((t, m) => t + m.balance, 0) + dueNowOther.reduce((t, d) => t + d.balance, 0));
  const billedOutstanding = r2(billedMonthDue.reduce((t, m) => t + m.balance, 0) + otherDues.reduce((t, d) => t + d.balance, 0));
  const thisMonth = today.slice(0, 7);
  const unbilledPastMonths = cardMonths.filter((m) => m.state === "UPCOMING" && m.ym <= thisMonth);
  const paidMonths = cardMonths.filter((m) => ["PAID", "PAPER", "WAIVED"].includes(m.state)).length;
  const sessionNet = r2(cardMonths.reduce((t, m) => t + (m.state === "NOT_JOINED" || m.state === "NO_FEE" ? 0 : m.amount), 0));
  const sessionPaid = r2(cardMonths.reduce((t, m) => t + (m.state === "UPCOMING" ? 0 : m.paid), 0));
  const paidUpTo = (() => {
    let last: string | null = null;
    for (const m of cardMonths) {
      if (m.state === "NOT_JOINED") continue;
      if (["PAID", "PAPER", "WAIVED"].includes(m.state)) last = m.longLabel;
      else break;
    }
    return last;
  })();

  // First-time fee setup (paper register / new admission)
  let setup: "NONE" | "PAPER_REGISTER" | "NEW_ADMISSION" = "NONE";
  if (!stu.feeSetupStatus && anyPayment === 0 && stu.enrollmentStatus === "ACTIVE") {
    setup = stu.studentType === "NEW_ADMISSION" ? "NEW_ADMISSION" : "PAPER_REGISTER";
  }
  const oneTime = stu.classroom
    ? resolveStructuresForStudent(
        structures.filter((f) => f.frequency === "ONE_TIME" || f.frequency === "ANNUAL"),
        stu.classroom.gradeLevel,
        stu.studentType || "EXISTING"
      )
    : [];
  const billedTitles = new Set(invoices.map((i) => i.title.toLowerCase()));
  const startupFees = oneTime
    .map((f) => ({
      id: f.id,
      title: f.title,
      category: f.category,
      frequency: f.frequency,
      amount: r2(f.amount + ((f.gstRate || 0) > 0 ? (f.amount * (f.gstRate || 0)) / 100 : 0)),
      alreadyBilled: billedTitles.has(f.title.toLowerCase()) || [...billedTitles].some((t) => t.startsWith(`${f.title.toLowerCase()} `)),
    }));

  // What the counter can add for this student: store items (books, uniform…) and one-off fees from Fee Setup
  const [catalog, cautionHeld] = await Promise.all([
    prisma.feeCatalogItem.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    prisma.cautionDeposit.aggregate({ where: { studentId, status: "HELD" }, _sum: { amount: true } }),
  ]);
  const extraFees = stu.classroom
    ? structures.filter((f) => f.frequency !== "MONTHLY" && (f.gradeLevel === stu.classroom!.gradeLevel || f.gradeLevel.toLowerCase() === "all"))
    : [];
  const chargeOptions = {
    catalog: catalog.map((c) => ({
      id: c.id, name: c.name, category: c.category, stock: c.stockQty,
      price: r2(c.unitPrice + (c.gstRate > 0 ? (c.unitPrice * c.gstRate) / 100 : 0)),
    })),
    fees: extraFees.map((f) => ({
      id: f.id, title: f.title, category: f.category, frequency: f.frequency, applicableTo: f.applicableTo,
      amount: r2(f.amount + ((f.gstRate || 0) > 0 ? (f.amount * (f.gstRate || 0)) / 100 : 0)),
    })),
    cautionHeld: r2(cautionHeld._sum.amount || 0),
  };

  const card = {
    student: {
      id: stu.id,
      name: stu.user.name,
      admissionNo: stu.admissionNo,
      rollNumber: stu.rollNumber,
      className: stu.classroom?.name || "—",
      gradeLevel: stu.classroom?.gradeLevel || null,
      fatherName: stu.fatherName,
      phone: stu.guardianPhone,
      bus: stu.transportRoute ? { code: stu.transportRoute.routeCode, fee: stu.transportRoute.monthlyFee } : null,
      wallet: r2(stu.advanceCredit),
      studentType: stu.studentType,
      rte: stu.rteQuota,
      siblingDiscount: stu.siblingDiscount,
      status: stu.enrollmentStatus,
      feeStartMonth: startMonth,
      feeSetupStatus: stu.feeSetupStatus,
    },
    session,
    today,
    months: cardMonths,
    otherDues,
    otherPaid,
    recentReceipts,
    summary: {
      dueNow,
      dueNowMonths: dueNowMonths.map((m) => m.longLabel),
      dueNowOther: dueNowOther.map((d) => d.title),
      billedOutstanding,
      unbilledPastMonths: unbilledPastMonths.map((m) => m.ym),
      unbilledPastAmount: r2(unbilledPastMonths.reduce((t, m) => t + m.amount, 0)),
      paidMonths,
      sessionNet,
      sessionPaid,
      paidUpTo,
      noFeeSet: cardMonths.some((m) => m.state === "NO_FEE"),
    },
    setup,
    startupFees,
    chargeOptions,
    version: "",
  };
  // Fingerprint of everything money-related: if anything changes, the counter must refresh before saving.
  card.version = crypto
    .createHash("sha1")
    .update(
      JSON.stringify([
        card.student.wallet,
        card.months.map((m) => [m.ym, m.state, m.invoiceId, m.balance, m.amount]),
        card.otherDues.map((d) => [d.id, d.balance]),
        stu.feeSetupStatus,
        startMonth,
      ])
    )
    .digest("hex")
    .slice(0, 16);
  return { card, quotes, stu };
}

export type FeeCard = NonNullable<Awaited<ReturnType<typeof getFeeCard>>>["card"];
