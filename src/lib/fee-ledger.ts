import type { Prisma } from "@prisma/client";
import { invoiceNetPayable, todayISO } from "./format";

/** Round to paise. Every amount written to the database goes through this. */
export function r2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

type InvLike = {
  amount: number;
  discount: number;
  lateFine: number;
  paidAmount: number;
  dueDate: string;
  status: string;
};

/** The one place an invoice's status is decided from its numbers. */
export function invoiceStatus(inv: InvLike, today = todayISO()): string {
  if (inv.status === "VOID") return "VOID";
  const net = invoiceNetPayable(inv);
  if (net <= 0) return "WAIVED";
  if (inv.paidAmount >= net - 0.005) return "PAID";
  if (inv.paidAmount > 0) return inv.dueDate < today ? "OVERDUE" : "PARTIAL";
  return inv.dueDate < today ? "OVERDUE" : "UNPAID";
}

export class StaleInvoiceError extends Error {
  constructor(public invoiceNo: string) {
    super(`Invoice ${invoiceNo} was changed by someone else while saving. Refresh and try again.`);
  }
}

/**
 * Add (or subtract) money on an invoice safely: the update only succeeds if paidAmount is still what we read,
 * so two cashiers paying the same invoice at once can't both succeed on stale numbers.
 */
export async function changeInvoicePaid(
  tx: Prisma.TransactionClient,
  inv: InvLike & { id: string; invoiceNo: string },
  delta: number
): Promise<{ paidAmount: number; status: string }> {
  const raw = r2(inv.paidAmount + delta);
  if (raw < -0.005) throw new StaleInvoiceError(inv.invoiceNo); // would make paid negative: something already changed it
  const paidAmount = Math.max(0, raw);
  const status = invoiceStatus({ ...inv, paidAmount });
  const res = await tx.invoice.updateMany({
    where: { id: inv.id, paidAmount: inv.paidAmount },
    data: { paidAmount, status },
  });
  if (res.count !== 1) throw new StaleInvoiceError(inv.invoiceNo);
  return { paidAmount, status };
}

/** Payments that count as money received (not reversed, not bounced). */
export const COUNTED_PAYMENT: Prisma.PaymentWhereInput = {
  status: "ACTIVE",
  OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }],
};

/** Next number in a simple yearly series, e.g. REF-2026-0007, based on the highest existing one. */
export function nextSeriesNo(existing: string[], prefix: string): string {
  let max = 0;
  for (const v of existing) {
    const n = parseInt(v.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}
