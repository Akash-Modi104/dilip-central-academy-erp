import { withLock } from "@/lib/lock";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";
import { docYear, nextInvoiceNos, lastReceiptSeq } from "@/lib/sequence";
import { invoiceNetPayable, todayISO } from "@/lib/format";
import { COUNTED_PAYMENT, changeInvoicePaid, nextSeriesNo, r2 } from "@/lib/fee-ledger";
import { GST_RATES, PAY_METHODS, isISODate, normalizeRef, parseMoney } from "@/lib/money";
import { recordAudit } from "@/lib/audit";

function fyRange(today: string): [string, string] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const startYear = m >= 4 ? y : y - 1;
  return [`${startYear}-04-01`, `${startYear + 1}-03-31`];
}

function validDate(s: string | null): string | null {
  return s && isISODate(s) ? s : null;
}

const dayStart = (d: string) => new Date(`${d}T00:00:00.000+05:30`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);

export async function GET(request: NextRequest) {
  const { errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const today = todayISO();
    const [defFrom, defTo] = fyRange(today);
    const from = validDate(sp.get("from")) || defFrom;
    const to = validDate(sp.get("to")) || defTo;

    const [cautionDeposits, catalogItems, pendingCheques, chequeHistory, studentsWithFamily, activeStudentsForSibs] =
      await Promise.all([
        prisma.cautionDeposit.findMany({
          include: {
            student: {
              include: {
                user: { select: { name: true } },
                classroom: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 150,
        }),
        prisma.feeCatalogItem.findMany({
          orderBy: [{ isActive: "desc" }, { category: "asc" }, { name: "asc" }],
        }),
        prisma.payment.findMany({
          where: {
            method: { in: ["CHEQUE", "DD"] },
            chequeStatus: "PENDING",
            status: "ACTIVE",
          },
          include: {
            invoice: {
              select: {
                invoiceNo: true,
                title: true,
                student: {
                  select: {
                    id: true,
                    admissionNo: true,
                    guardianPhone: true,
                    user: { select: { name: true } },
                    classroom: { select: { name: true } },
                  },
                },
              },
            },
          },
          orderBy: [{ pdcDate: "asc" }, { paidAt: "asc" }],
        }),
        prisma.payment.findMany({
          where: {
            method: { in: ["CHEQUE", "DD"] },
            chequeStatus: { in: ["CLEARED", "BOUNCED"] },
          },
          include: {
            invoice: {
              select: {
                invoiceNo: true,
                student: { select: { admissionNo: true, user: { select: { name: true } } } },
              },
            },
          },
          orderBy: { paidAt: "desc" },
          take: 25,
        }),
        prisma.studentProfile.findMany({
          where: { familyGroupId: { not: null }, enrollmentStatus: "ACTIVE" },
          select: {
            id: true,
            admissionNo: true,
            familyGroupId: true,
            fatherName: true,
            guardianPhone: true,
            user: { select: { name: true } },
            classroom: { select: { name: true } },
          },
          orderBy: [{ familyGroupId: "asc" }, { admissionNo: "asc" }],
        }),
        prisma.studentProfile.findMany({
          where: { enrollmentStatus: "ACTIVE", guardianPhone: { not: null }, fatherName: { not: null } },
          select: {
            id: true,
            admissionNo: true,
            familyGroupId: true,
            fatherName: true,
            guardianPhone: true,
            user: { select: { name: true } },
            classroom: { select: { name: true } },
          },
        }),
      ]);

    // Financial statements & GST output summary over [from, to]
    const [periodPayments, openInvoices, periodExpenses, periodPayroll, heldWallets, allCautionHeld, periodSettledCaution, periodRefunds] =
      await Promise.all([
        prisma.payment.findMany({
          where: { ...COUNTED_PAYMENT, method: { not: "PAPER_RECORD" }, paidAt: { gte: dayStart(from), lte: dayEnd(to) } },
          include: {
            invoice: {
              select: {
                category: true,
                items: { select: { category: true, amount: true, gstRate: true, gstAmount: true } },
              },
            },
          },
        }),
        prisma.invoice.findMany({
          where: { status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
          select: { amount: true, discount: true, lateFine: true, paidAmount: true },
        }),
        prisma.expenseRecord.findMany({
          where: { expenseDate: { gte: from, lte: to } },
          select: { category: true, amount: true, method: true },
        }),
        prisma.payrollRecord.findMany({
          where: { status: "PAID", paidAt: { gte: dayStart(from), lte: dayEnd(to) } },
          select: { netPay: true },
        }),
        prisma.studentProfile.aggregate({ _sum: { advanceCredit: true } }),
        prisma.cautionDeposit.aggregate({ where: { status: "HELD" }, _sum: { amount: true }, _count: true }),
        prisma.cautionDeposit.findMany({
          where: { status: { not: "HELD" }, settledAt: { gte: dayStart(from), lte: dayEnd(to) } },
          select: { deductionAmount: true, refundAmount: true },
        }),
        prisma.refund.findMany({
          where: { kind: "WALLET_REFUND", createdAt: { gte: dayStart(from), lte: dayEnd(to) } },
          select: { amount: true, method: true },
        }),
      ]);

    const feeIncomeByCategory: Record<string, number> = {};
    const gstByRate: Record<string, { rate: number; taxableValue: number; gstAmount: number; grossTotal: number }> = {
      "0": { rate: 0, taxableValue: 0, gstAmount: 0, grossTotal: 0 },
      "5": { rate: 5, taxableValue: 0, gstAmount: 0, grossTotal: 0 },
      "12": { rate: 12, taxableValue: 0, gstAmount: 0, grossTotal: 0 },
      "18": { rate: 18, taxableValue: 0, gstAmount: 0, grossTotal: 0 },
    };

    let cashCollected = 0;
    let bankUpiCollected = 0;
    let chequePendingTotal = 0;
    let gstOutputPayable = 0;

    for (const p of periodPayments) {
      if (p.method === "ADVANCE_CREDIT") continue;
      const totalMoney = r2(p.amount + (p.advanceCredited || 0));
      if (p.method === "CASH") cashCollected = r2(cashCollected + totalMoney);
      else if (p.chequeStatus === "PENDING") chequePendingTotal = r2(chequePendingTotal + totalMoney);
      else bankUpiCollected = r2(bankUpiCollected + totalMoney);

      const items = p.invoice.items;
      const itemSum = items.reduce((s, it) => s + it.amount, 0);
      if (items.length > 0 && itemSum > 0) {
        const ratio = Math.min(1.5, p.amount / itemSum);
        for (const it of items) {
          const shareGross = r2(it.amount * ratio);
          const shareGst = r2((it.gstAmount || 0) * ratio);
          const shareBase = r2(Math.max(0, shareGross - shareGst));
          feeIncomeByCategory[it.category] = r2((feeIncomeByCategory[it.category] || 0) + shareBase);
          gstOutputPayable = r2(gstOutputPayable + shareGst);
          const rateKey = String(it.gstRate || 0);
          if (!gstByRate[rateKey]) gstByRate[rateKey] = { rate: it.gstRate || 0, taxableValue: 0, gstAmount: 0, grossTotal: 0 };
          gstByRate[rateKey].taxableValue = r2(gstByRate[rateKey].taxableValue + shareBase);
          gstByRate[rateKey].gstAmount = r2(gstByRate[rateKey].gstAmount + shareGst);
          gstByRate[rateKey].grossTotal = r2(gstByRate[rateKey].grossTotal + shareGross);
        }
      } else {
        const cat = p.invoice.category || "OTHER";
        feeIncomeByCategory[cat] = r2((feeIncomeByCategory[cat] || 0) + p.amount);
        gstByRate["0"].taxableValue = r2(gstByRate["0"].taxableValue + p.amount);
        gstByRate["0"].grossTotal = r2(gstByRate["0"].grossTotal + p.amount);
      }
    }

    const deductionIncome = r2(periodSettledCaution.reduce((s, d) => s + (d.deductionAmount || 0), 0));
    const totalFeeIncome = r2(Object.values(feeIncomeByCategory).reduce((s, v) => s + v, 0));
    const totalIncome = r2(totalFeeIncome + deductionIncome);

    const expenseByCategory: Record<string, number> = {};
    let cashExpenses = 0;
    let bankExpenses = 0;
    for (const e of periodExpenses) {
      expenseByCategory[e.category] = r2((expenseByCategory[e.category] || 0) + e.amount);
      if (e.method === "CASH") cashExpenses = r2(cashExpenses + e.amount);
      else bankExpenses = r2(bankExpenses + e.amount);
    }
    const payrollExpense = r2(periodPayroll.reduce((s, pr) => s + pr.netPay, 0));
    if (payrollExpense > 0) {
      expenseByCategory["STAFF_PAYROLL"] = r2((expenseByCategory["STAFF_PAYROLL"] || 0) + payrollExpense);
    }
    const totalExpenses = r2(Object.values(expenseByCategory).reduce((s, v) => s + v, 0));
    const netSurplus = r2(totalIncome - totalExpenses);

    const receivables = r2(
      openInvoices.reduce((s, inv) => s + Math.max(0, invoiceNetPayable(inv) - inv.paidAmount), 0)
    );
    const inventoryAssetValue = r2(
      catalogItems.filter((c) => c.isActive).reduce((s, c) => s + c.unitPrice * c.stockQty, 0)
    );
    const advanceWalletLiability = r2(heldWallets._sum.advanceCredit || 0);
    const cautionDepositLiability = r2(allCautionHeld._sum.amount || 0);
    const walletCashRefunds = r2(periodRefunds.filter((r) => r.method === "CASH").reduce((s, r) => s + r.amount, 0));
    const walletBankRefunds = r2(periodRefunds.filter((r) => r.method !== "CASH").reduce((s, r) => s + r.amount, 0));
    const cashAsset = r2(Math.max(0, cashCollected - cashExpenses - walletCashRefunds));
    const bankAsset = r2(Math.max(0, bankUpiCollected - bankExpenses - payrollExpense - walletBankRefunds));

    const trialBalance = [
      { ledger: "Cash in Hand Counter A/c", group: "Asset", debit: cashAsset, credit: 0 },
      { ledger: "Bank / UPI / NEFT A/c (Net of Payroll & Bank Exp.)", group: "Asset", debit: bankAsset, credit: 0 },
      { ledger: "Cheques in Transit / PDC Pending", group: "Asset", debit: chequePendingTotal, credit: 0 },
      { ledger: "Student Fee Receivables (AR)", group: "Asset", debit: receivables, credit: 0 },
      { ledger: "School Store Inventory (Books/Uniforms)", group: "Asset", debit: inventoryAssetValue, credit: 0 },
      ...Object.entries(expenseByCategory).map(([cat, amt]) => ({
        ledger: `Expense — ${cat.replace(/_/g, " ")}`,
        group: "Expense",
        debit: amt,
        credit: 0,
      })),
      ...Object.entries(feeIncomeByCategory).map(([cat, amt]) => ({
        ledger: `Income — ${cat.replace(/_/g, " ")} Fees`,
        group: "Income",
        debit: 0,
        credit: amt,
      })),
      ...(deductionIncome > 0
        ? [{ ledger: "Income — Caution Deposit Deductions", group: "Income", debit: 0, credit: deductionIncome }]
        : []),
      { ledger: "Caution / Security Deposit Liability A/c", group: "Liability", debit: 0, credit: cautionDepositLiability },
      { ledger: "Student Advance Fee Wallet Liability", group: "Liability", debit: 0, credit: advanceWalletLiability },
      { ledger: "GST Output Tax Payable A/c", group: "Liability", debit: 0, credit: gstOutputPayable },
    ];
    const totalDebit = r2(trialBalance.reduce((s, r) => s + r.debit, 0));
    const totalCredit = r2(trialBalance.reduce((s, r) => s + r.credit, 0));
    const balancingFigure = r2(totalDebit - totalCredit);
    if (Math.abs(balancingFigure) >= 0.01) {
      trialBalance.push({
        ledger: "General School Capital / Opening Reserve (Balancing)",
        group: "Equity / Reserve",
        debit: balancingFigure < 0 ? r2(Math.abs(balancingFigure)) : 0,
        credit: balancingFigure > 0 ? balancingFigure : 0,
      });
    }

    // Group siblings & suggest unlinked pairs by fatherName + guardianPhone
    const groupMap = new Map<string, typeof studentsWithFamily>();
    for (const s of studentsWithFamily) {
      if (!s.familyGroupId) continue;
      if (!groupMap.has(s.familyGroupId)) groupMap.set(s.familyGroupId, []);
      groupMap.get(s.familyGroupId)!.push(s);
    }

    const suggestBuckets = new Map<string, typeof activeStudentsForSibs>();
    for (const s of activeStudentsForSibs) {
      if (s.familyGroupId) continue;
      const phone = String(s.guardianPhone || "").replace(/\D/g, "").slice(-10);
      const father = String(s.fatherName || "").trim().toLowerCase();
      if (phone.length < 10 || father.length < 3) continue;
      const k = `${phone}|${father}`;
      if (!suggestBuckets.has(k)) suggestBuckets.set(k, []);
      suggestBuckets.get(k)!.push(s);
    }
    const suggestedPairs = Array.from(suggestBuckets.values())
      .filter((arr) => arr.length >= 2)
      .slice(0, 30);

    return jsonOk({
      today,
      from,
      to,
      cautionSummary: {
        heldCount: allCautionHeld._count,
        heldTotal: cautionDepositLiability,
        settledCount: cautionDeposits.filter((c) => c.status !== "HELD").length,
        refundedTotal: r2(cautionDeposits.reduce((s, c) => s + (c.refundAmount || 0), 0)),
        deductedTotal: r2(cautionDeposits.reduce((s, c) => s + (c.deductionAmount || 0), 0)),
      },
      cautionDeposits,
      catalogItems,
      pdcQueue: pendingCheques.map((p) => ({
        ...p,
        isPdc: Boolean(p.pdcDate),
        isMatured: !p.pdcDate || p.pdcDate <= today,
      })),
      chequeHistory,
      familyGroups: Array.from(groupMap.entries()).map(([familyGroupId, members]) => ({
        familyGroupId,
        members,
      })),
      suggestedSiblingPairs: suggestedPairs,
      statements: {
        incomeExpenditure: {
          feeIncomeByCategory,
          deductionIncome,
          totalIncome,
          expenseByCategory,
          totalExpenses,
          netSurplus,
        },
        balanceSheet: {
          assets: [
            { label: "Cash in Hand (Counter)", amount: cashAsset },
            { label: "Bank / UPI / Online Balances (Net)", amount: bankAsset },
            { label: "Cheques / PDCs Under Clearing", amount: chequePendingTotal },
            { label: "Outstanding Student Receivables", amount: receivables },
            { label: "Uniform & Books Store Inventory", amount: inventoryAssetValue },
          ],
          totalAssets: r2(cashAsset + bankAsset + chequePendingTotal + receivables + inventoryAssetValue),
          liabilities: [
            { label: "Held Caution / Security Deposits", amount: cautionDepositLiability },
            { label: "Student Advance Fee Wallets", amount: advanceWalletLiability },
            { label: "GST Output Tax Payable", amount: gstOutputPayable },
            { label: "Current Period Net Surplus", amount: Math.max(0, netSurplus) },
          ],
          totalLiabilities: r2(cautionDepositLiability + advanceWalletLiability + gstOutputPayable + Math.max(0, netSurplus)),
        },
        trialBalance,
        gstSummary: Object.values(gstByRate).sort((a, b) => a.rate - b.rate),
      },
    });
  } catch (err) {
    console.error("GET /api/fees/enterprise error:", err);
    return jsonError("Failed to load enterprise finance data.", 500);
  }
}

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    if (action === "collect_caution_deposit") {
      const studentId = String(body.studentId || "");
      const amount = parseMoney(body.amount);
      const method = String(body.method || "CASH").toUpperCase();
      const reference = normalizeRef(body.reference);
      const notes = body.notes ? String(body.notes).trim().slice(0, 240) : null;
      if (!studentId || amount === null) return jsonError("Student and positive amount are required.", 400);
      if (!(PAY_METHODS as readonly string[]).includes(method)) return jsonError("Invalid payment method.", 400);
      if (method !== "CASH" && (!reference || reference.length < 4)) {
        return jsonError("Transaction / cheque reference (min 4 chars) is required for non-cash caution deposits.", 400);
      }

      const student = await prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { name: true } } },
      });
      if (!student) return jsonError("Student not found.", 404);

      const prefix = `CD-${docYear()}-`;
      const existing = await prisma.cautionDeposit.findMany({
        where: { receiptNo: { startsWith: prefix } },
        select: { receiptNo: true },
      });
      const receiptNo = nextSeriesNo(existing.map((e) => e.receiptNo), prefix);

      const deposit = await prisma.cautionDeposit.create({
        data: {
          receiptNo,
          studentId,
          amount,
          method,
          reference,
          status: "HELD",
          notes,
          createdById: session.id,
          createdBy: session.name,
        },
      });
      await recordAudit(
        session,
        "CAUTION_DEPOSIT_COLLECTED",
        "CautionDeposit",
        deposit.id,
        `Collected refundable Caution Deposit ${receiptNo} Rs.${amount} (${method}) for ${student.user.name} (${student.admissionNo}).`,
        { operation: "CREATE", after: { receiptNo, studentId, amount, method, status: "HELD" } }
      );
      return jsonOk({ deposit }, 201);
    }

    if (action === "settle_caution_deposit") {
      const depositId = String(body.depositId || "");
      const mode = String(body.mode || "REFUND").toUpperCase(); // REFUND | ADJUST_FEES | PARTIAL_REFUND
      const deductionAmount = parseMoney(body.deductionAmount ?? 0, { allowZero: true }) ?? -1;
      const deductionReason = String(body.deductionReason || "").trim().slice(0, 240);
      const refundMethod = String(body.refundMethod || "BANK_TRANSFER").toUpperCase();
      const refundRef = normalizeRef(body.refundRef);

      if (!depositId || deductionAmount < 0 || !["REFUND", "ADJUST_FEES", "PARTIAL_REFUND"].includes(mode)) {
        return jsonError("Deposit ID, valid settlement mode, and non-negative deduction are required.", 400);
      }
      if (mode !== "ADJUST_FEES" && !(PAY_METHODS as readonly string[]).includes(refundMethod)) {
        return jsonError("Invalid refund method.", 400);
      }

      const dep = await prisma.cautionDeposit.findUnique({
        where: { id: depositId },
        include: { student: { include: { user: { select: { name: true } } } } },
      });
      if (!dep) return jsonError("Caution deposit not found.", 404);
      if (dep.status !== "HELD") return jsonError(`Deposit ${dep.receiptNo} is already settled (${dep.status}).`, 400);
      if (deductionAmount > dep.amount) return jsonError("Deduction cannot exceed original deposit amount.", 400);

      const effectiveDeduction = mode === "ADJUST_FEES" ? dep.amount : deductionAmount;
      const refundAmount = r2(Math.max(0, dep.amount - effectiveDeduction));
      const newStatus =
        refundAmount === 0 ? "ADJUSTED" : effectiveDeduction > 0 ? "PARTIAL_REFUND" : "REFUNDED";

      const result = await prisma.$transaction(async (tx) => {
        let adjustedAgainstInvoices = 0;
        if (mode === "ADJUST_FEES" || Boolean(body.applyDeductionToDues)) {
          let budget = effectiveDeduction;
          const unpaid = await tx.invoice.findMany({
            where: { studentId: dep.studentId, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
            orderBy: { dueDate: "asc" },
          });
          let paySeq = await lastReceiptSeq(tx);
          for (const inv of unpaid) {
            if (budget <= 0) break;
            const rem = Math.max(0, invoiceNetPayable(inv) - inv.paidAmount);
            if (rem <= 0) continue;
            const applyAmt = r2(Math.min(budget, rem));
            budget = r2(budget - applyAmt);
            adjustedAgainstInvoices = r2(adjustedAgainstInvoices + applyAmt);
            paySeq++;
            const sigCfg = await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantSignature: true } });
            await tx.payment.create({
              data: {
                receiptNo: `RCPT-${docYear()}-${paySeq}`,
                invoiceId: inv.id,
                amount: applyAmt,
                method: "BANK_TRANSFER",
                reference: `CD-ADJ-${dep.receiptNo}-${paySeq}`,
                recordedById: session.id,
                accountantSignatureSnapshot: sigCfg?.accountantSignature || "",
              },
            });
            await changeInvoicePaid(tx, inv, applyAmt);
          }
          if (mode === "ADJUST_FEES" && adjustedAgainstInvoices <= 0) {
            throw new Error("NO_DUES_TO_ADJUST");
          }
        }

        const updated = await tx.cautionDeposit.update({
          where: { id: depositId },
          data: {
            status: newStatus,
            deductionAmount: effectiveDeduction,
            deductionReason: deductionReason || (effectiveDeduction > 0 ? "Adjusted against school dues / damages" : null),
            refundAmount,
            refundMethod: refundAmount > 0 ? refundMethod : null,
            refundRef: refundAmount > 0 ? refundRef : null,
            settledAt: new Date(),
            settledBy: session.name,
          },
        });
        return { updated, adjustedAgainstInvoices };
      });

      await recordAudit(
        session,
        "CAUTION_DEPOSIT_SETTLED",
        "CautionDeposit",
        depositId,
        `Settled ${dep.receiptNo} (${dep.student.user.name}): Status=${newStatus}, Deducted Rs.${effectiveDeduction}, Refunded Rs.${refundAmount}${result.adjustedAgainstInvoices > 0 ? ` (Rs.${result.adjustedAgainstInvoices} applied to dues)` : ""}.`,
        {
          operation: "UPDATE",
          before: { status: dep.status, deductionAmount: dep.deductionAmount, refundAmount: dep.refundAmount },
          after: { status: newStatus, deductionAmount: effectiveDeduction, refundAmount },
        }
      );
      return jsonOk({ deposit: result.updated, adjustedAgainstInvoices: result.adjustedAgainstInvoices });
    }

    if (action === "add_catalog_item" || action === "update_catalog_item") {
      const id = String(body.id || "");
      const name = String(body.name || "").trim().slice(0, 120);
      const sku = String(body.sku || "").trim().toUpperCase().slice(0, 30);
      const category = ["UNIFORM", "BOOKS", "OTHER"].includes(String(body.category || "").toUpperCase())
        ? String(body.category).toUpperCase()
        : "UNIFORM";
      const unitPrice = parseMoney(body.unitPrice);
      const gstRate = Number(body.gstRate || 0);
      const rawStock = body.stockQty === undefined || body.stockQty === "" ? 0 : Number(body.stockQty);
      if (!Number.isInteger(rawStock) || rawStock < 0 || rawStock > 100000) {
        return jsonError("Stock quantity must be a whole number between 0 and 100000.", 400);
      }
      const stockQty = rawStock;
      const isActive = body.isActive !== false;

      if (!name || !sku || unitPrice === null) {
        return jsonError("SKU, item name, and positive unit price are required.", 400);
      }
      if (!(GST_RATES as readonly number[]).includes(gstRate)) {
        return jsonError("GST rate must be 0, 5, 12, or 18%.", 400);
      }

      if (action === "add_catalog_item") {
        const dup = await prisma.feeCatalogItem.findUnique({ where: { sku } });
        if (dup) return jsonError(`Catalog SKU "${sku}" already exists.`, 409);
        const item = await prisma.feeCatalogItem.create({
          data: { sku, name, category, unitPrice, gstRate, stockQty, isActive },
        });
        await recordAudit(
          session,
          "CATALOG_ITEM_ADDED",
          "FeeCatalogItem",
          item.id,
          `Added store item ${sku} — ${name} (Rs.${unitPrice}, GST ${gstRate}%, Stock ${stockQty}).`,
          { operation: "CREATE", after: { sku, name, category, unitPrice, gstRate, stockQty } }
        );
        return jsonOk({ item }, 201);
      }

      const before = await prisma.feeCatalogItem.findUnique({ where: { id } });
      if (!before) return jsonError("Catalog item not found.", 404);
      const dupSku = await prisma.feeCatalogItem.findFirst({ where: { sku, id: { not: id } } });
      if (dupSku) return jsonError(`Catalog SKU "${sku}" already belongs to another item.`, 409);
      const item = await prisma.feeCatalogItem.update({
        where: { id },
        data: { sku, name, category, unitPrice, gstRate, stockQty, isActive },
      });
      await recordAudit(
        session,
        "CATALOG_ITEM_UPDATED",
        "FeeCatalogItem",
        id,
        `Updated store item ${sku} — ${name} (Rs.${unitPrice}, Stock ${stockQty}).`,
        { operation: "UPDATE", before: { ...before }, after: { ...item } }
      );
      return jsonOk({ item });
    }

    if (action === "delete_catalog_item") {
      if (session.role === "ACCOUNTANT") {
        return jsonError("Only Owner / Admin can delete catalog items.", 403);
      }
      const id = String(body.id || "");
      const ex = await prisma.feeCatalogItem.findUnique({ where: { id } });
      if (!ex) return jsonError("Catalog item not found.", 404);
      await prisma.feeCatalogItem.delete({ where: { id } });
      await recordAudit(
        session,
        "CATALOG_ITEM_DELETED",
        "FeeCatalogItem",
        id,
        `Deleted catalog item ${ex.sku} — ${ex.name}.`,
        { operation: "DELETE", before: { ...ex } }
      );
      return jsonOk({ ok: true });
    }

    if (action === "sell_catalog_items") {
      const studentId = String(body.studentId || "");
      const rawLines = Array.isArray(body.items) ? body.items : [];
      const collectNow = Boolean(body.collectNow);
      const method = String(body.method || "CASH").toUpperCase();
      const reference = normalizeRef(body.reference);
      const dueDate = isISODate(body.dueDate) ? String(body.dueDate) : todayISO();

      if (!studentId || rawLines.length === 0) {
        return jsonError("Student and at least one store item are required.", 400);
      }
      if (collectNow && !(PAY_METHODS as readonly string[]).includes(method)) {
        return jsonError("Invalid payment method.", 400);
      }
      if (collectNow && method !== "CASH" && (!reference || reference.length < 4)) {
        return jsonError("Enter transaction reference (min 4 chars) for instant non-cash collection.", 400);
      }
      if (collectNow && reference) {
        const dupRef = await prisma.payment.findFirst({
          where: {
            AND: [
              { OR: [{ reference }, { reference: { startsWith: `${reference}-` } }] },
              { OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }] },
              { status: "ACTIVE" },
            ],
          },
        });
        if (dupRef) {
          return jsonError(`Duplicate transaction reference "${reference}" already recorded on receipt ${dupRef.receiptNo}.`, 409);
        }
      }

      const student = await prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { name: true } } },
      });
      if (!student || student.enrollmentStatus !== "ACTIVE") {
        return jsonError("Active student required.", 400);
      }

      const qtyById = new Map<string, number>();
      for (const l of rawLines as Array<{ catalogItemId?: unknown; qty?: unknown }>) {
        const cid = String(l.catalogItemId || "");
        const qty = Math.round(Number(l.qty || 1));
        if (!cid || !Number.isFinite(qty) || qty < 1 || qty > 100) {
          return jsonError("Each catalog item must have valid ID and quantity (1–100).", 400);
        }
        qtyById.set(cid, (qtyById.get(cid) || 0) + qty);
      }

      const res = await prisma.$transaction(async (tx) => {
        const itemsDb = await tx.feeCatalogItem.findMany({
          where: { id: { in: Array.from(qtyById.keys()) }, isActive: true },
        });
        if (itemsDb.length !== qtyById.size) {
          throw new Error("ITEM_NOT_FOUND");
        }

        const lineItems: Array<{ head: string; category: string; amount: number; gstRate: number; gstAmount: number; catalogItemId: string }> = [];
        for (const dbItem of itemsDb) {
          const qty = qtyById.get(dbItem.id)!;
          if (dbItem.stockQty < qty) {
            throw new Error(`LOW_STOCK:${dbItem.name} (${dbItem.stockQty} left)`);
          }
          await tx.feeCatalogItem.update({
            where: { id: dbItem.id },
            data: { stockQty: { decrement: qty } },
          });
          const base = r2(dbItem.unitPrice * qty);
          const gstAmt = dbItem.gstRate > 0 ? r2((base * dbItem.gstRate) / 100) : 0;
          lineItems.push({
            head: `${dbItem.name} x${qty}${dbItem.gstRate > 0 ? ` (+${dbItem.gstRate}% GST)` : ""}`,
            category: dbItem.category,
            amount: r2(base + gstAmt),
            gstRate: dbItem.gstRate,
            gstAmount: gstAmt,
            catalogItemId: dbItem.id,
          });
        }

        const gross = r2(lineItems.reduce((s, it) => s + it.amount, 0));
        const [invNo] = await nextInvoiceNos(1, undefined, tx);
        const primaryCat = lineItems[0].category || "UNIFORM";
        const invoice = await tx.invoice.create({
          data: {
            invoiceNo: invNo,
            studentId,
            title: `School Store (${lineItems.map((l) => l.head.split(" (+")[0]).join(", ").slice(0, 90)})`,
            category: primaryCat,
            billingMonth: dueDate.slice(0, 7),
            amount: gross,
            paidAmount: collectNow ? gross : 0,
            dueDate,
            status: collectNow ? "PAID" : "UNPAID",
            items: { create: lineItems },
          },
          include: { items: true },
        });

        let payment = null;
        if (collectNow) {
          const paySeq = (await lastReceiptSeq(tx)) + 1;
          const sigCfg = await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantSignature: true } });
          payment = await tx.payment.create({
            data: {
              receiptNo: `RCPT-${docYear()}-${paySeq}`,
              invoiceId: invoice.id,
              amount: gross,
              method,
              reference: reference || `${method}-STORE-${paySeq}`,
              chequeStatus: method === "CHEQUE" || method === "DD" ? "PENDING" : null,
              recordedById: session.id,
              accountantSignatureSnapshot: sigCfg?.accountantSignature || "",
            },
          });
        }
        return { invoice, payment };
      });

      await recordAudit(
        session,
        "STORE_SALE_RECORDED",
        "Invoice",
        res.invoice.id,
        `Billed Store items to ${student.user.name} (${res.invoice.invoiceNo}, Rs.${res.invoice.amount})${res.payment ? ` & collected ${res.payment.receiptNo}` : ""}.`,
        { operation: "CREATE", after: { invoiceNo: res.invoice.invoiceNo, amount: res.invoice.amount, collected: Boolean(res.payment) } }
      );
      return jsonOk(res, 201);
    }

    if (action === "link_family_group") {
      const studentIds = Array.isArray(body.studentIds) ? Array.from(new Set(body.studentIds.map(String))).filter(Boolean) : [];
      let familyGroupId = body.familyGroupId ? String(body.familyGroupId).trim().toUpperCase().slice(0, 30) : "";
      if (studentIds.length < 1) return jsonError("Select at least one student to link.", 400);
      if (!familyGroupId) {
        const existing = await prisma.studentProfile.findMany({
          where: { familyGroupId: { startsWith: "FAM-" } },
          select: { familyGroupId: true },
        });
        familyGroupId = nextSeriesNo(existing.map((e) => e.familyGroupId || "").filter(Boolean), "FAM-");
      }
      const res = await prisma.studentProfile.updateMany({
        where: { id: { in: studentIds } },
        data: { familyGroupId },
      });
      await recordAudit(
        session,
        "FAMILY_GROUP_LINKED",
        "StudentProfile",
        familyGroupId,
        `Linked ${res.count} student(s) into Family Group ${familyGroupId}.`,
        { operation: "UPDATE", after: { familyGroupId, studentCount: res.count } }
      );
      return jsonOk({ familyGroupId, count: res.count });
    }

    if (action === "auto_link_siblings") {
      const active = await prisma.studentProfile.findMany({
        where: { enrollmentStatus: "ACTIVE", guardianPhone: { not: null }, fatherName: { not: null } },
        select: { id: true, familyGroupId: true, fatherName: true, guardianPhone: true },
      });
      const buckets = new Map<string, typeof active>();
      for (const s of active) {
        const phone = String(s.guardianPhone || "").replace(/\D/g, "").slice(-10);
        const father = String(s.fatherName || "").trim().toLowerCase();
        if (phone.length < 10 || father.length < 3) continue;
        const k = `${phone}|${father}`;
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k)!.push(s);
      }
      const existingFam = await prisma.studentProfile.findMany({
        where: { familyGroupId: { startsWith: "FAM-" } },
        select: { familyGroupId: true },
      });
      let lastCode = existingFam.map((e) => e.familyGroupId || "").filter(Boolean);
      let linkedGroups = 0;
      let linkedStudents = 0;
      for (const group of buckets.values()) {
        if (group.length < 2) continue;
        const code = group.find((g) => g.familyGroupId)?.familyGroupId || nextSeriesNo(lastCode, "FAM-");
        lastCode = [...lastCode, code];
        const needsUpdate = group.filter((g) => g.familyGroupId !== code).map((g) => g.id);
        if (needsUpdate.length > 0) {
          await prisma.studentProfile.updateMany({ where: { id: { in: needsUpdate } }, data: { familyGroupId: code } });
          linkedGroups++;
          linkedStudents += needsUpdate.length;
        }
      }
      await recordAudit(
        session,
        "FAMILY_AUTO_LINKED",
        "StudentProfile",
        null,
        `Auto-linked ${linkedStudents} sibling(s) across ${linkedGroups} family group(s) by Father Name + Guardian Mobile.`,
        { operation: "UPDATE" }
      );
      return jsonOk({ linkedGroups, linkedStudents });
    }

    return jsonError("Unknown enterprise fee action.", 400);
  } catch (err) {
    if (err instanceof Error && err.message === "NO_DUES_TO_ADJUST") {
      return jsonError("This student has no unpaid fee dues to adjust against. Choose Refund instead.", 400);
    }
    if (err instanceof Error && err.message === "ITEM_NOT_FOUND") {
      return jsonError("One or more catalog items were not found or inactive.", 404);
    }
    if (err instanceof Error && err.message.startsWith("LOW_STOCK:")) {
      return jsonError(`Insufficient stock: ${err.message.slice("LOW_STOCK:".length)}`, 409);
    }
    console.error("POST /api/fees/enterprise error:", err);
    return jsonError("Failed to process enterprise fee action.", 500);
  }
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));
