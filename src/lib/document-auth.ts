import crypto from "node:crypto";
import type { SessionUser } from "@/lib/auth";
import { teacherClassroomFilter } from "@/lib/classroom-access";
import { CUSTOM_DOCUMENT_CODE, MAX_DOCUMENT_BYTES, type DocumentScope } from "@/lib/documents";
import { prisma } from "@/lib/prisma";

/** Strict magic-byte validation so disguised HTML/scripts cannot be uploaded as PDF or images. */
export function validateAndInspectUpload(
  bytes: Buffer,
  claimedMime: string,
  originalName: string
): { ok: true; mimeType: string; ext: string; sha256: string; safeFileName: string } | { ok: false; error: string } {
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: "Uploaded file is empty." };
  }
  if (bytes.length > MAX_DOCUMENT_BYTES) {
    return { ok: false, error: "File exceeds maximum allowed size of 5 MB." };
  }

  let detectedMime = "";
  let ext = "";

  // %PDF-
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("ascii") === "%PDF-") {
    detectedMime = "application/pdf";
    ext = "pdf";
  } else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedMime = "image/jpeg";
    ext = "jpg";
  } else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detectedMime = "image/png";
    ext = "png";
  } else if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    detectedMime = "image/webp";
    ext = "webp";
  }

  if (!detectedMime) {
    return {
      ok: false,
      error: "Only valid PDF, JPG/JPEG, PNG, or WebP documents are allowed (magic-byte check failed).",
    };
  }

  const normalizedClaim = String(claimedMime || "").toLowerCase().trim();
  if (
    normalizedClaim &&
    normalizedClaim !== "application/octet-stream" &&
    !(
      normalizedClaim === detectedMime ||
      (detectedMime === "image/jpeg" && normalizedClaim === "image/jpg")
    )
  ) {
    return {
      ok: false,
      error: `File signature (${detectedMime}) does not match declared file type (${normalizedClaim}).`,
    };
  }

  const baseName = String(originalName || `document.${ext}`)
    .replace(/[/\\?%*:|"<>]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/\.+$/, "")
    .slice(0, 80);
  const safeFileName = baseName.toLowerCase().endsWith(`.${ext}`) ? baseName : `${baseName || "document"}.${ext}`;
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");

  return { ok: true, mimeType: detectedMime, ext, sha256, safeFileName };
}

const ACCOUNTANT_TEACHER_CODES = new Set([
  "STAFF_AADHAAR",
  "STAFF_PAN",
  "STAFF_BANK_CANCELLED_CHEQUE",
  "EPF_UAN_ESIC",
  "APPOINTMENT_LETTER",
  CUSTOM_DOCUMENT_CODE,
]);

const ACCOUNTANT_STUDENT_CODES = new Set([
  "AADHAAR_STUDENT",
  "PARENT_ID_PROOF",
  "JH_INCOME_CERT",
  "JH_CASTE_CERT",
  "EKALYAN_PASSBOOK",
  "BPL_RATION_CARD",
  "EWS_RTE_CERT",
  "CBSE_LOC_REG_SLIP",
  CUSTOM_DOCUMENT_CODE,
]);

const TEACHER_ALLOWED_STUDENT_CODES = new Set([
  "BIRTH_CERT",
  "AADHAAR_STUDENT",
  "APAAR_ABC",
  "UDISE_PEN_SLIP",
  "TRANSFER_CERT",
  "CBSE_COUNTERSIGNED_TC",
  "PREV_MARKSHEET",
  "MIGRATION_CERT",
  "CBSE_LOC_REG_SLIP",
  "PARENT_ID_PROOF",
  "DIVYANG_CERT",
  "MEDICAL_IMMUNIZATION",
  CUSTOM_DOCUMENT_CODE,
]);

export interface DocumentContext {
  assignedClassIds: string[];
}

export async function loadDocumentContext(session: SessionUser): Promise<DocumentContext> {
  if (session.role === "TEACHER" && session.teacherProfileId) {
    const [rooms, slots] = await Promise.all([
      prisma.classroom.findMany({ where: teacherClassroomFilter(session.teacherProfileId), select: { id: true } }),
      prisma.timetableSlot.findMany({ where: { teacherId: session.teacherProfileId }, select: { classroomId: true } }),
    ]);
    return {
      assignedClassIds: Array.from(new Set([...rooms.map((r) => r.id), ...slots.map((s) => s.classroomId)])),
    };
  }
  return { assignedClassIds: [] };
}

export function canAccessDocumentVault(role: SessionUser["role"]): boolean {
  return ["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"].includes(role);
}

export function canVerifyDocument(role: SessionUser["role"]): boolean {
  return role === "ADMIN" || role === "PRINCIPAL";
}

export function canViewDocument(
  session: SessionUser,
  doc: {
    scope: string;
    templateCode: string;
    studentId?: string | null;
    teacherId?: string | null;
    principalUserId?: string | null;
    student?: { classroomId?: string | null } | null;
  },
  ctx: DocumentContext
): boolean {
  const { role } = session;
  if (role === "ADMIN" || role === "PRINCIPAL") return true;

  if (role === "ACCOUNTANT") {
    if (doc.scope === "SCHOOL") return true;
    if (doc.scope === "TEACHER") return ACCOUNTANT_TEACHER_CODES.has(doc.templateCode);
    if (doc.scope === "STUDENT") return ACCOUNTANT_STUDENT_CODES.has(doc.templateCode);
    return false;
  }

  if (role === "TEACHER") {
    if (doc.scope === "SCHOOL") return true;
    if (doc.scope === "TEACHER") {
      return Boolean(session.teacherProfileId && doc.teacherId === session.teacherProfileId);
    }
    if (doc.scope === "STUDENT") {
      const stuRoomId = doc.student?.classroomId || null;
      return Boolean(
        stuRoomId &&
          ctx.assignedClassIds.includes(stuRoomId) &&
          TEACHER_ALLOWED_STUDENT_CODES.has(doc.templateCode)
      );
    }
    return false;
  }

  return false;
}

export async function canUploadDocument(
  session: SessionUser,
  params: {
    scope: DocumentScope;
    templateCode: string;
    studentId?: string | null;
    teacherId?: string | null;
    principalUserId?: string | null;
  },
  ctx: DocumentContext
): Promise<{ allowed: boolean; reason?: string }> {
  const { role } = session;
  if (!canAccessDocumentVault(role)) {
    return { allowed: false, reason: "Your role does not have access to the Document Vault." };
  }

  if (role === "ADMIN" || role === "PRINCIPAL") {
    return { allowed: true };
  }

  if (role === "ACCOUNTANT") {
    if (params.scope === "PRINCIPAL") {
      return { allowed: false, reason: "Only Owner / Admin or Principal can manage Principal governance documents." };
    }
    if (params.scope === "TEACHER" && !ACCOUNTANT_TEACHER_CODES.has(params.templateCode)) {
      return {
        allowed: false,
        reason: "Accountant can upload staff PAN, Aadhaar, Bank Passbook, EPF/ESIC, Appointment Letter, or Custom payroll KYC documents.",
      };
    }
    if (params.scope === "STUDENT" && !ACCOUNTANT_STUDENT_CODES.has(params.templateCode)) {
      return {
        allowed: false,
        reason: "Accountant can upload scholarship, income, caste, RTE/EWS, passbook, or KYC documents.",
      };
    }
    return { allowed: true };
  }

  if (role === "TEACHER") {
    if (params.scope === "SCHOOL" || params.scope === "PRINCIPAL") {
      return { allowed: false, reason: "Only school leadership or admin office can upload school/principal documents." };
    }
    if (params.scope === "TEACHER") {
      if (!session.teacherProfileId || params.teacherId !== session.teacherProfileId) {
        return { allowed: false, reason: "Teachers can only upload documents to their own faculty profile." };
      }
      return { allowed: true };
    }
    if (params.scope === "STUDENT") {
      if (!TEACHER_ALLOWED_STUDENT_CODES.has(params.templateCode)) {
        return {
          allowed: false,
          reason: "Family income, BPL ration card, and scholarship bank documents are managed by Admin / Accountant.",
        };
      }
      if (!params.studentId) {
        return { allowed: false, reason: "Select an assigned student." };
      }
      const stu = await prisma.studentProfile.findUnique({
        where: { id: params.studentId },
        select: { classroomId: true },
      });
      if (!stu?.classroomId || !ctx.assignedClassIds.includes(stu.classroomId)) {
        return {
          allowed: false,
          reason: "You can only upload documents for students in classes you are assigned to teach.",
        };
      }
      return { allowed: true };
    }
  }

  return { allowed: false, reason: "Access denied." };
}

export function canDeleteDocument(
  session: SessionUser,
  doc: { verificationStatus: string; uploadedById: string; scope: string; teacherId?: string | null }
): { allowed: boolean; reason?: string } {
  if (session.role === "ADMIN") return { allowed: true };
  if (session.role === "PRINCIPAL") {
    if (doc.verificationStatus === "VERIFIED") {
      return { allowed: false, reason: "Verified documents are locked; only Owner / Admin can delete verified records." };
    }
    return { allowed: true };
  }
  if (
    (session.role === "ACCOUNTANT" || session.role === "TEACHER") &&
    doc.uploadedById === session.id &&
    doc.verificationStatus === "UPLOADED"
  ) {
    return { allowed: true };
  }
  return { allowed: false, reason: "Only Owner / Admin, Principal (unverified), or original uploader before verification can delete." };
}
