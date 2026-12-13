import { decimal, whole } from "@/lib/form-values";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { computeJacDivision, computeLetterGrade } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("exams")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const examId = String(body.examId || "");
    const entries = Array.isArray(body.entries) ? body.entries : [];

    if (!examId || entries.length === 0) {
      return jsonError("Exam ID and grade entries are required.", 400);
    }

    const exam = await prisma.exam.findUnique({ where: { id: examId } });
    if (!exam) {
      return jsonError("Exam not found.", 404);
    }

    // Validate every entry before saving anything
    const roster = await prisma.studentProfile.findMany({ where: { classroomId: exam.classroomId, enrollmentStatus: "ACTIVE" }, select: { id: true } });
    const inClass = new Set(roster.map((r) => r.id));
    const seen = new Set<string>();
    for (const e of entries as Array<{ studentId: string; marksObtained: unknown; isAbsent?: boolean; graceMarks?: unknown }>) {
      if (!e || typeof e.studentId !== "string" || seen.has(e.studentId)) return jsonError("Each student must appear once.", 400);
      seen.add(e.studentId);
      if (e.isAbsent !== undefined && typeof e.isAbsent !== "boolean") return jsonError("Invalid absence flag.", 400);
      if (!inClass.has(String(e.studentId))) return jsonError("One or more students are not in this exam's class.", 400);
      if ("remarks" in e && e.remarks != null && typeof e.remarks !== "string") return jsonError("Remarks must be text.", 400);
      if (e.isAbsent) continue;
      if (typeof e.marksObtained !== "number" && (typeof e.marksObtained !== "string" || !e.marksObtained.trim()))
        return jsonError("Enter marks or mark the student absent.", 400);
      const mk = decimal(e.marksObtained);
      const gr = whole(e.graceMarks, 0);
      if (!Number.isFinite(mk) || mk < 0) return jsonError("Marks cannot be negative or empty.", 400);
      if (!Number.isInteger(mk * 2)) return jsonError("Use whole or half marks.", 400);
      if (mk > exam.maxMarks) return jsonError(`Marks cannot be more than the maximum (${exam.maxMarks}).`, 400);
      if (!Number.isFinite(gr) || gr < 0 || gr > 10) return jsonError("Grace marks must be between 0 and 10.", 400);
      if (mk + gr > exam.maxMarks) return jsonError("Total marks including grace cannot exceed maximum marks.", 400);
    }
    if (session.role === "TEACHER") {
      if (body.publish || exam.status === "PUBLISHED") return jsonError("Only Principal or Admin can publish or correct published results.", 403);
      const teaches = await prisma.classSubject.findFirst({ where: { classroomId: exam.classroomId, subjectId: exam.subjectId, teacherId: session.teacherProfileId ?? "" } });
      const homeroom = await prisma.classroom.findFirst({ where: { id: exam.classroomId, classTeacherId: session.teacherProfileId ?? "" } });
      if (!teaches && !homeroom) return jsonError("You can only enter marks for classes and subjects you teach.", 403);
    }

    const saved = await prisma.$transaction(async tx => {
      const current = await tx.exam.findUnique({ where: { id: examId } });
      if (!current || current.status !== exam.status) return false;
      await Promise.all(entries.map(
        (entry: {
          studentId: string;
          marksObtained: number;
          isAbsent?: boolean;
          graceMarks?: number;
          remarks?: string;
        }) => {
          const isAbsent = Boolean(entry.isAbsent);
          const grace = isAbsent ? 0 : Math.max(0, Number(entry.graceMarks) || 0);
          const rawMarks = isAbsent
            ? 0
            : Math.max(0, Math.min(exam.maxMarks, Number(entry.marksObtained) || 0));
          const finalMarks = Math.min(exam.maxMarks, rawMarks + grace);
          const letterGrade = computeLetterGrade(finalMarks, exam.maxMarks, isAbsent);
          const division = computeJacDivision(finalMarks, exam.maxMarks, isAbsent);

          return tx.grade.upsert({
            where: {
              examId_studentId: {
                examId,
                studentId: entry.studentId,
              },
            },
            update: {
              marksObtained: rawMarks,
              isAbsent,
              graceMarks: grace,
              letterGrade,
              division,
              remarks: entry.remarks || null,
              gradedById: session.id,
            },
            create: {
              examId,
              studentId: entry.studentId,
              marksObtained: rawMarks,
              isAbsent,
              graceMarks: grace,
              letterGrade,
              division,
              remarks: entry.remarks || null,
              gradedById: session.id,
            },
          });
        }
      ));
      if (body.publish === true) await tx.exam.update({ where: { id: examId }, data: { status: "PUBLISHED" } });
      return true;
    });
    if (!saved) return jsonError("Exam status changed. Reload the gradebook.", 409);

    await recordAudit(
      session,
      "GRADES_RECORDED",
      "Exam",
      examId,
      `Recorded ${entries.length} marks for "${exam.title}"${body.publish ? " and published" : ""}.`
    );

    return jsonOk({ ok: true, count: entries.length });
  } catch (err) {
    console.error("POST /api/grades error:", err);
    return jsonError("Failed to record grades.", 500);
  }
}
