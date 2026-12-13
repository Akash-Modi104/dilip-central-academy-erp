import { isISODate, isYearMonth, parseMoney, PAY_METHODS } from "./money";

export function registerError(type: string, row: Record<string, unknown>) {
  if (type === "STUDENTS" && !String(row.className ?? "").trim()) return "Enter the class and section.";
  if (type !== "FEE_MEMOS" && type !== "OPENING_DUES") return "";
  const memo = type === "FEE_MEMOS";
  const amount = parseMoney(row.amount);
  const paid = parseMoney(row.paidAmount ?? 0, { allowZero: true });
  if (amount === null || paid === null || paid > amount) return "Check billed and paid amounts.";
  if (memo && !paid) return "Enter the amount actually received. Use Opening Dues for unpaid bills.";
  if (memo && !String(row.memoNo ?? "").trim()) return "Enter the original memo number.";
  if (memo && !isISODate(row.date)) return "Enter the payment date as YYYY-MM-DD.";
  if ((row.date && !isISODate(row.date)) || (row.dueDate && !isISODate(row.dueDate)) ||
      (row.billingMonth && !isYearMonth(row.billingMonth))) return "Check the date and billing month.";
  const method = String(row.method ?? (memo ? "" : "CASH")).trim().toUpperCase();
  if (paid && !(PAY_METHODS as readonly string[]).includes(method)) return "Enter a valid payment mode.";
  return "";
}
