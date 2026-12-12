import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody, assertSameOrigin } from "@/lib/api-utils";

export async function GET() {
  const { session, errorResponse } = await forModule("announcements")();
  if (errorResponse) return errorResponse;

  try {
    const audienceFilter =
      session.role === "ADMIN" || session.role === "PRINCIPAL"
        ? undefined
        : { in: ["ALL", `${session.role}S`] };

    const announcements = await prisma.announcement.findMany({
      where: audienceFilter ? { audience: audienceFilter } : undefined,
      include: {
        author: { select: { id: true, name: true, role: true } },
      },
      orderBy: { publishedAt: "desc" },
    });

    return jsonOk({ announcements });
  } catch (err) {
    console.error("GET /api/announcements error:", err);
    return jsonError("Failed to fetch announcements.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("announcements")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const title = String(body.title || "").trim();
    const content = String(body.body || "").trim();
    const audience = String(body.audience || "ALL");
    const priority = String(body.priority || "NORMAL");

    if (!title || !content) {
      return jsonError("Title and message body are required.", 400);
    }

    const cfg = await prisma.schoolConfig.findUnique({
      where: { id: "default" },
      select: { principalSignature: true },
    });

    const announcement = await prisma.announcement.create({
      data: {
        title,
        body: content,
        audience,
        priority,
        principalSignatureSnapshot: cfg?.principalSignature || "",
        authorId: session.id,
      },
      include: {
        author: { select: { id: true, name: true, role: true } },
      },
    });
    await recordAudit(
      session,
      "ANNOUNCEMENT_PUBLISHED",
      "Announcement",
      announcement.id,
      `Published "${title}" (${priority}, audience: ${audience}).`,
      { operation: "CREATE", after: { title, audience, priority } }
    );

    return jsonOk({ announcement }, 201);
  } catch (err) {
    console.error("POST /api/announcements error:", err);
    return jsonError("Failed to publish announcement.", 500);
  }
}

export async function DELETE(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await forModule("announcements")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const id = request.nextUrl.searchParams.get("id") || "";
    if (!id) return jsonError("Announcement ID is required.", 400);

    const existing = await prisma.announcement.findUnique({ where: { id } });
    if (!existing) return jsonError("Announcement not found.", 404);

    if (session.role !== "ADMIN" && session.role !== "PRINCIPAL" && existing.authorId !== session.id) {
      return jsonError("You can only delete your own announcements.", 403);
    }

    await prisma.announcement.delete({ where: { id } });
    await recordAudit(
      session,
      "ANNOUNCEMENT_DELETED",
      "Announcement",
      id,
      `Deleted announcement "${existing.title}".`,
      { operation: "DELETE", before: { title: existing.title, audience: existing.audience, priority: existing.priority } }
    );
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("DELETE /api/announcements error:", err);
    return jsonError("Failed to delete announcement.", 500);
  }
}
