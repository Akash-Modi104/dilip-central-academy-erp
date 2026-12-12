import crypto from "crypto";

/** Demo mode shows one-click demo accounts and protects them from being changed by visitors. */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "1" || process.env.NEXT_PUBLIC_DEMO_MODE === "1";
}

export const DEMO_EMAILS = [
  "principal@school.edu.in",
  "admin@school.edu.in",
  "accountant@school.edu.in",
  "teacher@school.edu.in",
  "librarian@school.edu.in",
];

export function isProtectedDemoAccount(email: string): boolean {
  return isDemoMode() && DEMO_EMAILS.includes(String(email || "").toLowerCase());
}

/** Password rules: 8+ chars, at least one letter and one number, not a common/default password. */
const COMMON = new Set([
  "password", "password1", "password123", "12345678", "123456789", "qwerty123",
  "school123", "admin123", "welcome1", "welcome123", "india123", "abcd1234",
]);
export function passwordPolicyError(pw: string, email?: string): string | null {
  const v = String(pw || "");
  if (v.length < 8) return "Password must be at least 8 characters.";
  if (v.length > 128) return "Password is too long.";
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) return "Password must contain at least one letter and one number.";
  if (COMMON.has(v.toLowerCase())) return "This password is too common. Choose a different one.";
  if (email && v.toLowerCase().includes(String(email).split("@")[0].toLowerCase()) && email.split("@")[0].length >= 4) {
    return "Password must not contain your email name.";
  }
  return null;
}

/** Readable random temporary password, e.g. "Kite-7342-Moon" (meets the policy). */
export function generateTempPassword(): string {
  const words = ["Kite", "Moon", "River", "Lotus", "Tiger", "Cloud", "Mango", "Pearl", "Stone", "Star", "Neem", "Sal"];
  const w = () => words[crypto.randomInt(words.length)];
  return `${w()}-${crypto.randomInt(1000, 9999)}-${w()}`;
}

export function sha256(v: string): string {
  return crypto.createHash("sha256").update(v).digest("hex");
}

export function newResetToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, tokenHash: sha256(token) };
}

/** Public base URL for links in emails, e.g. https://school-erp.187-127-73-203.sslip.io */
export function appBaseUrl(requestUrl?: string, headers?: Headers): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host = headers?.get("x-forwarded-host") || headers?.get("host");
  if (host) return `${headers?.get("x-forwarded-proto") || "https"}://${host}`;
  if (requestUrl) {
    try {
      return new URL(requestUrl).origin;
    } catch {}
  }
  return "http://localhost:3000";
}

export function clientIp(headers: Headers): string {
  return (
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for")?.split(",").pop()?.trim() ||
    "unknown"
  );
}

// Lockout thresholds
export const IP_EMAIL_MAX_FAILS = 5; // per IP+email, in-memory, 15 min window
export const IP_GLOBAL_MAX_FAILS = 15; // per IP across ALL accounts (stops password spraying)
export const ACCOUNT_MAX_FAILS = 5; // per account (any IP) before a 15 min lockout
export const LOCK_MINUTES = 15;
