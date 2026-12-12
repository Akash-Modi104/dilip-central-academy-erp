import { NextRequest } from "next/server";
import { clearSessionCookie, getSessionWithMeta, revokeSession } from "@/lib/auth";
import { assertSameOrigin, jsonError, jsonNoStore } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const body = await request.json().catch(() => ({}));
  const allDevices = Boolean(body && typeof body === "object" && body.allDevices);

  try {
    const meta = await getSessionWithMeta({ failOnStorageError: true });
    if (meta) {
      const { user: session, payload } = meta;
      if (allDevices) {
        await prisma.user.update({
          where: { id: session.id },
          data: { passwordChangedAt: new Date() },
        });
        await recordAudit(session, "LOGOUT_ALL_DEVICES", "User", session.id, `${session.email} signed out from all devices.`);
      } else {
        await revokeSession(payload);
        await recordAudit(session, "LOGOUT", "User", session.id, `${session.email} signed out.`);
      }
    }
    await clearSessionCookie();
    return jsonNoStore({ ok: true, allDevices });
  } catch (error) {
    console.error("POST /api/auth/logout error:", error);
    return jsonError("Could not sign out. Please try again.", 503);
  }
}
