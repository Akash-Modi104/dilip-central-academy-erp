// Keep missing fields distinct from explicit blanks, arrays, null and booleans.
export function decimal(value: unknown, fallback = NaN): number {
  if (value === undefined) return fallback;
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value.trim())) return NaN;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

export function whole(value: unknown, fallback = NaN): number {
  const n = decimal(value, fallback);
  return Number.isSafeInteger(n) ? n : NaN;
}

export const ruleBounds = {
  graceDays: [0, 60, 1], autoInvoiceDay: [1, 28, 1], autoReminderDaysBefore: [0, 30, 1],
  lateFinePerDay: [0, 10000, 0.01], lateFineCap: [0, 100000, 0.01],
  concessionApprovalLimit: [0, 1000000, 0.01], accountantExpenseLimit: [0, 1000000, 0.01],
} as const;

export function ruleError(values: Record<string, unknown>, slabs: unknown): string | null {
  for (const [key, [min, max, step]] of Object.entries(ruleBounds)) {
    if (values[key] === undefined) continue;
    const n = decimal(values[key]);
    if (!(n >= min && n <= max) || (step === 1 ? !Number.isInteger(n) : Math.round(n * 100) / 100 !== n))
      return key + " must be between " + min + " and " + max + (step === 1 ? " in whole days." : " with at most two decimal places.");
  }
  if (!Array.isArray(slabs)) return "Invalid fine slabs.";
  if (values.lateFineMode === "SLAB" && !slabs.length) return "Add at least one fine slab.";
  const ranges: [number, number][] = [];
  for (const slab of slabs) {
    const start = whole(slab?.fromDay), end = whole(slab?.toDay), amount = decimal(slab?.amount);
    if (!(start >= 1 && end >= start && end <= 3650)) return "Use whole days from 1 to 3650. End day must be on or after start day.";
    if (!(amount >= 0 && amount <= 100000) || Math.round(amount * 100) / 100 !== amount) return "Enter a fine from ₹0 to ₹100000 with at most two decimal places.";
    if (!["FIXED", "PER_DAY"].includes(slab?.type)) return "Select a valid fine type.";
    if (ranges.some(([a,b]) => a <= end && b >= start)) return "Fine slab dates cannot overlap.";
    ranges.push([start,end]);
  }
  return null;
}

export function tuitionError(rows: unknown[]): string | null {
  const seen = new Set<string>();
  if (!rows.length) return "Provide at least one class fee.";
  for (const row of rows) {
    if (!row || typeof row !== "object" || !("gradeLevel" in row) || typeof row.gradeLevel !== "string")
      return "Select a class for every row.";
    const name = row.gradeLevel.trim();
    if (!name || name.length > 60 || seen.has(name.toLowerCase())) return "Each class must appear once.";
    seen.add(name.toLowerCase());
    const amount = "amount" in row ? decimal(row.amount) : NaN;
    if (!(amount >= 0 && amount <= 10000000) || Math.round(amount * 100) / 100 !== amount)
      return name + " — Enter a monthly fee from ₹0 to ₹1,00,00,000 with at most two decimal places.";
    const day = "dueDay" in row ? whole(row.dueDay) : 10;
    if (!(day >= 1 && day <= 28)) return name + " — Enter a whole due day from 1 to 28.";
    if ("includeTransport" in row && typeof row.includeTransport !== "boolean") return name + " — Select whether to include transport.";
  }
  return null;
}
