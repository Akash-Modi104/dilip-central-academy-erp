import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertSameOrigin, jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { canDeleteDocument, canVerifyDocument, canViewDocument, loadDocumentContext } from "@/lib/document-auth";
import { resolveDocumentsRoot } from "@/lib/system-paths";
import { cleanName } from "@/lib/validation";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const { session, errorResponse } = await forModule("documents")(["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const doc = await prisma.schoolDocument.findUnique({
      where: { id },
      include: { student: { select: { classroomId: true } } },
    });
    if (!doc) return jsonError("Document not found.", 404);

    const ctx = await loadDocumentContext(session);
    if (!canViewDocument(session, doc, ctx)) {
      return jsonError("You do not have access to this document.", 403);
    }

    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    const action = String(body.action || "").toLowerCase();
    if (action === "verify" || action === "reject") {
      if (!canVerifyDocument(session.role)) {
        return jsonError("Only Owner / Admin or Principal can verify or reject documents.", 403);
      }
      const nextStatus = action === "verify" ? "VERIFIED" : "REJECTED";
      const rejectionReason =
        action === "reject" ? String(body.rejectionReason || "").trim().slice(0, 240) : null;
      if (action === "reject" && (!rejectionReason || rejectionReason.length < 3)) {
        return jsonError("Provide a short rejection reason so the uploader knows what to re-upload.", 400);
      }

      const updated = await prisma.schoolDocument.update({
        where: { id: doc.id },
        data: {
          verificationStatus: nextStatus,
          rejectionReason,
          verifiedById: session.id,
          verifiedByName: session.name,
          verifiedAt: new Date(),
        },
      });

      await recordAudit(
        session,
        nextStatus === "VERIFIED" ? "DOCUMENT_VERIFIED" : "DOCUMENT_REJECTED",
        "SchoolDocument",
        doc.id,
        `${nextStatus} "${doc.title}" (${doc.scope})${rejectionReason ? ` — Reason: ${rejectionReason}` : ""}.`,
        {
          operation: "UPDATE",
          before: { verificationStatus: doc.verificationStatus },
          after: { verificationStatus: nextStatus, rejectionReason },
        }
      );

      return jsonOk({ document: updated });
    }

    // Metadata update (allowed for ADMIN/PRINCIPAL or uploader before VERIFIED)
    if (
      doc.verificationStatus === "VERIFIED" &&
      session.role !== "ADMIN" &&
      session.role !== "PRINCIPAL"
    ) {
      return jsonError("Verified document metadata is locked.", 403);
    }
    if (session.role !== "ADMIN" && session.role !== "PRINCIPAL" && doc.uploadedById !== session.id) {
      return jsonError("Only Owner / Admin, Principal, or the uploader can edit metadata.", 403);
    }

    const nextTitle = body.title !== undefined ? cleanName(body.title, 120) || doc.title : doc.title;
    const nextDocNo = body.documentNo !== undefined ? (String(body.documentNo || "").trim().slice(0, 64) || null) : doc.documentNo;
    const nextIssuedBy = body.issuedBy !== undefined ? (String(body.issuedBy || "").trim().slice(0, 100) || null) : doc.issuedBy;
    const nextNotes = body.notes !== undefined ? (String(body.notes || "").trim().slice(0, 300) || null) : doc.notes;

    const updated = await prisma.schoolDocument.update({
      where: { id: doc.id },
      data: {
        title: nextTitle,
        documentNo: nextDocNo,
        issuedBy: nextIssuedBy,
        notes: nextNotes,
      },
    });

    await recordAudit(
      session,
      "DOCUMENT_METADATA_UPDATED",
      "SchoolDocument",
      doc.id,
      `Updated metadata for "${doc.title}" (${doc.scope}).`,
      {
        operation: "UPDATE",
        before: { title: doc.title, documentNo: doc.documentNo, issuedBy: doc.issuedBy },
        after: { title: nextTitle, documentNo: nextDocNo, issuedBy: nextIssuedBy },
      }
    );

    return jsonOk({ document: updated });
  } catch (err) {
    console.error("PATCH /api/documents/[id] error:", err);
    return jsonError("Failed to update document.", 500);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const { session, errorResponse } = await forModule("documents")(["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const doc = await prisma.schoolDocument.findUnique({
      where: { id },
      include: { student: { select: { classroomId: true } } },
    });
    if (!doc) return jsonError("Document not found.", 404);

    const ctx = await loadDocumentContext(session);
    if (!canViewDocument(session, doc, ctx)) {
      return jsonError("You do not have access to this document.", 403);
    }

    const delCheck = canDeleteDocument(session, doc);
    if (!delCheck.allowed) {
      return jsonError(delCheck.reason || "Delete not permitted.", 403);
    }

    await prisma.schoolDocument.delete({ where: { id: doc.id } });
    try {
      const safeKey = path.basename(doc.storageKey);
      const diskPath = path.join(resolveDocumentsRoot(), safeKey);
      if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
    } catch {}

    await recordAudit(
      session,
      "DOCUMENT_DELETED",
      "SchoolDocument",
      doc.id,
      `Deleted ${doc.scope} document "${doc.title}" (${doc.fileName}, status was ${doc.verificationStatus}).`,
      {
        operation: "DELETE",
        riskLevel: doc.verificationStatus === "VERIFIED" ? "HIGH" : "NORMAL",
        before: {
          scope: doc.scope,
          templateCode: doc.templateCode,
          title: doc.title,
          fileName: doc.fileName,
          sha256: doc.sha256,
          verificationStatus: doc.verificationStatus,
        },
      }
    );

    return jsonOk({ ok: true });
  } catch (err) {
    console.error("DELETE /api/documents/[id] error:", err);
    return jsonError("Failed to delete document.", 500);
  }
}
