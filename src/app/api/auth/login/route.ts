import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie, UserRole, verifyPassword } from "@/lib/auth";
import { assertSameOrigin, jsonError, jsonNoStore, parseJsonBody } from "@/lib/api-utils";
import { buildSystemName, ClientSystemMeta, DEVICE_COOKIE_NAME, recordAudit } from "@/lib/audit";
import {
  ACCOUNT_MAX_FAILS,
  IP_EMAIL_MAX_FAILS,
  IP_GLOBAL_MAX_FAILS,
  LOCK_MINUTES,
  clientIp,
  isProtectedDemoAccount,
} from "@/lib/security";

// Precomputed dummy scrypt hash so nonexistent emails spend the same CPU verification time as real users
const DUMMY_HASH = hashPassword("TimingSafeDummy#2026");

// In-memory failure counters (per IP+email AND global per IP across all emails)
const ipFails = new Map<string, { count: number; first: number }>();
const ipGlobalFails = new Map<string, { count: number; first: number }>();
const WINDOW_MS = LOCK_MINUTES * 60 * 1000;

const MAX_MAP_KEYS = 5000;
function mapBlocked(store: Map<string, { count: number; first: number }>, key: string, max: number): boolean {
  const e = store.get(key);
  if (!e) return false;
  if (Date.now() - e.first > WINDOW_MS) {
    store.delete(key);
    return false;
  }
  return e.count >= max;
}
function mapFail(store: Map<string, { count: number; first: number }>, key: string) {
  const now = Date.now();
  if (store.size >= MAX_MAP_KEYS && !store.has(key)) {
    for (const [k, v] of store) {
      if (now - v.first > WINDOW_MS) store.delete(k);
    }
    if (store.size >= MAX_MAP_KEYS) {
      const oldest = store.keys().next().value;
      if (oldest !== undefined) store.delete(oldest);
    }
  }
  const e = store.get(key);
  if (!e || now - e.first > WINDOW_MS) store.set(key, { count: 1, first: now });
  else e.count++;
}

const GENERIC = "Invalid email or password.";

export async function POST(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const rememberMe = body.rememberMe !== false;

    if (!email || !password) {
      return jsonError("Email and password are required.", 400);
    }
    if (email.length > 120 || password.length > 128) {
      return jsonError("Credentials exceed maximum length.", 400);
    }

    const ip = clientIp(request.headers);
    const clientSystem =
      body.clientSystem && typeof body.clientSystem === "object"
        ? (body.clientSystem as ClientSystemMeta)
        : null;
    const systemName = buildSystemName(
      request.headers.get("user-agent"),
      request.headers.get("sec-ch-ua-platform"),
      clientSystem
    );
    const ipKey = `${ip}|${email}`;
    if (mapBlocked(ipGlobalFails, ip, IP_GLOBAL_MAX_FAILS) || mapBlocked(ipFails, ipKey, IP_EMAIL_MAX_FAILS)) {
      await recordAudit(null, "LOGIN_RATE_LIMITED", "User", null, `Blocked login for ${email} from ${ip} (rate limit exceeded).`, { operation: "AUTH", systemName, riskLevel: "HIGH" });
      return jsonError(`Too many failed attempts from this network. Try again in ${LOCK_MINUTES} minutes, or use "Forgot password".`, 429);
    }

    const user = await prisma.user.findUnique({ where: { email } });

    if (user && user.lockedUntil && user.lockedUntil > new Date() && !isProtectedDemoAccount(email)) {
      const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      await recordAudit(null, "LOGIN_BLOCKED_LOCKED", "User", user.id, `Blocked login for temporarily locked account ${email} from ${ip}.`, { operation: "AUTH", systemName, riskLevel: "HIGH" });
      return jsonError(`This account is temporarily locked after repeated failed sign-ins. Try again in ${mins} minute(s) or reset your password.`, 423);
    }

    const hashToVerify = user ? user.passwordHash : DUMMY_HASH;
    const passwordMatches = verifyPassword(password, hashToVerify);
    const ok = Boolean(user && passwordMatches);
    if (!user || !ok) {
      mapFail(ipFails, ipKey);
      mapFail(ipGlobalFails, ip);
      if (user && !isProtectedDemoAccount(email)) {
        const fails = user.failedLoginCount + 1;
        const lock = fails >= ACCOUNT_MAX_FAILS;
        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginCount: lock ? 0 : fails,
            lockedUntil: lock ? new Date(Date.now() + WINDOW_MS) : user.lockedUntil,
          },
        });
        if (lock) {
          await recordAudit(null, "ACCOUNT_LOCKED", "User", user.id, `Account ${email} locked for ${LOCK_MINUTES} min after ${ACCOUNT_MAX_FAILS} failed sign-ins.`, { systemName, riskLevel: "HIGH" });
        }
      }
      await recordAudit(null, "LOGIN_FAILED", "User", user?.id ?? null, `Failed sign-in for ${email} from ${ip} (${systemName}).`, { systemName, riskLevel: "WATCH" });
      return jsonError(GENERIC, 401);
    }

    if (!user.isActive) {
      await recordAudit(null, "LOGIN_BLOCKED_DISABLED", "User", user.id, `Blocked login on disabled account ${email} from ${ip} (${systemName}).`, { operation: "AUTH", systemName, riskLevel: "HIGH" });
      return jsonError("This account has been disabled. Please contact the school office.", 403);
    }

    if (user.role === "STUDENT" || user.role === "PARENT") {
      await recordAudit(null, "LOGIN_BLOCKED_PORTAL_ROLE", "User", user.id, `Blocked ${user.role} portal login attempt (${email}) from ${ip}.`, { operation: "AUTH", systemName, riskLevel: "WATCH" });
      return jsonError(
        "Portal login is restricted to school staff (Admin, Accountant, Teacher, Librarian).",
        403
      );
    }

    ipFails.delete(ipKey);
    const prevLoginAt = user.lastLoginAt ? user.lastLoginAt.toISOString() : null;
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    await setSessionCookie(user.id, user.role as UserRole, {
      rememberMe,
      headers: request.headers,
    });
    const cookieStore = await cookies();
    const isSecure =
      process.env.NODE_ENV === "production" &&
      process.env.COOKIE_INSECURE !== "1" &&
      request.headers.get("x-forwarded-proto") !== "http";
    cookieStore.set(DEVICE_COOKIE_NAME, systemName, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure,
      path: "/",
      maxAge: rememberMe ? 14 * 86400 : 12 * 3600,
    });
    await recordAudit(
      { id: user.id, name: user.name, role: user.role } as never,
      "LOGIN",
      "User",
      user.id,
      `${user.email} signed in from ${ip} · System: ${systemName} (${rememberMe ? "14d" : "12h"} session).`,
      { systemName }
    );

    return jsonNoStore({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      mustChangePassword: user.mustChangePassword,
      previousLoginAt: prevLoginAt,
      rememberMe,
    });
  } catch (err) {
    console.error("Login error:", err);
    return jsonError("Failed to sign in.", 500);
  }
}
