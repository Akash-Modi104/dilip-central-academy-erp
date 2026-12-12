import { prisma } from "@/lib/prisma";
import { jsonError, jsonNoStore, parseJsonBody, forModule } from "@/lib/api-utils";
import { ACADEMIC_READ_ROLES, teacherClassroomFilter } from "@/lib/classroom-access";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth";

function assignment(user: SessionUser, id: string) {
  return prisma.homework.findFirst({
    where: { id, ...(user.role === "TEACHER" ? {
      teacherId: user.teacherProfileId ?? "",
      classroom: teacherClassroomFilter(user.teacherProfileId),
    } : {}) },
    select: { classroomId: true },
  });
}

export async function GET(request: Request) {
  const { session, errorResponse } = await forModule("homework")(ACADEMIC_READ_ROLES);
  if (errorResponse) return errorResponse;
  const homeworkId = new URL(request.url).searchParams.get("id") || "";
  const hw = await assignment(session, homeworkId);
  if (!hw) return jsonError("Assignment unavailable.", 404);
  const ids = session.role === "PARENT" ? session.childIds :
    session.role === "STUDENT" ? [session.studentProfileId ?? ""] : undefined;
  const rows = await prisma.studentProfile.findMany({
    where: { classroomId: hw.classroomId, enrollmentStatus: "ACTIVE", ...(ids ? { id: { in: ids } } : {}) },
    select: { id: true, rollNumber: true, user: { select: { name: true } },
      submissions: { where: { homeworkId }, select: { answer: true, paper: true, feedback: true, submittedAt: true } } },
    orderBy: { admissionNo: "asc" },
  });
  return jsonNoStore({ rows });
}

export async function POST(request: Request) {
  const { session, errorResponse } = await forModule("homework")(["ADMIN","PRINCIPAL","TEACHER","STUDENT"]);
  if (errorResponse) return errorResponse;
  const parsed = await parseJsonBody(request);
  if (parsed.errorResponse) return parsed.errorResponse;
  const { homeworkId, action, text } = parsed.body;
  const student = session.role === "STUDENT";
  const studentId = student ? session.studentProfileId : parsed.body.studentId;
  if (typeof homeworkId !== "string" || typeof studentId !== "string" ||
      !(student ? action === "submit" : action === "paper" || action === "review"))
    return jsonError("Invalid submission.", 400);
  if (action !== "paper" && (typeof text !== "string" || !text.trim() || text.length > 3000))
    return jsonError("Enter 1–3000 characters.", 400);
  const hw = await assignment(session, homeworkId);
  if (!hw) return jsonError("Assignment unavailable.", 404);
  const saved = await prisma.$transaction(async tx => {
    const active = await tx.studentProfile.findFirst({ where: { id: studentId, classroomId: hw.classroomId, enrollmentStatus: "ACTIVE" } });
    if (!active) return false;
    const where = { homeworkId, studentId };
    if (action === "review") {
      return (await tx.homeworkSubmission.updateMany({ where: { ...where, feedback: null },
        data: { feedback: text.trim(), reviewedBy: session.id, reviewedAt: new Date() } })).count === 1;
    }
    if (await tx.homeworkSubmission.findFirst({ where })) return false;
    await tx.homeworkSubmission.create({ data: { ...where, paper: action === "paper", answer: student ? text.trim() : "" } });
    return true;
  });
  if (!saved) return jsonError("Roster or submission changed. Refresh and check before retrying.", 409);
  await recordAudit(session, "HOMEWORK_WORK", "Homework", homeworkId, `Homework ${action} for student ${studentId}`, { operation: action === "review" ? "UPDATE" : "CREATE" });
  return jsonNoStore({ saved: true });
}
