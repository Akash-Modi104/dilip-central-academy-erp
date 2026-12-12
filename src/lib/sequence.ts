import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";

type Db = PrismaClient | Prisma.TransactionClient;

function maxSuffix(values: string[], prefix: string): number {
  let max = 0;
  for (const v of values) {
    const n = parseInt(v.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}

/** Current calendar year, used in document numbers (e.g. INV-2026-…). */
export function docYear(): string {
  return String(new Date(Date.now() + 5.5 * 3600 * 1000).getUTCFullYear());
}

/**
 * Returns `count` new, unused invoice numbers like INV-2026-2731.
 * Based on the highest existing number (not the row count), so numbers never collide.
 */
export async function nextInvoiceNos(count: number, prefix = `INV-${docYear()}-`, db: Db = prisma): Promise<string[]> {
  const rows = await db.invoice.findMany({
    where: { invoiceNo: { startsWith: prefix } },
    select: { invoiceNo: true },
  });
  const start = Math.max(maxSuffix(rows.map((r) => r.invoiceNo), prefix), 1000) + 1;
  return Array.from({ length: count }, (_, i) => `${prefix}${start + i}`);
}

/** Next admission numbers like DCA-2026-702 (3+ digits), based on the highest existing one. */
export async function nextAdmissionNos(count: number, prefix = `DCA-${docYear()}-`, db: Db = prisma): Promise<string[]> {
  const rows = await db.studentProfile.findMany({
    where: { admissionNo: { startsWith: prefix } },
    select: { admissionNo: true },
  });
  // Schools can import existing admission numbers whose suffix exceeds Number precision.
  let max = BigInt(0);
  for (const { admissionNo } of rows) {
    const digits = admissionNo.slice(prefix.length).match(/^\s*\+?(\d+)/)?.[1];
    if (!digits) continue;
    const value = BigInt(digits);
    if (value > max) max = value;
  }
  return Array.from({ length: count }, (_, i) => `${prefix}${String(max + BigInt(i + 1)).padStart(3, "0")}`);
}

/** Highest invoice sequence used so far for INV-<year>- (min 1000). Increment before use. */
export async function lastInvoiceSeq(db: Db = prisma, prefix = `INV-${docYear()}-`): Promise<number> {
  const rows = await db.invoice.findMany({ where: { invoiceNo: { startsWith: prefix } }, select: { invoiceNo: true } });
  return Math.max(maxSuffix(rows.map((r) => r.invoiceNo), prefix), 1000);
}

/** Highest receipt sequence used so far for RCPT-<year>- (min 5000). Increment before use. */
export async function lastReceiptSeq(db: Db = prisma, prefix = `RCPT-${docYear()}-`): Promise<number> {
  const rows = await db.payment.findMany({ where: { receiptNo: { startsWith: prefix } }, select: { receiptNo: true } });
  return Math.max(maxSuffix(rows.map((r) => r.receiptNo), prefix), 5000);
}
