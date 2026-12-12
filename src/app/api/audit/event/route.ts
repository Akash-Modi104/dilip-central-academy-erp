import { NextRequest } from "next/server";
import { jsonError, jsonOk, parseJsonBody, requireSession } from "@/lib/api-utils";
import { recordAudit, type AuditOperation } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/validation";

const CLIENT_ACTION_CONFIG: Record<string, { operation: AuditOperation; entity: string; checkReprint?: boolean }> = {
  PAGE_VIEW: { operation: "VIEW", entity: "Navigation" },
  STUDENT_PROFILE_VIEWED: { operation: "VIEW", entity: "StudentProfile" },
  STUDENT_STATEMENT_VIEWED: { operation: "VIEW", entity: "Invoice" },
  INVOICE_HISTORY_VIEWED: { operation: "VIEW", entity: "Invoice" },
  AUDIT_DIFF_INSPECTED: { operation: "VIEW", entity: "AuditLog" },
  RECORD_VIEWED: { operation: "VIEW", entity: "Record" },
  SEARCH_PERFORMED: { operation: "VIEW", entity: "Search" },
  CALCULATOR_USED: { operation: "VIEW", entity: "Calculator" },
  TOUR_EVENT: { operation: "VIEW", entity: "UserGuide" },
  OCR_SCANNED: { operation: "VIEW", entity: "RegisterScanBatch" },
  PDF_DOWNLOADED: { operation: "EXPORT", entity: "Document" },
  CSV_DOWNLOADED: { operation: "EXPORT", entity: "ExportFile" },
  POS_RECEIPT_PRINTED: { operation: "EXPORT", entity: "Payment", checkReprint: true },
  FEE_RECEIPT_DOWNLOADED: { operation: "EXPORT", entity: "Payment", checkReprint: true },
  FAMILY_RECEIPT_DOWNLOADED: { operation: "EXPORT", entity: "Payment", checkReprint: true },
  FEE_STATEMENT_PDF_DOWNLOADED: { operation: "EXPORT", entity: "Invoice" },
  CERTIFICATE_PRINTED: { operation: "EXPORT", entity: "Certificate", checkReprint: true },
  CERTIFICATE_PDF_DOWNLOADED: { operation: "EXPORT", entity: "Certificate", checkReprint: true },
  REPORT_CARD_PDF_DOWNLOADED: { operation: "EXPORT", entity: "Grade" },
  ADMIT_CARD_PDF_DOWNLOADED: { operation: "EXPORT", entity: "Exam" },
  TABULATION_PDF_DOWNLOADED: { operation: "EXPORT", entity: "Exam" },
  MARKSHEET_PRINTED: { operation: "EXPORT", entity: "Grade" },
  ADMIT_CARD_PRINTED: { operation: "EXPORT", entity: "Exam" },
  PAYSLIP_PDF_DOWNLOADED: { operation: "EXPORT", entity: "PayrollRecord" },
  ID_CARDS_PDF_DOWNLOADED: { operation: "EXPORT", entity: "StudentProfile" },
};

// Lightweight activity capture for browser-side navigation, views, downloads, and physical prints
export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  if (!rateLimit(`audit-client:${session.id}`, 180, 60 * 1000)) {
    return jsonOk({ ok: true, throttled: true });
  }

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    const rawAction = String(body.action || "").trim().toUpperCase();
    const cfg = CLIENT_ACTION_CONFIG[rawAction];
    if (!cfg) {
      return jsonError("Unsupported client activity type.", 400);
    }

    const entity =
      typeof body.entity === "string" && /^[A-Za-z0-9_]{2,40}$/.test(body.entity)
        ? body.entity
        : cfg.entity;
    const entityId =
      body.entityId !== undefined && body.entityId !== null && String(body.entityId).trim()
        ? String(body.entityId).trim().slice(0, 120)
        : null;
    const path =
      typeof body.path === "string" && body.path.startsWith("/")
        ? body.path.slice(0, 160)
        : null;
    let details = String(body.details || rawAction)
      .replace(/[\r\n]+/g, " ")
      .trim()
      .slice(0, 320);
    if (!details) details = rawAction;

    // Deduplicate identical page views from the same user within 12 seconds (e.g. re-mounts)
    if (rawAction === "PAGE_VIEW") {
      const recent = await prisma.auditLog.findFirst({
        where: {
          actorId: session.id,
          action: "PAGE_VIEW",
          details,
          createdAt: { gte: new Date(Date.now() - 12000) },
        },
        select: { id: true },
      });
      if (recent) return jsonOk({ ok: true, deduped: true });
    }

    let finalAction = rawAction;
    let riskOverride: "WATCH" | undefined;
    if (cfg.checkReprint && entityId) {
      const prev = await prisma.auditLog.findFirst({
        where: {
          entityId,
          action: { in: [rawAction, `${rawAction}_REPRINT`] },
        },
        select: { id: true },
      });
      if (prev) {
        finalAction = `${rawAction}_REPRINT`;
        details = `[Duplicate / Reprint] ${details}`.slice(0, 320);
        riskOverride = "WATCH";
      }
    }

    await recordAudit(session, finalAction, entity, entityId, details, {
      operation: cfg.operation,
      path: path || undefined,
      riskLevel: riskOverride,
    });

    return jsonOk({ ok: true, action: finalAction });
  } catch (err) {
    console.error("POST /api/audit/event error:", err);
    return jsonError("Failed to record client activity.", 500);
  }
}
