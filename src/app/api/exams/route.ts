import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { sortByClassName } from "@/lib/validation";
import { isISODate } from "@/lib/money";
import { jsonError, jsonOk, requireSession, parseJsonBody, assertSameOrigin } from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  try {
    const [schoolConfig, classrooms, subjects] = await Promise.all([
      prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      prisma.classroom.findMany({ orderBy: { name: "asc" } }).then(sortByClassName),
      prisma.subject.findMany({ orderBy: { name: "asc" } }),
    ]);

    if (session.role === "STUDENT") {
      const [student, exams, grades] = await Promise.all([
        prisma.studentProfile.findUnique({
          where: { id: session.studentProfileId ?? "__none__" },
          include: {
            user: { select: { name: true } },
            classroom: true,
          },
        }),
        prisma.exam.findMany({
          where: { classroomId: session.classroomId ?? "__none__" },
          include: { classroom: true, subject: true },
          orderBy: { examDate: "desc" },
        }),
        prisma.grade.findMany({
          where: {
            studentId: session.studentProfileId ?? "__none__",
            exam: { status: "PUBLISHED" },
          },
          include: {
            exam: { include: { subject: true, classroom: true } },
            student: {
              include: {
                user: { select: { name: true } },
                classroom: true,
              },
            },
          },
          orderBy: { updatedAt: "desc" },
        }),
      ]);
      return jsonOk({
        schoolConfig,
        exams,
        grades,
        classrooms,
        subjects,
        students: student ? [student] : [],
      });
    }

    if (session.role === "PARENT") {
      const children = await prisma.studentProfile.findMany({
        where: { id: { in: session.childIds } },
        include: {
          user: { select: { name: true } },
          classroom: true,
        },
      });
      const classIds = children
        .map((c) => c.classroomId)
        .filter((id): id is string => Boolean(id));

      const [exams, grades] = await Promise.all([
        prisma.exam.findMany({
          where: { classroomId: { in: classIds } },
          include: { classroom: true, subject: true },
          orderBy: { examDate: "desc" },
        }),
        prisma.grade.findMany({
          where: {
            studentId: { in: session.childIds },
            exam: { status: "PUBLISHED" },
          },
          include: {
            exam: { include: { subject: true, classroom: true } },
            student: {
              include: {
                user: { select: { name: true } },
                classroom: true,
              },
            },
          },
          orderBy: { updatedAt: "desc" },
        }),
      ]);
      return jsonOk({
        schoolConfig,
        exams,
        grades,
        classrooms,
        subjects,
        students: children,
      });
    }

    // ADMIN or TEACHER — loaded in small pieces, never every student/grade at once
    const sp = request.nextUrl.searchParams;
    let classScope: string[] | null = null;
    if (session.role === "TEACHER") {
      const tid = session.teacherProfileId ?? "__none__";
      const mine = await prisma.classroom.findMany({
        where: { OR: [{ classTeacherId: tid }, { classSubjects: { some: { teacherId: tid } } }] },
        select: { id: true },
      });
      classScope = mine.map((c) => c.id);
    }
    const inScope = (cid: string | null | undefined) => !classScope || (!!cid && classScope.includes(cid));

    const examId = sp.get("examId");
    if (examId) {
      const exam = await prisma.exam.findUnique({ where: { id: examId }, include: { classroom: true, subject: true } });
      if (!exam) return jsonError("Exam not found.", 404);
      if (!inScope(exam.classroomId)) return jsonError("You don't teach this class.", 403);
      const [roster, grades] = await Promise.all([
        prisma.studentProfile.findMany({
          where: { classroomId: exam.classroomId, enrollmentStatus: "ACTIVE" },
          select: { id: true, admissionNo: true, rollNumber: true, user: { select: { name: true } } },
          orderBy: [{ rollNumber: "asc" }, { admissionNo: "asc" }],
        }),
        prisma.grade.findMany({ where: { examId } }),
      ]);
      return jsonOk({ exam, roster, grades });
    }

    const studentId = sp.get("studentId");
    if (studentId) {
      const student = await prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { name: true } }, classroom: true },
      });
      if (!student) return jsonError("Student not found.", 404);
      if (!inScope(student.classroomId)) return jsonError("You don't teach this student's class.", 403);
      const grades = await prisma.grade.findMany({
        where: { studentId, exam: { status: "PUBLISHED" } },
        include: { exam: { include: { subject: true, classroom: true } }, student: { include: { user: { select: { name: true } }, classroom: true } } },
        orderBy: { updatedAt: "desc" },
      });
      return jsonOk({ student, grades });
    }

    const classroomIdParam = sp.get("classroomId");
    if (classroomIdParam) {
      if (!inScope(classroomIdParam)) return jsonError("You don't teach this class.", 403);
      const [classroom, classStudents, classExams, classGrades] = await Promise.all([
        prisma.classroom.findUnique({ where: { id: classroomIdParam }, select: { id: true, name: true } }),
        prisma.studentProfile.findMany({
          where: { classroomId: classroomIdParam, enrollmentStatus: "ACTIVE" },
          include: { user: { select: { name: true } }, classroom: true },
          orderBy: [{ rollNumber: "asc" }, { admissionNo: "asc" }],
        }),
        prisma.exam.findMany({
          where: { classroomId: classroomIdParam },
          include: { subject: true, classroom: true },
          orderBy: { examDate: "asc" },
        }),
        prisma.grade.findMany({
          where: { exam: { classroomId: classroomIdParam, status: "PUBLISHED" } },
          include: { exam: { include: { subject: true, classroom: true } } },
          orderBy: { updatedAt: "desc" },
        }),
      ]);
      if (!classroom) return jsonError("Classroom not found.", 404);
      return jsonOk({ classroom, students: classStudents, exams: classExams, grades: classGrades });
    }

    const exams = await prisma.exam.findMany({
      where: classScope ? { classroomId: { in: classScope } } : {},
      include: { classroom: true, subject: true, _count: { select: { grades: true } } },
      orderBy: { examDate: "desc" },
    });
    return jsonOk({
      schoolConfig,
      exams,
      grades: [],
      classrooms: classScope ? classrooms.filter((c) => classScope!.includes(c.id)) : classrooms,
      subjects,
      students: [],
    });
  } catch (err) {
    console.error("GET /api/exams error:", err);
    return jsonError("Failed to fetch exams.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;
  void recordAudit(session, `API_${request.method}`, "exams", null, `${request.method} /api/exams${request.nextUrl?.search || ""} by ${session.name}`);

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    if (body.action === "update_status") {
      const examId = String(body.examId || "");
      const status = String(body.status || "");
      if (!examId || !["SCHEDULED", "COMPLETED", "PUBLISHED"].includes(status)) {
        return jsonError("Valid examId and status are required.", 400);
      }
      const existing = await prisma.exam.findUnique({ where: { id: examId } });
      if (!existing) return jsonError("Exam not found.", 404);
      if (session.role === "TEACHER") {
        const tid = session.teacherProfileId ?? "__none__";
        const teaches = await prisma.classroom.findFirst({
          where: { id: existing.classroomId, OR: [{ classTeacherId: tid }, { classSubjects: { some: { teacherId: tid } } }] },
        });
        if (!teaches) return jsonError("You can only update exams for classes you teach.", 403);
      }
      const exam = await prisma.exam.update({
        where: { id: examId },
        data: { status },
      });
      return jsonOk({ exam });
    }

    const title = String(body.title || "").trim().slice(0, 120);
    const term = String(body.term || "Half-Yearly").trim();
    const boardPattern = String(body.boardPattern || "JAC").trim();
    const classroomId = String(body.classroomId || "");
    const subjectId = String(body.subjectId || "");
    const examDate = String(body.examDate || "");
    const maxMarks = Number(body.maxMarks);
    const passingMarks = Number(body.passingMarks ?? 33);

    if (!title || !classroomId || !subjectId || !examDate) {
      return jsonError("All exam fields are required.", 400);
    }
    if (!isISODate(examDate)) {
      return jsonError("Exam date must be a valid YYYY-MM-DD date.", 400);
    }
    if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) {
      return jsonError("Max marks must be between 1 and 1000.", 400);
    }
    if (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > maxMarks) {
      return jsonError(`Passing marks must be between 0 and max marks (${maxMarks}).`, 400);
    }
    if (session.role === "TEACHER") {
      const tid = session.teacherProfileId ?? "__none__";
      const teaches = await prisma.classroom.findFirst({
        where: { id: classroomId, OR: [{ classTeacherId: tid }, { classSubjects: { some: { teacherId: tid } } }] },
      });
      if (!teaches) return jsonError("You can only schedule exams for classes you teach.", 403);
    }

    const [clsExists, subjExists] = await Promise.all([
      prisma.classroom.findUnique({ where: { id: classroomId }, select: { id: true } }),
      prisma.subject.findUnique({ where: { id: subjectId }, select: { id: true } }),
    ]);
    if (!clsExists) return jsonError("Classroom not found.", 404);
    if (!subjExists) return jsonError("Subject not found.", 404);

    const exam = await prisma.exam.create({
      data: {
        title,
        term,
        boardPattern,
        classroomId,
        subjectId,
        examDate,
        maxMarks,
        passingMarks,
        status: "SCHEDULED",
      },
      include: { classroom: true, subject: true },
    });

    return jsonOk({ exam }, 201);
  } catch (err) {
    console.error("POST /api/exams error:", err);
    return jsonError("Failed to save exam.", 500);
  }
}

export async function DELETE(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await requireSession(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;
  void recordAudit(session, `API_${request.method}`, "exams", null, `${request.method} /api/exams${request.nextUrl?.search || ""} by ${session.name}`);

  try {
    const id = request.nextUrl.searchParams.get("id") || "";
    if (!id) return jsonError("Exam ID is required.", 400);
    const existing = await prisma.exam.findUnique({ where: { id } });
    if (!existing) return jsonError("Exam not found.", 404);
    if (session.role === "TEACHER") {
      const tid = session.teacherProfileId ?? "__none__";
      const teaches = await prisma.classroom.findFirst({
        where: { id: existing.classroomId, OR: [{ classTeacherId: tid }, { classSubjects: { some: { teacherId: tid } } }] },
      });
      if (!teaches) return jsonError("You can only delete exams for classes you teach.", 403);
    }
    await prisma.exam.delete({ where: { id } });
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("DELETE /api/exams error:", err);
    return jsonError("Failed to delete exam.", 500);
  }
}
