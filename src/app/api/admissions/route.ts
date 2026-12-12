import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { isValidEmail, normalizeIndianMobile, normalizeMaskedAadhaar, validateStudentDob, sortByClassName } from "@/lib/validation";
import { nextApplicationNo } from "@/lib/admission-no";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";

export async function GET() {
  const { session, errorResponse } = await forModule("admissions")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const [applications, classrooms] = await Promise.all([
      prisma.admissionApplication.findMany({
        orderBy: { createdAt: "desc" },
      }),
      prisma.classroom.findMany({ orderBy: { name: "asc" } }).then(sortByClassName),
    ]);
    return jsonOk({ applications, classrooms });
  } catch (err) {
    console.error("GET /api/admissions error:", err);
    return jsonError("Failed to fetch admission applications.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("admissions")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const applicantName = String(body.applicantName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const dateOfBirth = String(body.dateOfBirth || "").trim();
    const gender = String(body.gender || "Other").trim();
    const applyingGrade = String(body.applyingGrade || "Class IX").trim();
    const guardianName = String(body.guardianName || body.fatherName || "").trim();
    const guardianPhone = String(body.guardianPhone || "").trim();

    if (!applicantName || !email || !guardianName) {
      return jsonError(
        "Applicant name, email, and guardian name are required.",
        400
      );
    }
    if (!isValidEmail(email)) return jsonError("Enter a valid email address.", 400);
    const normPhone = normalizeIndianMobile(guardianPhone || phone);
    if (!normPhone) return jsonError("Enter a valid 10-digit Indian mobile number for the guardian.", 400);
    if (dateOfBirth) {
      const dobErr = validateStudentDob(dateOfBirth);
      if (dobErr) return jsonError(dobErr, 400);
    } else {
      return jsonError("Date of birth is required.", 400);
    }
    const aadhaar = normalizeMaskedAadhaar(String(body.aadhaarMasked || ""));
    if (aadhaar === "INVALID") return jsonError("Aadhaar: enter only the last 4 digits.", 400);
    const applicationNo = await nextApplicationNo();

    const application = await prisma.admissionApplication.create({
      data: {
        applicantName,
        email,
        applicationNo,
        phone: normPhone,
        dateOfBirth,
        gender,
        applyingGrade,
        fatherName: body.fatherName ? String(body.fatherName).trim() : guardianName,
        motherName: body.motherName ? String(body.motherName).trim() : null,
        guardianName,
        guardianPhone: normPhone,
        category: String(body.category || "GENERAL").trim(),
        aadhaarMasked: aadhaar,
        previousSchool: body.previousSchool ? String(body.previousSchool) : null,
        notes: body.notes ? String(body.notes) : null,
        status: "PENDING",
      },
    });
    await recordAudit(
      session,
      "ADMISSION_CREATED",
      "AdmissionApplication",
      application.id,
      `Logged admission inquiry ${applicationNo} for ${applicantName} (${applyingGrade}).`,
      { operation: "CREATE", after: { applicationNo, applicantName, applyingGrade, category: application.category } }
    );

    return jsonOk({ application }, 201);
  } catch (err) {
    console.error("POST /api/admissions error:", err);
    return jsonError("Failed to create application.", 500);
  }
}
