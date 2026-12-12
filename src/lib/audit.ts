import { headers } from "next/headers";
import { prisma } from "./prisma";
import type { SessionUser } from "./auth";

export type AuditOperation = "CREATE" | "UPDATE" | "DELETE" | "AUTH" | "EXPORT" | "SYSTEM" | "OTHER";

export interface RecordAuditOptions {
  operation?: AuditOperation;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  changesSummary?: string | null;
  path?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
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
  if (/LOGIN|LOGOUT|PASSWORD|RESET|SESSION|AUTH|LOCK/.test(a)) return "AUTH";
  if (/EXPORT|DOWNLOAD|TALLY|CSV|BACKUP_DOWNLOAD/.test(a)) return "EXPORT";
  if (/CRON|RESTORE|BACKUP_RUN|SYNCED|REMINDERS_RUN|MONTHLY_INVOICES_RUN|LATE_FINES/.test(a)) return "SYSTEM";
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

async function readRequestContext() {
  try {
    const h = await headers();
    const xff = h.get("x-forwarded-for");
    const ipAddress = xff ? xff.split(",")[0]?.trim() || null : h.get("x-real-ip") || null;
    const userAgent = (h.get("user-agent") || "").slice(0, 180) || null;
    const ref = h.get("referer");
    let path = h.get("x-invoke-path") || null;
    if (!path && ref) {
      try {
        path = new URL(ref).pathname;
      } catch {
        path = null;
      }
    }
    return { ipAddress, userAgent, path };
  } catch {
    return { ipAddress: null, userAgent: null, path: null };
  }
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
    const diff =
      options.before !== undefined || options.after !== undefined
        ? computeDiff(options.before, options.after, options.ignoreKeys)
        : { beforeJson: null, afterJson: null, changesSummary: options.changesSummary || null };

    await prisma.auditLog.create({
      data: {
        actorId: session?.id ?? null,
        actorName: session?.name ?? "System / Public",
        actorRole: session?.role ?? "PUBLIC",
        operation: options.operation || inferOperation(action),
        action,
        entity,
        entityId,
        details,
        beforeData: diff.beforeJson,
        afterData: diff.afterJson,
        changesSummary: options.changesSummary ?? diff.changesSummary,
        ipAddress: options.ipAddress ?? reqCtx.ipAddress,
        userAgent: options.userAgent ?? reqCtx.userAgent,
        path: options.path ?? reqCtx.path,
      },
    });
  } catch (err) {
    console.error("Audit log failed:", err);
  }
}
