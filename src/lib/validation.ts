// Shared input validation for Indian school data (used by public + staff APIs)

export const GRADE_OPTIONS = [
  "Nursery", "LKG", "UKG",
  "Class I", "Class II", "Class III", "Class IV", "Class V",
  "Class VI", "Class VII", "Class VIII", "Class IX", "Class X",
  "Class XI (Science)", "Class XI (Commerce)", "Class XI (Arts)",
  "Class XII",
];

export const CATEGORY_OPTIONS = ["GENERAL", "OBC", "BC-I", "BC-II", "SC", "ST", "EWS"];
export const GENDER_OPTIONS = ["Male", "Female", "Other"];
export const BLOOD_GROUP_OPTIONS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

/** Normalises an Indian mobile number to "+91 XXXXX-XXXXX", or returns null if invalid. */
export function normalizeIndianMobile(raw: string): string | null {
  if (!/^\+?[0-9 ()-]+$/.test(String(raw || "").trim())) return null;
  const digits = String(raw || "").replace(/\D/g, "");
  const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  return `+91 ${ten.slice(0, 5)}-${ten.slice(5)}`;
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(raw || "").trim()) && String(raw).length <= 120;
}

/** Accepts only a masked Aadhaar: last 4 digits, or XXXX-XXXX-1234. Never store full Aadhaar. */
export function normalizeMaskedAadhaar(raw: string): string | null | "INVALID" {
  const v = String(raw || "").trim();
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  if (digits.length === 12) return "INVALID"; // full Aadhaar entered — refuse to store
  if (digits.length !== 4) return "INVALID";
  return `XXXX-XXXX-${digits}`;
}

/** Validates a YYYY-MM-DD date of birth for a school applicant (age 2–22 on today's date). */
export function validateStudentDob(raw: string): string | null {
  const v = String(raw || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Date of birth must be a valid date.";
  const d = new Date(v + "T00:00:00Z");
  if (isNaN(d.getTime())) return "Date of birth must be a valid date.";
  const now = new Date();
  const ageYears = (now.getTime() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
  if (ageYears < 2) return "Date of birth cannot be in the future or less than 2 years ago.";
  if (ageYears > 22) return "Date of birth looks too old for a school applicant. Please check the year.";
  return null;
}

const CTRL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

export function cleanName(raw: unknown, max = 80): string {
  return String(raw ?? "").replace(CTRL_CHARS, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function isPlausibleName(v: string): boolean {
  return v.length >= 2 && /^[\p{L} .'-]+$/u.test(v);
}

/** Natural ordering for class names: Nursery < LKG < UKG < Class I .. Class XII, then section. */
const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
export function gradeRank(name: string): number {
  const n = String(name || "").toUpperCase();
  if (n.startsWith("NURSERY") || n.startsWith("PRE-NURSERY")) return -3;
  if (n.startsWith("LKG")) return -2;
  if (n.startsWith("UKG")) return -1;
  const m = n.match(/CLASS\s+([IVX]+)\b/);
  if (m && ROMAN[m[1]] !== undefined) return ROMAN[m[1]];
  const num = n.match(/CLASS\s+(\d{1,2})\b/);
  if (num) return parseInt(num[1], 10);
  return 99;
}
export function compareClassNames(a: string, b: string): number {
  const r = gradeRank(a) - gradeRank(b);
  return r !== 0 ? r : String(a).localeCompare(String(b));
}

/** Bounded in-memory rate limiter (caps memory growth under IP-flooding DoS). */
const buckets = new Map<string, number[]>();
const MAX_RATE_KEYS = 5000;
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size >= MAX_RATE_KEYS && !buckets.has(key)) {
    for (const [k, ts] of buckets) {
      if (!ts.some((t) => now - t < windowMs)) buckets.delete(k);
    }
    if (buckets.size >= MAX_RATE_KEYS) {
      const oldest = buckets.keys().next().value;
      if (oldest !== undefined) buckets.delete(oldest);
    }
  }
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    buckets.set(key, list);
    return false;
  }
  list.push(now);
  buckets.set(key, list);
  return true;
}

/** Returns trimmed string without control characters/null bytes, else null. Safely ignores arrays/objects. */
export function optStr(raw: unknown, max = 160): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.replace(CTRL_CHARS, "").trim().slice(0, max);
  return v || null;
}

/** True when a value was supplied (not undefined/null/"") with a non-string type (object/array/boolean/number). */
export function isNonStringValue(raw: unknown): boolean {
  return raw !== undefined && raw !== null && typeof raw !== "string";
}

/** Sorts an array of objects with a `name` class label into school order (in place) and returns it. */
export function sortByClassName<T extends { name: string }>(rows: T[]): T[] {
  return rows.sort((a, b) => compareClassNames(a.name, b.name));
}
