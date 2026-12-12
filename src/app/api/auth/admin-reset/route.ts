import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertSameOrigin, jsonError, jsonOk, requireSession, parseJsonBody } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { mailConfigured, sendMail } from "@/lib/mailer";
import { appBaseUrl, isProtectedDemoAccount, newResetToken } from "@/lib/security";

const ADMIN_LINK_TTL_HOURS = 24;

// Admin generates a one-time reset link for a staff member (to share on WhatsApp / in person),
// optionally emailing it. Also unlocks the account.
export async function POST(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await requireSession(["ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const userId = String(body.userId || "");
    const sendEmail = Boolean(body.sendEmail);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return jsonError("User not found.", 404);
    if (user.id === session.id) return jsonError("Use 'Change password' for your own account.", 400);
    if (isProtectedDemoAccount(user.email)) return jsonError("Demo accounts can't be reset.", 403);

    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    const { token, tokenHash } = newResetToken();
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        purpose: "ADMIN_RESET",
        expiresAt: new Date(Date.now() + ADMIN_LINK_TTL_HOURS * 3600 * 1000),
        createdById: session.id,
      },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null },
    });

    const link = `${appBaseUrl(request.url, request.headers)}/reset-password?token=${token}`;
    let emailed = false;
    if (sendEmail && mailConfigured()) {
      const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
      const school = cfg?.schoolName || "School ERP";
      emailed = await sendMail(
        user.email,
        `${school}: set your password`,
        `Hello ${user.name},\n\nThe school admin has issued you a link to set your password (valid for ${ADMIN_LINK_TTL_HOURS} hours):\n${link}\n\n${school}`
      );
    }

    await recordAudit(session, "PASSWORD_RESET_LINK_ISSUED", "User", user.id, `Admin issued a ${ADMIN_LINK_TTL_HOURS}h reset link for ${user.email}${emailed ? " (emailed)" : ""}.`);
    return jsonOk({ link, expiresInHours: ADMIN_LINK_TTL_HOURS, emailed, emailEnabled: mailConfigured() });
  } catch (err) {
    console.error("POST /api/auth/admin-reset error:", err);
    return jsonError("Failed to create reset link.", 500);
  }
}
