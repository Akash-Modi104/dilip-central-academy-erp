import { recordPlacement } from "@/lib/student-history";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { invoiceNetPayable } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { busCapacityError, classCapacityError } from "@/lib/capacity";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";

export async function GET() {
  const { session, errorResponse } = await forModule("certificates")();
  if (errorResponse) return errorResponse;

  try {
    let certWhere: Record<string, unknown> = {};
    if (session.role === "STUDENT") {
      certWhere = { studentId: session.studentProfileId ?? "__none__" };
    } else if (session.role === "PARENT") {
      certWhere = { studentId: { in: session.childIds } };
    }

    const [schoolConfig, certificates, students] = await Promise.all([
      prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      prisma.certificate.findMany({
        where: certWhere,
        include: {
          student: {
            include: {
              user: { select: { name: true } },
              classroom: true,
            },
          },
        },
        orderBy: { issuedAt: "desc" },
      }),
      session.role === "ADMIN" || session.role === "PRINCIPAL"
        ? Promise.resolve([]) // students are searched as you type (/api/students/search)
        : Promise.resolve([]),
    ]);

    return jsonOk({ schoolConfig, certificates, students });
  } catch (err) {
    console.error("GET /api/certificates error:", err);
    return jsonError("Failed to fetch certificates.", 500);
  }
}

const DUES_BLOCKED_TYPES = ["TRANSFER", "FEE_PAID"];
const TYPE_PREFIX: Record<string, string> = {
  TRANSFER: "TC",
  BONAFIDE: "BON",
  CHARACTER: "CC",
  FEE_PAID: "FPC",
};

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("certificates")(["ADMIN", "PRINCIPAL"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const studentId = String(body.studentId || "");
    const type = String(body.type || "BONAFIDE");
    const reason = body.reason ? String(body.reason).trim().slice(0, 300) : null;
    const conduct = String(body.conduct || "Good & Satisfactory").slice(0, 100);
    const overrideFeeCheck = body.overrideFeeCheck === true;
    const overrideReason = body.overrideReason ? String(body.overrideReason).trim().slice(0, 300) : "";
    const allowDuplicate = Boolean(body.allowDuplicate);
    const includeSignature = body.includeSignature !== false;
    const rawCustomSig = typeof body.customSignature === "string" ? body.customSignature.trim() : "";
    const customSignature =
      rawCustomSig.startsWith("data:image/") && rawCustomSig.length <= 200000
        ? rawCustomSig
        : null;
    const includeFeeStatus =
      session.role === "ADMIN" ? type === "FEE_PAID" || Boolean(body.includeFeeStatus) : false;

    if (!studentId || !TYPE_PREFIX[type]) {
      return jsonError("Valid student and certificate type are required.", 400);
    }

    const [student, schoolConfig, invoices] = await Promise.all([
      prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { name: true } } },
      }),
      prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      prisma.invoice.findMany({ where: { studentId, status: { notIn: ["VOID", "WAIVED"] } } }),
    ]);

    if (!student) return jsonError("Student not found.", 404);

    if (student.enrollmentStatus === "TC_ISSUED" && type !== "CHARACTER" && type !== "FEE_PAID") {
      return jsonError("A Transfer Certificate has already been issued to this student.", 400);
    }

    const pendingBalance = invoices.reduce(
      (sum, inv) => sum + Math.max(0, invoiceNetPayable(inv) - inv.paidAmount),
      0
    );

    if (type === "FEE_PAID" && session.role !== "ADMIN") {
      return jsonError("Fee Paid certificates can only be issued by Owner / Admin.", 403);
    }
    // A Fee Paid certificate can never be issued while dues exist — it would certify something false.
    if (type === "FEE_PAID" && pendingBalance > 0) {
      return jsonError(
        `Cannot issue Fee Paid Certificate: ₹${pendingBalance.toFixed(2)} fee dues are pending. Collect or waive the dues first.`,
        400
      );
    }

    if (type === "FEE_PAID" && await prisma.payment.findFirst({
      where: { invoice: { studentId }, status: "ACTIVE", chequeStatus: "PENDING" },
      select: { id: true },
    })) return jsonError("Wait for cheque or DD clearance before issuing a Fee Paid certificate.", 400);

    if (DUES_BLOCKED_TYPES.includes(type) && pendingBalance > 0) {
      if (session.role === "PRINCIPAL") {
        return jsonError(
          "Pending fee clearance with Accounts. Ask Owner / Admin to clear or override dues before issuing TC.",
          403
        );
      }
      if (!overrideFeeCheck) {
        return jsonError(
          `Cannot issue Transfer Certificate: ₹${pendingBalance.toFixed(2)} fee dues pending. Clear dues, or tick Owner/Admin override and give a reason.`,
          400
        );
      }
      if (overrideReason.length < 5) {
        return jsonError("An override reason (min 5 characters) is required to issue a TC with pending dues.", 400);
      }
    }

    // Prevent accidental duplicates: same student + type + purpose still active
    if (!allowDuplicate) {
      const existing = await prisma.certificate.findFirst({
        where: { studentId, type, status: "ACTIVE", ...(reason ? { reason } : {}) },
      });
      if (existing) {
        return jsonError(
          `An active ${type.replace("_", " ").toLowerCase()} certificate (${existing.certificateNo}) already exists for this student${reason ? " for the same purpose" : ""}. Re-print it, or revoke it before issuing a new one.`,
          409
        );
      }
    }

    const prefix = TYPE_PREFIX[type];
    const sessionLabel = schoolConfig?.academicSession || "2026-27";
    const sameSeries = await prisma.certificate.findMany({
      where: { certificateNo: { startsWith: `${prefix}/${sessionLabel}/` } },
      select: { certificateNo: true },
    });
    const maxSeq = sameSeries.reduce((m, c) => Math.max(m, parseInt(c.certificateNo.split("/").pop() || "0", 10) || 0), 0);
    const certificateNo = `${prefix}/${sessionLabel}/${String(maxSeq + 1).padStart(3, "0")}`;

    const feeCleared = pendingBalance === 0;
    const principalSignatureSnapshot = !includeSignature
      ? ""
      : customSignature ?? (schoolConfig?.principalSignature || "");

    const cert = await prisma.$transaction(async (tx) => {
      const created = await tx.certificate.create({
        data: {
          certificateNo,
          type,
          studentId,
          reason,
          conduct,
          feeCleared,
          includeFeeStatus,
          overrideReason: feeCleared ? null : overrideReason,
          issuedByName: schoolConfig?.principalName || session.name,
          principalSignatureSnapshot,
          schoolNameSnapshot: schoolConfig?.schoolName || "",
          addressSnapshot: schoolConfig?.address || "",
          udiseCodeSnapshot: schoolConfig?.udiseCode || "",
          affiliationNoSnapshot: schoolConfig?.affiliationNo || "",
        },
        include: {
          student: {
            include: {
              user: { select: { name: true } },
              classroom: true,
            },
          },
        },
      });

      if (type === "TRANSFER") {
        const issued = await tx.studentProfile.update({
          where: { id: studentId },
          data: { enrollmentStatus: "TC_ISSUED" },
        });
        await recordPlacement(tx,session.id,issued,"TC_ISSUED");
      }

      return created;
    });

    await recordAudit(
      session,
      feeCleared ? "CERTIFICATE_ISSUED" : "CERTIFICATE_ISSUED_WITH_OVERRIDE",
      "Certificate",
      cert.id,
      `Issued ${type} (${certificateNo}) for ${student.user.name}.` +
        (feeCleared ? "" : ` Dues ₹${pendingBalance.toFixed(2)} overridden: ${overrideReason}`)
    );

    return jsonOk({ certificate: cert }, 201);
  } catch (err) {
    console.error("POST /api/certificates error:", err);
    return jsonError("Failed to issue certificate.", 500);
  }
}

// Revoke (cancel) a certificate. Keeps the record for audit; a revoked TC restores the student to ACTIVE.
export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = await forModule("certificates")(["ADMIN", "PRINCIPAL"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const id = String(body.id || "");
    const revokeReason = String(body.revokeReason || "").trim().slice(0, 300);
    if (!id) return jsonError("Certificate id is required.", 400);
    if (revokeReason.length < 5) return jsonError("Please give a reason for revoking (min 5 characters).", 400);

    const cert = await prisma.certificate.findUnique({ where: { id }, include: { student: { include: { user: { select: { name: true } } } } } });
    if (!cert) return jsonError("Certificate not found.", 404);
    if (cert.status === "REVOKED") return jsonError("Certificate is already revoked.", 400);

    if (cert.type === "TRANSFER" && cert.student.enrollmentStatus === "TC_ISSUED") {
      const clsErr = await classCapacityError(cert.student.classroomId, cert.studentId);
      if (clsErr) return jsonError(`Cannot revoke TC: ${clsErr}`, 409);
      const busErr = await busCapacityError(cert.student.transportRouteId, cert.studentId);
      if (busErr) return jsonError(`Cannot revoke TC: ${busErr}`, 409);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.certificate.update({
        where: { id },
        data: { status: "REVOKED", revokedAt: new Date(), revokeReason },
        include: { student: { include: { user: { select: { name: true } }, classroom: true } } },
      });
      if (cert.type === "TRANSFER" && cert.student.enrollmentStatus === "TC_ISSUED") {
        const returned = await tx.studentProfile.update({ where: { id: cert.studentId }, data: { enrollmentStatus: "ACTIVE" } });
        await recordPlacement(tx,session.id,returned,"TC_REVOKED");
      }
      return u;
    });

    await recordAudit(session, "CERTIFICATE_REVOKED", "Certificate", id, `Revoked ${cert.certificateNo} (${cert.student.user.name}): ${revokeReason}`);
    return jsonOk({ certificate: updated });
  } catch (err) {
    console.error("PATCH /api/certificates error:", err);
    return jsonError("Failed to revoke certificate.", 500);
  }
}
