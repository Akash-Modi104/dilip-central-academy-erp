import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { jsonError, jsonNoStore, jsonOk, parseJsonBody } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { clientIp, passwordPolicyError, sha256 } from "@/lib/security";
import { rateLimit } from "@/lib/validation";

async function findValidToken(token: string) {
  if (!token || token.length < 20) return null;
  const rec = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, email: true, name: true, isActive: true } } },
  });
  if (!rec || rec.usedAt || rec.expiresAt <= new Date() || !rec.user.isActive) return null;
  return rec;
}

// GET ?token=… -> is the link still valid? (rate-limited to prevent token probing)
export async function GET(request: NextRequest) {
  if (!rateLimit(`reset-check:${clientIp(request.headers)}`, 25, 60 * 60 * 1000)) {
    return jsonError("Too many reset verification attempts. Please try again later.", 429);
  }
  const token = request.nextUrl.searchParams.get("token") || "";
  const rec = await findValidToken(token);
  if (!rec) {
    await recordAudit(null, "PASSWORD_RESET_INVALID_TOKEN", "User", null, `Invalid/expired password reset token checked from ${clientIp(request.headers)}.`, { operation: "AUTH", riskLevel: "WATCH" });
    return jsonError("This reset link is invalid or has expired. Ask for a new one.", 400);
  }
  const [local, domain] = rec.user.email.split("@");
  return jsonNoStore({ valid: true, email: `${local.slice(0, 2)}***@${domain}`, name: rec.user.name });
}

export async function POST(request: NextRequest) {
  try {
    if (!rateLimit(`reset:${clientIp(request.headers)}`, 10, 60 * 60 * 1000)) {
      return jsonError("Too many attempts. Please try again later.", 429);
    }
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const token = String(body.token || "");
    const newPassword = String(body.newPassword || "");

    const rec = await findValidToken(token);
    if (!rec) {
      await recordAudit(null, "PASSWORD_RESET_INVALID_TOKEN", "User", null, `Rejected password reset attempt with invalid/expired token from ${clientIp(request.headers)}.`, { operation: "AUTH", riskLevel: "WATCH" });
      return jsonError("This reset link is invalid or has expired. Ask for a new one.", 400);
    }

    const policy = passwordPolicyError(newPassword, rec.user.email);
    if (policy) return jsonError(policy, 400);

    const passwordHash = hashPassword(newPassword);
    const applied = await prisma.$transaction(async (tx) => {
      const now = new Date();
      // Claim the link before updating the password so simultaneous uses can only have one winner.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: rec.id, usedAt: null, expiresAt: { gt: now }, user: { isActive: true } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return false;

      await tx.user.update({
        where: { id: rec.userId },
        data: {
          passwordHash,
          mustChangePassword: false,
          passwordChangedAt: now,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: rec.userId, usedAt: null },
        data: { usedAt: now },
      });
      return true;
    });
    if (!applied) return jsonError("This reset link is invalid or has expired. Ask for a new one.", 400);
    await recordAudit(null, "PASSWORD_RESET_COMPLETED", "User", rec.userId, `Password reset via ${rec.purpose === "ADMIN_RESET" ? "admin-issued" : "emailed"} link for ${rec.user.email}.`);
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("POST /api/auth/reset-password error:", err);
    return jsonError("Could not reset the password.", 500);
  }
}
