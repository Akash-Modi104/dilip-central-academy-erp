import { recordPlacement } from "@/lib/student-history";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateTempPassword } from "@/lib/security";
import { classCapacityError } from "@/lib/capacity";
import { nextAdmissionNos } from "@/lib/sequence";
import { hashPassword } from "@/lib/password";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";
import { applyStudentFeeBaseline, FeeBaselineError } from "@/lib/fee-baseline";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await forModule("admissions")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const status = String(body.status || "");
    const classroomId = body.classroomId ? String(body.classroomId) : null;
    const entranceScore =
      body.entranceScore !== undefined && body.entranceScore !== "" && body.entranceScore !== null
        ? Number(body.entranceScore)
        : undefined;

    if (!["PENDING", "TEST_SCHEDULED", "APPROVED", "REJECTED", "ENROLLED"].includes(status)) {
      return jsonError("Invalid application status.", 400);
    }

    const app = await prisma.admissionApplication.findUnique({ where: { id } });
    if (!app) {
      return jsonError("Application not found.", 404);
    }

    if (app.status === "ENROLLED") {
      return jsonError("This applicant is already enrolled. Make changes on the student's record instead.", 409);
    }
    if (status === "ENROLLED" && !classroomId) return jsonError("Choose the class to enrol into.", 400);
    if (entranceScore !== undefined && (!Number.isFinite(entranceScore) || entranceScore < 0 || entranceScore > 100)) {
      return jsonError("Entrance score must be between 0 and 100.", 400);
    }

    if (status === "ENROLLED") {
      if (app.status !== "APPROVED") {
        return jsonError("Only APPROVED applications can be enrolled.", 400);
      }
      const capErr = await classCapacityError(classroomId);
      if (capErr) return jsonError(capErr, 409);
      const existingUser = await prisma.user.findUnique({
        where: { email: app.email.toLowerCase() },
      });
      if (existingUser) {
        return jsonError(
          "A student or user account with this applicant's email already exists.",
          409
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const capErrTx = await classCapacityError(classroomId, undefined, tx);
        if (capErrTx) return { error: capErrTx, status: 409 as const };
        const claimed = await tx.admissionApplication.updateMany({
          where: { id, status: "APPROVED" },
          data: { status: "ENROLLED", reviewedAt: new Date() },
        });
        if (claimed.count !== 1) return { error: "Application has already been enrolled or changed.", status: 409 as const };
        const [admissionNo] = await nextAdmissionNos(1, undefined, tx);
        const user = await tx.user.create({
          data: {
            email: app.email.toLowerCase(),
            name: app.applicantName,
            phone: app.phone,
            role: "STUDENT",
            passwordHash: hashPassword(generateTempPassword()),
            mustChangePassword: true,
          },
        });
        const student = await tx.studentProfile.create({
          data: {
            userId: user.id,
            admissionNo,
            dateOfBirth: app.dateOfBirth,
            gender: app.gender,
            fatherName: app.fatherName,
            motherName: app.motherName,
            guardianName: app.guardianName,
            guardianPhone: app.guardianPhone,
            category: app.category,
            aadhaarMasked: app.aadhaarMasked,
            previousSchool: app.previousSchool,
            classroomId,
            studentType: "NEW_ADMISSION",
            enrollmentStatus: "ACTIVE",
          },
        });
        await recordPlacement(tx, session.id, student, "ADMITTED");
        const feePaidTillMonth = body.feePaidTillMonth ? String(body.feePaidTillMonth) : null;
        const feeStartMonth = body.feeStartMonth ? String(body.feeStartMonth) : null;
        if (feePaidTillMonth || feeStartMonth) {
          await applyStudentFeeBaseline(tx, {
            studentId: student.id,
            actorId: session.id,
            feePaidTillMonth,
            feeStartMonth,
          });
        }
        const updatedApp = await tx.admissionApplication.findUniqueOrThrow({ where: { id } });
        return { application: updatedApp, student };
      });
      if ("error" in result) {
        return jsonError(result.error || "Cannot enroll applicant.", result.status);
      }

      await recordAudit(
        session,
        "ADMISSION_ENROLLED",
        "StudentProfile",
        result.student.id,
        `Enrolled ${app.applicantName} as ${result.student.admissionNo}${body.feePaidTillMonth ? ` · paid till: ${String(body.feePaidTillMonth)}` : ""}.`
      );

      return jsonOk(result);
    }

    const updated = await prisma.admissionApplication.update({
      where: { id },
      data: {
        status,
        ...(entranceScore !== undefined && Number.isFinite(entranceScore)
          ? { entranceScore }
          : {}),
        ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes) : null } : {}),
        reviewedAt: new Date(),
      },
    });

    await recordAudit(
      session,
      "ADMISSION_UPDATED",
      "AdmissionApplication",
      id,
      `Marked ${app.applicantName} as ${status}${
        entranceScore !== undefined ? ` (Score: ${entranceScore})` : ""
      }.`,
      {
        operation: "UPDATE",
        before: { status: app.status, entranceScore: app.entranceScore, notes: app.notes },
        after: { status: updated.status, entranceScore: updated.entranceScore, notes: updated.notes },
      }
    );

    return jsonOk({ application: updated });
  } catch (err) {
    if (err instanceof FeeBaselineError) {
      return jsonError(err.message, 400);
    }
    console.error("PATCH /api/admissions/[id] error:", err);
    return jsonError("Failed to update admission application.", 500);
  }
}
