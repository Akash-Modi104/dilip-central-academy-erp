import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { sortByClassName } from "@/lib/validation";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";
import { todayISO } from "@/lib/format";
import { isISODate } from "@/lib/money";
import { ACADEMIC_READ_ROLES, teacherClassroomFilter } from "@/lib/classroom-access";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("attendance")(ACADEMIC_READ_ROLES);
  if (errorResponse) return errorResponse;

  try {
    const date = request.nextUrl.searchParams.get("date") || todayISO();
    const classroomId = request.nextUrl.searchParams.get("classroomId") || "";

    if (session.role === "STUDENT") {
      const records = await prisma.attendance.findMany({
        where: { studentId: session.studentProfileId ?? "__none__" },
        include: { classroom: true },
        orderBy: { date: "desc" },
        take: 60,
      });
      return jsonOk({ mode: "history", records });
    }

    if (session.role === "PARENT") {
      const records = await prisma.attendance.findMany({
        where: { studentId: { in: session.childIds } },
        include: {
          classroom: true,
          student: { include: { user: { select: { name: true } } } },
        },
        orderBy: { date: "desc" },
        take: 80,
      });
      return jsonOk({ mode: "history", records });
    }

    const teacherScope = session.role === "TEACHER" ? teacherClassroomFilter(session.teacherProfileId) : undefined;
    const [classrooms, holiday] = await Promise.all([
      prisma.classroom.findMany({ where: teacherScope, orderBy: { name: "asc" } }).then(sortByClassName),
      prisma.holiday.findUnique({ where: { date } }),
    ]);

    if (teacherScope && classroomId && !classrooms.some((classroom) => classroom.id === classroomId)) {
      return jsonError("You can only view attendance for classes you teach.", 403);
    }
    const targetClassroomId = classroomId || classrooms[0]?.id || "";
    const [students, existing, allHistory] = targetClassroomId
      ? await Promise.all([
          prisma.studentProfile.findMany({
            where: { classroomId: targetClassroomId, enrollmentStatus: "ACTIVE" },
            include: { user: { select: { name: true, email: true } } },
            orderBy: { rollNumber: "asc" },
          }),
          prisma.attendance.findMany({
            where: { classroomId: targetClassroomId, date },
          }),
          prisma.attendance.findMany({
            where: { classroomId: targetClassroomId },
            select: { studentId: true, status: true },
          }),
        ])
      : [[], [], []];

    const mapByStudent = new Map(existing.map((e) => [e.studentId, e]));
    const roster = students.map((s) => {
      const rec = mapByStudent.get(s.id);
      const stuHist = allHistory.filter((h) => h.studentId === s.id);
      const presentDays = stuHist.filter(
        (h) => h.status === "PRESENT" || h.status === "LATE" || h.status === "HALF_DAY"
      ).length;
      const pct =
        stuHist.length > 0 ? Math.round((presentDays / stuHist.length) * 100) : 100;

      return {
        studentId: s.id,
        admissionNo: s.admissionNo,
        rollNumber: s.rollNumber,
        name: s.user.name,
        guardianPhone: s.guardianPhone,
        status: rec?.status ?? "PRESENT",
        remarks: rec?.remarks ?? "",
        alertSent: rec?.alertSent ?? false,
        marked: Boolean(rec),
        attendancePct: pct,
      };
    });

    return jsonOk({
      mode: "register",
      date,
      holiday,
      classroomId: targetClassroomId,
      classrooms,
      roster,
    });
  } catch (err) {
    console.error("GET /api/attendance error:", err);
    return jsonError("Failed to load attendance.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("attendance")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const classroomId = String(body.classroomId || "");
    const date = String(body.date || todayISO());
    const entries = Array.isArray(body.entries) ? body.entries : [];
    const sendAbsentAlerts = Boolean(body.sendAbsentAlerts);

    if (!classroomId || entries.length === 0) {
      return jsonError("Classroom and attendance entries are required.", 400);
    }
    if (session.role === "TEACHER") {
      const classroom = await prisma.classroom.findFirst({
        where: { id: classroomId, AND: teacherClassroomFilter(session.teacherProfileId) },
        select: { id: true },
      });
      if (!classroom) return jsonError("You can only mark attendance for classes you teach.", 403);
    }
    const VALID = ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "EXCUSED"];
    if (!isISODate(date)) return jsonError("A valid YYYY-MM-DD date is required.", 400);
    if (date > todayISO()) return jsonError("Attendance cannot be marked for a future date.", 400);
    if (entries.some(e => !e || typeof e.studentId !== "string") ||
        new Set(entries.map(e => e.studentId)).size !== entries.length)
      return jsonError("Use one attendance entry per student.", 400);
    if (entries.some((e: { status: string }) => !VALID.includes(String(e.status)))) {
      return jsonError(`Status must be one of: ${VALID.join(", ")}.`, 400);
    }
    const inClass = new Set(
      (await prisma.studentProfile.findMany({ where: { classroomId, enrollmentStatus: "ACTIVE" }, select: { id: true } })).map((x) => x.id)
    );
    if (entries.some((e: { studentId: string }) => !inClass.has(String(e.studentId)))) {
      return jsonError("One or more students are not in this class.", 400);
    }
    const holiday = await prisma.holiday.findUnique({ where: { date } });
    if (holiday && holiday.type !== "SCHOOL_EVENT") return jsonError(`${date} is a holiday (${holiday.title}).`, 400);

    const saved = await prisma.$transaction(async tx => {
      const pupilIds = entries.map(e => String(e.studentId));
      if (await tx.studentProfile.count({ where: { id: { in: pupilIds }, classroomId, enrollmentStatus: "ACTIVE" } }) !== pupilIds.length)
        return false;
      if (await tx.attendance.findFirst({ where: { studentId: { in: pupilIds }, date, classroomId: { not: classroomId } }, select: { id: true } }))
        return false;
      await Promise.all(entries.map(
        (entry: { studentId: string; status: string; remarks?: string }) => {
          const isAbsent = entry.status === "ABSENT";
          return tx.attendance.upsert({
            where: {
              studentId_date: {
                studentId: entry.studentId,
                date,
              },
            },
            update: {
              status: entry.status,
              remarks: entry.remarks || null,
              classroomId,
              alertSent: isAbsent && sendAbsentAlerts,
              markedById: session.id,
            },
            create: {
              studentId: entry.studentId,
              classroomId,
              date,
              status: entry.status,
              remarks: entry.remarks || null,
              alertSent: isAbsent && sendAbsentAlerts,
              markedById: session.id,
            },
          });
        }
      ));
      return true;
    });
    if (!saved) return jsonError("Register changed or attendance belongs to another class. Reload before saving.", 409);

    const absentCount = entries.filter(
      (e: { status: string }) => e.status === "ABSENT"
    ).length;

    await recordAudit(
      session,
      "ATTENDANCE_UPDATED",
      "Attendance",
      classroomId,
      `Marked/updated ${entries.length} records for ${date} (${absentCount} absent).`
    );

    return jsonOk({
      ok: true,
      count: entries.length,
      absentCount,
      alertsTriggered: 0,
      followUpCount: sendAbsentAlerts ? absentCount : 0,
    });
  } catch (err) {
    console.error("POST /api/attendance error:", err);
    return jsonError("Failed to save attendance.", 500);
  }
}
