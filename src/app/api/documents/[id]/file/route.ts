import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, forModule } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { canViewDocument, loadDocumentContext } from "@/lib/document-auth";
import { resolveDocumentsRoot } from "@/lib/system-paths";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await forModule("documents")(["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const download = new URL(request.url).searchParams.get("download") === "1";
    const doc = await prisma.schoolDocument.findUnique({
      where: { id },
      include: { student: { select: { classroomId: true } } },
    });
    if (!doc) return jsonError("Document not found.", 404);

    const ctx = await loadDocumentContext(session);
    if (!canViewDocument(session, doc, ctx)) {
      await recordAudit(
        session,
        "DOCUMENT_ACCESS_DENIED",
        "SchoolDocument",
        doc.id,
        `Blocked file access to "${doc.title}" (${doc.scope}) for ${session.email}.`,
        { operation: "AUTH", riskLevel: "HIGH" }
      );
      return jsonError("You do not have permission to view this document file.", 403);
    }

    const safeKey = path.basename(doc.storageKey);
    const fullPath = path.join(resolveDocumentsRoot(), safeKey);
    if (!fs.existsSync(fullPath)) {
      return jsonError("Uploaded document file is missing on server disk.", 404);
    }

    const fileBytes = fs.readFileSync(fullPath);
    await recordAudit(
      session,
      download ? "DOCUMENT_DOWNLOADED" : "DOCUMENT_PREVIEWED",
      "SchoolDocument",
      doc.id,
      `${download ? "Downloaded" : "Opened"} ${doc.scope} document "${doc.title}" (${doc.fileName}).`,
      { operation: download ? "EXPORT" : "VIEW" }
    );

    const cleanFileName = doc.fileName.replace(/["\r\n]/g, "_");
    return new NextResponse(fileBytes, {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Length": String(fileBytes.length),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${cleanFileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "sandbox",
      },
    });
  } catch (err) {
    console.error("GET /api/documents/[id]/file error:", err);
    return jsonError("Failed to read document file.", 500);
  }
}
