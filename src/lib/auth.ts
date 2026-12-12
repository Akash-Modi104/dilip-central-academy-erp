import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
export { hashPassword, verifyPassword } from "./password";

export type UserRole =
  | "PRINCIPAL"
  | "ADMIN"
  | "ACCOUNTANT"
  | "LIBRARIAN"
  | "TEACHER"
  | "STUDENT"
  | "PARENT";

export interface SessionPayload {
  userId: string;
  role: UserRole;
  exp: number;
  iat?: number; // issued-at (seconds)
  iatMs?: number; // issued-at (ms); sessions issued before a password change are rejected
  jti?: string; // unique session identifier
  rem?: boolean; // keep-signed-in sliding cookie preference
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone: string | null;
  studentProfileId: string | null;
  classroomId: string | null;
  teacherProfileId: string | null;
  parentProfileId: string | null;
  childIds: string[];
  mustChangePassword: boolean;
}

export const SESSION_COOKIE_NAME = "erp_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days (sliding renewal when keep-signed-in is enabled)
const SESSION_SHORT_TTL_SECONDS = 60 * 60 * 12; // 12 hours on shared computers

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
      // Never sign sessions with a guessable fallback secret in production
      throw new Error("AUTH_SECRET is missing or too short. Set it in /etc/school-erp.env.");
    }
    return "school-erp-dev-secret-change-in-production-2026";
  }
  return secret;
}

export function createSessionToken(userId: string, role: UserRole, rememberMe = true): string {
  const now = Math.floor(Date.now() / 1000);
  const ttl = rememberMe ? SESSION_TTL_SECONDS : SESSION_SHORT_TTL_SECONDS;
  const payload: SessionPayload = {
    userId,
    role,
    iat: now,
    iatMs: Date.now(),
    exp: now + ttl,
    jti: crypto.randomBytes(12).toString("base64url"),
    rem: rememberMe,
  };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", getSecret())
      .update(data)
      .digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const payload = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    ) as SessionPayload;

    if (!payload.userId || !payload.role || !payload.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getSessionWithMeta(): Promise<{
  user: SessionUser;
  payload: SessionPayload;
  needsRefresh: boolean;
} | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const fetchUser = () =>
    prisma.user.findUnique({
      where: { id: payload.userId },
      include: {
        studentProfile: { select: { id: true, classroomId: true } },
        teacherProfile: { select: { id: true } },
        parentProfile: {
          select: {
            id: true,
            children: { select: { id: true } },
          },
        },
      },
    });

  let user;
  try {
    user = await fetchUser();
  } catch {
    // Brief SQLite busy lock retry so heavy exports/backups never kick an active staff user out
    await new Promise((r) => setTimeout(r, 80));
    user = await fetchUser().catch(() => null);
  }

  if (!user || !user.isActive) return null;
  // Role changed since login, or password changed / sessions revoked -> force re-login
  if (user.role !== payload.role) return null;
  const issuedMs = payload.iatMs ?? (payload.iat ?? 0) * 1000;
  if (user.passwordChangedAt && issuedMs < user.passwordChangedAt.getTime()) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const rememberMe = payload.rem !== false;
  const fullTtl = rememberMe ? SESSION_TTL_SECONDS : SESSION_SHORT_TTL_SECONDS;
  const remainingSec = payload.exp - nowSec;
  const needsRefresh = rememberMe && remainingSec < fullTtl * 0.75;

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      phone: user.phone,
      studentProfileId: user.studentProfile?.id ?? null,
      classroomId: user.studentProfile?.classroomId ?? null,
      teacherProfileId: user.teacherProfile?.id ?? null,
      parentProfileId: user.parentProfile?.id ?? null,
      childIds: user.parentProfile?.children.map((c) => c.id) ?? [],
      mustChangePassword: user.mustChangePassword,
    },
    payload,
    needsRefresh,
  };
}

export async function getSession(): Promise<SessionUser | null> {
  const res = await getSessionWithMeta();
  return res ? res.user : null;
}

export async function setSessionCookie(
  userId: string,
  role: UserRole,
  options: { rememberMe?: boolean; headers?: Headers } = {}
) {
  const rememberMe = options.rememberMe !== false;
  const ttl = rememberMe ? SESSION_TTL_SECONDS : SESSION_SHORT_TTL_SECONDS;
  const token = createSessionToken(userId, role, rememberMe);
  const cookieStore = await cookies();
  const fwdProto = options.headers?.get("x-forwarded-proto");
  const isSecure =
    process.env.NODE_ENV === "production" &&
    process.env.COOKIE_INSECURE !== "1" &&
    fwdProto !== "http";

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge: ttl,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}
