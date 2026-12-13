export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return String(date);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

/**
 * Date and time in India time, e.g. "12 Dec 2026, 03:41 pm".
 * A plain date ("2026-12-10") has no time, so it is shown as a date only.
 */
export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return "—";
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return formatDate(date);
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return String(date);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d);
}

export function computeLetterGrade(
  marks: number,
  maxMarks: number,
  isAbsent = false
): string {
  if (isAbsent) return "AB";
  if (maxMarks <= 0) return "N/A";
  const pct = (marks / maxMarks) * 100;
  if (pct >= 91) return "A1";
  if (pct >= 81) return "A2";
  if (pct >= 71) return "B1";
  if (pct >= 61) return "B2";
  if (pct >= 51) return "C1";
  if (pct >= 41) return "C2";
  if (pct >= 33) return "D";
  return "E";
}

export function computeJacDivision(
  marks: number,
  maxMarks: number,
  isAbsent = false
): string {
  if (isAbsent) return "AB";
  if (maxMarks <= 0) return "N/A";
  const pct = (marks / maxMarks) * 100;
  if (pct >= 60) return "1st Div";
  if (pct >= 45) return "2nd Div";
  if (pct >= 33) return "3rd Div";
  return "Fail";
}

export function invoiceNetPayable(inv: {
  amount: number;
  discount?: number;
  lateFine?: number;
}): number {
  return Math.max(0, Math.round((inv.amount - (inv.discount || 0) + (inv.lateFine || 0)) * 100) / 100);
}

/** Today's date (YYYY-MM-DD) in India Standard Time, regardless of the server's timezone. */
export function todayISO(): string {
  return schoolDateAfter(0);
}

export function schoolDateAfter(days: number, now = Date.now()): string {
  return new Date(now + days * 86400000 + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function numberToIndianWords(num: number): string {
  const n = Math.round(num);
  if (n === 0) return "Rupees Zero Only";
  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  const twoDigits = (x: number): string => {
    if (x < 20) return ones[x];
    return `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`;
  };

  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rem = n % 100;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ones[hundred]} Hundred`);
  if (rem) parts.push(twoDigits(rem));

  return `Rupees ${parts.join(" ")} Only`;
}


const HONORIFICS = new Set(["dr", "dr.", "prof", "prof.", "mr", "mr.", "mrs", "mrs.", "ms", "ms.", "shri", "smt", "smt.", "sri", "km", "km.", "kumari"]);
/** First name without honorifics: "Dr. Arvind Kumar Sinha" -> "Dr. Arvind" */
export function displayFirstName(fullName: string): string {
  const parts = String(fullName || "").trim().split(/\s+/);
  const titles: string[] = [];
  while (parts.length > 1 && HONORIFICS.has(parts[0].toLowerCase())) titles.push(parts.shift()!);
  const first = parts[0] || "";
  return titles.length ? `${titles.join(" ")} ${first}` : first;
}
