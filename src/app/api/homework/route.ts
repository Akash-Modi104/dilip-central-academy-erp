import { ACADEMIC_READ_ROLES, teacherClassroomFilter } from "@/lib/classroom-access";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { isISODate } from "@/lib/money";
import { todayISO } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { sortByClassName } from "@/lib/validation";
import { jsonError, jsonOk, forModule, parseJsonBody, assertSameOrigin } from "@/lib/api-utils";

export async function GET() {
  const { session, errorResponse } = await forModule("homework")(ACADEMIC_READ_ROLES);
  if (errorResponse) return errorResponse;

  try {
    let where: Record<string, unknown> = {};
    if (session.role === "TEACHER") {
      where = { classroom: teacherClassroomFilter(session.teacherProfileId) };
    } else if (session.role === "STUDENT") {
      where = { classroomId: session.classroomId ?? "__none__" };
    } else if (session.role === "PARENT") {
      const children = await prisma.studentProfile.findMany({
        where: { id: { in: session.childIds } },
        select: { classroomId: true },
      });
      const classIds = children
        .map((c) => c.classroomId)
        .filter((id): id is string => Boolean(id));
      where = { classroomId: { in: classIds } };
    }

    const staff = session.role !== "STUDENT" && session.role !== "PARENT";
    const [homeworks, classrooms, subjects, classSubjects] = await Promise.all([
      prisma.homework.findMany({
        where,
        include: {
          classroom: { select: { name: true } },
          subject: true,
          teacher: { select: { user: { select: { name: true } } } },
        },
        orderBy: { dueDate: "asc" },
      }),
      staff ? prisma.classroom.findMany({ where: session.role === "TEACHER" ? teacherClassroomFilter(session.teacherProfileId) : {}, orderBy: { name: "asc" } }).then(sortByClassName) : [],
      staff ? prisma.subject.findMany({ orderBy: { name: "asc" } }) : [],
      staff ? prisma.classSubject.findMany({ where: session.role === "TEACHER" ? { OR: [{ teacherId: session.teacherProfileId ?? "" }, { classroom: { classTeacherId: session.teacherProfileId ?? "" } }] } : {}, select: { classroomId: true, subjectId: true } }) : [],
    ]);

    return jsonOk({ homeworks, classrooms, subjects, classSubjects });
  } catch (err) {
    console.error("GET /api/homework error:", err);
    return jsonError("Failed to fetch homework.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("homework")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const classroomId = String(body.classroomId || "");
    const subjectId = String(body.subjectId || "");
    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const dueDate = String(body.dueDate || "");

    if (!classroomId || !subjectId || !title || !description || !dueDate) {
      return jsonError("All homework fields are required.", 400);
    }
    if (!isISODate(dueDate)) return jsonError("Due date is not a valid date.", 400);
    if (dueDate < todayISO()) return jsonError("Due date can't be in the past.", 400);
    if (title.length > 150) return jsonError("Title is too long (max 150 characters).", 400);
    // the subject must be taught in that class; its teacher owns the homework
    const cs = await prisma.classSubject.findFirst({ where: { classroomId, subjectId } });
    if (!cs) return jsonError("This subject is not taught in the selected class.", 400);
    let teacherId: string | null = session.teacherProfileId ?? null;
    if (session.role === "TEACHER") {
      const homeroom = await prisma.classroom.findFirst({ where: { id: classroomId, classTeacherId: teacherId ?? "" } });
      if (cs.teacherId !== teacherId && !homeroom) return jsonError("You can only set homework for classes and subjects you teach.", 403);
    } else {
      teacherId = cs.teacherId ?? teacherId;
    }
    if (!teacherId) return jsonError("No teacher is assigned to this subject for the class.", 400);

    const homework = await prisma.homework.create({
      data: { classroomId, subjectId, teacherId, title, description, dueDate },
      include: {
        classroom: { select: { name: true } },
        subject: true,
        teacher: { select: { user: { select: { name: true } } } },
      },
    });
    await recordAudit(
      session,
      "HOMEWORK_POSTED",
      "Homework",
      homework.id,
      `Posted homework "${title}" for ${homework.classroom.name} (${homework.subject.name}, due ${dueDate}).`,
      { operation: "CREATE", after: { title, classroom: homework.classroom.name, subject: homework.subject.name, dueDate } }
    );

    return jsonOk({ homework }, 201);
  } catch (err) {
    console.error("POST /api/homework error:", err);
    return jsonError("Failed to post homework.", 500);
  }
}

export async function DELETE(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await forModule("homework")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const id = request.nextUrl.searchParams.get("id") || "";
    if (!id) return jsonError("ID is required.", 400);
    const existing = await prisma.homework.findUnique({ where: { id } });
    if (!existing) return jsonError("Homework assignment not found.", 404);
    if (
      session.role === "TEACHER" &&
      existing.teacherId !== session.teacherProfileId
    ) {
      return jsonError("You can only delete your own homework assignments.", 403);
    }
    if (!(await prisma.homework.deleteMany({ where: { id, submissions: { none: {} } } })).count) return jsonError("Assignments with submitted work must be kept.", 409);
    await recordAudit(
      session,
      "HOMEWORK_DELETED",
      "Homework",
      id,
      `Deleted homework "${existing.title}" (due ${existing.dueDate}).`,
      { operation: "DELETE", before: { title: existing.title, dueDate: existing.dueDate } }
    );
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("DELETE /api/homework error:", err);
    return jsonError("Failed to delete homework.", 500);
  }
}
