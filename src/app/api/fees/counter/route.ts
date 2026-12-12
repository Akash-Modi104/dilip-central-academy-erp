import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { invoiceNetPayable } from "@/lib/format";
import { jsonError, jsonOk, requireSession } from "@/lib/api-utils";
import { r2, changeInvoicePaid, invoiceStatus } from "@/lib/fee-ledger";
import { getFeeCard, sessionMonths } from "@/lib/fee-card";
import { applyStudentFeeBaseline, enrichStudentsFeeStatus, FeeBaselineError } from "@/lib/fee-baseline";
import { withLock } from "@/lib/lock";
import { parseMoney, normalizeRef, PAY_METHODS } from "@/lib/money";
import { docYear, lastReceiptSeq, nextInvoiceNos } from "@/lib/sequence";
import { nextSeriesNo } from "@/lib/fee-ledger";
import { FEE_CATEGORIES } from "@/lib/money";
import { recordAudit } from "@/lib/audit";
import { todayISO } from "@/lib/format";

// Light endpoints for the Quick Collect counter: student search, and one student's dues.
export async function GET(request: NextRequest) {
  const { errorResponse } = await requireSession(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;
  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  const studentId = request.nextUrl.searchParams.get("studentId") || "";

  try {
    if (studentId) {
      const student = await prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { name: true } }, classroom: { select: { name: true } }, transportRoute: { select: { routeCode: true } } },
      });
      if (!student) return jsonError("Student not found.", 404);
      const [invoices, lastPayment, cautionHeldRows] = await Promise.all([
        prisma.invoice.findMany({
          where: { studentId, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
          include: { items: { select: { head: true, amount: true } } },
          orderBy: { dueDate: "asc" },
        }),
        prisma.payment.findFirst({
          where: { invoice: { studentId }, status: "ACTIVE" },
          orderBy: { paidAt: "desc" },
          select: { receiptNo: true, amount: true, paidAt: true, method: true },
        }),
        prisma.cautionDeposit.findMany({
          where: { studentId, status: "HELD" },
          select: { id: true, receiptNo: true, amount: true, receivedAt: true },
        }),
      ]);
      const dues = invoices
        .map((inv) => ({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          title: inv.title,
          dueDate: inv.dueDate,
          status: inv.status,
          amount: inv.amount,
          discount: inv.discount,
          lateFine: inv.lateFine,
          paid: inv.paidAmount,
          balance: r2(invoiceNetPayable(inv) - inv.paidAmount),
          payerType: inv.payerType,
          sponsorName: inv.sponsorName,
          items: inv.items,
        }))
        .filter((d) => d.balance > 0);

      // Find siblings sharing familyGroupId OR same non-null guardianPhone + fatherName
      const sibOr: Array<Record<string, unknown>> = [];
      if (student.familyGroupId) sibOr.push({ familyGroupId: student.familyGroupId });
      if (student.guardianPhone && student.fatherName) {
        sibOr.push({
          AND: [
            { guardianPhone: student.guardianPhone },
            { fatherName: student.fatherName },
          ],
        });
      }
      const siblingProfiles =
        sibOr.length > 0
          ? await prisma.studentProfile.findMany({
              where: { id: { not: studentId }, enrollmentStatus: "ACTIVE", OR: sibOr },
              include: {
                user: { select: { name: true } },
                classroom: { select: { name: true } },
                invoices: {
                  where: { status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
                  include: { items: { select: { head: true, amount: true } } },
                  orderBy: { dueDate: "asc" },
                },
              },
            })
          : [];

      const siblings = siblingProfiles.map((sib) => {
        const sDues = sib.invoices
          .map((inv) => ({
            id: inv.id,
            invoiceNo: inv.invoiceNo,
            title: inv.title,
            dueDate: inv.dueDate,
            status: inv.status,
            amount: inv.amount,
            discount: inv.discount,
            lateFine: inv.lateFine,
            paid: inv.paidAmount,
            balance: r2(invoiceNetPayable(inv) - inv.paidAmount),
            studentId: sib.id,
            studentName: sib.user.name,
            admissionNo: sib.admissionNo,
            className: sib.classroom?.name || "—",
            items: inv.items,
          }))
          .filter((d) => d.balance > 0);
        return {
          id: sib.id,
          name: sib.user.name,
          admissionNo: sib.admissionNo,
          className: sib.classroom?.name || "—",
          familyGroupId: sib.familyGroupId,
          wallet: sib.advanceCredit,
          dues: sDues,
          totalDue: r2(sDues.reduce((t, d) => t + d.balance, 0)),
        };
      });

      const cautionHeldTotal = r2(cautionHeldRows.reduce((s, c) => s + c.amount, 0));
      const cardData = await getFeeCard(studentId);

      return jsonOk({
        student: {
          id: student.id,
          name: student.user.name,
          admissionNo: student.admissionNo,
          rollNumber: student.rollNumber,
          className: student.classroom?.name || "—",
          fatherName: student.fatherName,
          phone: student.guardianPhone,
          bus: student.transportRoute?.routeCode || null,
          wallet: student.advanceCredit,
          familyGroupId: student.familyGroupId,
          studentType: student.studentType,
          cautionHeldTotal,
          cautionDeposits: cautionHeldRows,
          status: student.enrollmentStatus,
        },
        dues,
        totalDue: r2(dues.reduce((t, d) => t + d.balance, 0)),
        siblings,
        familyTotalDue: r2(dues.reduce((t, d) => t + d.balance, 0) + siblings.reduce((t, s) => t + s.totalDue, 0)),
        lastPayment,
        card: cardData?.card ?? null,
      });
    }

    if (q.length < 2) return jsonOk({ results: [] });
    const digits = q.replace(/\D/g, "");
    const results = await prisma.studentProfile.findMany({
      where: {
        OR: [
          { user: { name: { contains: q } } },
          { admissionNo: { contains: q.toUpperCase() } },
          { rollNumber: { contains: q.toUpperCase() } },
          { fatherName: { contains: q } },
          { familyGroupId: { contains: q.toUpperCase() } },
          { classroom: { name: { contains: q } } },
          ...(digits.length >= 4 ? [{ guardianPhone: { contains: digits.slice(-5) } }] : []),
        ],
      },
      include: { user: { select: { name: true } }, classroom: { select: { name: true } } },
      take: 25,
      orderBy: { admissionNo: "asc" },
    });
    const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" }, select: { academicSession: true } });
    const statusMap = await enrichStudentsFeeStatus(results, cfg?.academicSession || "2026-27");
    return jsonOk({
      results: results.map((s) => {
        const feeInfo = statusMap.get(s.id);
        return {
          id: s.id,
          name: s.user.name,
          admissionNo: s.admissionNo,
          className: s.classroom?.name || "—",
          fatherName: s.fatherName,
          status: s.enrollmentStatus,
          studentType: s.studentType,
          wallet: s.advanceCredit,
          pendingDue: feeInfo?.pendingDue ?? 0,
          overdueDue: feeInfo?.overdueDue ?? 0,
          paidTillLabel: feeInfo?.paidTillLabel ?? null,
          feeSetupNeeded: feeInfo?.feeSetupNeeded ?? false,
          feeStatusCode: feeInfo?.feeStatusCode ?? "CLEAR",
          feeStatusSummary: feeInfo?.feeStatusSummary ?? "",
        };
      }),
    });
  } catch (err) {
    console.error("GET /api/fees/counter error:", err);
    return jsonError("Search failed.", 500);
  }
}

// ---------------------------------------------------------------------------
// POST: everything the collection screen saves. One action at a time (lock), and every
// save re-checks the student's live fee card first: if anything changed since the screen
// loaded it (another counter, a concession, the monthly bill run), nothing is saved and
// the fresh card is sent back.
// ---------------------------------------------------------------------------
type Session = NonNullable<Awaited<ReturnType<typeof requireSession>>["session"]>;

class UserError extends Error {
  constructor(message: string, public status = 400, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export const POST = (request: NextRequest) => withLock(() => handlePost(request));

async function handlePost(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonError("The request was not valid. Refresh the page and try again.", 400);
  }
  const action = String(body.action || "");
  const studentId = String(body.studentId || "");
  try {
    if (!studentId) throw new UserError("Choose a student first.");
    const loaded = await getFeeCard(studentId);
    if (!loaded) throw new UserError("Student not found.", 404);
    const { card } = loaded;
    if (card.student.status !== "ACTIVE") throw new UserError(`This student is ${card.student.status.toLowerCase()}; fees can't be collected or set up.`);
    if (body.version !== undefined && body.version !== card.version) {
      throw new UserError("This student's fees changed since you opened them (another payment or change was saved). The fee card has been refreshed — please check it and try again.", 409, { card, stale: true });
    }

    if (action === "collect") return await collect(session!, body, loaded);
    if (action === "paper_register") return await paperRegister(session!, body, loaded);
    if (action === "new_admission") return await newAdmission(session!, body, loaded);
    if (action === "add_charge") return await addCharge(session!, body, loaded);
    if (action === "remove_charge") return await removeCharge(session!, body, loaded);
    if (action === "caution_deposit") return await cautionDeposit(session!, body, loaded);
    if (action === "update_fee_baseline") return await updateFeeBaseline(session!, body, loaded);
    if (action === "skip_setup") {
      await prisma.studentProfile.update({ where: { id: studentId }, data: { feeSetupStatus: "SKIPPED" } });
      await recordAudit(session!, "FEE_SETUP_SKIPPED", "StudentProfile", studentId, `Skipped first-time fee setup for ${card.student.name}.`);
      return jsonOk({ card: (await getFeeCard(studentId))!.card });
    }
    throw new UserError("Unknown action.");
  } catch (err) {
    if (err instanceof UserError) return jsonOk({ error: err.message, ...err.extra }, err.status);
    console.error("POST /api/fees/counter error:", err);
    return jsonError("Could not save. Nothing was changed — please try again.", 500);
  }
}

type Loaded = NonNullable<Awaited<ReturnType<typeof getFeeCard>>>;

function paidAtFor(ym: string) {
  const d = `${ym}-10`;
  return new Date(`${d < todayISO() ? d : todayISO()}T12:00:00+05:30`);
}

async function collect(session: Session, body: Record<string, unknown>, { card, quotes, stu }: Loaded) {
  const invoiceIds = Array.from(new Set((Array.isArray(body.invoiceIds) ? body.invoiceIds : []).map(String)));
  const months = Array.from(new Set((Array.isArray(body.months) ? body.months : []).map(String))).sort();
  if (invoiceIds.length === 0 && months.length === 0) throw new UserError("Tick at least one month or fee to collect.");

  // what is being paid — every figure comes from the live card, never from the screen
  const billed = new Map<string, { id: string; title: string; balance: number; dueDate: string }>();
  for (const m of card.months) if (m.invoiceId && m.balance > 0) billed.set(m.invoiceId, { id: m.invoiceId, title: `${m.longLabel} fees`, balance: m.balance, dueDate: m.dueDate || "" });
  for (const d of card.otherDues) billed.set(d.id, { id: d.id, title: d.title, balance: d.balance, dueDate: d.dueDate });
  for (const id of invoiceIds) if (!billed.has(id)) throw new UserError("One of the ticked fees is already paid or no longer exists. Refresh the card.", 409, { card, stale: true });
  for (const ym of months) {
    const m = card.months.find((x) => x.ym === ym);
    if (!m) throw new UserError(`${ym} is not in this session.`);
    if (m.state === "NOT_JOINED") throw new UserError(`${m.longLabel} is before this student's first fee month.`);
    if (m.state === "NO_FEE") throw new UserError(`No monthly fee is set for ${card.student.className}. Set it in Fees → Easy Setup first.`);
    if (m.state !== "UPCOMING") throw new UserError(`${m.longLabel} is already billed — tick it from the card instead.`, 409, { card, stale: true });
  }
  // Months are paid in order: no later month while an earlier one is still open
  const selectedMonths = new Set<string>([...months, ...card.months.filter((m) => m.invoiceId && invoiceIds.includes(m.invoiceId)).map((m) => m.ym)]);
  if (selectedMonths.size) {
    const lastSel = [...selectedMonths].sort().pop()!;
    const skipped = card.months.filter((m) => m.ym < lastSel && ["DUE", "OVERDUE", "PARTIAL", "UPCOMING"].includes(m.state) && !selectedMonths.has(m.ym));
    if (skipped.length) {
      throw new UserError(`Pay ${skipped.map((m) => m.longLabel).join(", ")} first — months are collected in order.`);
    }
  }
  const totalPreDiscount = r2(invoiceIds.reduce((t, id) => t + billed.get(id)!.balance, 0) + months.reduce((t, ym) => t + quotes.get(ym)!.net, 0));

  // Optional collection-time fee reduction (flat ₹ or %, for a single item/month or spread overall)
  const discountMode = String(body.discountMode || "NONE").toUpperCase();
  const discountTarget = String(body.discountTarget || "OVERALL");
  const discountReason = String(body.discountReason || "").trim();
  const rawDiscVal = body.discountValue === undefined || body.discountValue === "" || body.discountValue === null ? 0 : Number(body.discountValue);

  const lineEntries: Array<{ key: string; preBalance: number; assignedDiscount: number }> = [
    ...months.map((ym) => ({ key: `m:${ym}`, preBalance: quotes.get(ym)!.net, assignedDiscount: 0 })),
    ...invoiceIds.map((id) => ({ key: `inv:${id}`, preBalance: billed.get(id)!.balance, assignedDiscount: 0 })),
  ];

  let totalReduction = 0;
  if (discountMode === "FLAT" || discountMode === "PERCENT") {
    if (!Number.isFinite(rawDiscVal) || rawDiscVal < 0) {
      throw new UserError("Discount value must be zero or a positive number.");
    }
    if (discountMode === "PERCENT" && rawDiscVal > 100) {
      throw new UserError("Percentage discount cannot exceed 100%.");
    }
    const eligible =
      discountTarget === "OVERALL"
        ? lineEntries.filter((e) => e.preBalance > 0)
        : lineEntries.filter((e) => e.key === discountTarget);
    if (eligible.length === 0) {
      throw new UserError("Selected discount target is not in this payment or has ₹0 balance.");
    }
    const eligibleSum = r2(eligible.reduce((s, e) => s + e.preBalance, 0));
    totalReduction =
      discountMode === "PERCENT"
        ? r2((eligibleSum * rawDiscVal) / 100)
        : parseMoney(rawDiscVal, { allowZero: true }) ?? -1;
    if (totalReduction < 0) throw new UserError("Enter a valid discount rupee amount.");
    if (totalReduction > eligibleSum + 0.005) {
      throw new UserError(`Fee reduction ₹${totalReduction} exceeds the eligible fee amount ₹${eligibleSum}.`);
    }
    if (totalReduction > 0) {
      if (discountReason.length < 3) {
        throw new UserError("Enter a short reason (min 3 characters) for reducing the fee.");
      }
      const cfgLimit = await prisma.schoolConfig.findUnique({
        where: { id: "default" },
        select: { concessionApprovalLimit: true },
      });
      const approvalLimit = cfgLimit?.concessionApprovalLimit ?? 500;
      if (session.role === "ACCOUNTANT" && totalReduction > approvalLimit) {
        await recordAudit(
          session,
          "PERMISSION_LIMIT_DENIED",
          "StudentProfile",
          stu.id,
          `Blocked ACCOUNTANT counter discount Rs.${totalReduction} (${discountMode === "PERCENT" ? `${rawDiscVal}%` : `Rs.${rawDiscVal}`}, target=${discountTarget}) exceeding limit Rs.${approvalLimit} for ${card.student.name}.`,
          { operation: "AUTH", riskLevel: "HIGH" }
        );
        throw new UserError(
          `Accountant limit: counter fee reduction above ₹${approvalLimit} requires Owner / Admin.`,
          403
        );
      }
      let remaining = totalReduction;
      for (let i = 0; i < eligible.length; i++) {
        const entry = eligible[i];
        const share =
          i === eligible.length - 1
            ? r2(remaining)
            : r2(Math.min(entry.preBalance, (totalReduction * entry.preBalance) / eligibleSum));
        entry.assignedDiscount = Math.min(entry.preBalance, share);
        remaining = r2(remaining - entry.assignedDiscount);
      }
    }
  } else if (discountMode !== "NONE") {
    throw new UserError("Discount mode must be NONE, FLAT, or PERCENT.");
  }

  const lineDiscMap = new Map(lineEntries.map((e) => [e.key, e.assignedDiscount]));
  totalReduction = r2(lineEntries.reduce((s, e) => s + e.assignedDiscount, 0));
  const total = r2(Math.max(0, totalPreDiscount - totalReduction));

  if (body.expectedTotal !== undefined && Math.abs(Number(body.expectedTotal) - total) > 0.005) {
    throw new UserError(`The total is now ₹${total}, not ₹${body.expectedTotal}. The card has been refreshed.`, 409, { card, stale: true });
  }

  const walletUse = body.walletUse ? parseMoney(body.walletUse, { allowZero: true }) : 0;
  if (walletUse === null) throw new UserError("Advance to use must be a positive amount.");
  if (walletUse > card.student.wallet + 0.005) throw new UserError(`Only ₹${card.student.wallet} advance is available.`);
  if (walletUse > total + 0.005) throw new UserError("Advance used can't be more than the total being paid.");
  const cash = body.amount === undefined || body.amount === "" || body.amount === null ? 0 : parseMoney(body.amount, { allowZero: true });
  if (cash === null) throw new UserError("Amount received must be a positive number.");
  if (cash <= 0 && walletUse <= 0) throw new UserError("Enter the amount received, or use the advance.");
  const extra = r2(cash + walletUse - total);
  if (extra > 0.005 && !body.keepExtra) throw new UserError(`₹${extra} is more than the total. Lower the amount, or keep the extra as advance.`);

  const method = String(body.method || "CASH").toUpperCase();
  let reference: string | null = null;
  let chequeNo: string | null = null;
  if (cash > 0) {
    if (!(PAY_METHODS as readonly string[]).includes(method)) throw new UserError("Choose a payment mode.");
    reference = normalizeRef(body.reference);
    chequeNo = body.chequeNo ? String(body.chequeNo).trim() : null;
    if (method === "CHEQUE" || method === "DD") {
      if (!chequeNo || chequeNo.length < 3) throw new UserError("Enter the cheque / DD number.");
    } else if (method !== "CASH" && (!reference || reference.length < 4)) {
      throw new UserError("Enter the UPI / bank / card transaction reference.");
    }
    if (reference) {
      const dup = await prisma.payment.findFirst({
        where: { status: "ACTIVE", OR: [{ reference }, { reference: { startsWith: `${reference}-` } }], NOT: { chequeStatus: "BOUNCED" } },
        select: { receiptNo: true },
      });
      if (dup) throw new UserError(`Reference ${reference} is already used on receipt ${dup.receiptNo}.`, 409);
    }
  }

  const sigCfg = await prisma.schoolConfig.findUnique({
    where: { id: "default" },
    select: { accountantSignature: true },
  });
  const sigSnapshot = sigCfg?.accountantSignature || "";

  const result = await prisma.$transaction(async (tx) => {
    // 1) bill the advance / unbilled months (same maths as the monthly bill run)
    const targets: Array<{ inv: { id: string; invoiceNo: string; title: string; amount: number; discount: number; lateFine: number; paidAmount: number; dueDate: string; status: string }; balance: number }> = [];
    if (months.length) {
      const nos = await nextInvoiceNos(months.length, undefined, tx);
      for (let i = 0; i < months.length; i++) {
        const q = quotes.get(months[i])!;
        const extraDisc = lineDiscMap.get(`m:${months[i]}`) || 0;
        const totDisc = r2(q.discount + extraDisc);
        const netBal = r2(Math.max(0, q.net - extraDisc));
        const inv = await tx.invoice.create({
          data: {
            invoiceNo: nos[i], studentId: stu.id, title: q.title, category: "TUITION", billingMonth: months[i],
            amount: q.gross, discount: totDisc, dueDate: q.dueDate,
            status: invoiceStatus({ amount: q.gross, discount: totDisc, lateFine: 0, paidAmount: 0, dueDate: q.dueDate, status: "UNPAID" }),
            items: { create: q.heads },
          },
        });
        targets.push({ inv, balance: netBal });
      }
    }
    for (const id of invoiceIds) {
      const extraDisc = lineDiscMap.get(`inv:${id}`) || 0;
      let inv = await tx.invoice.findUniqueOrThrow({ where: { id } });
      let bal = billed.get(id)!.balance;
      if (extraDisc > 0) {
        const nextDisc = r2(inv.discount + extraDisc);
        const updInv = { ...inv, discount: nextDisc };
        const nextStatus = invoiceStatus(updInv);
        inv = await tx.invoice.update({
          where: { id: inv.id },
          data: { discount: nextDisc, status: nextStatus },
        });
        bal = r2(Math.max(0, bal - extraDisc));
      }
      targets.push({ inv, balance: bal });
    }
    targets.sort((a, b) => a.inv.dueDate.localeCompare(b.inv.dueDate)); // oldest first

    const receipts: Array<{ id: string; receiptNo: string; invoiceId: string; invoiceNo: string; title: string; amount: number; advanceCredited: number; method: string; accountantSignatureSnapshot: string }> = [];
    let seq = await lastReceiptSeq(tx);
    const pay = async (t: (typeof targets)[number], amount: number, m: string, ref: string | null) => {
      seq++;
      const p = await tx.payment.create({
        data: {
          receiptNo: `RCPT-${docYear()}-${seq}`, invoiceId: t.inv.id, amount, method: m, reference: ref,
          chequeNo: m === "CHEQUE" || m === "DD" ? chequeNo : null,
          chequeStatus: m === "CHEQUE" || m === "DD" ? "PENDING" : null,
          bankName: m === "CHEQUE" || m === "DD" ? (body.bankName ? String(body.bankName) : null) : null,
          pdcDate: m === "CHEQUE" && body.pdcDate ? String(body.pdcDate) : null,
          recordedById: session.id,
          accountantSignatureSnapshot: sigSnapshot,
        },
      });
      const r = await changeInvoicePaid(tx, t.inv, amount);
      t.inv = { ...t.inv, paidAmount: r.paidAmount, status: r.status };
      t.balance = r2(t.balance - amount);
      receipts.push({ id: p.id, receiptNo: p.receiptNo, invoiceId: t.inv.id, invoiceNo: t.inv.invoiceNo, title: t.inv.title, amount, advanceCredited: 0, method: m, accountantSignatureSnapshot: sigSnapshot });
    };

    // 2) advance wallet first
    if (walletUse > 0) {
      const dec = await tx.studentProfile.updateMany({ where: { id: stu.id, advanceCredit: { gte: walletUse - 0.005 } }, data: { advanceCredit: { decrement: walletUse } } });
      if (dec.count !== 1) throw new UserError("The advance balance changed. Refresh and try again.", 409);
      let left = walletUse;
      for (const t of targets) {
        if (left <= 0) break;
        const a = r2(Math.min(left, t.balance));
        if (a <= 0) continue;
        await pay(t, a, "ADVANCE_CREDIT", `WALLET-${t.inv.invoiceNo}`);
        left = r2(left - a);
      }
    }
    // 3) money received, oldest first
    let left = r2(cash);
    const cashTargets = targets.filter((t) => t.balance > 0);
    let n = 0;
    for (const t of cashTargets) {
      if (left <= 0) break;
      const a = r2(Math.min(left, t.balance));
      if (a <= 0) continue;
      n++;
      await pay(t, a, method, reference ? (cashTargets.length > 1 ? `${reference}-${n}` : reference) : null);
      left = r2(left - a);
    }
    // 4) anything extra goes to the advance wallet, written on the last receipt
    if (extra > 0.005) {
      const last = [...receipts].reverse().find((r) => r.method !== "ADVANCE_CREDIT");
      if (!last) throw new UserError("Extra amount needs a cash/UPI receipt to be written on.");
      await tx.payment.update({ where: { id: last.id }, data: { advanceCredited: extra } });
      await tx.studentProfile.update({ where: { id: stu.id }, data: { advanceCredit: { increment: extra } } });
      last.advanceCredited = extra;
    }
    return receipts;
  });

  await recordAudit(session, "FEE_COLLECTED", "StudentProfile", stu.id,
    `Collected for ${card.student.name}: ₹${cash} by ${method}${walletUse ? ` + ₹${walletUse} from advance` : ""}${extra > 0 ? `, ₹${extra} kept as advance` : ""}${totalReduction > 0 ? `; reduced ₹${totalReduction} (${discountMode === "PERCENT" ? `${rawDiscVal}%` : `₹${rawDiscVal}`}, ${discountTarget}, reason: ${discountReason})` : ""}. Receipts ${result.map((r) => r.receiptNo).join(", ")}${months.length ? `; months billed now: ${months.join(", ")}` : ""}.`,
    {
      operation: "CREATE",
      riskLevel: totalReduction > 500 ? "HIGH" : totalReduction > 0 ? "WATCH" : "NORMAL",
      after: { total, grossTotal: totalPreDiscount, discountReduced: totalReduction, discountMode, discountTarget, discountReason: totalReduction > 0 ? discountReason : null, cash, walletUse, extra, method, months, invoiceIds, receipts: result.map((r) => r.receiptNo) },
    });

  return jsonOk({ receipts: result, total, discountReduced: totalReduction, cash, walletUse, extra, method, reference, card: (await getFeeCard(stu.id))!.card }, 201);
}

async function paperRegister(session: Session, body: Record<string, unknown>, { card, quotes, stu }: Loaded) {
  const months = sessionMonths(card.session);
  const startMonth = String(body.startMonth || card.student.feeStartMonth);
  if (!months.includes(startMonth)) throw new UserError("First fee month must be inside this session.");
  const paidMonths = Array.from(new Set((Array.isArray(body.paidMonths) ? body.paidMonths : []).map(String))).sort();
  for (const ym of paidMonths) {
    if (!months.includes(ym)) throw new UserError(`${ym} is not in this session.`);
    if (ym < startMonth) throw new UserError(`${ym} is before the first fee month.`);
    if (ym > todayISO().slice(0, 7)) throw new UserError("Only months up to this month can be marked paid on paper. Collect future months at the counter.");
  }
  const paperRef = body.paperRef ? String(body.paperRef).trim().slice(0, 40) : null;
  const prevDues = body.previousDues ? parseMoney(body.previousDues) : 0;
  if (prevDues === null) throw new UserError("Previous dues must be a positive amount.");
  const advance = body.advance ? parseMoney(body.advance) : 0;
  if (advance === null) throw new UserError("Advance must be a positive amount.");
  const otherPaid = (Array.isArray(body.otherPaid) ? body.otherPaid : []) as Array<{ title?: unknown; amount?: unknown }>;
  const others: Array<{ title: string; amount: number }> = [];
  for (const o of otherPaid) {
    const title = String(o.title || "").trim();
    const amount = parseMoney(o.amount);
    if (!title || amount === null) throw new UserError("Each other fee paid on paper needs a name and an amount.");
    others.push({ title: title.slice(0, 80), amount });
  }

  // months that need a fresh quote because the start month moved earlier
  const needQuote = paidMonths.filter((ym) => !quotes.get(ym) && !card.months.find((m) => m.ym === ym)?.invoiceId);
  const structures = needQuote.length ? await prisma.feeStructure.findMany() : [];
  const { buildMonthlyCharge } = await import("@/lib/fee-jobs");

  const year = docYear();
  const done = await prisma.$transaction(async (tx) => {
    const prev = await tx.payment.findMany({ where: { receiptNo: { startsWith: `PAPER-${year}-` } }, select: { receiptNo: true } });
    let seq = prev.reduce((m, r) => Math.max(m, parseInt(r.receiptNo.split("-").pop() || "0", 10) || 0), 0);
    const marked: string[] = [];
    const newInvoices = paidMonths.filter((ym) => !card.months.find((m) => m.ym === ym)?.invoiceId).length + others.length + (prevDues ? 1 : 0);
    const nos = newInvoices ? await nextInvoiceNos(newInvoices, undefined, tx) : [];
    let k = 0;
    const paperPay = async (inv: { id: string; invoiceNo: string; amount: number; discount: number; lateFine: number; paidAmount: number; dueDate: string; status: string }, amount: number, when: Date) => {
      seq++;
      await tx.payment.create({
        data: { receiptNo: `PAPER-${year}-${String(seq).padStart(4, "0")}`, invoiceId: inv.id, amount, method: "PAPER_RECORD", reference: paperRef, paidAt: when, recordedById: session.id },
      });
      await changeInvoicePaid(tx, inv, amount);
    };
    for (const ym of paidMonths) {
      const m = card.months.find((x) => x.ym === ym)!;
      if (m.invoiceId) {
        if (m.balance <= 0) continue;
        const inv = await tx.invoice.findUniqueOrThrow({ where: { id: m.invoiceId } });
        await paperPay(inv, m.balance, paidAtFor(ym));
        marked.push(m.longLabel);
        continue;
      }
      const q = quotes.get(ym) || buildMonthlyCharge(stu, structures, ym);
      if (!q) throw new UserError(`No monthly fee is set for ${card.student.className}. Set it in Fees → Easy Setup first.`);
      const inv = await tx.invoice.create({
        data: { invoiceNo: nos[k++], studentId: stu.id, title: q.title, category: "TUITION", billingMonth: ym, amount: q.gross, discount: q.discount, dueDate: q.dueDate, status: q.net <= 0 ? "WAIVED" : "UNPAID", items: { create: q.heads } },
      });
      if (q.net > 0) await paperPay(inv, q.net, paidAtFor(ym));
      marked.push(m.longLabel);
    }
    for (const o of others) {
      const inv = await tx.invoice.create({
        data: { invoiceNo: nos[k++], studentId: stu.id, title: `${o.title} (paper register)`, category: "OTHER", amount: o.amount, dueDate: todayISO(), status: "UNPAID", items: { create: [{ head: o.title, category: "OTHER", amount: o.amount }] } },
      });
      await paperPay(inv, o.amount, new Date());
    }
    if (prevDues) {
      await tx.invoice.create({
        data: { invoiceNo: nos[k++], studentId: stu.id, title: "Previous dues (from paper register)", category: "OTHER", amount: prevDues, dueDate: todayISO(), status: "UNPAID", items: { create: [{ head: "Previous dues brought forward", category: "OTHER", amount: prevDues }] } },
      });
    }
    await tx.studentProfile.update({
      where: { id: stu.id },
      data: { feeStartMonth: startMonth, feeSetupStatus: "DONE", ...(advance ? { advanceCredit: { increment: advance } } : {}) },
    });
    return marked;
  });

  const realDigitalPayments = await prisma.payment.count({
    where: { invoice: { studentId: stu.id }, status: "ACTIVE", method: { notIn: ["PAPER_RECORD", "ADVANCE_CREDIT"] } },
  });

  await recordAudit(session, "FEE_PAPER_REGISTER", "StudentProfile", stu.id,
    `Paper register for ${card.student.name}: first fee month ${startMonth}; paid on paper: ${done.join(", ") || "none"}${others.length ? `; other fees paid: ${others.map((o) => `${o.title} ₹${o.amount}`).join(", ")}` : ""}${prevDues ? `; previous dues ₹${prevDues}` : ""}${advance ? `; advance ₹${advance}` : ""}${paperRef ? `; paper ref ${paperRef}` : ""}${realDigitalPayments > 0 ? " [Note: student already had live digital receipts]" : ""}.`,
    { operation: "CREATE", riskLevel: realDigitalPayments > 0 ? "HIGH" : "NORMAL", after: { startMonth, paidMonths, others, prevDues, advance, paperRef, hadPriorDigitalPayments: realDigitalPayments > 0 } });
  return jsonOk({ card: (await getFeeCard(stu.id))!.card }, 201);
}

async function updateFeeBaseline(session: Session, body: Record<string, unknown>, { card, stu }: Loaded) {
  const realDigitalPayments = await prisma.payment.count({
    where: { invoice: { studentId: stu.id }, status: "ACTIVE", method: { notIn: ["PAPER_RECORD", "ADVANCE_CREDIT"] } },
  });
  if (realDigitalPayments > 0 && session.role !== "ADMIN") {
    await recordAudit(
      session,
      "PERMISSION_LIMIT_DENIED",
      "StudentProfile",
      stu.id,
      `Blocked ${session.role} attempt to alter fee baseline/paid-till for ${card.student.name} after ${realDigitalPayments} digital receipt(s) exist.`,
      { operation: "AUTH", riskLevel: "HIGH" }
    );
    throw new UserError("Only Owner / Admin can change fee paid-till baseline after digital receipts already exist.", 403);
  }
  const prevStart = stu.feeStartMonth || null;
  const prevStatus = stu.feeSetupStatus || null;
  let baselineRes: { feeStartMonth: string | null; feeSetupStatus: string | null; markedMonths: string[] };
  try {
    baselineRes = await prisma.$transaction((tx) =>
      applyStudentFeeBaseline(tx, {
        studentId: stu.id,
        actorId: session.id,
        feePaidTillMonth: body.feePaidTillMonth ? String(body.feePaidTillMonth) : "NOT_PAID",
        feeStartMonth: body.feeStartMonth ? String(body.feeStartMonth) : null,
        academicSession: card.session,
        paperRef: body.paperRef ? String(body.paperRef) : null,
      })
    );
  } catch (e) {
    if (e instanceof FeeBaselineError) throw new UserError(e.message, 400);
    throw e;
  }
  await recordAudit(
    session,
    "STUDENT_FEE_BASELINE_SET",
    "StudentProfile",
    stu.id,
    `Set fee baseline for ${card.student.name}: start=${baselineRes.feeStartMonth || "Apr"}; marked paid=${baselineRes.markedMonths.join(", ") || "none"}.`,
    {
      operation: "UPDATE",
      riskLevel: realDigitalPayments > 0 ? "HIGH" : "NORMAL",
      before: { feeStartMonth: prevStart, feeSetupStatus: prevStatus },
      after: baselineRes,
    }
  );
  return jsonOk({ card: (await getFeeCard(stu.id))!.card }, 201);
}

async function newAdmission(session: Session, body: Record<string, unknown>, { card, stu }: Loaded) {
  const months = sessionMonths(card.session);
  const startMonth = String(body.startMonth || todayISO().slice(0, 7));
  if (!months.includes(startMonth)) throw new UserError("First fee month must be inside this session.");
  const feeIds = Array.from(new Set((Array.isArray(body.feeIds) ? body.feeIds : []).map(String)));
  const chosen = card.startupFees.filter((f) => feeIds.includes(f.id));
  if (chosen.length !== feeIds.length) throw new UserError("One of the chosen fees is not set up for this class.");
  const already = chosen.filter((f) => f.alreadyBilled);
  if (already.length) throw new UserError(`${already.map((f) => f.title).join(", ")} is already billed for this student.`);

  const created = await prisma.$transaction(async (tx) => {
    let inv = null;
    if (chosen.length) {
      const [no] = await nextInvoiceNos(1, undefined, tx);
      const total = r2(chosen.reduce((t, f) => t + f.amount, 0));
      inv = await tx.invoice.create({
        data: {
          invoiceNo: no, studentId: stu.id, title: `Admission fees (${chosen.map((f) => f.title).join(", ")})`.slice(0, 120),
          category: "ADMISSION", amount: total, discount: stu.rteQuota ? total : 0, dueDate: todayISO(),
          status: stu.rteQuota ? "WAIVED" : "UNPAID",
          items: { create: chosen.map((f) => ({ head: f.title, category: f.category, amount: f.amount })) },
        },
      });
    }
    await tx.studentProfile.update({ where: { id: stu.id }, data: { feeStartMonth: startMonth, feeSetupStatus: "DONE" } });
    return inv;
  });
  await recordAudit(session, "FEE_NEW_ADMISSION_SETUP", "StudentProfile", stu.id,
    `New admission fee setup for ${card.student.name}: fees start ${startMonth}${created ? `; ${created.invoiceNo} ₹${created.amount} (${chosen.map((f) => f.title).join(", ")})` : "; no one-time fees"}.`,
    { operation: "CREATE", after: { startMonth, fees: chosen } });
  return jsonOk({ card: (await getFeeCard(stu.id))!.card, invoiceId: created?.id ?? null }, 201);
}

// ---------------------------------------------------------------------------
// Books, uniform and other one-off charges, added at the counter and paid with the rest
// ---------------------------------------------------------------------------
async function addCharge(session: Session, body: Record<string, unknown>, { card, stu }: Loaded) {
  const kind = String(body.kind || "");
  type Line = { head: string; category: string; amount: number; gstRate: number; gstAmount: number; catalogItemId?: string };
  const today = todayISO();

  const created = await prisma.$transaction(async (tx) => {
    const lines: Line[] = [];
    let title = "";
    let category = "OTHER";
    if (kind === "catalog") {
      const raw = (Array.isArray(body.items) ? body.items : []) as Array<{ catalogItemId?: unknown; qty?: unknown }>;
      if (raw.length === 0) throw new UserError("Choose at least one item.");
      for (const r of raw) {
        const qty = Math.round(Number(r.qty || 1));
        if (!Number.isFinite(qty) || qty < 1 || qty > 100) throw new UserError("Quantity must be 1–100.");
        const item = await tx.feeCatalogItem.findUnique({ where: { id: String(r.catalogItemId || "") } });
        if (!item || !item.isActive) throw new UserError("That item is no longer sold.");
        const dec = await tx.feeCatalogItem.updateMany({ where: { id: item.id, stockQty: { gte: qty } }, data: { stockQty: { decrement: qty } } });
        if (dec.count !== 1) throw new UserError(`Only ${item.stockQty} × ${item.name} left in stock.`);
        const base = r2(item.unitPrice * qty);
        const gst = item.gstRate > 0 ? r2((base * item.gstRate) / 100) : 0;
        lines.push({ head: `${item.name} x${qty}`, category: item.category, amount: r2(base + gst), gstRate: item.gstRate, gstAmount: gst, catalogItemId: item.id });
      }
      category = lines[0].category;
      title = `Store: ${lines.map((l) => l.head).join(", ")}`.slice(0, 120);
    } else if (kind === "fee") {
      const fee = card.chargeOptions.fees.find((f) => f.id === String(body.feeId || ""));
      if (!fee) throw new UserError("That fee is not set up for this class.");
      const open = card.otherDues.find((d) => d.title.toLowerCase().startsWith(fee.title.toLowerCase()));
      if (open && !body.allowDuplicate) throw new UserError(`${fee.title} is already billed and unpaid (${open.invoiceNo}). Tick it instead.`, 409);
      lines.push({ head: fee.title, category: fee.category, amount: fee.amount, gstRate: 0, gstAmount: 0 });
      category = fee.category;
      title = fee.title;
    } else if (kind === "custom") {
      title = String(body.title || "").trim().slice(0, 100);
      const amount = parseMoney(body.amount);
      category = String(body.category || "OTHER").toUpperCase();
      if (title.length < 3) throw new UserError("Write what the charge is for (min 3 letters).");
      if (amount === null) throw new UserError("Enter a positive amount.");
      if (!(FEE_CATEGORIES as readonly string[]).includes(category)) category = "OTHER";
      lines.push({ head: title, category, amount, gstRate: 0, gstAmount: 0 });
    } else {
      throw new UserError("Choose what to add.");
    }
    const gross = r2(lines.reduce((t, l) => t + l.amount, 0));
    const discount = stu.rteQuota && kind === "fee" ? gross : 0;
    const [no] = await nextInvoiceNos(1, undefined, tx);
    return tx.invoice.create({
      data: {
        invoiceNo: no, studentId: stu.id, title, category, amount: gross, discount, dueDate: today,
        status: discount >= gross ? "WAIVED" : "UNPAID", items: { create: lines },
      },
    });
  });
  await recordAudit(session, "COUNTER_CHARGE_ADDED", "Invoice", created.id,
    `Added ${created.invoiceNo} "${created.title}" ₹${created.amount} for ${card.student.name} at the counter.`,
    { operation: "CREATE", after: { invoiceNo: created.invoiceNo, title: created.title, amount: created.amount, kind } });
  return jsonOk({ card: (await getFeeCard(stu.id))!.card, invoiceId: created.id }, 201);
}

async function removeCharge(session: Session, body: Record<string, unknown>, { card, stu }: Loaded) {
  const id = String(body.invoiceId || "");
  const inv = await prisma.invoice.findUnique({ where: { id }, include: { items: true } });
  if (!inv || inv.studentId !== stu.id) throw new UserError("Charge not found.", 404);
  if (inv.category === "TUITION" && inv.billingMonth) throw new UserError("Monthly fees can't be removed here.");
  if (inv.paidAmount > 0 || !["UNPAID", "OVERDUE", "WAIVED"].includes(inv.status)) throw new UserError("Only an unpaid charge can be removed. Cancel its receipt first.");
  if (new Date(inv.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) !== todayISO()) {
    throw new UserError("Only charges added today can be removed here. To cancel an older bill, use Invoices & receipts → Void (with a reason).");
  }
  await prisma.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id }, data: { status: "VOID", voidReason: "Removed at the counter before payment", voidedAt: new Date() } });
    for (const it of inv.items) {
      if (!it.catalogItemId) continue;
      const qty = parseInt((/x(\d+)\s*$/.exec(it.head.split(" (+")[0]) || [])[1] || "1", 10);
      await tx.feeCatalogItem.update({ where: { id: it.catalogItemId }, data: { stockQty: { increment: qty } } });
    }
  });
  await recordAudit(session, "COUNTER_CHARGE_REMOVED", "Invoice", id, `Removed unpaid ${inv.invoiceNo} "${inv.title}" ₹${inv.amount} for ${card.student.name}; store stock returned.`, { operation: "UPDATE", before: { status: inv.status }, after: { status: "VOID" } });
  return jsonOk({ card: (await getFeeCard(stu.id))!.card });
}

async function cautionDeposit(session: Session, body: Record<string, unknown>, { card, stu }: Loaded) {
  const amount = parseMoney(body.amount);
  if (amount === null) throw new UserError("Enter the deposit amount.");
  const method = String(body.method || "CASH").toUpperCase();
  if (!(PAY_METHODS as readonly string[]).includes(method)) throw new UserError("Choose a payment mode.");
  const reference = normalizeRef(body.reference);
  if (method !== "CASH" && (!reference || reference.length < 4)) throw new UserError("Enter the transaction / cheque reference.");
  const prefix = `CD-${docYear()}-`;
  const existing = await prisma.cautionDeposit.findMany({ where: { receiptNo: { startsWith: prefix } }, select: { receiptNo: true } });
  const deposit = await prisma.cautionDeposit.create({
    data: { receiptNo: nextSeriesNo(existing.map((e) => e.receiptNo), prefix), studentId: stu.id, amount, method, reference, status: "HELD", notes: "Collected at the fee counter", createdById: session.id, createdBy: session.name },
  });
  await recordAudit(session, "CAUTION_DEPOSIT_COLLECTED", "CautionDeposit", deposit.id, `Refundable caution deposit ${deposit.receiptNo} ₹${amount} (${method}) for ${card.student.name}.`, { operation: "CREATE", after: { receiptNo: deposit.receiptNo, amount, method } });
  return jsonOk({ card: (await getFeeCard(stu.id))!.card, deposit }, 201);
}
