import { readOrder, sortRooms } from "@/lib/grade-order";
import { whole } from "@/lib/form-values";
import { teacherClassroomFilter } from "@/lib/classroom-access";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";

import { jsonError, jsonOk, forModule, parseJsonBody, assertSameOrigin } from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("academics")();
  if (errorResponse) return errorResponse;

  try {
    const classroomIdParam = request.nextUrl.searchParams.get("classroomId") || "";

    const manager = ["ADMIN", "PRINCIPAL"].includes(session.role);
    const scope = session.role === "TEACHER" ? teacherClassroomFilter(session.teacherProfileId)
      : session.role === "STUDENT" ? { id: session.classroomId ?? "" }
      : session.role === "PARENT" ? { students: { some: { id: { in: session.childIds } } } } : {};
    const slotFilter = { classroom: scope, ...(classroomIdParam ? { classroomId: classroomIdParam } : {}) };
    const [classrooms, subjects, timetableSlots, teachers] = await Promise.all([
      prisma.classroom.findMany({
        where: scope,
        include: {
          classTeacher: { select: { id: true, user: { select: { name: true } } } },
          classSubjects: {
            include: {
              subject: true,
              teacher: { select: { id: true, user: { select: { name: true } } } },
            },
          },
          _count: { select: { students: true } },
        },
        orderBy: { name: "asc" },
      }).then(async rooms=>sortRooms(rooms,readOrder((await prisma.schoolConfig.findUnique({where:{id:"default"},select:{gradeOrderJson:true}}))?.gradeOrderJson ?? "[]"))),
      prisma.subject.findMany({ orderBy: { code: "asc" } }),
      prisma.timetableSlot.findMany({
        where: slotFilter,
        include: {
          classroom: true,
          subject: true,
          teacher: { select: { id: true, user: { select: { name: true } } } },
        },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      manager ? prisma.teacherProfile.findMany({
        include: { user: { select: { name: true, email: true } } },
        orderBy: { employeeId: "asc" },
      }) : [],
    ]);

    return jsonOk({ classrooms, subjects, timetableSlots, teachers });
  } catch (err) {
    console.error("GET /api/academics error:", err);
    return jsonError("Failed to fetch academic data.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("academics")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const type = String(body.type || "");

    if (type === "classroom") {
      const name = String(body.name || "").trim();
      const gradeLevel = String(body.gradeLevel || "").trim();
      const section = String(body.section || "A").trim();
      if (!name || !gradeLevel || !section) {
        return jsonError("Classroom name and grade level are required.", 400);
      }
      const existing = await prisma.classroom.findMany({select:{gradeLevel:true,section:true}});
      if (existing.some(c=>c.gradeLevel.trim().toLowerCase()===gradeLevel.toLowerCase() && c.section.trim().toLowerCase()===section.toLowerCase()))
        return jsonError("This grade and section already exist.",409);
      const capacity = whole(body.capacity, 35);
      if (!(capacity >= 1 && capacity <= 5000)) return jsonError("Capacity must be a whole number from 1 to 5000.", 400);
      const classroom = await prisma.classroom.create({
        data: {
          name,
          gradeLevel,
          section,
          capacity,
          roomNumber: body.roomNumber ? String(body.roomNumber) : null,
          classTeacherId: body.classTeacherId ? String(body.classTeacherId) : null,
        },
      });
      await recordAudit(
        session,
        "CLASSROOM_CREATED",
        "Classroom",
        classroom.id,
        `Created classroom ${classroom.name} (${gradeLevel}-${section}, capacity ${classroom.capacity}).`,
        { operation: "CREATE", after: { name: classroom.name, gradeLevel, section, capacity: classroom.capacity } }
      );
      return jsonOk({ classroom }, 201);
    }

    if (type === "subject") {
      const code = String(body.code || "").trim().toUpperCase();
      const name = String(body.name || "").trim();
      const department = String(body.department || "General").trim();
      if (!code || !name) {
        return jsonError("Subject code and name are required.", 400);
      }
      const credits = whole(body.credits, 3);
      if (!(credits >= 1 && credits <= 1000)) return jsonError("Credits must be a whole number from 1 to 1000.", 400);
      const subject = await prisma.subject.create({
        data: {
          code,
          name,
          department,
          credits,
          description: body.description ? String(body.description) : null,
        },
      });
      await recordAudit(
        session,
        "SUBJECT_CREATED",
        "Subject",
        subject.id,
        `Created subject ${subject.code} — ${subject.name} (${department}).`,
        { operation: "CREATE", after: { code: subject.code, name: subject.name, department, credits: subject.credits } }
      );
      return jsonOk({ subject }, 201);
    }

    if (type === "assign_subject") {
      const classroomId = String(body.classroomId || "");
      const subjectId = String(body.subjectId || "");
      const teacherId = String(body.teacherId || "");
      if (!classroomId || !subjectId || !teacherId) {
        return jsonError(
          "Classroom, subject, and teacher are required.",
          400
        );
      }
      const prevAssign = await prisma.classSubject.findUnique({ where: { classroomId_subjectId: { classroomId, subjectId } } });
      const assignment = await prisma.classSubject.upsert({
        where: { classroomId_subjectId: { classroomId, subjectId } },
        update: { teacherId },
        create: { classroomId, subjectId, teacherId },
      });
      await recordAudit(
        session,
        prevAssign ? "SUBJECT_TEACHER_UPDATED" : "SUBJECT_ASSIGNED",
        "ClassSubject",
        assignment.id,
        `${prevAssign ? "Reassigned" : "Assigned"} subject in classroom ${classroomId} to teacher ${teacherId}.`,
        {
          operation: prevAssign ? "UPDATE" : "CREATE",
          before: prevAssign ? { teacherId: prevAssign.teacherId } : null,
          after: { classroomId, subjectId, teacherId },
        }
      );
      return jsonOk({ assignment }, 201);
    }

    if (type === "timetable") {
      const classroomId = String(body.classroomId || "");
      const subjectId = String(body.subjectId || "");
      const teacherId = String(body.teacherId || "");
      const dayOfWeek = String(body.dayOfWeek || "");
      const startTime = String(body.startTime || "");
      const endTime = String(body.endTime || "");
      if (!classroomId || !subjectId || !teacherId || !dayOfWeek || !startTime || !endTime) {
        return jsonError("All timetable slot fields are required.", 400);
      }
      const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (!HHMM.test(startTime) || !HHMM.test(endTime)) {
        return jsonError("Start and end time must be valid HH:MM (00:00-23:59).", 400);
      }
      if (startTime >= endTime) {
        return jsonError("End time must be after start time.", 400);
      }

      const conflict = await prisma.timetableSlot.findFirst({
        where: {
          dayOfWeek,
          startTime: { lt: endTime },
          endTime: { gt: startTime },
          OR: [{ teacherId }, { classroomId }],
        },
        include: {
          classroom: { select: { name: true } },
          teacher: { select: { id: true, user: { select: { name: true } } } },
        },
      });
      if (conflict) {
        const who =
          conflict.teacherId === teacherId
            ? `Teacher ${conflict.teacher.user.name} is already teaching ${conflict.classroom.name}`
            : `${conflict.classroom.name} is already occupied`;
        return jsonError(
          `Timetable conflict on ${dayOfWeek} (${conflict.startTime}-${conflict.endTime}): ${who}.`,
          409
        );
      }

      const slot = await prisma.timetableSlot.create({
        data: {
          classroomId,
          subjectId,
          teacherId,
          dayOfWeek,
          startTime,
          endTime,
          room: body.room ? String(body.room) : null,
        },
        include: {
          classroom: true,
          subject: true,
          teacher: { select: { id: true, user: { select: { name: true } } } },
        },
      });
      await recordAudit(
        session,
        "TIMETABLE_SLOT_CREATED",
        "TimetableSlot",
        slot.id,
        `Added ${slot.classroom.name} (${dayOfWeek} ${startTime}-${endTime}): ${slot.subject.name} by ${slot.teacher.user.name}.`,
        { operation: "CREATE", after: { classroom: slot.classroom.name, subject: slot.subject.name, dayOfWeek, startTime, endTime } }
      );
      return jsonOk({ slot }, 201);
    }

    return jsonError("Unknown academics action type.", 400);
  } catch (err) {
    console.error("POST /api/academics error:", err);
    return jsonError("Failed to save academic record.", 500);
  }
}

export async function DELETE(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await forModule("academics")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const type = request.nextUrl.searchParams.get("type") || "";
    const id = request.nextUrl.searchParams.get("id") || "";
    if (!id) return jsonError("ID is required.", 400);

    if (type === "timetable") {
      const ex = await prisma.timetableSlot.findUnique({ where: { id } });
      if (!ex) return jsonError("Timetable slot not found.", 404);
      await prisma.timetableSlot.delete({ where: { id } });
      await recordAudit(
        session,
        "TIMETABLE_SLOT_DELETED",
        "TimetableSlot",
        id,
        `Removed timetable slot (${ex.dayOfWeek} ${ex.startTime}-${ex.endTime}).`,
        { operation: "DELETE", before: { dayOfWeek: ex.dayOfWeek, startTime: ex.startTime, endTime: ex.endTime } }
      );
      return jsonOk({ ok: true });
    }
    if (type === "assign_subject") {
      const ex = await prisma.classSubject.findUnique({ where: { id } });
      if (!ex) return jsonError("Subject assignment not found.", 404);
      await prisma.classSubject.delete({ where: { id } });
      await recordAudit(
        session,
        "SUBJECT_ASSIGNMENT_DELETED",
        "ClassSubject",
        id,
        `Removed subject assignment (${ex.classroomId} / ${ex.subjectId}).`,
        { operation: "DELETE", before: { classroomId: ex.classroomId, subjectId: ex.subjectId, teacherId: ex.teacherId } }
      );
      return jsonOk({ ok: true });
    }
    if (type === "classroom") {
      const cls = await prisma.classroom.findUnique({ where: { id } });
      if (!cls) return jsonError("Classroom not found.", 404);
      const [students, attendances, exams, homeworks] = await Promise.all([
        prisma.studentProfile.count({ where: { classroomId: id } }),
        prisma.attendance.count({ where: { classroomId: id } }),
        prisma.exam.count({ where: { classroomId: id } }),
        prisma.homework.count({ where: { classroomId: id } }),
      ]);
      const blockers: string[] = [];
      if (students > 0) blockers.push(`${students} student(s)`);
      if (attendances > 0) blockers.push(`${attendances} attendance record(s)`);
      if (exams > 0) blockers.push(`${exams} exam(s)`);
      if (homeworks > 0) blockers.push(`${homeworks} homework item(s)`);
      if (blockers.length > 0) {
        return jsonError(
          `Cannot delete ${cls.name}: it still has ${blockers.join(", ")}. Move or clear those records first.`,
          409
        );
      }
      await prisma.$transaction(async (tx) => {
        await tx.timetableSlot.deleteMany({ where: { classroomId: id } });
        await tx.classSubject.deleteMany({ where: { classroomId: id } });
        await tx.classroom.delete({ where: { id } });
      });
      await recordAudit(
        session,
        "CLASSROOM_DELETED",
        "Classroom",
        id,
        `Deleted empty classroom ${cls.name} (${cls.gradeLevel}-${cls.section}).`,
        {
          operation: "DELETE",
          before: {
            id: cls.id,
            name: cls.name,
            gradeLevel: cls.gradeLevel,
            section: cls.section,
            stream: cls.stream,
            academicYear: cls.academicYear,
            capacity: cls.capacity,
            roomNumber: cls.roomNumber,
            classTeacherId: cls.classTeacherId,
          },
        }
      );
      return jsonOk({ ok: true });
    }
    if (type === "subject") {
      const sub = await prisma.subject.findUnique({ where: { id } });
      if (!sub) return jsonError("Subject not found.", 404);
      const [assignments, slots, exams, homeworks] = await Promise.all([
        prisma.classSubject.count({ where: { subjectId: id } }),
        prisma.timetableSlot.count({ where: { subjectId: id } }),
        prisma.exam.count({ where: { subjectId: id } }),
        prisma.homework.count({ where: { subjectId: id } }),
      ]);
      const blockers: string[] = [];
      if (assignments > 0) blockers.push(`${assignments} class assignment(s)`);
      if (slots > 0) blockers.push(`${slots} timetable slot(s)`);
      if (exams > 0) blockers.push(`${exams} exam(s)`);
      if (homeworks > 0) blockers.push(`${homeworks} homework item(s)`);
      if (blockers.length > 0) {
        return jsonError(
          `Cannot delete subject ${sub.name} (${sub.code}): it is linked to ${blockers.join(", ")}.`,
          409
        );
      }
      await prisma.subject.delete({ where: { id } });
      await recordAudit(
        session,
        "SUBJECT_DELETED",
        "Subject",
        id,
        `Deleted unused subject ${sub.name} (${sub.code}).`,
        { operation: "DELETE", before: { id: sub.id, code: sub.code, name: sub.name, department: sub.department, credits: sub.credits } }
      );
      return jsonOk({ ok: true });
    }
    return jsonError("Unsupported delete type.", 400);
  } catch (err) {
    console.error("DELETE /api/academics error:", err);
    return jsonError("Failed to delete academic record.", 500);
  }
}
