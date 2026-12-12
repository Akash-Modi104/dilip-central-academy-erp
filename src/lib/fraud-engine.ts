import { buildSystemName } from "./audit";
import { prisma } from "./prisma";
import { todayISO } from "./format";

export type FraudSeverity = "CRITICAL" | "HIGH" | "MEDIUM";
export type FraudCategory = "ANTI_FRAUD" | "ANTI_ILLEGAL" | "ANTI_CHANGE";

export interface DetectedFraudAlert {
  alertKey: string;
  ruleCode: string;
  category: FraudCategory;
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

export async function runFraudDetectionEngine(lookbackDays = 30): Promise<{
  alerts: DetectedFraudAlert[];
  flaggedLogIds: string[];
  summary: {
    totalActive: number;
    critical: number;
    high: number;
    medium: number;
    reviewed: number;
    confirmedMisuse: number;
  };
}> {
  const since = new Date(Date.now() - lookbackDays * 86400 * 1000);
  const istToday = todayISO();

  const [recentLogs, reviews, reversedPayments, failedLogins] = await Promise.all([
    prisma.auditLog.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 1500,
    }),
    prisma.fraudAlertReview.findMany(),
    prisma.payment.findMany({
      where: { status: "REVERSED", reversedAt: { gte: since } },
      include: {
        invoice: { select: { invoiceNo: true, student: { select: { admissionNo: true, user: { select: { name: true } } } } } },
      },
      orderBy: { reversedAt: "desc" },
      take: 200,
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
      take: 300,
    }),
  ]);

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

  // Track same-day multi-IP / multi-system and repeat write-off patterns per actor
  const actorDayIps = new Map<string, Set<string>>();
  const actorDaySystems = new Map<string, Set<string>>();
  const actorReversals7d = new Map<string, number>();
  const actorWriteOffs7d = new Map<string, number>();
  const weekAgoMs = Date.now() - 7 * 86400 * 1000;

  for (const log of recentLogs) {
    const day = new Date(log.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
    if (log.actorId) {
      const k = `${log.actorId}|${day}`;
      if (log.ipAddress) {
        if (!actorDayIps.has(k)) actorDayIps.set(k, new Set());
        actorDayIps.get(k)!.add(log.ipAddress);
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
      if (/DISCOUNT|WAIVE_FINE|CREDIT_NOTE|WALLET_REFUND|CONCESSION/.test(log.action)) {
        actorWriteOffs7d.set(log.actorId, (actorWriteOffs7d.get(log.actorId) || 0) + 1);
      }
    }
  }

  // RULE 1 (ANTI-FRAUD): Rapid Cash/UPI Receipt Reversal or Reversal Cluster (classic pocket-stuffing vector)
  for (const p of reversedPayments) {
    const revAt = p.reversedAt || p.paidAt;
    const hoursDiff = Math.abs(revAt.getTime() - p.paidAt.getTime()) / 3600e3;
    const isSameDay = hoursDiff <= 24;
    const matchingLog = recentLogs.find((l) => l.entityId === p.id && /REVERS|BOUNC/.test(l.action));
    pushAlert({
      alertKey: `REV:${p.id}`,
      ruleCode: isSameDay ? "SAME_DAY_RECEIPT_REVERSAL" : "RECEIPT_REVERSAL",
      category: "ANTI_FRAUD",
      severity: isSameDay || (matchingLog?.actorId && (actorReversals7d.get(matchingLog.actorId) || 0) >= 2) ? "CRITICAL" : "HIGH",
      title: isSameDay
        ? `Same-Day Receipt Reversal: ${p.receiptNo} (₹${p.amount + p.advanceCredited})`
        : `Receipt Reversed / Bounced: ${p.receiptNo} (₹${p.amount + p.advanceCredited})`,
      explanation: `Student ${p.invoice.student.user.name} (${p.invoice.student.admissionNo}) · Invoice ${p.invoice.invoiceNo} · ${p.method} · Reason: ${p.reverseReason || "Unspecified"}${isSameDay ? " — reversed within 24h of collection (verify physical cash drawer & parent copy!)" : ""}`,
      actorId: matchingLog?.actorId || p.reversedById || null,
      actorName: matchingLog?.actorName || "Staff",
      actorRole: matchingLog?.actorRole || "ACCOUNTANT",
      ipAddress: matchingLog?.ipAddress || null,
      systemName: matchingLog?.systemName || null,
      entity: "Payment",
      entityId: p.id,
      action: matchingLog?.action || "PAYMENT_REVERSED",
      changesSummary: matchingLog?.changesSummary || `Reversed ₹${p.amount + p.advanceCredited}`,
      occurredAt: (matchingLog?.createdAt || revAt).toISOString(),
      auditLogId: matchingLog?.id || null,
    });
  }

  // RULE 2..7: Scan AuditLogs for Anti-Change, Anti-Illegal & Behavioral Fraud Signals
  for (const log of recentLogs) {
    const day = new Date(log.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const k = log.actorId ? `${log.actorId}|${day}` : "";
    const ipCount = k ? actorDayIps.get(k)?.size || 0 : 0;
    const sysCount = k ? actorDaySystems.get(k)?.size || 0 : 0;

    // RULE 2 (ANTI-ILLEGAL / ACCOUNT SHARING): Same user switching IPs or PCs/Terminals on same day
    if (log.actorId && (ipCount > 1 || sysCount > 1) && (day === istToday || log.changesSummary?.includes("Switched IP/"))) {
      pushAlert({
        alertKey: `MULTI_DEV:${log.actorId}:${day}`,
        ruleCode: "MULTI_IP_OR_SYSTEM_SWITCH",
        category: "ANTI_ILLEGAL",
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

    // RULE 3 (ANTI-CHANGE): Master Fee Rates, School UPI/Config, Late Fine Rules, Academic/Grade Alterations, Demo Reset
    if (
      /FEE_STRUCTURE_UPDATED|FEE_STRUCTURE_DELETED|BULK_GRADE_FEES_SAVED|FEE_RULES_UPDATED|SCHOOL_CONFIG_UPDATED|QUICK_CONFIG_SAVED|SIGNATURE_|DEMO_DATA_RESET|BACKUP_RESTORE/.test(
        log.action
      )
    ) {
      pushAlert({
        alertKey: `CHANGE:${log.id}`,
        ruleCode: "CRITICAL_CONFIG_OR_MASTER_CHANGE",
        category: "ANTI_CHANGE",
        severity: /DEMO_DATA_RESET|BACKUP_RESTORE|SCHOOL_CONFIG|QUICK_CONFIG|SIGNATURE/.test(log.action) ? "CRITICAL" : "HIGH",
        title: `Master Setting / Financial Rule Modified: ${log.action}`,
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

    // RULE 4 (ANTI-FRAUD): Fee Discounts, Fine Waivers, Credit Notes, Wallet Refunds, Caution Refunds, Expense Deletions, Invoice Voids
    if (
      /FEE_DISCOUNT|FEE_WAIVE_FINE|CREDIT_NOTE|WALLET_REFUND|CAUTION_REFUND|EXPENSE_DELETED|INVOICE_VOID|STUDENT_CONCESSION|APPROVAL_DECIDED/.test(
        log.action
      )
    ) {
      const repeatCount = log.actorId ? actorWriteOffs7d.get(log.actorId) || 0 : 0;
      const isHighAmt = /Rs\.\s?([2-9]\d{3}|\d{5,})|₹\s?([2-9],?\d{3}|\d{2,},)/.test(log.details);
      pushAlert({
        alertKey: `WRITEOFF:${log.id}`,
        ruleCode: repeatCount >= 3 ? "REPEAT_FEE_WRITEOFF_SPIKE" : "FEE_WRITEOFF_OR_OUTFLOW",
        category: "ANTI_FRAUD",
        severity: isHighAmt || repeatCount >= 3 || /EXPENSE_DELETED|INVOICE_VOID/.test(log.action) ? "CRITICAL" : "HIGH",
        title: `Fee Reduction / Outflow / Deletion (${log.action})`,
        explanation: `${log.details}${repeatCount >= 3 ? ` — ${repeatCount} write-off/refund actions by ${log.actorName} in the last 7 days.` : ""}`,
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

    // RULE 5 (ANTI-ILLEGAL): Destructive Academic/Data Operations (Class/Subject/Student/Certificate Deletes, Full Data Exports)
    if (/CLASSROOM_DELETED|STUDENT_DELETED|TC_REVOKED|DATA_EXPORT_ALL|DB_BACKUP_DOWNLOAD|SERVER_BACKUP_FILE_DOWNLOADED|PAYROLL_NEFT_CSV_EXPORTED/.test(log.action)) {
      pushAlert({
        alertKey: `DESTRUCTIVE:${log.id}`,
        ruleCode: "DESTRUCTIVE_OR_EXFILTRATION",
        category: "ANTI_ILLEGAL",
        severity: "HIGH",
        title: `Sensitive Data Deletion or Full Export: ${log.action}`,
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

    if (log.action.endsWith("_REPRINT")) {
      pushAlert({
        alertKey: `REPRINT:${log.id}`,
        ruleCode: "DUPLICATE_RECEIPT_OR_DOC_REPRINT",
        category: "ANTI_FRAUD",
        severity: "MEDIUM",
        title: `Duplicate Print / Download: ${log.entityId || log.entity}`,
        explanation: `${log.actorName} (${log.actorRole}) generated a duplicate copy — ${log.details}`,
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

    // RULE 6 (ANTI-ILLEGAL): Outside-School-Hours Financial / Administrative Mutations (9 PM – 6 AM IST)
    const istHour = (log.createdAt.getUTCHours() + 5 + (log.createdAt.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
    if (
      (istHour >= 21 || istHour < 6) &&
      ["Invoice", "Payment", "ExpenseRecord", "PayrollRecord", "FeeStructure", "Refund", "CautionDeposit", "StudentProfile", "SchoolConfig"].includes(
        log.entity
      ) &&
      log.operation !== "SYSTEM" &&
      log.operation !== "VIEW"
    ) {
      pushAlert({
        alertKey: `AFTERHRS:${log.id}`,
        ruleCode: "AFTER_HOURS_SENSITIVE_ACTIVITY",
        category: "ANTI_ILLEGAL",
        severity: log.operation === "DELETE" ? "HIGH" : "MEDIUM",
        title: `Off-Hours Sensitive Action (${String(istHour).padStart(2, "0")}:xx IST): ${log.action}`,
        explanation: `${log.actorName} (${log.actorRole}) performed ${log.action} on ${log.entity} outside regular school hours.`,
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

  // RULE 7 (ANTI-ILLEGAL): Brute-Force / Repeated Failed Logins or Account Lockouts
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
    if (hasCriticalSecurity || rows.length >= 3) {
      const latest = rows[0];
      pushAlert({
        alertKey: `BRUTE:${targetKey}:${new Date(latest.createdAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10)}`,
        ruleCode: hasCriticalSecurity ? "ACCOUNT_LOCKOUT_TRIGGERED" : "REPEATED_FAILED_LOGINS",
        category: "ANTI_ILLEGAL",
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
  return {
    alerts: alerts.slice(0, 150),
    flaggedLogIds: Array.from(flaggedLogIds),
    summary: {
      totalActive: active.length,
      critical: active.filter((a) => a.severity === "CRITICAL").length,
      high: active.filter((a) => a.severity === "HIGH").length,
      medium: active.filter((a) => a.severity === "MEDIUM").length,
      reviewed: alerts.filter((a) => a.reviewStatus !== "PENDING").length,
      confirmedMisuse: alerts.filter((a) => a.reviewStatus === "CONFIRMED_MISUSE").length,
    },
  };
}
