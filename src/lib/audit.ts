import { cookies, headers } from "next/headers";
import { prisma } from "./prisma";
import type { SessionUser } from "./auth";

export type AuditOperation = "CREATE" | "UPDATE" | "DELETE" | "AUTH" | "EXPORT" | "VIEW" | "SYSTEM" | "OTHER";
export type AuditRiskLevel = "NORMAL" | "WATCH" | "HIGH";

export const DEVICE_COOKIE_NAME = "erp_device";

export interface ClientSystemMeta {
  terminalId?: string;
  label?: string;
  screen?: string;
  platform?: string;
  cores?: number;
  tz?: string;
}

export interface RecordAuditOptions {
  operation?: AuditOperation;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  changesSummary?: string | null;
  path?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  systemName?: string | null;
  riskLevel?: AuditRiskLevel;
  ignoreKeys?: string[];
}

const REDACTED_KEYS = new Set([
  "password",
  "passwordHash",
  "token",
  "tokenHash",
  "secret",
  "principalSignature",
  "accountantSignature",
  "signature",
]);

function inferOperation(action: string): AuditOperation {
  const a = String(action || "").toUpperCase();
  if (/^(PAGE_VIEW|.*_VIEWED|RECORD_VIEWED|SEARCH_PERFORMED|DASHBOARD_VIEW|CALCULATOR_USED|TOUR_EVENT|OCR_SCANNED|AUDIT_DIFF_INSPECTED)$/.test(a)) {
    return "VIEW";
  }
  if (/LOGIN|LOGOUT|PASSWORD|RESET|SESSION|AUTH|LOCK|UNAUTHORIZED|PERMISSION|DENIED|BLOCKED|RATE_LIMIT|CROSS_ORIGIN/.test(a)) return "AUTH";
  if (/EXPORT|DOWNLOAD|PRINT|REPRINT|PDF|TALLY|CSV|BACKUP_DOWNLOAD/.test(a)) return "EXPORT";
  if (/CRON|RESTORE|BACKUP_RUN|SYNCED|REMINDERS_RUN|MONTHLY_INVOICES_RUN|LATE_FINES|MARKED_OVERDUE/.test(a)) return "SYSTEM";
  if (/DELETE|REMOV|VOID|REVOK|REVERS|REJECT|CANCEL|BOUNC/.test(a)) return "DELETE";
  if (/CREAT|ADD|ISSUE|COLLECT|ONBOARD|RAIS|APPL|SUBMIT|PROMOT_CREATE|DEPOSIT_CREAT|CATALOG_ADD|CAUTION_COLLECT/.test(a)) {
    return "CREATE";
  }
  if (/UPDAT|EDIT|CHANG|MARK|GRAD|RETURN|APPROV|CLEAR|PAY|DISBURS|WAIV|SETTL|REFUND|SPLIT|CHECKOUT|RESET_/.test(a)) {
    return "UPDATE";
  }
  return "OTHER";
}

function sanitizeValue(key: string, val: unknown): unknown {
  if (REDACTED_KEYS.has(key)) return val ? "[REDACTED]" : null;
  if (typeof val === "string" && val.startsWith("data:image/")) {
    return `[image:${val.length}chars]`;
  }
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string" && val.length > 240) {
    return val.slice(0, 240) + "…";
  }
  return val;
}

export function sanitizeSnapshot(
  obj: Record<string, unknown> | null | undefined,
  ignoreKeys: string[] = []
): Record<string, unknown> | null {
  if (!obj) return null;
  const ignore = new Set(["updatedAt", "createdAt", ...ignoreKeys]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (ignore.has(k) || v === undefined) continue;
    out[k] = sanitizeValue(k, v);
  }
  return out;
}

function formatVal(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export function computeDiff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  ignoreKeys: string[] = []
): { beforeJson: string | null; afterJson: string | null; changesSummary: string | null } {
  const b = sanitizeSnapshot(before, ignoreKeys);
  const a = sanitizeSnapshot(after, ignoreKeys);
  const keys = new Set<string>([...(b ? Object.keys(b) : []), ...(a ? Object.keys(a) : [])]);
  const diffs: string[] = [];

  for (const k of keys) {
    const bv = b ? b[k] : undefined;
    const av = a ? a[k] : undefined;
    const bs = formatVal(bv);
    const as = formatVal(av);
    if (b && a) {
      if (bs !== as) diffs.push(`${k}: ${bs} → ${as}`);
    } else if (a && !b) {
      if (as !== "—") diffs.push(`${k}: ${as}`);
    } else if (b && !a) {
      if (bs !== "—") diffs.push(`${k}: ${bs}`);
    }
  }

  return {
    beforeJson: b ? JSON.stringify(b) : null,
    afterJson: a ? JSON.stringify(a) : null,
    changesSummary: diffs.length > 0 ? diffs.slice(0, 20).join("; ").slice(0, 1200) : null,
  };
}

export function buildSystemName(
  uaRaw: string | null | undefined,
  secPlatform?: string | null,
  client?: ClientSystemMeta | null
): string {
  const ua = String(uaRaw || "");
  const platHeader = String(secPlatform || "").replace(/"/g, "").trim();
  let os = platHeader && platHeader !== "Unknown" ? platHeader : "";
  if (!os) {
    if (/Windows NT 10\.0|Win64|Windows/i.test(ua)) os = "Windows";
    else if (/Android/i.test(ua)) os = "Android";
    else if (/iPhone|iPad|iOS/i.test(ua)) os = /iPad/i.test(ua) ? "iPadOS" : "iOS";
    else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
    else if (/CrOS/i.test(ua)) os = "ChromeOS";
    else if (/Linux/i.test(ua)) os = "Linux";
    else if (client?.platform) os = String(client.platform).replace(/[^A-Za-z0-9 _.-]/g, "").slice(0, 24);
    else os = "Unknown OS";
  }

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";
  else if (/curl|node|undici|fetch/i.test(ua) || !ua) browser = ua ? ua.split(/[ /\s]/)[0].slice(0, 20) : "API Client";

  const isMobile = /Mobile|Android|iPhone/i.test(ua);
  const parts = [`${os}${isMobile ? " Mobile" : ""}`, browser];
  const screen = String(client?.screen || "").replace(/[^0-9x]/g, "").slice(0, 12);
  if (screen && screen !== "0x0") parts.push(screen);
  if (client?.cores && Number.isFinite(Number(client.cores)) && Number(client.cores) > 0) {
    parts.push(`${Math.min(128, Math.round(Number(client.cores)))}c`);
  }
  const term = String(client?.terminalId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24);
  if (term) parts.push(`Term:${term}`);
  const label = String(client?.label || "").replace(/[^A-Za-z0-9 _#()-]/g, "").trim().slice(0, 32);
  if (label) parts.push(`(${label})`);
  return parts.join(" · ").slice(0, 160);
}

export function classifyRiskLevel(action: string, operation: AuditOperation): AuditRiskLevel {
  if (operation === "VIEW") return "NORMAL";
  const a = String(action || "").toUpperCase();
  if (
    operation === "DELETE" ||
    /REVERS|VOID|BOUNC|DELETE|REMOV|WAIV|DISCOUNT|CREDIT_NOTE|WALLET_REFUND|FEE_STRUCTURE|BULK_GRADE_FEES|FEE_RULES|DEMO_DATA_RESET|DEMO_RESET_DENIED|BACKUP_RESTORE|DATA_EXPORT_ALL|DB_BACKUP_DOWNLOADED|SERVER_BACKUP_FILE_DOWNLOADED|PAYROLL_NEFT_CSV_EXPORTED|ACCOUNT_LOCKED|PASSWORD_RESET_COMPLETED|PASSWORD_RESET_LINK_ISSUED|TC_REVOK|CERTIFICATE_REVOK|STUDENT_CONCESSION|UNAUTHORIZED_ACCESS|PERMISSION_LIMIT_DENIED|BACKUP_RESTORE_FAILED|CROSS_ORIGIN_BLOCKED/.test(
      a
    )
  ) {
    return "HIGH";
  }
  if (
    /LOGIN_FAILED|LOGIN_BLOCKED|LOGIN_RATE_LIMITED|PASSWORD_CHANGE_FAILED|PASSWORD_RESET_PROBE|PASSWORD_RESET_INVALID_TOKEN|REPRINT|AUDIT_LOG_CSV_EXPORTED|STUDENT_REGISTRY_CSV_EXPORTED|FEE_LEDGER_CSV_EXPORTED|TALLY_XML_EXPORTED|DUPLICATE_UTR|APPROV|DISBURS|PAYROLL|CAUTION_REFUND|EXPENSE_RECORDED|PROMOT|LOGOUT_ALL/.test(
      a
    )
  ) {
    return "WATCH";
  }
  // Flag outside-school-hours sensitive activity (9 PM - 6 AM IST) as WATCH
  const istHour = (new Date().getUTCHours() + 5 + (new Date().getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
  if ((istHour >= 21 || istHour < 6) && (operation === "UPDATE" || operation === "CREATE" || operation === "EXPORT")) {
    return "WATCH";
  }
  return "NORMAL";
}

async function readRequestContext() {
  try {
    const [h, c] = await Promise.all([headers(), cookies()]);
    const xff = h.get("x-forwarded-for");
    const ipAddress = xff ? xff.split(",")[0]?.trim() || null : h.get("x-real-ip") || null;
    const userAgent = (h.get("user-agent") || "").slice(0, 180) || null;
    const secPlatform = h.get("sec-ch-ua-platform");
    const cookieDevice = c.get(DEVICE_COOKIE_NAME)?.value?.slice(0, 160) || null;
    const headerTerm = h.get("x-client-terminal")?.replace(/[^A-Za-z0-9 _#():.-]/g, "").slice(0, 60) || "";
    const parsed = buildSystemName(userAgent, secPlatform, headerTerm ? { terminalId: headerTerm } : undefined);
    const systemName = cookieDevice || parsed;
    const ref = h.get("referer");
    let path = h.get("x-invoke-path") || null;
    if (!path && ref) {
      try {
        path = new URL(ref).pathname;
      } catch {
        path = null;
      }
    }
    return { ipAddress, userAgent, systemName, path };
  } catch {
    return { ipAddress: null, userAgent: null, systemName: null, path: null };
  }
}

function todayStartUtcForIst(): Date {
  const istNow = new Date(Date.now() + 5.5 * 3600e3);
  const istDate = istNow.toISOString().slice(0, 10);
  return new Date(`${istDate}T00:00:00.000+05:30`);
}

export async function recordAudit(
  session: SessionUser | null,
  action: string,
  entity: string,
  entityId: string | null,
  details: string,
  options: RecordAuditOptions = {}
) {
  try {
    const reqCtx = await readRequestContext();
    const operation = options.operation || inferOperation(action);
    const ipAddress = options.ipAddress ?? reqCtx.ipAddress;
    const systemName = options.systemName ?? reqCtx.systemName;
    let riskLevel: AuditRiskLevel = options.riskLevel || classifyRiskLevel(action, operation);
    const diff =
      options.before !== undefined || options.after !== undefined
        ? computeDiff(options.before, options.after, options.ignoreKeys)
        : { beforeJson: null, afterJson: null, changesSummary: options.changesSummary || null };
    const changesSummary = options.changesSummary ?? diff.changesSummary;

    // Internal escalation when a user operates from a different IP or system within the same IST day
    if (
      session?.id &&
      operation !== "VIEW" &&
      (action === "LOGIN" || riskLevel === "HIGH" || entity === "Payment" || entity === "Invoice")
    ) {
      const priorToday = await prisma.auditLog.findFirst({
        where: {
          actorId: session.id,
          createdAt: { gte: todayStartUtcForIst() },
          OR: [
            ...(ipAddress ? [{ ipAddress: { not: ipAddress }, NOT: { ipAddress: null } }] : []),
            ...(systemName ? [{ systemName: { not: systemName }, NOT: { systemName: null } }] : []),
          ],
        },
        select: { id: true },
        orderBy: { createdAt: "desc" },
      });
      if (priorToday) {
        riskLevel = "HIGH";
      }
    }

    const rowData = {
      actorId: session?.id ?? null,
      actorName: session?.name ?? "System / Public",
      actorRole: session?.role ?? "PUBLIC",
      operation,
      action,
      entity,
      entityId,
      details,
      beforeData: diff.beforeJson,
      afterData: diff.afterJson,
      changesSummary,
      ipAddress,
      userAgent: options.userAgent ?? reqCtx.userAgent,
      systemName,
      riskLevel,
      path: options.path ?? reqCtx.path,
    };

    try {
      await prisma.auditLog.create({ data: rowData });
    } catch {
      await new Promise((r) => setTimeout(r, 40));
      await prisma.auditLog.create({ data: rowData });
    }
  } catch (err) {
    console.error("Audit log failed:", err);
  }
}
