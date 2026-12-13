import { recordPlacement } from "@/lib/student-history";
import { decimal } from "@/lib/form-values";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { busCapacityError, classCapacityError } from "@/lib/capacity";
import {
  BLOOD_GROUP_OPTIONS,
  CATEGORY_OPTIONS,
  isNonStringValue,
  normalizeIndianMobile,
  optStr,
  validateStudentDob,
} from "@/lib/validation";
import { recordAudit } from "@/lib/audit";
import { assertSameOrigin, jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await forModule("students")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    const SCALAR_STR_FIELDS = [
      "name", "phone", "rollNumber", "dateOfBirth", "gender", "bloodGroup",
      "photoDataUrl", "nationality", "motherTongue", "birthPlace", "previousSchool",
      "houseName", "documentsChecked", "address", "fatherName", "fatherPhone",
      "fatherOccupation", "motherName", "motherPhone", "guardianName", "guardianPhone",
      "emergencyContact", "medicalNotes", "udisePen", "apaarId", "aadhaarMasked",
      "category", "ekalyanId", "classroomId", "transportRouteId", "enrollmentStatus",
    ] as const;
    for (const field of SCALAR_STR_FIELDS) {
      if (isNonStringValue(body[field])) {
        return jsonError(`Invalid field type for ${field}.`, 400);
      }
    }

    const existing = await prisma.studentProfile.findUnique({
      where: { id },
      include: { user: { select: { id: true, name: true, email: true, phone: true } } },
    });
    if (!existing) {
      return jsonError("Student not found.", 404);
    }

    const nextStatus = body.enrollmentStatus ? String(body.enrollmentStatus) : existing.enrollmentStatus;
    const nextClassId = body.classroomId !== undefined ? (body.classroomId ? String(body.classroomId) : null) : existing.classroomId;
    const nextRouteId = body.transportRouteId !== undefined ? (body.transportRouteId ? String(body.transportRouteId) : null) : existing.transportRouteId;
    const becomingActive = existing.enrollmentStatus !== "ACTIVE" && nextStatus === "ACTIVE";

    if (nextStatus === "ACTIVE" && nextClassId && (nextClassId !== existing.classroomId || becomingActive)) {
      const capErr = await classCapacityError(nextClassId, id);
      if (capErr) return jsonError(capErr, 409);
    }
    if (nextStatus === "ACTIVE" && nextRouteId && (nextRouteId !== existing.transportRouteId || becomingActive)) {
      const capErr = await busCapacityError(nextRouteId, id);
      if (capErr) return jsonError(capErr, 409);
    }

    const VALID_STATUSES = ["ACTIVE", "PENDING", "GRADUATED", "WITHDRAWN", "TC_ISSUED"];
    const VALID_STUDENT_TYPES = ["NEW_ADMISSION", "EXISTING", "STAFF_WARD", "HOSTELLER", "DAY_SCHOLAR"];
    if (body.enrollmentStatus && !VALID_STATUSES.includes(String(body.enrollmentStatus))) {
      return jsonError("Invalid enrollment status.", 400);
    }
    if (body.studentType !== undefined && !VALID_STUDENT_TYPES.includes(String(body.studentType).toUpperCase())) {
      return jsonError("Invalid student fee category type.", 400);
    }
    if (session.role === "PRINCIPAL" && body.siblingDiscount !== undefined) {
      return jsonError("Fee concession percentages can only be changed by Owner / Admin.", 403);
    }
    if (body.category && !CATEGORY_OPTIONS.includes(String(body.category))) {
      return jsonError("Invalid social category.", 400);
    }
    if (body.bloodGroup && !BLOOD_GROUP_OPTIONS.includes(String(body.bloodGroup))) {
      return jsonError("Invalid blood group.", 400);
    }
    if (body.dateOfBirth !== undefined && String(body.dateOfBirth || "").trim() !== "") {
      const dobErr = validateStudentDob(String(body.dateOfBirth));
      if (dobErr) return jsonError(dobErr, 400);
    }
    const normOptPhone = (val: unknown, label: string): string | null | undefined => {
      if (val === undefined) return undefined;
      const raw = String(val || "").trim();
      if (!raw) return null;
      const mob = normalizeIndianMobile(raw);
      if (!mob) throw new Error(`${label} must be a valid 10-digit Indian mobile number.`);
      return mob;
    };
    let normalizedFatherPhone: string | null | undefined;
    let normalizedMotherPhone: string | null | undefined;
    let normalizedEmergencyPhone: string | null | undefined;
    try {
      normalizedFatherPhone = normOptPhone(body.fatherPhone, "Father phone");
      normalizedMotherPhone = normOptPhone(body.motherPhone, "Mother phone");
      normalizedEmergencyPhone = normOptPhone(body.emergencyContact, "Emergency contact");
    } catch (e) {
      return jsonError((e as Error).message, 400);
    }
    let normalizedSiblingDisc: number | undefined = undefined;
    if (body.siblingDiscount !== undefined) {
      const sib = decimal(body.siblingDiscount);
      if (!Number.isFinite(sib) || sib < 0 || sib > 100) {
        return jsonError("Sibling discount must be between 0 and 100%.", 400);
      }
      normalizedSiblingDisc = sib;
    }
    let normalizedGuardianPhone: string | null | undefined = undefined;
    if (body.guardianPhone !== undefined) {
      const raw = String(body.guardianPhone || "").trim();
      if (!raw) {
        normalizedGuardianPhone = null;
      } else {
        const mob = normalizeIndianMobile(raw);
        if (!mob) return jsonError("Guardian phone must be a valid 10-digit Indian mobile number.", 400);
        normalizedGuardianPhone = mob;
      }
    }

    let normalizedPhoto: string | undefined = undefined;
    if (body.photoDataUrl !== undefined) {
      const pRaw = String(body.photoDataUrl || "").trim();
      if (
        pRaw &&
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{10,220000}$/.test(pRaw)
      ) {
        return jsonError("Student photo must be a PNG/JPEG image under 160 KB.", 400);
      }
      normalizedPhoto = pRaw;
    }

    const userData = {
      ...(body.name ? { name: optStr(body.name, 120) || existing.user.name } : {}),
      ...(body.phone !== undefined ? { phone: optStr(body.phone, 30) } : {}),
    };

    const profileData = {
      ...(body.classroomId !== undefined
        ? { classroomId: optStr(body.classroomId, 64) }
        : {}),
      ...(body.transportRouteId !== undefined
        ? { transportRouteId: optStr(body.transportRouteId, 64) }
        : {}),
      ...(body.enrollmentStatus
        ? { enrollmentStatus: optStr(body.enrollmentStatus, 30) || existing.enrollmentStatus }
        : {}),
      ...(body.rollNumber !== undefined ? { rollNumber: optStr(body.rollNumber, 30) } : {}),
      ...(body.dateOfBirth !== undefined ? { dateOfBirth: optStr(body.dateOfBirth, 20) } : {}),
      ...(body.gender !== undefined ? { gender: optStr(body.gender, 20) } : {}),
      ...(body.bloodGroup !== undefined ? { bloodGroup: optStr(body.bloodGroup, 10) } : {}),
      ...(normalizedPhoto !== undefined ? { photoDataUrl: normalizedPhoto } : {}),
      ...(body.nationality !== undefined ? { nationality: optStr(body.nationality, 60) || "Indian" } : {}),
      ...(body.motherTongue !== undefined ? { motherTongue: optStr(body.motherTongue, 60) } : {}),
      ...(body.birthPlace !== undefined ? { birthPlace: optStr(body.birthPlace, 120) } : {}),
      ...(body.previousSchool !== undefined ? { previousSchool: optStr(body.previousSchool, 160) } : {}),
      ...(body.houseName !== undefined ? { houseName: optStr(body.houseName, 60) } : {}),
      ...(body.documentsChecked !== undefined ? { documentsChecked: optStr(body.documentsChecked, 240) } : {}),
      ...(body.udisePen !== undefined ? { udisePen: optStr(body.udisePen, 40) } : {}),
      ...(body.apaarId !== undefined ? { apaarId: optStr(body.apaarId, 40) } : {}),
      ...(body.aadhaarMasked !== undefined ? { aadhaarMasked: optStr(body.aadhaarMasked, 20) } : {}),
      ...(body.category !== undefined ? { category: optStr(body.category, 20) || existing.category } : {}),
      ...(body.ekalyanId !== undefined ? { ekalyanId: optStr(body.ekalyanId, 60) } : {}),
      ...(body.rteQuota !== undefined ? { rteQuota: Boolean(body.rteQuota) } : {}),
      ...(body.bplStatus !== undefined ? { bplStatus: Boolean(body.bplStatus) } : {}),
      ...(normalizedSiblingDisc !== undefined ? { siblingDiscount: normalizedSiblingDisc } : {}),
      ...(body.familyGroupId !== undefined ? { familyGroupId: optStr(body.familyGroupId, 40) } : {}),
      ...(body.studentType !== undefined
        ? { studentType: String(body.studentType).toUpperCase() }
        : {}),
      ...(body.fatherName !== undefined ? { fatherName: optStr(body.fatherName, 100) } : {}),
      ...(normalizedFatherPhone !== undefined ? { fatherPhone: normalizedFatherPhone } : {}),
      ...(body.fatherOccupation !== undefined ? { fatherOccupation: optStr(body.fatherOccupation, 100) } : {}),
      ...(body.motherName !== undefined ? { motherName: optStr(body.motherName, 100) } : {}),
      ...(normalizedMotherPhone !== undefined ? { motherPhone: normalizedMotherPhone } : {}),
      ...(body.guardianName !== undefined ? { guardianName: optStr(body.guardianName, 100) } : {}),
      ...(normalizedGuardianPhone !== undefined ? { guardianPhone: normalizedGuardianPhone } : {}),
      ...(normalizedEmergencyPhone !== undefined ? { emergencyContact: normalizedEmergencyPhone } : {}),
      ...(body.medicalNotes !== undefined ? { medicalNotes: optStr(body.medicalNotes, 250) } : {}),
      ...(body.address !== undefined ? { address: optStr(body.address, 250) } : {}),
    };

    if (Object.keys(userData).length === 0 && Object.keys(profileData).length === 0) {
      return jsonError("No valid student update fields provided.", 400);
    }

    const includeStudent = {
      user: { select: { id: true, name: true, email: true, phone: true } },
      classroom: true,
      transportRoute: true,
    } as const;

    const updated = await prisma.$transaction(async tx => {
      const current = await tx.studentProfile.findUniqueOrThrow({where:{id}});
      if (current.classroomId !== existing.classroomId || current.enrollmentStatus !== existing.enrollmentStatus) return null;
      if (Object.keys(userData).length) await tx.user.update({where:{id:existing.userId},data:userData});
      const result = await tx.studentProfile.update({where:{id},data:profileData,include:includeStudent});
      if (current.classroomId !== result.classroomId)
        await recordPlacement(tx,session.id,result,"REASSIGNED",current.classroomId);
      if (current.enrollmentStatus !== result.enrollmentStatus)
        await recordPlacement(tx,session.id,result,"STATUS_"+result.enrollmentStatus);
      return result;
    }, {timeout:15000});
    if (!updated) return jsonError("Student record changed. Reload before editing.",409);

    await recordAudit(
      session,
      "STUDENT_UPDATED",
      "StudentProfile",
      id,
      `Updated student profile ${existing.admissionNo} (${updated.user.name})`,
      {
        operation: "UPDATE",
        before: {
          name: existing.user.name,
          phone: existing.user.phone,
          classroomId: existing.classroomId,
          transportRouteId: existing.transportRouteId,
          enrollmentStatus: existing.enrollmentStatus,
          rollNumber: existing.rollNumber,
          studentType: existing.studentType,
          familyGroupId: existing.familyGroupId,
          siblingDiscount: existing.siblingDiscount,
          rteQuota: existing.rteQuota,
          fatherName: existing.fatherName,
          guardianPhone: existing.guardianPhone,
          category: existing.category,
          address: existing.address,
        },
        after: {
          name: updated.user.name,
          phone: updated.user.phone,
          classroomId: updated.classroomId,
          transportRouteId: updated.transportRouteId,
          enrollmentStatus: updated.enrollmentStatus,
          rollNumber: updated.rollNumber,
          studentType: updated.studentType,
          familyGroupId: updated.familyGroupId,
          siblingDiscount: updated.siblingDiscount,
          rteQuota: updated.rteQuota,
          fatherName: updated.fatherName,
          guardianPhone: updated.guardianPhone,
          category: updated.category,
          address: updated.address,
        },
      }
    );

    return jsonOk({ student: updated });
  } catch (err) {
    console.error("PATCH /api/students/[id] error:", err);
    return jsonError("Failed to update student.", 500);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await forModule("students")(["ADMIN", "PRINCIPAL"]);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const student = await prisma.studentProfile.findUnique({
      where: { id },
      include: { user: { select: { name: true } } },
    });
    if (!student) {
      return jsonError("Student not found.", 404);
    }
    if (await prisma.classMovement.count({where:{studentId:id}}))
      return jsonError("This student has a school history. Use Withdrawn to keep the record.",409);
    await prisma.user.delete({ where: { id: student.userId } });
    await recordAudit(
      session,
      "STUDENT_DELETED",
      "StudentProfile",
      id,
      `Removed student ${student.user.name} (${student.admissionNo})`,
      {
        operation: "DELETE",
        before: {
          admissionNo: student.admissionNo,
          name: student.user.name,
          fatherName: student.fatherName,
          classroomId: student.classroomId,
          category: student.category,
          enrollmentStatus: student.enrollmentStatus,
        },
      }
    );
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("DELETE /api/students/[id] error:", err);
    return jsonError("Failed to remove student.", 500);
  }
}
