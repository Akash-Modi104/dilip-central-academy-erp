import { recordPlacement } from "@/lib/student-history";
import { tuitionError, whole } from "@/lib/form-values";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { withLock } from "@/lib/lock";
import { jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";
import { nextAdmissionNos, nextInvoiceNos } from "@/lib/sequence";
import { parseMoney } from "@/lib/money";
import { hashPassword } from "@/lib/password";
import { generateTempPassword } from "@/lib/security";
import { cleanName, isPlausibleName, normalizeIndianMobile, sortByClassName } from "@/lib/validation";
import { busCapacityError, classCapacityError } from "@/lib/capacity";
import { todayISO } from "@/lib/format";
import { recordAudit } from "@/lib/audit";

export async function GET() {
  const { errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;

  try {
    const [schoolConfig, classrooms, structures, transportRoutes, activeStudents] = await Promise.all([
      prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      prisma.classroom.findMany({ orderBy: { name: "asc" } }).then(sortByClassName),
      prisma.feeStructure.findMany({ where: { frequency: "MONTHLY", category: "TUITION" } }),
      prisma.transportRoute.findMany({ orderBy: { routeCode: "asc" } }),
      prisma.studentProfile.count({ where: { enrollmentStatus: "ACTIVE" } }),
    ]);

    const seenGrades = new Set<string>();
    const grades: string[] = [];
    for (const c of classrooms) {
      if (!seenGrades.has(c.gradeLevel)) {
        seenGrades.add(c.gradeLevel);
        grades.push(c.gradeLevel);
      }
    }

    const byGrade = new Map(
      structures
        .filter((s) => !s.applicableTo || s.applicableTo === "ALL")
        .map((s) => [s.gradeLevel, s])
    );

    const gradeTuitions = grades.map((gradeLevel) => {
      const existing = byGrade.get(gradeLevel);
      return {
        gradeLevel,
        amount: existing?.amount ?? 0,
        includeTransport: existing ? existing.includeTransport : true,
        dueDay: existing?.dueDay ?? 10,
      };
    });

    const configuredGrades = gradeTuitions.filter((g) => g.amount > 0).length;

    return jsonOk({
      schoolConfig,
      classrooms,
      transportRoutes,
      gradeTuitions,
      readiness: {
        schoolReady: Boolean(schoolConfig?.schoolName && schoolConfig?.phone),
        gradesTotal: grades.length,
        configuredGrades,
        activeStudents,
        transportCount: transportRoutes.length,
      },
    });
  } catch (err) {
    console.error("GET /api/fees/setup error:", err);
    return jsonError("Failed to load setup wizard.", 500);
  }
}

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    if (action === "save_quick_config") {
      if (session.role !== "ADMIN") {
        return jsonError("Only Owner / Admin can update school header and UPI settings.", 403);
      }
      const schoolName = String(body.schoolName || "").trim().slice(0, 120);
      if (!schoolName) return jsonError("School name is required.", 400);
      const lateFinePerDay = parseMoney(body.lateFinePerDay ?? 20, { allowZero: true, max: 10000 });
      if (lateFinePerDay === null) return jsonError("Late fine must be between ₹0 and ₹10,000.", 400);

      const before = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
      const config = await prisma.schoolConfig.upsert({
        where: { id: "default" },
        update: {
          schoolName,
          address: String(body.address || "").trim().slice(0, 240),
          phone: String(body.phone || "").trim().slice(0, 40),
          academicSession: String(body.academicSession || "2026-27").trim().slice(0, 20),
          upiId: String(body.upiId || "dilipcentral@sbi").trim().slice(0, 100),
          upiPayeeName: String(body.upiPayeeName || schoolName).trim().slice(0, 120),
          lateFinePerDay,
        },
        create: { id: "default", schoolName },
      });
      await recordAudit(
        session,
        "QUICK_CONFIG_SAVED",
        "SchoolConfig",
        "default",
        `Updated quick setup header (${config.schoolName}, UPI: ${config.upiId}).`,
        { operation: "UPDATE", before: before ? { ...before } : null, after: { ...config } }
      );
      return jsonOk({ schoolConfig: config });
    }

    if (action === "save_grade_tuitions") {
      if (session.role !== "ADMIN") {
        return jsonError("Only Owner / Admin can set or change class fee rates.", 403);
      }
      const rawGrades = Array.isArray(body.grades) ? body.grades : [];
      const error = tuitionError(rawGrades);
      if (error) return jsonError(error, 400);

      let updatedCount = 0;
      const beforeChanges: Array<{ gradeLevel: string; amount: number; includeTransport: boolean; dueDay: number }> = [];
      const afterChanges: Array<{ gradeLevel: string; amount: number; includeTransport: boolean; dueDay: number }> = [];
      await prisma.$transaction(async (tx) => {
        for (const row of rawGrades as Array<{ gradeLevel?: unknown; amount?: unknown; includeTransport?: unknown; dueDay?: unknown }>) {
          const gradeLevel = String(row.gradeLevel || "").trim().slice(0, 60);
          if (!gradeLevel) continue;
          const amt = parseMoney(row.amount ?? 0, { allowZero: true });
          if (amt === null) throw new Error(`INVALID_AMT:${gradeLevel}`);
          const includeTransport = row.includeTransport !== false;
          const dueDay = whole(row.dueDay, 10);

          const existing = await tx.feeStructure.findFirst({
            where: { gradeLevel, frequency: "MONTHLY", category: "TUITION", applicableTo: "ALL" },
          });
          if (amt === 0) {
            continue;
          }
          beforeChanges.push({
            gradeLevel,
            amount: existing ? existing.amount : 0,
            includeTransport: existing ? existing.includeTransport : true,
            dueDay: existing ? existing.dueDay : 10,
          });
          afterChanges.push({ gradeLevel, amount: amt, includeTransport, dueDay });
          if (existing) {
            await tx.feeStructure.update({
              where: { id: existing.id },
              data: { amount: amt, includeTransport, dueDay },
            });
          } else {
            await tx.feeStructure.create({
              data: {
                title: `${gradeLevel} Monthly Tuition`,
                gradeLevel,
                category: "TUITION",
                amount: amt,
                frequency: "MONTHLY",
                includeTransport,
                dueDay,
                applicableTo: "ALL",
              },
            });
          }
          updatedCount++;
        }
      });

      await recordAudit(
        session,
        "BULK_GRADE_FEES_SAVED",
        "FeeStructure",
        null,
        `Saved monthly tuition rates for ${updatedCount} class grade(s) via Setup Wizard.`,
        { operation: "UPDATE", before: { grades: beforeChanges }, after: { grades: afterChanges } }
      );
      return jsonOk({ updatedCount });
    }

    if (action === "quick_add_student") {
      if (session.role === "ACCOUNTANT") {
        return jsonError("Only Owner / Admin or Principal can enroll new students.", 403);
      }
      const name = cleanName(body.name, 80);
      const fatherName = cleanName(body.fatherName, 80);
      const classroomId = String(body.classroomId || "");
      const transportRouteId = body.transportRouteId ? String(body.transportRouteId) : null;
      const phoneNorm = normalizeIndianMobile(String(body.guardianPhone || ""));
      const openingDue = parseMoney(body.openingDue === undefined ? 0 : body.openingDue, { allowZero: true }) ?? -1;

      if (!name || !isPlausibleName(name)) return jsonError("Enter a valid student full name.", 400);
      if (!fatherName || !isPlausibleName(fatherName)) return jsonError("Enter a valid father / guardian name.", 400);
      if (!classroomId) return jsonError("Select a class for this student.", 400);
      if (!phoneNorm) return jsonError("Enter a valid 10-digit Indian mobile number.", 400);
      if (openingDue < 0) return jsonError("Opening due cannot be negative.", 400);

      const capErr = await classCapacityError(classroomId);
      if (capErr) return jsonError(capErr, 409);
      if (transportRouteId) {
        const busErr = await busCapacityError(transportRouteId);
        if (busErr) return jsonError(busErr, 409);
      }

      const [autoAdm] = await nextAdmissionNos(1);
      const rawAdm = String(body.admissionNo || "").trim().toUpperCase();
      if (rawAdm && !/^[A-Z0-9][A-Z0-9-]{2,29}$/.test(rawAdm)) {
        return jsonError("Admission No must be 3–30 alphanumeric/hyphen characters.", 400);
      }
      const admissionNo = rawAdm || autoAdm;
      const existingAdm = await prisma.studentProfile.findUnique({ where: { admissionNo }, select: { id: true } });
      if (existingAdm) return jsonError(`Admission No ${admissionNo} already exists.`, 409);

      const email = `${admissionNo.toLowerCase().replace(/[^a-z0-9-]/g, "")}@dca-mandu.edu.in`;
      const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existingEmail) return jsonError(`Email ${email} already exists.`, 409);

      const today = todayISO();
      const student = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            email,
            name,
            phone: phoneNorm,
            role: "STUDENT",
            passwordHash: hashPassword(generateTempPassword()),
          },
        });
        const st = await tx.studentProfile.create({
          data: {
            userId: u.id,
            admissionNo,
            fatherName,
            guardianName: fatherName,
            guardianPhone: phoneNorm,
            classroomId,
            transportRouteId,
            studentType: "NEW_ADMISSION",
            enrollmentStatus: "ACTIVE",
          },
          include: { user: { select: { name: true } }, classroom: { select: { name: true } } },
        });
        await recordPlacement(tx, session.id, st, "ADMITTED");
        if (openingDue > 0) {
          const [invNo] = await nextInvoiceNos(1, undefined, tx);
          await tx.invoice.create({
            data: {
              invoiceNo: invNo,
              studentId: st.id,
              title: "Opening Fee Balance",
              category: "OTHER",
              billingMonth: today.slice(0, 7),
              amount: openingDue,
              dueDate: today,
              status: "UNPAID",
              items: { create: [{ head: "Opening Fee Balance", category: "OTHER", amount: openingDue }] },
            },
          });
        }
        return st;
      });

      await recordAudit(
        session,
        "STUDENT_QUICK_ADDED",
        "StudentProfile",
        student.id,
        `Quick-added ${name} (${admissionNo}) in ${student.classroom?.name || "class"}${openingDue > 0 ? ` with ₹${openingDue} opening due` : ""}.`,
        { operation: "CREATE", after: { name, admissionNo, class: student.classroom?.name, openingDue } }
      );
      return jsonOk({ student }, 201);
    }

    return jsonError("Unknown setup action.", 400);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("INVALID_AMT:")) {
      return jsonError(`Invalid fee amount for ${err.message.slice("INVALID_AMT:".length)}.`, 400);
    }
    console.error("POST /api/fees/setup error:", err);
    return jsonError("Failed to save quick setup.", 500);
  }
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));
