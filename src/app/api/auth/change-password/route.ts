import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie, verifyPassword } from "@/lib/auth";
import { assertSameOrigin, jsonError, jsonNoStore, requireSession, parseJsonBody } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { isProtectedDemoAccount, passwordPolicyError } from "@/lib/security";

// Self-service password change. Also used for the forced change after first login / admin reset.
export async function POST(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await requireSession(undefined, { allowPendingPasswordChange: true });
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");

    if (isProtectedDemoAccount(session.email)) {
      return jsonError("Demo accounts can't change their password. Create your own staff account to try this.", 403);
    }

    const user = await prisma.user.findUnique({ where: { id: session.id } });
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      await recordAudit(session, "PASSWORD_CHANGE_FAILED", "User", session.id, `Failed password change by ${session.email}: incorrect current password.`, { operation: "AUTH", riskLevel: "WATCH" });
      return jsonError("Current password is incorrect.", 400);
    }
    if (currentPassword === newPassword) {
      return jsonError("New password must be different from the current one.", 400);
    }
    const policy = passwordPolicyError(newPassword, user.email);
    if (policy) return jsonError(policy, 400);

    // passwordChangedAt is set before the new cookie is issued, so this device stays signed in and others are signed out
    // and every other device's session becomes invalid.
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(newPassword),
        mustChangePassword: false,
        passwordChangedAt: new Date(), // the new cookie below is issued after this; older sessions are rejected
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await setSessionCookie(user.id, session.role, { headers: request.headers });
    await recordAudit(session, "PASSWORD_CHANGED", "User", user.id, `User ${user.email} changed their password.`);
    return jsonNoStore({ ok: true });
  } catch (err) {
    console.error("POST /api/auth/change-password error:", err);
    return jsonError("Failed to change password.", 500);
  }
}
