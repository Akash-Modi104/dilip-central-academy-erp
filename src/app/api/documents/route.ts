import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertSameOrigin, jsonError, jsonOk, forModule } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import {
  CUSTOM_DOCUMENT_CODE,
  VALID_DOCUMENT_SCOPES,
  computeChecklistSummary,
  findDocumentTemplate,
  getTemplatesForScope,
  type DocumentScope,
} from "@/lib/documents";
import {
  canAccessDocumentVault,
  canUploadDocument,
  canViewDocument,
  loadDocumentContext,
  validateAndInspectUpload,
} from "@/lib/document-auth";
import { resolveDocumentsRoot } from "@/lib/system-paths";
import { cleanName, sortByClassName } from "@/lib/validation";
import { isISODate } from "@/lib/money";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("documents")(["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"]);
  if (errorResponse) return errorResponse;
  if (!canAccessDocumentVault(session.role)) {
    return jsonError("Document vault access denied for your role.", 403);
  }

  try {
    const sp = new URL(request.url).searchParams;
    const scopeParam = (sp.get("scope") || "ALL").toUpperCase();
    const studentId = sp.get("studentId") || "";
    const teacherId = sp.get("teacherId") || "";
    const principalUserId = sp.get("principalUserId") || "";
    const status = (sp.get("status") || "ALL").toUpperCase();
    const q = (sp.get("q") || "").trim().toLowerCase();

    const ctx = await loadDocumentContext(session);

    const where: Record<string, unknown> = {};
    if (scopeParam !== "ALL" && (VALID_DOCUMENT_SCOPES as readonly string[]).includes(scopeParam)) {
      where.scope = scopeParam;
    }
    if (studentId) where.studentId = studentId;
    if (teacherId) where.teacherId = teacherId;
    if (principalUserId) where.principalUserId = principalUserId;
    if (["UPLOADED", "VERIFIED", "REJECTED"].includes(status)) {
      where.verificationStatus = status;
    }

    const [rawDocs, schoolConfig, studentsRaw, teachersRaw, principalsRaw] = await Promise.all([
      prisma.schoolDocument.findMany({
        where,
        include: {
          student: {
            select: {
              id: true,
              admissionNo: true,
              classroomId: true,
              enrollmentStatus: true,
              classroom: { select: { name: true } },
              user: { select: { name: true } },
            },
          },
          teacher: {
            select: {
              id: true,
              employeeId: true,
              department: true,
              designation: true,
              status: true,
              user: { select: { name: true } },
            },
          },
          principalUser: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 400,
      }),
      prisma.schoolConfig.findUnique({
        where: { id: "default" },
        select: { schoolName: true, academicSession: true, board: true, udiseCode: true, affiliationNo: true },
      }),
      prisma.studentProfile.findMany({
        where:
          session.role === "TEACHER"
            ? { classroomId: { in: ctx.assignedClassIds.length > 0 ? ctx.assignedClassIds : ["__none__"] } }
            : {},
        select: {
          id: true,
          admissionNo: true,
          enrollmentStatus: true,
          classroom: { select: { id: true, name: true } },
          user: { select: { name: true } },
        },
        orderBy: { admissionNo: "asc" },
      }),
      session.role === "TEACHER" && session.teacherProfileId
        ? prisma.teacherProfile.findMany({
            where: { id: session.teacherProfileId },
            select: {
              id: true,
              employeeId: true,
              department: true,
              designation: true,
              user: { select: { name: true } },
            },
          })
        : prisma.teacherProfile.findMany({
            select: {
              id: true,
              employeeId: true,
              department: true,
              designation: true,
              user: { select: { name: true } },
            },
            orderBy: { employeeId: "asc" },
          }),
      session.role === "ADMIN" || session.role === "PRINCIPAL"
        ? prisma.user.findMany({
            where: { role: "PRINCIPAL" },
            select: { id: true, name: true, email: true },
            orderBy: { name: "asc" },
          })
        : Promise.resolve([]),
    ]);

    const visibleDocs = rawDocs
      .filter((d) => canViewDocument(session, d, ctx))
      .filter((d) => {
        if (!q) return true;
        const hay = [
          d.title,
          d.category,
          d.templateCode,
          d.documentNo,
          d.issuedBy,
          d.fileName,
          d.notes,
          d.student?.user.name,
          d.student?.admissionNo,
          d.teacher?.user.name,
          d.teacher?.employeeId,
          d.principalUser?.name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .map((d) => ({
        id: d.id,
        scope: d.scope,
        studentId: d.studentId,
        teacherId: d.teacherId,
        principalUserId: d.principalUserId,
        ownerLabel:
          d.scope === "STUDENT"
            ? `${d.student?.user.name || "Student"} (${d.student?.admissionNo || "—"})`
            : d.scope === "TEACHER"
            ? `${d.teacher?.user.name || "Faculty"} (${d.teacher?.employeeId || "—"})`
            : d.scope === "PRINCIPAL"
            ? d.principalUser?.name || "Principal"
            : schoolConfig?.schoolName || "School Institutional Compliance",
        ownerSubLabel:
          d.scope === "STUDENT"
            ? d.student?.classroom?.name || "Unassigned"
            : d.scope === "TEACHER"
            ? `${d.teacher?.department || ""} · ${d.teacher?.designation || ""}`
            : d.scope === "PRINCIPAL"
            ? "School Leadership"
            : `${schoolConfig?.board || "JAC / CBSE"} · UDISE ${schoolConfig?.udiseCode || "—"}`,
        templateCode: d.templateCode,
        title: d.title,
        category: d.category,
        documentNo: d.documentNo,
        issuedBy: d.issuedBy,
        issueDate: d.issueDate,
        expiryDate: d.expiryDate,
        notes: d.notes,
        fileName: d.fileName,
        mimeType: d.mimeType,
        fileSize: d.fileSize,
        sha256: d.sha256,
        verificationStatus: d.verificationStatus,
        rejectionReason: d.rejectionReason,
        verifiedByName: d.verifiedByName,
        verifiedAt: d.verifiedAt,
        uploadedByName: d.uploadedByName,
        uploadedById: d.uploadedById,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      }));

    // Summary per active scope
    const activeScope: DocumentScope = (VALID_DOCUMENT_SCOPES as readonly string[]).includes(scopeParam)
      ? (scopeParam as DocumentScope)
      : "STUDENT";

    return jsonOk({
      documents: visibleDocs,
      schoolConfig,
      templates: {
        STUDENT: getTemplatesForScope("STUDENT"),
        TEACHER: getTemplatesForScope("TEACHER"),
        PRINCIPAL: getTemplatesForScope("PRINCIPAL"),
        SCHOOL: getTemplatesForScope("SCHOOL"),
      },
      checklistSummary: computeChecklistSummary(
        activeScope,
        visibleDocs.filter((d) => d.scope === activeScope)
      ),
      targets: {
        students: sortByClassName(
          studentsRaw.map((s) => ({
            id: s.id,
            admissionNo: s.admissionNo,
            name: s.user.name,
            classroomId: s.classroom?.id || null,
            classroomName: s.classroom?.name || "Unassigned",
            enrollmentStatus: s.enrollmentStatus,
          }))
        ),
        teachers: teachersRaw.map((t) => ({
          id: t.id,
          employeeId: t.employeeId,
          name: t.user.name,
          department: t.department,
          designation: t.designation,
          isSelf: t.id === session.teacherProfileId,
        })),
        principals: principalsRaw,
      },
    });
  } catch (err) {
    console.error("GET /api/documents error:", err);
    return jsonError("Failed to load document vault.", 500);
  }
}

export async function POST(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const { session, errorResponse } = await forModule("documents")(["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const formData = await request.formData();
    const scopeRaw = String(formData.get("scope") || "").toUpperCase();
    if (!(VALID_DOCUMENT_SCOPES as readonly string[]).includes(scopeRaw)) {
      return jsonError("Invalid document scope. Choose STUDENT, TEACHER, PRINCIPAL, or SCHOOL.", 400);
    }
    const scope = scopeRaw as DocumentScope;

    const templateCode = String(formData.get("templateCode") || CUSTOM_DOCUMENT_CODE).trim().toUpperCase();
    const tpl = findDocumentTemplate(scope, templateCode);
    if (!tpl) {
      return jsonError("Unknown document template code for selected scope.", 400);
    }

    const customTitleRaw = cleanName(formData.get("title"), 120);
    const title = tpl.isCustom ? customTitleRaw : customTitleRaw || tpl.label;
    if (tpl.isCustom && title.length < 3) {
      return jsonError("Please enter a clear Document Title (at least 3 characters) for Custom / Extra documents.", 400);
    }

    const category = cleanName(formData.get("category"), 60) || tpl.category;
    const documentNoRaw = String(formData.get("documentNo") || "").trim().slice(0, 64);
    const issuedByRaw = String(formData.get("issuedBy") || "").trim().slice(0, 100);
    const issueDateRaw = String(formData.get("issueDate") || "").trim();
    const expiryDateRaw = String(formData.get("expiryDate") || "").trim();
    const notesRaw = String(formData.get("notes") || "").trim().slice(0, 300);

    if (issueDateRaw && !isISODate(issueDateRaw)) {
      return jsonError("Issue date must be YYYY-MM-DD.", 400);
    }
    if (expiryDateRaw && !isISODate(expiryDateRaw)) {
      return jsonError("Expiry date must be YYYY-MM-DD.", 400);
    }
    if (issueDateRaw && expiryDateRaw && expiryDateRaw < issueDateRaw) {
      return jsonError("Expiry date cannot be earlier than issue date.", 400);
    }

    const studentId = scope === "STUDENT" ? String(formData.get("studentId") || "").trim() || null : null;
    const teacherId = scope === "TEACHER" ? String(formData.get("teacherId") || "").trim() || null : null;
    const principalUserId = scope === "PRINCIPAL" ? String(formData.get("principalUserId") || "").trim() || null : null;

    let targetLabel = "School Compliance";
    if (scope === "STUDENT") {
      if (!studentId) return jsonError("Please select the student for this document.", 400);
      const stu = await prisma.studentProfile.findUnique({
        where: { id: studentId },
        select: { id: true, admissionNo: true, user: { select: { name: true } } },
      });
      if (!stu) return jsonError("Selected student not found.", 404);
      targetLabel = `${stu.user.name} (${stu.admissionNo})`;
    } else if (scope === "TEACHER") {
      if (!teacherId) return jsonError("Please select the faculty/staff member for this document.", 400);
      const tea = await prisma.teacherProfile.findUnique({
        where: { id: teacherId },
        select: { id: true, employeeId: true, user: { select: { name: true } } },
      });
      if (!tea) return jsonError("Selected teacher profile not found.", 404);
      targetLabel = `${tea.user.name} (${tea.employeeId})`;
    } else if (scope === "PRINCIPAL") {
      if (!principalUserId) return jsonError("Please select the Principal account for this document.", 400);
      const pri = await prisma.user.findUnique({
        where: { id: principalUserId },
        select: { id: true, name: true, role: true },
      });
      if (!pri || pri.role !== "PRINCIPAL") return jsonError("Selected principal account not found.", 404);
      targetLabel = pri.name;
    }

    const ctx = await loadDocumentContext(session);
    const authCheck = await canUploadDocument(
      session,
      { scope, templateCode, studentId, teacherId, principalUserId },
      ctx
    );
    if (!authCheck.allowed) {
      await recordAudit(
        session,
        "DOCUMENT_UPLOAD_BLOCKED",
        "SchoolDocument",
        studentId || teacherId || principalUserId || "school",
        `Blocked upload (${scope} / ${templateCode}) by ${session.email}: ${authCheck.reason}`,
        { operation: "AUTH", riskLevel: "WATCH" }
      );
      return jsonError(authCheck.reason || "Not authorized to upload this document.", 403);
    }

    const fileEntry = formData.get("file");
    if (!fileEntry || typeof fileEntry === "string") {
      return jsonError("Please attach a PDF or image file (JPG, PNG, WebP up to 5 MB).", 400);
    }

    const fileBytes = Buffer.from(await fileEntry.arrayBuffer());
    const inspected = validateAndInspectUpload(fileBytes, fileEntry.type || "", fileEntry.name || "document");
    if (!inspected.ok) {
      return jsonError(inspected.error, 400);
    }

    const docId = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
    const storageKey = `${docId}.${inspected.ext}`;
    const rootDir = resolveDocumentsRoot();
    const targetPath = path.join(rootDir, storageKey);
    fs.writeFileSync(targetPath, fileBytes, { mode: 0o600 });

    const created = await prisma.schoolDocument.create({
      data: {
        scope,
        studentId,
        teacherId,
        principalUserId,
        templateCode,
        title,
        category,
        documentNo: documentNoRaw || null,
        issuedBy: issuedByRaw || null,
        issueDate: issueDateRaw || null,
        expiryDate: expiryDateRaw || null,
        notes: notesRaw || null,
        fileName: inspected.safeFileName,
        mimeType: inspected.mimeType,
        fileSize: fileBytes.length,
        sha256: inspected.sha256,
        storageKey,
        verificationStatus: "UPLOADED",
        uploadedById: session.id,
        uploadedByName: session.name,
      },
    });

    await recordAudit(
      session,
      "DOCUMENT_UPLOADED",
      "SchoolDocument",
      created.id,
      `Uploaded ${scope} document "${title}" (${inspected.safeFileName}, ${Math.round(fileBytes.length / 1024)} KB) for ${targetLabel}.`,
      {
        operation: "CREATE",
        after: {
          scope,
          templateCode,
          title,
          documentNo: documentNoRaw || null,
          fileName: inspected.safeFileName,
          sha256: inspected.sha256,
          targetLabel,
        },
      }
    );

    return jsonOk({ document: created }, 201);
  } catch (err) {
    console.error("POST /api/documents error:", err);
    return jsonError("Failed to upload document.", 500);
  }
}
