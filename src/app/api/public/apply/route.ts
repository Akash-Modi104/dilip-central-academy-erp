import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, parseJsonBody } from "@/lib/api-utils";
import { nextApplicationNo } from "@/lib/admission-no";
import { isDemoMode } from "@/lib/security";
import {
  CATEGORY_OPTIONS,
  GENDER_OPTIONS,
  GRADE_OPTIONS,
  cleanName,
  isPlausibleName,
  isValidEmail,
  normalizeIndianMobile,
  normalizeMaskedAadhaar,
  rateLimit,
  validateStudentDob,
} from "@/lib/validation";

export async function GET() {
  const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
  return jsonOk({
    demoMode: isDemoMode(),
    school: cfg
      ? { schoolName: cfg.schoolName, address: cfg.address, academicSession: cfg.academicSession }
      : null,
  });
}

export async function POST(request: NextRequest) {
  try {
    const ip =
      // X-Real-IP is set by our Nginx and can't be spoofed by the client (X-Forwarded-For can)
      request.headers.get("x-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ||
      "unknown";
    if (!rateLimit(`apply:${ip}`, 5, 60 * 60 * 1000)) {
      return jsonError("Too many applications from this network. Please try again after an hour or contact the school office.", 429);
    }

    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    // Honeypot: real users never fill the hidden "website" field
    if (body.website) {
      return jsonOk({ applicationNo: "RECEIVED" }, 201);
    }

    const applicantName = cleanName(body.applicantName);
    const email = String(body.email || "").trim().toLowerCase();
    const dateOfBirth = String(body.dateOfBirth || "").trim();
    const gender = String(body.gender || "").trim();
    const applyingGrade = String(body.applyingGrade || "").trim();
    const fatherName = cleanName(body.fatherName) || null;
    const motherName = cleanName(body.motherName) || null;
    const guardianName = cleanName(body.guardianName || fatherName || "");
    const category = String(body.category || "GENERAL").toUpperCase();
    const previousSchool = body.previousSchool ? cleanName(body.previousSchool, 150) : null;
    const notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;

    const errors: string[] = [];
    if (!isPlausibleName(applicantName)) errors.push("Enter the student's full name (letters only).");
    if (!guardianName || !isPlausibleName(guardianName)) errors.push("Enter the father's / guardian's name (letters only).");
    if (motherName && !isPlausibleName(motherName)) errors.push("Mother's name can contain letters only.");
    const phone = normalizeIndianMobile(String(body.guardianPhone || body.phone || ""));
    if (!phone) errors.push("Enter a valid 10-digit Indian mobile number.");
    if (!isValidEmail(email)) errors.push("Enter a valid email address.");
    const dobError = validateStudentDob(dateOfBirth);
    if (dobError) errors.push(dobError);
    if (!GENDER_OPTIONS.includes(gender)) errors.push("Select a gender.");
    if (!GRADE_OPTIONS.includes(applyingGrade)) errors.push("Select a valid class.");
    if (!CATEGORY_OPTIONS.includes(category)) errors.push("Select a valid category.");
    const aadhaar = normalizeMaskedAadhaar(String(body.aadhaarMasked || ""));
    if (aadhaar === "INVALID") errors.push("Aadhaar: enter only the last 4 digits (do not enter the full number).");

    if (errors.length) return jsonError(errors.join(" "), 400);

    // Duplicate guard: same child + DOB + phone already pending
    const dup = await prisma.admissionApplication.findFirst({
      where: {
        applicantName,
        dateOfBirth,
        guardianPhone: phone!,
        status: { in: ["PENDING", "TEST_SCHEDULED", "APPROVED"] },
      },
    });
    if (dup) {
      return jsonError(
        `An application for ${applicantName} is already under review${dup.applicationNo ? ` (Ref ${dup.applicationNo})` : ""}. The school office will contact you.`,
        409
      );
    }

    const applicationNo = await nextApplicationNo();

    const application = await prisma.admissionApplication.create({
      data: {
        applicationNo,
        applicantName,
        email,
        phone: phone!,
        dateOfBirth,
        gender,
        applyingGrade,
        fatherName,
        motherName,
        guardianName,
        guardianPhone: phone!,
        category,
        aadhaarMasked: aadhaar,
        previousSchool,
        notes,
        status: "PENDING",
      },
    });

    await recordAudit(
      null,
      "PUBLIC_ADMISSION_SUBMITTED",
      "AdmissionApplication",
      application.id,
      `Public application ${applicationNo} submitted for ${applicantName} (${applyingGrade})`
    );

    // Only return the reference number — never echo stored data back to an unauthenticated caller
    return jsonOk({ applicationNo }, 201);
  } catch (err) {
    console.error("POST /api/public/apply error:", err);
    return jsonError("Failed to submit online admission form.", 500);
  }
}
