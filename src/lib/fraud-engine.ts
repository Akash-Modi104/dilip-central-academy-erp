import { buildSystemName } from "./audit";
import { r2 } from "./fee-ledger";
import { todayISO } from "./format";
import { prisma } from "./prisma";

export type FraudSeverity = "CRITICAL" | "HIGH" | "MEDIUM";
export type FraudCategory = "ANTI_FRAUD" | "ANTI_ILLEGAL" | "ANTI_CHANGE";
export type FraudSection = "FEE" | "EXPENSE_REFUND" | "CERT_HR" | "ACADEMIC_OPS" | "SECURITY";

export interface DetectedFraudAlert {
  alertKey: string;
  ruleCode: string;
  category: FraudCategory;
  section: FraudSection;
  severity: FraudSeverity;
  title: string;
  explanation: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  ipAddress: string | null;
  systemName: string | null;
  entity: string;
  entityId: string | null;
  action: string;
  changesSummary: string | null;
  occurredAt: string;
  auditLogId: string | null;
  reviewStatus: "PENDING" | "INVESTIGATING" | "DISMISSED_OK" | "CONFIRMED_MISUSE";
  reviewNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface FeeRiskMetrics {
  cashRefunds: number;
  cashExpenseTotalLookback: number;
  cashCollectedLookback: number;
  cashDepositedLookback: number;
  undepositedCashGap: number;
  reversedAmountLookback: number;
  reversedCountLookback: number;
  stalePdcCount: number;
  bouncedChequeCount: number;
  duplicateRefCount: number;
  paperAfterDigitalCount: number;
  cashExpenseSplitDays: number;
}

export async function runFraudDetectionEngine(lookbackDays = 30): Promise<{
  alerts: DetectedFraudAlert[];
  flaggedLogIds: string[];
  feeRiskMetrics: FeeRiskMetrics;
  summary: {
    totalActive: number;
    critical: number;
    high: number;
    medium: number;
    reviewed: number;
    confirmedMisuse: number;
    bySection: Record<FraudSection, number>;
  };
}> {
  const now = new Date();
  const sinceDate = new Date(now.getTime() + 19800000 - (lookbackDays - 1) * 86400000).toISOString().slice(0, 10);
  const since = new Date(sinceDate + "T00:00:00+05:30");
  const istToday = todayISO();
  const twoDaysAgoStr = new Date(Date.now() - 2 * 86400 * 1000 + 5.5 * 3600e3).toISOString().slice(0, 10);

  const normalizeIp = (ip: string | null | undefined) => {
    const v = String(ip || "").trim();
    if (!v) return "";
    if (v === "::1" || v === "127.0.0.1" || v === "::ffff:127.0.0.1") return "localhost";
    return v;
  };

  const [
    recentLogs,
    reviews,
    reversedPayments,
    failedLogins,
    recentPayments,
    recentDeposits,
    recentExpenses,
    recentRefunds,
    recentCautions,
    highDiscountInvoices,
    flaggedCerts,
    schoolConfig,
  ] = await Promise.all([
    prisma.auditLog.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.fraudAlertReview.findMany(),
    prisma.payment.findMany({
      where: { status: "REVERSED", reversedAt: { gte: since } },
      include: {
        invoice: { select: { studentId: true, invoiceNo: true, student: { select: { admissionNo: true, user: { select: { name: true } } } } } },
      },
      orderBy: { reversedAt: "desc" },
    }),
    prisma.auditLog.findMany({
      where: {
        action: {
          in: [
            "LOGIN_FAILED",
            "ACCOUNT_LOCKED",
            "LOGIN_RATE_LIMITED",
            "LOGIN_BLOCKED_LOCKED",
            "LOGIN_BLOCKED_DISABLED",
            "DEMO_RESET_DENIED",
            "BACKUP_RESTORE_FAILED",
          ],
        },
        createdAt: { gte: since },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({
      where: { paidAt: { gte: since, lte: now } },
      select: {
        id: true,
        receiptNo: true,
        invoiceId: true,
        amount: true,
        advanceCredited: true,
        method: true,
        reference: true,
        chequeNo: true,
        chequeStatus: true,
        pdcDate: true,
        status: true,
        depositId: true,
        paidAt: true,
        recordedById: true,
        invoice: {
          select: {
            studentId: true,
            invoiceNo: true,
            title: true,
            student: { select: { admissionNo: true, familyGroupId: true, user: { select: { name: true } } } },
          },
        },
      },
      orderBy: { paidAt: "desc" },
    }),
    prisma.bankDeposit.findMany({
      where: { depositDate: { gte: sinceDate, lte: istToday } },
      select: { id: true, depositNo: true, cashAmount: true, chequeAmount: true, depositDate: true, reconciled: true, createdBy: true, createdById: true },
    }),
    prisma.expenseRecord.findMany({
      where: { expenseDate: { gte: sinceDate, lte: istToday } },
      select: { id: true, title: true, category: true, amount: true, paidTo: true, method: true, expenseDate: true, createdAt: true },
    }),
    prisma.refund.findMany({
      where: { createdAt: { gte: since } },
      select: { id: true, refundNo: true, studentId: true, amount: true, method: true, kind: true, reason: true, createdBy: true, createdById: true, createdAt: true },
    }),
    prisma.cautionDeposit.findMany({
      where: { status: { in: ["REFUNDED", "ADJUSTED", "PARTIAL_REFUND"] }, settledAt: { gte: since } },
      include: { student: { select: { admissionNo: true, user: { select: { name: true } } } } },
    }),
    prisma.invoice.findMany({
      where: {
        status: { not: "VOID" },
        discount: { gte: 1500 },
        amount: { gte: 1500 },
        updatedAt: { gte: since },
      },
      include: { student: { select: { admissionNo: true, rteQuota: true, user: { select: { name: true } } } } },
    }),
    prisma.certificate.findMany({
      where: {
        issuedAt: { gte: since },
        OR: [{ overrideReason: { not: null } }, { status: "REVOKED" }],
      },
      include: { student: { select: { admissionNo: true, user: { select: { name: true } } } } },
    }),
    prisma.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantExpenseLimit: true, concessionApprovalLimit: true } }),
  ]);

  const expenseLimit = schoolConfig?.accountantExpenseLimit ?? 5000;
  const reviewMap = new Map(reviews.map((r) => [r.alertKey, r]));
  const alerts: DetectedFraudAlert[] = [];
  const seenKeys = new Set<string>();
  const flaggedLogIds = new Set<string>();

  function pushAlert(a: Omit<DetectedFraudAlert, "reviewStatus" | "reviewNotes" | "reviewedBy" | "reviewedAt">) {
    if (seenKeys.has(a.alertKey)) return;
    seenKeys.add(a.alertKey);
    if (a.auditLogId) flaggedLogIds.add(a.auditLogId);
    const rev = reviewMap.get(a.alertKey);
    alerts.push({
      ...a,
      reviewStatus: (rev?.status as DetectedFraudAlert["reviewStatus"]) || "PENDING",
      reviewNotes: rev?.notes || null,
      reviewedBy: rev?.reviewedBy || null,
      reviewedAt: rev?.reviewedAt ? rev.reviewedAt.toISOString() : null,
    });
  }

  // Precompute per-actor telemetry + student payment map
  const actorDayIps = new Map<string, Set<string>>();
  const actorDaySystems = new Map<string, Set<string>>();
  const actorReversals7d = new Map<string, number>();
  const actorWriteOffs7d = new Map<string, number>();
  const examEditCounts = new Map<string, number>();
  const reprint24hCounts = new Map<string, number>();
  const dayAgoMs = Date.now() - 86400 * 1000;
  const weekAgoMs = Date.now() - 7 * 86400 * 1000;

  for (const log of recentLogs) {
    const day = new Date(log.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
    if (log.actorId) {
      const k = `${log.actorId}|${day}`;
      const normIp = normalizeIp(log.ipAddress);
      if (normIp) {
        if (!actorDayIps.has(k)) actorDayIps.set(k, new Set());
        actorDayIps.get(k)!.add(normIp);
      }
      const dev = log.systemName || (log.userAgent ? buildSystemName(log.userAgent) : null);
      if (dev) {
        if (!actorDaySystems.has(k)) actorDaySystems.set(k, new Set());
        actorDaySystems.get(k)!.add(dev);
      }
    }
    if (log.createdAt.getTime() >= weekAgoMs && log.actorId) {
      if (/REVERS|VOID|BOUNC/.test(log.action)) {
        actorReversals7d.set(log.actorId, (actorReversals7d.get(log.actorId) || 0) + 1);
      }
      if (log.actorRole !== "ADMIN" && /DISCOUNT|WAIVE_FINE|CREDIT_NOTE|WALLET_REFUND|CONCESSION/.test(log.action)) {
        actorWriteOffs7d.set(log.actorId, (actorWriteOffs7d.get(log.actorId) || 0) + 1);
      }
    }
    if (log.actorRole !== "ADMIN" && /GRADES_RECORDED|MARKS_UPDATED/.test(log.action) && log.entityId) {
      examEditCounts.set(log.entityId, (examEditCounts.get(log.entityId) || 0) + 1);
    }
    if (log.actorRole !== "ADMIN" && log.action.endsWith("_REPRINT") && log.createdAt.getTime() >= dayAgoMs && log.entityId) {
      reprint24hCounts.set(log.entityId, (reprint24hCounts.get(log.entityId) || 0) + 1);
    }
  }

  // Group active payments by student + detect digital-vs-paper / duplicate UTR / stale PDCs / cash gap
  const studentDigitalDates = new Map<string, number>(); // earliest digital payment ms
  const studentPaperPayments: typeof recentPayments = [];
  const activeCashPayments: typeof recentPayments = [];
  const activePaymentsByStudent = new Map<string, typeof recentPayments>();
  const refUsage = new Map<string, Array<(typeof recentPayments)[number]>>();
  let stalePdcCount = 0;
  let bouncedChequeCount = 0;

  let weakReferences = 0;
  for (const p of recentPayments) {
    const sid = p.invoice.studentId;
    if (p.status === "ACTIVE") {
      if (!activePaymentsByStudent.has(sid)) activePaymentsByStudent.set(sid, []);
      activePaymentsByStudent.get(sid)!.push(p);

      if (p.method === "PAPER_RECORD") {
        studentPaperPayments.push(p);
      } else if (p.method !== "ADVANCE_CREDIT") {
        const ms = p.paidAt.getTime();
        const prevMin = studentDigitalDates.get(sid);
        if (!prevMin || ms < prevMin) studentDigitalDates.set(sid, ms);
      }

      if (p.method === "CASH" && p.chequeStatus !== "BOUNCED") {
        activeCashPayments.push(p);
      }
      if ((p.method === "CHEQUE" || p.method === "DD") && p.chequeStatus === "PENDING" && p.pdcDate && p.pdcDate < twoDaysAgoStr) {
        stalePdcCount++;
        const logMatch = recentLogs.find((l) => l.entityId === p.id || l.details.includes(p.receiptNo));
        pushAlert({
          alertKey: `STALE_PDC:${p.id}`,
          ruleCode: "FEE_STALE_MATURED_PDC_OR_BOUNCE",
          category: "ANTI_FRAUD",
          section: "FEE",
          severity: "HIGH",
          title: `Matured PDC / Cheque Sitting Uncleared: ${p.receiptNo} (₹${r2(p.amount + p.advanceCredited)})`,
          explanation: `Cheque ${p.chequeNo || "—"} matured on ${p.pdcDate} for ${p.invoice.student.user.name} (${p.invoice.student.admissionNo}) and is still marked PENDING. Verify cheque deposit or cash substitution.`,
          actorId: p.recordedById || logMatch?.actorId || null,
          actorName: logMatch?.actorName || "Fee Counter",
          actorRole: logMatch?.actorRole || "ACCOUNTANT",
          ipAddress: logMatch?.ipAddress || null,
          systemName: logMatch?.systemName || null,
          entity: "Payment",
          entityId: p.id,
          action: "STALE_MATURED_PDC",
          changesSummary: `Cheque ${p.chequeNo || "—"} matured ${p.pdcDate}, still PENDING`,
          occurredAt: p.paidAt.toISOString(),
          auditLogId: logMatch?.id || null,
        });
      }
      if (p.chequeStatus === "BOUNCED") bouncedChequeCount++;

      // UTR / Bank transaction ref check
      if (["UPI", "BANK_TRANSFER", "CARD", "ONLINE"].includes(p.method)) {
        const rawRef = (p.reference || "").trim().toUpperCase();
        const baseRef = rawRef.replace(/-\d+$/, "");
        if (!baseRef || baseRef.length < 3 || /^(TEST|NULL|NONE|1234|0000|XXXX|NA)$/.test(baseRef)) {
          weakReferences++;
          pushAlert({
            alertKey: `WEAK_REF:${p.id}`,
            ruleCode: "FEE_DUPLICATE_OR_WEAK_TXN_REF",
            category: "ANTI_FRAUD",
            section: "FEE",
            severity: "HIGH",
            title: `Suspicious / Placeholder Digital Reference: ${p.receiptNo} ("${rawRef || "EMPTY"}")`,
            explanation: `${p.method} payment ₹${r2(p.amount + p.advanceCredited)} for ${p.invoice.student.user.name} (${p.invoice.student.admissionNo}) recorded with non-standard reference "${rawRef}". Verify bank/UPI credit.`,
            actorId: p.recordedById || null,
            actorName: "Fee Counter",
            actorRole: "ACCOUNTANT",
            ipAddress: null,
            systemName: null,
            entity: "Payment",
            entityId: p.id,
            action: "WEAK_DIGITAL_REF",
            changesSummary: `${p.method} ref="${rawRef}"`,
            occurredAt: p.paidAt.toISOString(),
            auditLogId: null,
          });
        } else {
          if (!refUsage.has(baseRef)) refUsage.set(baseRef, []);
          refUsage.get(baseRef)!.push(p);
        }
      }
    } else if (p.status === "REVERSED" && p.chequeStatus === "BOUNCED") {
      bouncedChequeCount++;
    }
  }

  // Check duplicate digital UTR across non-family students
  let duplicateRefCount = weakReferences;
  for (const [baseRef, list] of refUsage.entries()) {
    const distinctStudents = Array.from(new Set(list.map((p) => p.invoice.studentId)));
    if (distinctStudents.length <= 1) continue;
    const families = new Set(list.map((p) => p.invoice.student.familyGroupId || p.invoice.studentId));
    if (families.size > 1) {
      duplicateRefCount++;
      const latest = list[0];
      pushAlert({
        alertKey: `DUP_REF:${baseRef}`,
        ruleCode: "FEE_DUPLICATE_OR_WEAK_TXN_REF",
        category: "ANTI_FRAUD",
        section: "FEE",
        severity: "CRITICAL",
        title: `Same Digital Reference "${baseRef}" Used Across ${distinctStudents.length} Unrelated Students`,
        explanation: `Transaction reference ${baseRef} appears across receipts ${list.map((x) => `${x.receiptNo} (${x.invoice.student.user.name})`).join(", ")}. Confirm payment was not double-credited from one UTR.`,
        actorId: latest.recordedById || null,
        actorName: "Fee Counter",
        actorRole: "ACCOUNTANT",
        ipAddress: null,
        systemName: null,
        entity: "Payment",
        entityId: latest.id,
        action: "DUPLICATE_TXN_REF",
        changesSummary: `${list.length} active receipts share ref ${baseRef}`,
        occurredAt: latest.paidAt.toISOString(),
        auditLogId: null,
      });
    }
  }

  // FEE RULE A: Cash collected in lookback vs Bank Deposits recorded
  const cashCollectedLookback = r2(activeCashPayments.reduce((s, p) => s + p.amount + p.advanceCredited, 0));
  const cashDepositedLookback = r2(recentDeposits.reduce((s, d) => s + d.cashAmount, 0));
  const cashExpenseTotalLookback = r2(recentExpenses.filter((e) => e.method === "CASH").reduce((s, e) => s + e.amount, 0));
  const cashRefunds = r2(recentRefunds.filter(r => r.kind === "WALLET_REFUND" && r.method === "CASH").reduce((sum, r) => sum + r.amount, 0));
  const undepositedCashGap = r2(Math.max(0, cashCollectedLookback - cashDepositedLookback - cashExpenseTotalLookback - cashRefunds));
  if (undepositedCashGap >= 50000 && activeCashPayments.length >= 4) {
    const newestCash = activeCashPayments[0];
    pushAlert({
      alertKey: `CASH_GAP:${istToday}`,
      ruleCode: "FEE_CASH_UNDEPOSITED_GAP",
      category: "ANTI_FRAUD",
      section: "FEE",
      severity: undepositedCashGap >= 100000 ? "CRITICAL" : "HIGH",
      title: `Large Undeposited Counter Cash: ₹${undepositedCashGap.toLocaleString("en-IN")} Gap`,
      explanation: `Cash collected in last ${lookbackDays}d = ₹${cashCollectedLookback.toLocaleString("en-IN")} across ${activeCashPayments.length} receipts, minus ₹${cashDepositedLookback.toLocaleString("en-IN")} banked and ₹${cashExpenseTotalLookback.toLocaleString("en-IN")} cash expenses and ₹${cashRefunds} cash refunds = ₹${undepositedCashGap.toLocaleString("en-IN")} net movement. Check opening balance and slips before drawing conclusions.`,
      actorId: newestCash?.recordedById || null,
      actorName: "Fee Counter Cash Drawer",
      actorRole: "ACCOUNTANT",
      ipAddress: null,
      systemName: null,
      entity: "BankDeposit",
      entityId: newestCash?.id || null,
      action: "UNDEPOSITED_CASH_GAP",
      changesSummary: `Collected ₹${cashCollectedLookback} − Deposited ₹${cashDepositedLookback} − Cash Exp ₹${cashExpenseTotalLookback} − Refunds ₹${cashRefunds}`,
      occurredAt: (newestCash?.paidAt || new Date()).toISOString(),
      auditLogId: null,
    });
  }

  // FEE RULE B: Paper-register (`PAPER_RECORD`) marked AFTER digital payments exist (bypassing cash drawer!)
  let paperAfterDigitalCount = 0;
  for (const log of recentLogs) {
    if (log.action === "FEE_PAPER_REGISTER" && log.afterData) {
      try {
        const parsed = JSON.parse(log.afterData) as { hadPriorDigitalPayments?: boolean };
        if (parsed.hadPriorDigitalPayments) {
          paperAfterDigitalCount++;
          pushAlert({
            alertKey: `PAPER_AFTER_DIG:${log.id}`,
            ruleCode: "FEE_PAPER_AFTER_DIGITAL_COLLECTION",
            category: "ANTI_FRAUD",
            section: "FEE",
            severity: "CRITICAL",
            title: `Paper Register Marked After Live Digital Receipts (${log.actorName})`,
            explanation: `${log.details} — marking PAPER_RECORD after a student already has digital receipts bypasses today's cash total. Verify original paper register & physical cash.`,
            actorId: log.actorId,
            actorName: log.actorName,
            actorRole: log.actorRole,
            ipAddress: log.ipAddress,
            systemName: log.systemName,
            entity: log.entity,
            entityId: log.entityId,
            action: log.action,
            changesSummary: log.changesSummary,
            occurredAt: log.createdAt.toISOString(),
            auditLogId: log.id,
          });
        }
      } catch {
        /* ignore malformed JSON */
      }
    }
  }
  void studentPaperPayments;

  // FEE RULE C (RULE 1 + Cancel-and-Recollect-Lower): Reversals + suspicious lower replacement receipt
  let reversedAmountLookback = 0;
  for (const p of reversedPayments) {
    const amt = r2(p.amount + p.advanceCredited);
    reversedAmountLookback = r2(reversedAmountLookback + amt);
    const revAt = p.reversedAt || p.paidAt;
    const hoursDiff = Math.abs(revAt.getTime() - p.paidAt.getTime()) / 3600e3;
    const isSameDay = hoursDiff <= 24;
    const matchingLog = recentLogs.find((l) => l.entityId === p.id && /REVERS|BOUNC/.test(l.action));

    // Check if another active receipt for the same student within 72h is smaller than reversed amount
    const followUps = (activePaymentsByStudent.get(p.invoice.studentId) || []).filter(
      (ap) => ap.paidAt >= revAt && ap.invoice.invoiceNo === p.invoice.invoiceNo && !["PAPER_RECORD","ADVANCE_CREDIT"].includes(ap.method) && ap.paidAt.getTime() - revAt.getTime() <= 72 * 3600e3 && ap.amount + ap.advanceCredited < amt * 0.9
    );
    const hasLowerRecollect = followUps.length > 0;
    const isAdminActor = matchingLog?.actorRole === "ADMIN";
    const actorRevCount = matchingLog?.actorId ? actorReversals7d.get(matchingLog.actorId) || 0 : 0;

    // Only highlight reversals when Cancel-and-Recollect-Lower happens, or non-Admin reverses same-day / 2+ times
    if (!hasLowerRecollect && isAdminActor && actorRevCount < 3) continue;
    if (!hasLowerRecollect && !isSameDay && actorRevCount < 2) continue;

    pushAlert({
      alertKey: `REV:${p.id}`,
      ruleCode: hasLowerRecollect ? "FEE_CANCEL_AND_RECOLLECT_LOWER" : isSameDay ? "SAME_DAY_RECEIPT_REVERSAL" : "RECEIPT_REVERSAL",
      category: "ANTI_FRAUD",
      section: "FEE",
      severity: hasLowerRecollect || isSameDay || actorRevCount >= 2 ? "CRITICAL" : "HIGH",
      title: hasLowerRecollect
        ? `Reversed ₹${amt} Then Collected Lower ₹${r2(followUps[0].amount + followUps[0].advanceCredited)}: ${p.receiptNo}`
        : isSameDay
        ? `Same-Day Receipt Reversal: ${p.receiptNo} (₹${amt})`
        : `Receipt Reversed / Bounced: ${p.receiptNo} (₹${amt})`,
      explanation: `Student ${p.invoice.student.user.name} (${p.invoice.student.admissionNo}) · Invoice ${p.invoice.invoiceNo} · ${p.method} · Reason: ${p.reverseReason || "Unspecified"}${hasLowerRecollect ? ` — followed by smaller receipt ${followUps[0].receiptNo} (classic pocket-skimming check!).` : isSameDay ? " — reversed within 24h of collection (verify physical cash drawer & parent copy!)" : ""}`,
      actorId: matchingLog?.actorId || p.reversedById || null,
      actorName: matchingLog?.actorName || "Staff",
      actorRole: matchingLog?.actorRole || "ACCOUNTANT",
      ipAddress: matchingLog?.ipAddress || null,
      systemName: matchingLog?.systemName || null,
      entity: "Payment",
      entityId: p.id,
      action: matchingLog?.action || "PAYMENT_REVERSED",
      changesSummary: matchingLog?.changesSummary || `Reversed ₹${amt}`,
      occurredAt: (matchingLog?.createdAt || revAt).toISOString(),
      auditLogId: matchingLog?.id || null,
    });
  }

  // FEE RULE D: Cash Expense Splitting / Smurfing just below approval limit (`accountantExpenseLimit`)
  const cashExpByDay = new Map<string, typeof recentExpenses>();
  for (const ex of recentExpenses) {
    if (ex.method === "CASH") {
      if (!cashExpByDay.has(ex.expenseDate)) cashExpByDay.set(ex.expenseDate, []);
      cashExpByDay.get(ex.expenseDate)!.push(ex);
    }
  }
  let cashExpenseSplitDays = 0;
  for (const [expDate, items] of cashExpByDay.entries()) {
    const daySum = r2(items.reduce((s, e) => s + e.amount, 0));
    const nearLimit = items.filter((e) => e.amount >= expenseLimit * 0.65 && e.amount <= expenseLimit);
    if (items.length >= 2 && nearLimit.length >= 2 && daySum > expenseLimit) {
      cashExpenseSplitDays++;
      const logMatch = recentLogs.find((l) => /EXPENSE_CREATED/.test(l.action) && l.details.includes(items[0].title));
      pushAlert({
        alertKey: `EXP_SPLIT:${expDate}`,
        ruleCode: "FEE_CASH_EXPENSE_SPLIT_BELOW_LIMIT",
        category: "ANTI_FRAUD",
        section: "EXPENSE_REFUND",
        severity: "CRITICAL",
        title: `Cash Expenses Split Below ₹${expenseLimit.toLocaleString("en-IN")} Limit on ${expDate} (${items.length} entries = ₹${daySum.toLocaleString("en-IN")})`,
        explanation: `${items.length} separate CASH vouchers (${items.map((x) => `${x.title}: ₹${x.amount}`).join(" + ")}) were booked on ${expDate} totaling ₹${daySum}, each individually below the ₹${expenseLimit} limit.`,
        actorId: logMatch?.actorId || null,
        actorName: logMatch?.actorName || "Fee & Accounts Desk",
        actorRole: logMatch?.actorRole || "ACCOUNTANT",
        ipAddress: logMatch?.ipAddress || null,
        systemName: logMatch?.systemName || null,
        entity: "ExpenseRecord",
        entityId: items[0].id,
        action: "EXPENSE_LIMIT_SPLITTING",
        changesSummary: `Combined ₹${daySum} across ${items.length} near-limit cash vouchers`,
        occurredAt: items[0].createdAt.toISOString(),
        auditLogId: logMatch?.id || null,
      });
    }
  }

  // FEE RULE E: Excessive non-RTE manual invoice discounts (>= 50% and >= ₹1,500) by non-Admin
  for (const inv of highDiscountInvoices) {
    if (inv.student.rteQuota) continue;
    const pct = Math.round((inv.discount / inv.amount) * 100);
    if (pct >= 50 && inv.discount >= 1500) {
      const logMatch = recentLogs.find((l) => l.entityId === inv.id && /DISCOUNT|FEE_COLLECTED|CONCESSION/.test(l.action));
      if (logMatch?.actorRole === "ADMIN") continue;
      pushAlert({
        alertKey: `HIGH_DISC:${inv.id}`,
        ruleCode: "FEE_EXCESSIVE_MANUAL_DISCOUNT",
        category: "ANTI_FRAUD",
        section: "FEE",
        severity: inv.discount >= 3000 ? "CRITICAL" : "HIGH",
        title: `Heavy ${pct}% Fee Discount (₹${inv.discount} off ₹${inv.amount}): ${inv.invoiceNo}`,
        explanation: `${inv.student.user.name} (${inv.student.admissionNo}) non-RTE invoice "${inv.title}" has ₹${inv.discount} reduction (${pct}%). Confirm concession authorization.`,
        actorId: logMatch?.actorId || null,
        actorName: logMatch?.actorName || "Accounts / Counter",
        actorRole: logMatch?.actorRole || "ACCOUNTANT",
        ipAddress: logMatch?.ipAddress || null,
        systemName: logMatch?.systemName || null,
        entity: "Invoice",
        entityId: inv.id,
        action: logMatch?.action || "FEE_DISCOUNT",
        changesSummary: `Gross ₹${inv.amount}, Discount ₹${inv.discount} (${pct}%)`,
        occurredAt: (logMatch?.createdAt || inv.updatedAt).toISOString(),
        auditLogId: logMatch?.id || null,
      });
    }
  }

  // FEE RULE F: Large Cash Wallet Refunds (>= ₹3,000) & Abnormal Caution Deposit Settlements
  for (const ref of recentRefunds) {
    if (ref.method === "CASH" && ref.amount >= 3000) {
      pushAlert({
        alertKey: `CASH_REFUND:${ref.id}`,
        ruleCode: "FEE_CASH_REFUND_OUTFLOW",
        category: "ANTI_FRAUD",
        section: "EXPENSE_REFUND",
        severity: "CRITICAL",
        title: `Large Cash Refund Outflow: ${ref.refundNo} (₹${ref.amount})`,
        explanation: `${ref.createdBy} issued ₹${ref.amount} ${ref.kind.replace(/_/g, " ")} in CASH. Reason: ${ref.reason}. Verify parent signature on cash voucher.`,
        actorId: ref.createdById,
        actorName: ref.createdBy,
        actorRole: "ACCOUNTANT",
        ipAddress: null,
        systemName: null,
        entity: "Refund",
        entityId: ref.id,
        action: ref.kind,
        changesSummary: `Cash refund ₹${ref.amount}`,
        occurredAt: ref.createdAt.toISOString(),
        auditLogId: null,
      });
    }
  }
  for (const cd of recentCautions) {
    if (cd.refundAmount > cd.amount || (cd.refundMethod === "CASH" && cd.refundAmount >= 5000) || cd.deductionAmount >= 3000) {
      pushAlert({
        alertKey: `CAUTION_SETTLE:${cd.id}`,
        ruleCode: "CAUTION_SETTLEMENT_CHECK",
        category: "ANTI_FRAUD",
        section: "EXPENSE_REFUND",
        severity: cd.refundAmount > cd.amount ? "CRITICAL" : "HIGH",
        title: `Unusual Caution Deposit Settlement: ${cd.receiptNo} (${cd.student.user.name})`,
        explanation: `Refunded ₹${cd.refundAmount} (${cd.refundMethod || "—"}) · Deducted ₹${cd.deductionAmount}${cd.deductionReason ? ` (${cd.deductionReason})` : ""}. Settled by ${cd.settledBy || "Staff"}.`,
        actorId: null,
        actorName: cd.settledBy || "Accounts",
        actorRole: "ACCOUNTANT",
        ipAddress: null,
        systemName: null,
        entity: "CautionDeposit",
        entityId: cd.id,
        action: `CAUTION_${cd.status}`,
        changesSummary: `Refund ₹${cd.refundAmount}, Deduction ₹${cd.deductionAmount}`,
        occurredAt: (cd.settledAt || cd.createdAt).toISOString(),
        auditLogId: null,
      });
    }
  }

  // CROSS-MODULE SECTION RULES: Certificates / TC Dues Override or Revocation
  for (const cert of flaggedCerts) {
    const isOverride = Boolean(cert.overrideReason);
    pushAlert({
      alertKey: `CERT_RISK:${cert.id}`,
      ruleCode: isOverride ? "CERT_TC_DUES_OVERRIDE" : "CERT_REVOKED",
      category: "ANTI_ILLEGAL",
      section: "CERT_HR",
      severity: isOverride ? "CRITICAL" : "HIGH",
      title: isOverride
        ? `TC / Certificate Issued With Fee Dues Override: ${cert.certificateNo}`
        : `Certificate Revoked: ${cert.certificateNo} (${cert.type})`,
      explanation: `${cert.student.user.name} (${cert.student.admissionNo}) · Issued by ${cert.issuedByName}. ${isOverride ? `Dues override reason: ${cert.overrideReason}` : `Revoke reason: ${cert.revokeReason || "Unspecified"}`}`,
      actorId: null,
      actorName: cert.issuedByName,
      actorRole: "ADMIN",
      ipAddress: null,
      systemName: null,
      entity: "Certificate",
      entityId: cert.id,
      action: isOverride ? "CERTIFICATE_DUES_OVERRIDE" : "CERTIFICATE_REVOKED",
      changesSummary: cert.overrideReason || cert.revokeReason || cert.status,
      occurredAt: (cert.revokedAt || cert.issuedAt).toISOString(),
      auditLogId: null,
    });
  }

  // RULES 2..7 + High-Signal Audit Log Anomalies Only (zero routine Admin/operational spam)
  for (const log of recentLogs) {
    const day = new Date(log.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const k = log.actorId ? `${log.actorId}|${day}` : "";
    const ipCount = k ? actorDayIps.get(k)?.size || 0 : 0;
    const sysCount = k ? actorDaySystems.get(k)?.size || 0 : 0;

    // RULE 2 (ANTI-ILLEGAL / ACCOUNT SHARING): Same user switching real IPs or PCs/Terminals on same day
    if (log.actorId && (ipCount > 1 || sysCount > 1) && (day === istToday || log.changesSummary?.includes("Switched IP/"))) {
      pushAlert({
        alertKey: `MULTI_DEV:${log.actorId}:${day}`,
        ruleCode: "MULTI_IP_OR_SYSTEM_SWITCH",
        category: "ANTI_ILLEGAL",
        section: "SECURITY",
        severity: "CRITICAL",
        title: `Account Used on Multiple Systems / IPs (${day}): ${log.actorName}`,
        explanation: `${log.actorName} (${log.actorRole}) operated across ${Math.max(1, ipCount)} IP(s) and ${Math.max(1, sysCount)} system(s) on ${day}: [${Array.from(actorDaySystems.get(k) || []).join(" | ")}]. Verify no credential sharing or unauthorized proxy access.`,
        actorId: log.actorId,
        actorName: log.actorName,
        actorRole: log.actorRole,
        ipAddress: Array.from(actorDayIps.get(k) || []).join(", ") || log.ipAddress,
        systemName: Array.from(actorDaySystems.get(k) || []).join(" | ") || log.systemName,
        entity: log.entity,
        entityId: log.entityId,
        action: log.action,
        changesSummary: log.changesSummary,
        occurredAt: log.createdAt.toISOString(),
        auditLogId: log.id,
      });
    }

    // RULE 3 (ANTI-CHANGE): Destructive Governance (Reset/Restore), Fee Baseline Tampering, or Non-Admin Master Config Changes
    const isSystemWipeOrRestore = /DEMO_DATA_RESET|BACKUP_RESTORE$/.test(log.action) || log.action === "BACKUP_RESTORE_SUCCESS";
    const isBaselineTamper = log.action === "STUDENT_FEE_BASELINE_SET" && log.riskLevel === "HIGH";
    const isNonAdminConfigChange =
      log.actorRole !== "ADMIN" &&
      /FEE_STRUCTURE_UPDATED|FEE_STRUCTURE_DELETED|BULK_GRADE_FEES_SAVED|FEE_RULES_UPDATED|SCHOOL_CONFIG_UPDATED|QUICK_CONFIG_SAVED|SIGNATURE_/.test(
        log.action
      );
    if (isSystemWipeOrRestore || isBaselineTamper || isNonAdminConfigChange) {
      const isFeeMaster = /FEE_|BULK_GRADE_FEES|STUDENT_FEE_BASELINE/.test(log.action);
      pushAlert({
        alertKey: `CHANGE:${log.id}`,
        ruleCode: isBaselineTamper ? "FEE_BASELINE_TAMPER" : "CRITICAL_CONFIG_OR_MASTER_CHANGE",
        category: "ANTI_CHANGE",
        section: isFeeMaster ? "FEE" : "SECURITY",
        severity: "CRITICAL",
        title: `Critical System / Fee Rule Event: ${log.action}`,
        explanation: log.details,
        actorId: log.actorId,
        actorName: log.actorName,
        actorRole: log.actorRole,
        ipAddress: log.ipAddress,
        systemName: log.systemName,
        entity: log.entity,
        entityId: log.entityId,
        action: log.action,
        changesSummary: log.changesSummary,
        occurredAt: log.createdAt.toISOString(),
        auditLogId: log.id,
      });
    }

    // RULE 4 (ANTI-FRAUD): Critical Write-Offs (Non-Admin voids/deletions, large discounts >= Rs.2000, or 4+ non-Admin write-off spike)
    const isCriticalVoidOrDel = /EXPENSE_DELETED|INVOICE_VOID|CREDIT_NOTE/.test(log.action) && log.actorRole !== "ADMIN";
    const isNonAdminBigWriteOff =
      log.actorRole !== "ADMIN" &&
      (/FEE_DISCOUNT|FEE_WAIVE_FINE|WALLET_REFUND|CAUTION_REFUND|STUDENT_CONCESSION/.test(log.action) ||
        (log.action === "FEE_COLLECTED" && log.riskLevel === "HIGH"));
    const repeatCount = log.actorId ? actorWriteOffs7d.get(log.actorId) || 0 : 0;
    const isHighAmt = /Rs\.\s?([2-9]\d{3}|\d{5,})|₹\s?([2-9],?\d{3}|\d{2,},)/.test(log.details);
    if (isCriticalVoidOrDel || (isNonAdminBigWriteOff && (isHighAmt || repeatCount >= 4))) {
      const isExpOrRefund = /EXPENSE|WALLET_REFUND|CAUTION_REFUND|CREDIT_NOTE/.test(log.action);
      pushAlert({
        alertKey: isNonAdminBigWriteOff && repeatCount >= 4 && !isHighAmt && !isCriticalVoidOrDel ? `WRITEOFF_SPIKE:${log.actorId}` : `WRITEOFF:${log.id}`,
        ruleCode: repeatCount >= 4 ? "REPEAT_FEE_WRITEOFF_SPIKE" : "FEE_WRITEOFF_OR_OUTFLOW",
        category: "ANTI_FRAUD",
        section: isExpOrRefund ? "EXPENSE_REFUND" : "FEE",
        severity: "CRITICAL",
        title: `High-Risk Reduction / Outflow / Void (${log.action})`,
        explanation: `${log.details}${repeatCount >= 4 ? ` — ${repeatCount} concessions/refunds by ${log.actorName} in the last 7 days.` : ""}`,
        actorId: log.actorId,
        actorName: log.actorName,
        actorRole: log.actorRole,
        ipAddress: log.ipAddress,
        systemName: log.systemName,
        entity: log.entity,
        entityId: log.entityId,
        action: log.action,
        changesSummary: log.changesSummary,
        occurredAt: log.createdAt.toISOString(),
        auditLogId: log.id,
      });
    }

    // RULE 5 (ANTI-ILLEGAL): Blocked Limit/Access Attempts, Record Deletions, or Non-Admin Bulk Exports
    const isBlockedAttempt = log.action === "PERMISSION_LIMIT_DENIED" || log.action === "UNAUTHORIZED_ACCESS";
    const isPeopleDelete = /STUDENT_DELETED|TEACHER_DELETED/.test(log.action);
    const isNonAdminExportOrDelete =
      log.actorRole !== "ADMIN" &&
      /TC_REVOKED|DATA_EXPORT_ALL|DB_BACKUP_DOWNLOAD|SERVER_BACKUP_FILE_DOWNLOADED|PAYROLL_NEFT_CSV_EXPORTED|STORE_ITEM_DELETED/.test(log.action);
    if (isBlockedAttempt || isPeopleDelete || isNonAdminExportOrDelete) {
      const sec: FraudSection = /PAYROLL|TEACHER|TC_REVOKED/.test(log.action)
        ? "CERT_HR"
        : /STORE_ITEM/.test(log.action)
        ? "EXPENSE_REFUND"
        : /STUDENT/.test(log.action)
        ? "ACADEMIC_OPS"
        : /PERMISSION_LIMIT_DENIED/.test(log.action) && /Payment|StudentProfile|Invoice/.test(log.entity)
        ? "FEE"
        : "SECURITY";
      pushAlert({
        alertKey: `DESTRUCTIVE:${log.id}`,
        ruleCode: /PERMISSION_LIMIT_DENIED/.test(log.action) ? "FEE_LIMIT_BYPASS_ATTEMPT" : "DESTRUCTIVE_OR_EXFILTRATION",
        category: "ANTI_ILLEGAL",
        section: sec,
        severity: isBlockedAttempt || isPeopleDelete ? "CRITICAL" : "HIGH",
        title: /PERMISSION_LIMIT_DENIED/.test(log.action)
          ? `Blocked Limit Bypass Attempt: ${log.actorName}`
          : `Critical Deletion or Unauthorized Export: ${log.action}`,
        explanation: log.details,
        actorId: log.actorId,
        actorName: log.actorName,
        actorRole: log.actorRole,
        ipAddress: log.ipAddress,
        systemName: log.systemName,
        entity: log.entity,
        entityId: log.entityId,
        action: log.action,
        changesSummary: log.changesSummary,
        occurredAt: log.createdAt.toISOString(),
        auditLogId: log.id,
      });
    }

    // Repeated Grade / Marks Edits (>= 4 revisions) by non-Admin
    if (log.actorRole !== "ADMIN" && /GRADES_RECORDED|MARKS_UPDATED/.test(log.action) && log.entityId && (examEditCounts.get(log.entityId) || 0) >= 4) {
      pushAlert({
        alertKey: `EXAM_EDIT:${log.entityId}`,
        ruleCode: "EXAM_REPEATED_MARKS_MODIFICATION",
        category: "ANTI_CHANGE",
        section: "ACADEMIC_OPS",
        severity: "HIGH",
        title: `Repeated Exam Mark Revisions (${examEditCounts.get(log.entityId)}x): ${log.entityId}`,
        explanation: `${log.actorName} (${log.actorRole}) or staff modified grades ${examEditCounts.get(log.entityId)} times on exam ${log.entityId}. Verify answer sheets against final tabulation.`,
        actorId: log.actorId,
        actorName: log.actorName,
        actorRole: log.actorRole,
        ipAddress: log.ipAddress,
        systemName: log.systemName,
        entity: log.entity,
        entityId: log.entityId,
        action: log.action,
        changesSummary: log.changesSummary,
        occurredAt: log.createdAt.toISOString(),
        auditLogId: log.id,
      });
    }

    // Excessive reprints (>= 3 copies within 24h by non-Admin staff)
    if (log.actorRole !== "ADMIN" && log.action.endsWith("_REPRINT") && log.entityId && (reprint24hCounts.get(log.entityId) || 0) >= 3) {
      pushAlert({
        alertKey: `REPRINT_SPIKE:${log.entityId}:${day}`,
        ruleCode: "DUPLICATE_RECEIPT_OR_DOC_REPRINT",
        category: "ANTI_FRAUD",
        section: /Receipt|Invoice|Fee/.test(log.action + log.entity) ? "FEE" : "CERT_HR",
        severity: "HIGH",
        title: `Excessive Duplicate Reprints (${reprint24hCounts.get(log.entityId)}x in 24h): ${log.entityId}`,
        explanation: `${log.actorName} (${log.actorRole}) reprinted ${log.entityId} ${reprint24hCounts.get(log.entityId)} times in 24h — ${log.details}`,
        actorId: log.actorId,
        actorName: log.actorName,
        actorRole: log.actorRole,
        ipAddress: log.ipAddress,
        systemName: log.systemName,
        entity: log.entity,
        entityId: log.entityId,
        action: log.action,
        changesSummary: log.changesSummary,
        occurredAt: log.createdAt.toISOString(),
        auditLogId: log.id,
      });
    }

    // RULE 6 (ANTI-ILLEGAL): Late-Night Non-Admin Money/Delete Mutations (10 PM – 5 AM IST), grouped 1 per staff per night
    const istHour = (log.createdAt.getUTCHours() + 5 + (log.createdAt.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
    if (
      log.actorRole !== "ADMIN" &&
      log.actorId &&
      (istHour >= 22 || istHour < 5) &&
      ["Invoice", "Payment", "ExpenseRecord", "PayrollRecord", "FeeStructure", "Refund", "CautionDeposit"].includes(
        log.entity
      ) &&
      ["CREATE", "UPDATE", "DELETE"].includes(log.operation)
    ) {
      const isOutflowEnt = ["ExpenseRecord", "Refund", "CautionDeposit"].includes(log.entity);
      pushAlert({
        alertKey: `AFTERHRS:${log.actorId}:${day}`,
        ruleCode: "AFTER_HOURS_SENSITIVE_ACTIVITY",
        category: "ANTI_ILLEGAL",
        section: log.entity === "PayrollRecord" ? "CERT_HR" : isOutflowEnt ? "EXPENSE_REFUND" : "FEE",
        severity: log.operation === "DELETE" ? "CRITICAL" : "HIGH",
        title: `Late-Night Financial Activity (${String(istHour).padStart(2, "0")}:xx IST): ${log.actorName}`,
        explanation: `${log.actorName} (${log.actorRole}) performed ${log.action} on ${log.entity} late at night (${day}). Verify cashier authorization.`,
        actorId: log.actorId,
        actorName: log.actorName,
        actorRole: log.actorRole,
        ipAddress: log.ipAddress,
        systemName: log.systemName,
        entity: log.entity,
        entityId: log.entityId,
        action: log.action,
        changesSummary: log.changesSummary,
        occurredAt: log.createdAt.toISOString(),
        auditLogId: log.id,
      });
    }
  }

  // RULE 7 (ANTI-ILLEGAL): Brute-Force (>= 4 failed logins) or Account Lockouts / Restore Failures
  const failByTarget = new Map<string, typeof failedLogins>();
  for (const fl of failedLogins) {
    const key = fl.entityId || fl.details;
    if (!failByTarget.has(key)) failByTarget.set(key, []);
    failByTarget.get(key)!.push(fl);
  }
  for (const [targetKey, rows] of failByTarget) {
    const hasCriticalSecurity = rows.some((r) =>
      ["ACCOUNT_LOCKED", "DEMO_RESET_DENIED", "BACKUP_RESTORE_FAILED", "LOGIN_BLOCKED_DISABLED"].includes(r.action)
    );
    if (hasCriticalSecurity || rows.length >= 4) {
      const latest = rows[0];
      pushAlert({
        alertKey: `BRUTE:${targetKey}:${new Date(latest.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10)}`,
        ruleCode: hasCriticalSecurity ? "ACCOUNT_LOCKOUT_TRIGGERED" : "REPEATED_FAILED_LOGINS",
        category: "ANTI_ILLEGAL",
        section: "SECURITY",
        severity: hasCriticalSecurity ? "CRITICAL" : "HIGH",
        title: `${latest.action.replace(/_/g, " ")} (${rows.length}x)`,
        explanation: `${latest.details} — ${rows.length} failed/lockout event(s) in lookback window.`,
        actorId: latest.entityId,
        actorName: latest.actorName,
        actorRole: latest.actorRole,
        ipAddress: latest.ipAddress,
        systemName: latest.systemName,
        entity: "User",
        entityId: latest.entityId,
        action: latest.action,
        changesSummary: latest.changesSummary,
        occurredAt: latest.createdAt.toISOString(),
        auditLogId: latest.id,
      });
    }
  }

  const sevRank: Record<FraudSeverity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  const statusRank: Record<DetectedFraudAlert["reviewStatus"], number> = {
    PENDING: 0,
    INVESTIGATING: 1,
    CONFIRMED_MISUSE: 2,
    DISMISSED_OK: 3,
  };
  alerts.sort(
    (a, b) =>
      statusRank[a.reviewStatus] - statusRank[b.reviewStatus] ||
      sevRank[a.severity] - sevRank[b.severity] ||
      b.occurredAt.localeCompare(a.occurredAt)
  );

  const active = alerts.filter((a) => a.reviewStatus !== "DISMISSED_OK");
  const bySection: Record<FraudSection, number> = {
    FEE: active.filter((a) => a.section === "FEE").length,
    EXPENSE_REFUND: active.filter((a) => a.section === "EXPENSE_REFUND").length,
    CERT_HR: active.filter((a) => a.section === "CERT_HR").length,
    ACADEMIC_OPS: active.filter((a) => a.section === "ACADEMIC_OPS").length,
    SECURITY: active.filter((a) => a.section === "SECURITY").length,
  };

  return {
    alerts,
    flaggedLogIds: Array.from(flaggedLogIds),
    feeRiskMetrics: {
      cashCollectedLookback,
      cashRefunds, cashExpenseTotalLookback,
      cashDepositedLookback,
      undepositedCashGap,
      reversedAmountLookback,
      reversedCountLookback: reversedPayments.length,
      stalePdcCount,
      bouncedChequeCount,
      duplicateRefCount,
      paperAfterDigitalCount,
      cashExpenseSplitDays,
    },
    summary: {
      totalActive: active.length,
      critical: active.filter((a) => a.severity === "CRITICAL").length,
      high: active.filter((a) => a.severity === "HIGH").length,
      medium: active.filter((a) => a.severity === "MEDIUM").length,
      reviewed: alerts.filter((a) => a.reviewStatus !== "PENDING").length,
      confirmedMisuse: alerts.filter((a) => a.reviewStatus === "CONFIRMED_MISUSE").length,
      bySection,
    },
  };
}
