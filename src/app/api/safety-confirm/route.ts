import { NextRequest } from "next/server";
import { requireSession, parseJsonBody, jsonError, jsonOk } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { issuePermit } from "@/lib/destructive-confirmation";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["ADMIN"]);
  if (errorResponse) return errorResponse;
  const parsed = await parseJsonBody(request);
  if (parsed.errorResponse) return parsed.errorResponse;
  const { password, operation, scope } = parsed.body;
  if (!["reset", "restore"].includes(operation) || typeof scope !== "string" || !scope || scope.length > 200) return jsonError("Invalid operation or scope.", 400);
  const user = await prisma.user.findUnique({ where: { id: session.id } });
  if (!user || typeof password !== "string" || !await verifyPassword(password, user.passwordHash)) return jsonError("Admin password verification failed.", 403);
  const [students, invoices, payments] = await Promise.all([prisma.studentProfile.count(), prisma.invoice.count(), prisma.payment.count()]);
  return jsonOk({ token: issuePermit(session.id, operation + ":" + scope), expiresIn: 120, counts: { students, invoices, payments } });
}
