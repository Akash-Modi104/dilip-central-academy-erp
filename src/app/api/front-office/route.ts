import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeIndianMobile } from "@/lib/validation";
import { isISODate } from "@/lib/money";
import { docYear } from "@/lib/sequence";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, requireSession, parseJsonBody, assertSameOrigin } from "@/lib/api-utils";

export async function GET() {
  const { session, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  const canManagePasses = session.role === "PRINCIPAL" || session.role === "ADMIN" || session.role === "TEACHER";

  try {
    const [holidays, gatePasses, students] = await Promise.all([
      prisma.holiday.findMany({ orderBy: { date: "asc" } }),
      canManagePasses
        ? prisma.gatePass.findMany({
            include: {
              student: {
                include: { user: { select: { name: true } }, classroom: true },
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
  const { session, errorResponse } = await requireSession(["PRINCIPAL", "ADMIN", "TEACHER"]);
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
      const holiday = await prisma.holiday.upsert({
        where: { date },
        update: { title, type: String(body.type || "STATE_HOLIDAY"), description: body.description || null },
        create: { date, title, type: String(body.type || "STATE_HOLIDAY"), description: body.description || null },
      });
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
        const st = await prisma.studentProfile.findUnique({ where: { id: String(body.studentId) } });
        if (!st || st.enrollmentStatus !== "ACTIVE") return jsonError("Student not found or not active.", 400);
      }

      const year = docYear();
      const prev = await prisma.gatePass.findMany({ where: { passNo: { startsWith: `GP-${year}-` } }, select: { passNo: true } });
      const next = prev.reduce((m, r) => Math.max(m, parseInt(r.passNo.slice(`GP-${year}-`.length), 10) || 0), 0) + 1;
      const passNo = `GP-${year}-${String(next).padStart(3, "0")}`;
      const nowTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });

      const gatePass = await prisma.gatePass.create({
        data: {
          passNo,
          passType,
          studentId: body.studentId ? String(body.studentId) : null,
          visitorName,
          visitorPhone: phoneNorm,
          purpose,
          approvedBy: session.name,
          inTime: passType === "VISITOR" ? nowTime : null,
          outTime: passType === "STUDENT_EARLY_LEAVE" ? nowTime : null,
        },
      });

      await recordAudit(
        session,
        "GATE_PASS_ISSUED",
        "GatePass",
        gatePass.id,
        `Issued ${passType} (${passNo}) for ${visitorName}.`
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
  const { session, errorResponse } = await requireSession(["PRINCIPAL", "ADMIN", "TEACHER"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const id = String(body.id || "");
    if (!id) return jsonError("Gate pass ID is required.", 400);

    const nowTime = new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const existingGp = await prisma.gatePass.findUnique({ where: { id } });
    if (!existingGp) return jsonError("Gate pass not found.", 404);

    const gatePass = await prisma.gatePass.update({
      where: { id },
      data: { outTime: nowTime },
    });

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
  const { errorResponse } = await requireSession(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const id = request.nextUrl.searchParams.get("id") || "";
    if (!id) return jsonError("Holiday ID is required.", 400);
    const existingHol = await prisma.holiday.findUnique({ where: { id } });
    if (!existingHol) return jsonError("Holiday not found.", 404);
    await prisma.holiday.delete({ where: { id } });
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("DELETE /api/front-office error:", err);
    return jsonError("Failed to remove holiday.", 500);
  }
}
