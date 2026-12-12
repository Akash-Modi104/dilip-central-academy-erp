import { NextRequest } from "next/server";
import { clearSessionCookie, getSession } from "@/lib/auth";
import { assertSameOrigin, jsonNoStore } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const body = await request.json().catch(() => ({}));
  const allDevices = Boolean(body && typeof body === "object" && body.allDevices);

  const session = await getSession().catch(() => null);
  if (session) {
    if (allDevices) {
      await prisma.user.update({
        where: { id: session.id },
        data: { passwordChangedAt: new Date() },
      });
      await recordAudit(session, "LOGOUT_ALL_DEVICES", "User", session.id, `${session.email} signed out from all devices.`);
    } else {
      await recordAudit(session, "LOGOUT", "User", session.id, `${session.email} signed out.`);
    }
  }
  await clearSessionCookie();
  return jsonNoStore({ ok: true, allDevices });
}
