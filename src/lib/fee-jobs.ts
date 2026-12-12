// The automatic fee jobs. Each is run by the nightly scheduler ONLY when switched on in Settings,
// and can also be run by hand from the Fees page.
import { prisma } from "./prisma";
import { invoiceNetPayable, todayISO } from "./format";
import { invoiceStatus, r2 } from "./fee-ledger";
import { nextInvoiceNos } from "./sequence";
import { deliverReminder, toIntlPhone } from "./messaging";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-");
  return `${MONTHS[Math.max(0, Number(m) - 1)] || m} ${y}`;
};

function daysBetween(a: string, b: string): number {
  return Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
}

/** Late fines: Rs/day after the grace period, capped; never touches invoices whose fine was waived. */
export async function runLateFines(): Promise<{ checked: number; updated: number; finePerDay: number }> {
  const today = todayISO();
  const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
  const finePerDay = cfg?.lateFinePerDay ?? 20;
  const cap = cfg?.lateFineCap ?? 500;
  const grace = cfg?.graceDays ?? 0;
  const overdue = await prisma.invoice.findMany({
    where: { dueDate: { lt: today }, fineWaived: false, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
  });
  let updated = 0;
  for (const inv of overdue) {
    if (invoiceNetPayable(inv) - inv.paidAmount <= 0.005) continue;
    const daysLate = daysBetween(inv.dueDate, today) - grace;
    if (daysLate <= 0) continue;
    const fine = r2(Math.min(cap, daysLate * finePerDay));
    if (fine <= inv.lateFine) continue;
    // conditional update: skips this invoice if a payment or waiver changed it meanwhile
    const res = await prisma.invoice.updateMany({
      where: { id: inv.id, lateFine: inv.lateFine, paidAmount: inv.paidAmount, fineWaived: false },
      data: { lateFine: fine, status: invoiceStatus({ ...inv, lateFine: fine }, today) },
    });
    updated += res.count;
  }
  return { checked: overdue.length, updated, finePerDay };
}

/** Monthly invoices from the MONTHLY fee structures (per grade) + tagged bus fee. Skips anyone already billed. */
export async function runMonthlyInvoices(billingMonth: string): Promise<{ created: number; alreadyBilled: number; noFeeStructure: number; gradesWithoutStructure: string[] }> {
  const structures = await prisma.feeStructure.findMany({ where: { frequency: "MONTHLY" } });
  const students = await prisma.studentProfile.findMany({
    where: { enrollmentStatus: "ACTIVE", classroomId: { not: null } },
    include: { classroom: true, transportRoute: true },
  });
  const already = await prisma.invoice.findMany({
    where: { billingMonth, category: "TUITION", status: { not: "VOID" } },
    select: { studentId: true },
  });
  const billed = new Set(already.map((a) => a.studentId));

  type Row = { stu: (typeof students)[number]; heads: { head: string; category: string; amount: number }[]; dueDay: number };
  const rows: Row[] = [];
  let alreadyBilled = 0;
  let noFeeStructure = 0;
  const missing = new Set<string>();
  for (const stu of students) {
    if (billed.has(stu.id)) {
      alreadyBilled++;
      continue;
    }
    const grade = stu.classroom!.gradeLevel;
    const gradeStructs = structures.filter((f) => f.gradeLevel === grade);
    const mine = gradeStructs.length > 0 ? gradeStructs : structures.filter((f) => f.gradeLevel.toLowerCase() === "all");
    if (mine.length === 0) {
      noFeeStructure++;
      missing.add(grade);
      continue;
    }
    const heads = mine.map((f) => ({ head: `${monthLabel(billingMonth)} ${f.title}`, category: f.category, amount: f.amount }));
    if (stu.transportRoute && mine.some((f) => f.includeTransport)) {
      heads.push({
        head: `${monthLabel(billingMonth)} Transport — ${stu.transportRoute.routeCode}`,
        category: "TRANSPORT",
        amount: stu.transportRoute.monthlyFee,
      });
    }
    rows.push({ stu, heads, dueDay: Math.min(28, Math.max(1, mine[0].dueDay || 10)) });
  }
  const gradesWithoutStructure = [...missing].sort();
  if (rows.length === 0) return { created: 0, alreadyBilled, noFeeStructure, gradesWithoutStructure };

  const nos = await nextInvoiceNos(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const { stu, heads, dueDay } = rows[i];
    const gross = r2(heads.reduce((t, h) => t + h.amount, 0));
    const tuition = r2(heads.filter((h) => h.category !== "TRANSPORT").reduce((t, h) => t + h.amount, 0));
    const discount = stu.rteQuota ? gross : stu.siblingDiscount > 0 ? r2((tuition * stu.siblingDiscount) / 100) : 0;
    const dueDate = `${billingMonth}-${String(dueDay).padStart(2, "0")}`;
    await prisma.invoice.create({
      data: {
        invoiceNo: nos[i],
        studentId: stu.id,
        title: `${monthLabel(billingMonth)} Fees${stu.transportRoute ? ` + Bus (${stu.transportRoute.routeCode})` : ""}${stu.rteQuota ? " (RTE Waiver)" : ""}`,
        category: "TUITION",
        billingMonth,
        amount: gross,
        discount,
        dueDate,
        status: invoiceStatus({ amount: gross, discount, lateFine: 0, paidAmount: 0, dueDate, status: "UNPAID" }),
        items: { create: heads },
      },
    });
  }
  return { created: rows.length, alreadyBilled, noFeeStructure, gradesWithoutStructure };
}

/**
 * Reminders N days before the due date and the day after it, once per invoice per day.
 * Free only: emailed when the school has its own SMTP sender, otherwise queued as a one-click WhatsApp link
 * in the Fees > Reminders list for staff to send.
 */
export async function runReminders(sentById: string): Promise<{ emailed: number; toSend: number }> {
  const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
  const school = cfg?.schoolName || "School";
  const before = cfg?.autoReminderDaysBefore ?? 3;
  const today = todayISO();
  const shift = (d: number) => new Date(new Date(today).getTime() + d * 86400000).toISOString().slice(0, 10);
  const targets = [shift(before), shift(-1)];
  const invoices = await prisma.invoice.findMany({
    where: { dueDate: { in: targets }, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
    include: { student: { include: { user: { select: { name: true } }, parent: { include: { user: { select: { name: true, phone: true, email: true } } } } } } },
  });
  const startOfDay = new Date(`${today}T00:00:00+05:30`);
  let emailed = 0, toSend = 0;
  for (const inv of invoices) {
    const balance = r2(invoiceNetPayable(inv) - inv.paidAmount);
    if (balance <= 0) continue;
    const dup = await prisma.feeReminder.findFirst({ where: { invoiceId: inv.id, sentAt: { gte: startOfDay } } });
    if (dup) continue;
    const parentName = inv.student.parent?.user.name || inv.student.guardianName || inv.student.fatherName || "Parent";
    const phone = toIntlPhone(inv.student.parent?.user.phone || inv.student.guardianPhone);
    const overdue = inv.dueDate < today;
    const message = overdue
      ? `Dear ${parentName}, the fee of Rs.${balance} for ${inv.student.user.name} (${inv.title}) was due on ${inv.dueDate} and is still pending. Please pay at the school fee counter as soon as possible to avoid further late fees. - ${school}`
      : `Dear ${parentName}, a gentle reminder: Rs.${balance} for ${inv.student.user.name} (${inv.title}) is due on ${inv.dueDate}. Please pay at the school fee counter by the due date. - ${school}`;
    const d = await deliverReminder(inv.student.parent?.user.email, `${school}: fee reminder for ${inv.student.user.name}`, message);
    await prisma.feeReminder.create({
      data: {
        invoiceId: inv.id, studentId: inv.studentId, recipient: parentName, phone,
        channel: "AUTO", templateType: overdue ? "OVERDUE_1" : "POLITE_DUE", language: "EN",
        message, deliveryStatus: d.status, deliveryNote: d.note, sentById,
      },
    });
    if (d.status === "EMAILED") emailed++;
    else toSend++;
  }
  return { emailed, toSend };
}
