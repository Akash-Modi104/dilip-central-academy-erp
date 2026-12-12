import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJsonBody } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { mailConfigured, sendMail } from "@/lib/mailer";
import { appBaseUrl, clientIp, isProtectedDemoAccount, newResetToken } from "@/lib/security";
import { rateLimit } from "@/lib/validation";

const RESET_TTL_MINUTES = 30;

// Always answers the same way, so the form can't be used to find out which emails have accounts.
export async function POST(request: NextRequest) {
  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const email = String(body.email || "").trim().toLowerCase();
    const ip = clientIp(request.headers);

    if (!rateLimit(`forgot:${ip}`, 5, 60 * 60 * 1000) || !rateLimit(`forgot:${email}`, 3, 60 * 60 * 1000)) {
      await recordAudit(null, "PASSWORD_RESET_RATE_LIMITED", "User", null, `Blocked rate-limited password reset request (${email || "empty"}) from ${ip}.`, { operation: "AUTH", riskLevel: "WATCH" });
      return jsonError("Too many reset requests. Please try again in an hour.", 429);
    }

    const generic = {
      ok: true,
      emailEnabled: mailConfigured(),
      message: mailConfigured()
        ? "If an account exists for this email, a reset link has been sent. It is valid for 30 minutes."
        : "Email delivery is not set up yet. Please ask the school admin to generate a password reset link for you.",
    };

    if (!email || !mailConfigured()) {
      if (email) {
        await recordAudit(null, "PASSWORD_RESET_PROBE", "User", null, `Password reset requested for ${email} from ${ip} (mail disabled).`, { operation: "AUTH", riskLevel: "NORMAL" });
      }
      return jsonOk(generic);
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive || isProtectedDemoAccount(email)) {
      await recordAudit(null, "PASSWORD_RESET_PROBE", "User", user?.id ?? null, `Password reset ignored for ${email} from ${ip} (${!user ? "unknown email" : !user.isActive ? "inactive account" : "protected demo account"}).`, { operation: "AUTH", riskLevel: "WATCH" });
      return jsonOk(generic);
    }

    // One live link at a time
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    const { token, tokenHash } = newResetToken();
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        purpose: "RESET",
        expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000),
      },
    });

    const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
    const school = cfg?.schoolName || "School ERP";
    const link = `${appBaseUrl(request.url, request.headers)}/reset-password?token=${token}`;
    await sendMail(
      user.email,
      `${school}: reset your password`,
      `Hello ${user.name},\n\nUse this link to set a new password (valid for ${RESET_TTL_MINUTES} minutes):\n${link}\n\nIf you did not ask for this, you can ignore this email. Your password stays the same.\n\n${school}`,
      `<p>Hello ${user.name},</p><p>Use this link to set a new password (valid for ${RESET_TTL_MINUTES} minutes):</p><p><a href="${link}">Reset my password</a></p><p>If you did not ask for this, you can ignore this email. Your password stays the same.</p><p>${school}</p>`
    );
    await recordAudit(null, "PASSWORD_RESET_REQUESTED", "User", user.id, `Reset link emailed to ${user.email}.`);
    return jsonOk(generic);
  } catch (err) {
    console.error("POST /api/auth/forgot-password error:", err);
    return jsonError("Could not process the request.", 500);
  }
}
