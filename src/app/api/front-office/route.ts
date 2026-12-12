import { teacherClassroomFilter } from "@/lib/classroom-access";
import { randomUUID } from "node:crypto";
import type { GatePass } from "@prisma/client";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeIndianMobile } from "@/lib/validation";
import { isISODate } from "@/lib/money";
import { docYear } from "@/lib/sequence";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody, assertSameOrigin } from "@/lib/api-utils";

export async function GET() {
  const { session, errorResponse } = await forModule("front-office")();
  if (errorResponse) return errorResponse;

  const canManagePasses = session.role === "PRINCIPAL" || session.role === "ADMIN" || session.role === "TEACHER";

  try {
    const [holidays, gatePasses, students] = await Promise.all([
      prisma.holiday.findMany({ orderBy: { date: "asc" } }),
      canManagePasses
        ? prisma.gatePass.findMany({
            where: session.role === "TEACHER" ? { OR: [
              { passType: "VISITOR" }, { student: { classroom: teacherClassroomFilter(session.teacherProfileId) } },
            ] } : {},
            include: {
              student: {
                select: { user: { select: { name: true } } },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 40,
          })
        : Promise.resolve([]),
      canManagePasses
        ? Promise.resolve([]) // students are searched as you type (/api/students/search)
        : Promise.resolve([]),
    ]);

    return jsonOk({ holidays, gatePasses, students });
  } catch (err) {
    console.error("GET /api/front-office error:", err);
    return jsonError("Failed to fetch front office records.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("front-office")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    if (action === "add_holiday") {
      if (session.role !== "ADMIN" && session.role !== "PRINCIPAL") {
        return jsonError("Only Principal or Admin can manage school holidays.", 403);
      }
      const date = String(body.date || "");
      const title = String(body.title || "").trim();
      if (!date || !title) {
        return jsonError("Date and holiday title are required.", 400);
      }
      if (!isISODate(date)) {
        return jsonError("Holiday date must be a valid YYYY-MM-DD date.", 400);
      }
      const existingHoliday = await prisma.holiday.findUnique({ where: { date } });
      const holiday = await prisma.holiday.upsert({
        where: { date },
        update: { title, type: String(body.type || "STATE_HOLIDAY"), description: body.description || null },
        create: { date, title, type: String(body.type || "STATE_HOLIDAY"), description: body.description || null },
      });
      await recordAudit(
        session,
        existingHoliday ? "HOLIDAY_UPDATED" : "HOLIDAY_ADDED",
        "Holiday",
        holiday.id,
        `${existingHoliday ? "Updated" : "Added"} holiday ${title} (${date}, ${holiday.type}).`,
        {
          operation: existingHoliday ? "UPDATE" : "CREATE",
          before: existingHoliday ? { date: existingHoliday.date, title: existingHoliday.title, type: existingHoliday.type } : null,
          after: { date: holiday.date, title: holiday.title, type: holiday.type },
        }
      );
      return jsonOk({ holiday }, 201);
    }

    if (action === "create_gate_pass") {
      const passType = String(body.passType || "STUDENT_EARLY_LEAVE");
      const visitorName = String(body.visitorName || "").trim();
      const visitorPhone = String(body.visitorPhone || "").trim();
      const purpose = String(body.purpose || "").trim();

      if (!visitorName || !purpose) {
        return jsonError("Visitor/guardian name and purpose are required.", 400);
      }
      if (!["STUDENT_EARLY_LEAVE", "VISITOR", "STAFF_OUT", "VENDOR"].includes(passType)) return jsonError("Unknown pass type.", 400);
      const phoneNorm = normalizeIndianMobile(visitorPhone);
      if (!phoneNorm) return jsonError("Enter a valid 10-digit mobile number for the visitor/guardian.", 400);
      if (passType === "STUDENT_EARLY_LEAVE") {
        if (!body.studentId) return jsonError("Choose the student who is leaving early.", 400);
        const st = await prisma.studentProfile.findFirst({ where: { id: String(body.studentId), ...(session.role === "TEACHER" ? { classroom: teacherClassroomFilter(session.teacherProfileId) } : {}) } });
        if (!st || st.enrollmentStatus !== "ACTIVE") return jsonError("Student not found or not active.", 400);
      }

      const prefix = `GP-${docYear()}-`;
      const issuedAt = new Date();
      const nowTime = issuedAt.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });
      const studentId = passType === "STUDENT_EARLY_LEAVE" && body.studentId ? String(body.studentId) : null;
      const inTime = passType === "VISITOR" ? nowTime : null;
      const outTime = passType === "STUDENT_EARLY_LEAVE" ? nowTime : null;

      // The write statement takes SQLite's writer lock before reading the current maximum.
      const [gatePass] = await prisma.$queryRaw<GatePass[]>`
        INSERT INTO "GatePass" (
          "id", "passNo", "passType", "studentId", "visitorName", "visitorPhone", "purpose",
          "approvedBy", "inTime", "outTime", "createdAt"
        )
        SELECT
          ${randomUUID()},
          ${prefix} || printf('%03d', MAX(0, COALESCE(MAX(CAST(substr("passNo", ${prefix.length + 1}) AS INTEGER)), 0)) + 1),
          ${passType}, ${studentId}, ${visitorName}, ${phoneNorm}, ${purpose},
          ${session.name}, ${inTime}, ${outTime}, ${BigInt(issuedAt.getTime())}
        FROM "GatePass"
        WHERE "passNo" LIKE ${`${prefix}%`}
        RETURNING *
      `;
      if (!gatePass) throw new Error("Gate pass insert did not return a record.");

      await recordAudit(
        session,
        "GATE_PASS_ISSUED",
        "GatePass",
        gatePass.id,
        `Issued ${passType} (${gatePass.passNo}) for ${visitorName}.`
      );
      return jsonOk({ gatePass }, 201);
    }

    return jsonError("Unknown front office action.", 400);
  } catch (err) {
    console.error("POST /api/front-office error:", err);
    return jsonError("Failed to save front office record.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = await forModule("front-office")(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const id = String(body.id || "");
    if (!id) return jsonError("Gate pass ID is required.", 400);

    const nowTime = new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });

    const existingGp = await prisma.gatePass.findUnique({ where: { id } });
    if (!existingGp) return jsonError("Gate pass not found.", 404);

    const changed = await prisma.gatePass.updateMany({
      where: { id, passType: "VISITOR", outTime: null },
      data: { outTime: nowTime },
    });

    if (!changed.count) return jsonError("Visitor already checked out or invalid pass.", 409);
    const gatePass = { ...existingGp, outTime: nowTime };
    await recordAudit(
      session,
      "GATE_PASS_CHECKOUT",
      "GatePass",
      id,
      `Marked visitor checkout (${gatePass.passNo}) at ${nowTime}.`
    );
    return jsonOk({ gatePass });
  } catch (err) {
    console.error("PATCH /api/front-office error:", err);
    return jsonError("Failed to update gate pass.", 500);
  }
}

export async function DELETE(request: NextRequest) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;
  const { session, errorResponse } = await forModule("front-office")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const id = request.nextUrl.searchParams.get("id") || "";
    if (!id) return jsonError("Holiday ID is required.", 400);
    const existingHol = await prisma.holiday.findUnique({ where: { id } });
    if (!existingHol) return jsonError("Holiday not found.", 404);
    await prisma.holiday.delete({ where: { id } });
    await recordAudit(
      session,
      "HOLIDAY_DELETED",
      "Holiday",
      id,
      `Removed holiday "${existingHol.title}" (${existingHol.date}).`,
      { operation: "DELETE", before: { date: existingHol.date, title: existingHol.title, type: existingHol.type } }
    );
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("DELETE /api/front-office error:", err);
    return jsonError("Failed to remove holiday.", 500);
  }
}
