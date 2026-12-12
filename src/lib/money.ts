/** Money and input checks shared by the fee routes. */
export const MAX_AMOUNT = 10_000_000; // ₹1 crore per entry
export const PAY_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CARD", "ONLINE", "CHEQUE", "DD"] as const;
export const EXPENSE_CATEGORIES = ["UTILITIES", "MAINTENANCE", "TRANSPORT_FUEL", "SALARY", "SUPPLIES", "OTHER"] as const;
export const STRUCTURE_FREQUENCIES = ["MONTHLY", "QUARTERLY", "ANNUAL", "ONE_TIME"] as const;
export const FEE_CATEGORIES = ["TUITION", "TRANSPORT", "EXAM", "ADMISSION", "ANNUAL", "LAB", "LIBRARY", "SPORTS", "UNIFORM", "BOOKS", "COMPUTER", "ACTIVITY", "HOSTEL", "OTHER"] as const;
export const STUDENT_TYPES = ["NEW_ADMISSION", "EXISTING", "STAFF_WARD", "HOSTELLER", "DAY_SCHOLAR"] as const;
export const STRUCTURE_APPLICABLE_TO = ["ALL", ...STUDENT_TYPES] as const;
export const GST_RATES = [0, 5, 12, 18] as const;

/** Parses a rupee amount. Returns a value rounded to paise, or null if it is not a sensible positive amount. */
export function parseMoney(v: unknown, { allowZero = false, max = MAX_AMOUNT } = {}): number | null {
  if (typeof v === "string") {
    if (!/^\s*\d+(\.\d+)?\s*$/.test(v)) return null;
    v = Number(v);
  }
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const n = Math.round(v * 100) / 100;
  if (n < 0 || n > max) return null;
  if (!allowZero && n <= 0) return null;
  return n;
}

/** True only for a real calendar date written YYYY-MM-DD. */
export function isISODate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** True only for YYYY-MM with valid month 01..12. */
export function isYearMonth(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

/** Transaction references compared without spaces or letter case. */
export function normalizeRef(s: unknown): string | null {
  const v = String(s ?? "").replace(/\s+/g, "").toUpperCase();
  return v ? v : null;
}
