import { prisma } from "./prisma";
import type { SessionUser } from "./auth";

export async function recordAudit(
  session: SessionUser | null,
  action: string,
  entity: string,
  entityId: string | null,
  details: string
) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: session?.id ?? null,
        actorName: session?.name ?? "System / Public",
        actorRole: session?.role ?? "PUBLIC",
        action,
        entity,
        entityId,
        details,
      },
    });
  } catch (err) {
    console.error("Audit log failed:", err);
  }
}
