import { recordPlacement } from "@/lib/student-history";
import { isISODate } from "@/lib/money";
import { todayISO } from "@/lib/format";
import { readOrder, sortRooms } from "@/lib/grade-order";
import { decimal } from "@/lib/form-values";
import { teacherClassroomFilter } from "@/lib/classroom-access";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { busCapacityError, classCapacityError } from "@/lib/capacity";
import {
  BLOOD_GROUP_OPTIONS,
  CATEGORY_OPTIONS,
  GENDER_OPTIONS,
  isNonStringValue,
  isValidEmail,
  normalizeIndianMobile,
  optStr,
  validateStudentDob,
} from "@/lib/validation";
import { toCsv } from "@/lib/zip";
import { generateTempPassword } from "@/lib/security";
import { nextAdmissionNos } from "@/lib/sequence";
import { hashPassword } from "@/lib/password";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";
import { applyStudentFeeBaseline, FeeBaselineError } from "@/lib/fee-baseline";
import { normalizeStudentImportRow } from "@/lib/student-import";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("students")();
  if (errorResponse) return errorResponse;

  try {
    const search = request.nextUrl.searchParams.get("search")?.trim() || "";
    const classroomId = request.nextUrl.searchParams.get("classroomId") || "";
    const format = request.nextUrl.searchParams.get("format") || "";
    const page = Math.max(1, parseInt(request.nextUrl.searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(2000, Math.max(1, parseInt(request.nextUrl.searchParams.get("pageSize") || "50", 10) || 50));
    const status = request.nextUrl.searchParams.get("status") || "";

    // Accountant and librarian use the student search box, not the full register (personal data).
    if (session.role === "ACCOUNTANT" || session.role === "LIBRARIAN") {
      await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Security", null, `Blocked ${session.role} from reading full Student Register.`, { operation: "AUTH", riskLevel: "HIGH" });
      return jsonError("You don't have access to the student register.", 403);
    }
    if (format === "csv" && session.role !== "ADMIN" && session.role !== "PRINCIPAL") {
      await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Security", null, `Blocked ${session.role} from exporting Student Register CSV.`, { operation: "AUTH", riskLevel: "HIGH" });
      return jsonError("Only the Principal or System Admin can export the register.", 403);
    }

    const where: Record<string, unknown> = {};

    if (session.role === "STUDENT") {
      where.id = session.studentProfileId ?? "__none__";
    } else if (session.role === "PARENT") {
      where.id = { in: session.childIds };
    } else if (session.role === "TEACHER") {
      // only classes the teacher takes (class teacher or subject teacher)
      const tid = session.teacherProfileId ?? "__none__";
      const mine = await prisma.classroom.findMany({
        where: { OR: [{ classTeacherId: tid }, { classSubjects: { some: { teacherId: tid } } }] },
        select: { id: true },
      });
      where.classroomId = { in: mine.map((c) => c.id) };
    }
    if (status) where.enrollmentStatus = status;

    if (classroomId) {
      const allowed = where.classroomId as { in: string[] } | undefined;
      if (allowed && !allowed.in.includes(classroomId)) return jsonError("You don't teach this class.", 403);
      where.classroomId = classroomId;
    }

    if (search) {
      where.OR = [
        { admissionNo: { contains: search } },
        ...(session.role === "TEACHER" ? [] : [{ udisePen: { contains: search } }]),
        { user: { name: { contains: search } } },
        ...(session.role === "TEACHER" ? [] : [{ user: { email: { contains: search } } }]),
        { fatherName: { contains: search } },
        { rollNumber: { contains: search } },
        { classroom: { name: { contains: search } } },
        { guardianPhone: { contains: search.replace(/\D/g, "").slice(-5) || "__none__" } },
      ];
    }

    const exporting = format === "csv";
    const [total, students, classrooms, routes] = await Promise.all([
      prisma.studentProfile.count({ where }),
      prisma.studentProfile.findMany({
        where,
        ...(exporting ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
          classroom: true,
          transportRoute: true,
          parent: {
            include: { user: { select: { name: true, email: true, phone: true } } },
          },
        },
        orderBy: { admissionNo: "asc" },
      }),
      prisma.classroom.findMany({ where: session.role === "TEACHER" ? teacherClassroomFilter(session.teacherProfileId) : {}, orderBy: { name: "asc" } }).then(async rooms=>sortRooms(rooms,readOrder((await prisma.schoolConfig.findUnique({where:{id:"default"},select:{gradeOrderJson:true}}))?.gradeOrderJson ?? "[]"))),
      session.role === "TEACHER" ? [] : prisma.transportRoute.findMany({ orderBy: { routeCode: "asc" } }),
    ]);

    if (format === "csv") {
      const csv = toCsv(
        [
          "AdmissionNo",
          "RollNo",
          "Name",
          "Email",
          "Classroom",
          "Category",
          "UDISE_PEN",
          "APAAR_ID",
          "FatherName",
          "FatherPhone",
          "MotherName",
          "MotherPhone",
          "GuardianPhone",
          "EmergencyContact",
          "BloodGroup",
          "House",
          "PreviousSchool",
          "RTE",
          "Status",
        ],
        students.map((s) => [
          s.admissionNo,
          s.rollNumber || "",
          s.user.name,
          s.user.email,
          s.classroom?.name || "Unassigned",
          s.category,
          s.udisePen || "",
          s.apaarId || "",
          s.fatherName || "",
          s.fatherPhone || "",
          s.motherName || "",
          s.motherPhone || "",
          s.guardianPhone || "",
          s.emergencyContact || "",
          s.bloodGroup || "",
          s.houseName || "",
          s.previousSchool || "",
          s.rteQuota ? "YES" : "NO",
          s.enrollmentStatus,
        ])
      );
      await recordAudit(
        session,
        "STUDENT_REGISTRY_CSV_EXPORTED",
        "StudentProfile",
        null,
        `Exported Student Registry CSV (${students.length} student record(s)${classroomId ? `, classroom=${classroomId}` : ""}${search ? `, search="${search}"` : ""}).`,
        { operation: "EXPORT" }
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="students-register.csv"',
        },
      });
    }

    const visible = session.role === "TEACHER" ? students.map(s => ({
      id: s.id, admissionNo: s.admissionNo, rollNumber: s.rollNumber, enrollmentStatus: s.enrollmentStatus,
      user: { name: s.user.name }, classroomId: s.classroomId, classroom: s.classroom,
      guardianPhone: s.guardianPhone, emergencyContact: s.emergencyContact,
      fatherName: s.fatherName, motherName: s.motherName, houseName: s.houseName, photoDataUrl: s.photoDataUrl,
    })) : students;
    return jsonOk({ students: visible, classrooms, routes, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) });
  } catch (err) {
    console.error("GET /api/students error:", err);
    return jsonError("Failed to fetch students.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("students")(["PRINCIPAL", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    // Bulk CSV import support
    if (body.action === "bulk_import" && Array.isArray(body.rows)) {
      const actorId = session.id;
      const rows = (body.rows as unknown[]).map(normalizeStudentImportRow);
      const classroomId = optStr(body.classroomId, 64);
      const passwordHash = hashPassword(generateTempPassword());

      const result = await prisma.$transaction(async (tx) => {
        const [users, students] = await Promise.all([
          tx.user.findMany({
            where: { email: { in: rows.flatMap((row) => row.email ? [row.email.toLowerCase()] : []) } },
            select: { email: true },
          }),
          tx.studentProfile.findMany({
            where: { admissionNo: { in: rows.flatMap((row) => row.admissionNo ? [row.admissionNo] : []) } },
            select: { admissionNo: true },
          }),
        ]);
        const usedEmails = new Set(users.map((user) => user.email));
        const usedAdmissionNos = new Set(students.map((student) => student.admissionNo));
        const pendingRows = rows.flatMap((row) => {
          const { name, admissionNo } = row;
          const email = row.email?.toLowerCase();
          const gender = GENDER_OPTIONS.find((value) => value.toLowerCase() === row.gender?.toLowerCase());
          if (!name || !email || !isValidEmail(email) || usedEmails.has(email)) return [];
          if (row.gender && !gender) return [];
          if (admissionNo && (admissionNo.length > 64 || /[\x00-\x1f\x7f]/.test(admissionNo) || usedAdmissionNos.has(admissionNo))) {
            return [];
          }
          usedEmails.add(email);
          if (admissionNo) usedAdmissionNos.add(admissionNo);
          return [{ ...row, name, email, gender }];
        });

        if (classroomId) {
          const room = await tx.classroom.findUnique({
            where: { id: classroomId },
            include: { _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } } },
          });
          if (!room) return { ok: false, error: "Target classroom not found.", status: 404 } as const;
          const seats = Math.max(0, room.capacity - room._count.students);
          if (pendingRows.length > seats) {
            return { ok: false, error: `${room.name} only has ${seats} open seat(s) left for ${pendingRows.length} imported student(s).`, status: 409 } as const;
          }
        }

        async function createStudent(row: (typeof pendingRows)[number], admissionNo: string) {
          const added = await tx.user.create({
            select: {studentProfile:{select:{id:true,classroomId:true}}},
            data: {
              name: row.name,
              email: row.email,
              phone: optStr(row.phone, 30),
              passwordHash,
              role: "STUDENT",
              studentProfile: {
                create: {
                  admissionNo,
                  gender: row.gender,
                  rollNumber: optStr(row.rollNumber, 30),
                  classroomId: classroomId || optStr(row.classroomId, 64),
                  fatherName: optStr(row.fatherName, 100),
                  motherName: optStr(row.motherName, 100),
                  guardianName: optStr(row.guardianName, 100) || optStr(row.fatherName, 100),
                  guardianPhone: optStr(row.guardianPhone, 30) || optStr(row.phone, 30),
                  category: optStr(row.category, 20) || "GENERAL",
                  udisePen: optStr(row.udisePen, 40),
                  enrollmentStatus: "ACTIVE",
                },
              },
            },
          });
          if (added.studentProfile) await recordPlacement(tx,actorId,added.studentProfile,"IMPORTED");
        }
        // Allocate automatic numbers after inserting any numbers supplied by the school.
        const automaticRows = [];
        for (const row of pendingRows) {
          if (row.admissionNo) await createStudent(row, row.admissionNo);
          else automaticRows.push(row);
        }
        if (automaticRows.length) {
          const generated = await nextAdmissionNos(automaticRows.length, undefined, tx);
          for (const [index, row] of automaticRows.entries()) {
            await createStudent(row, generated[index]);
          }
        }
        return { ok: true, createdCount: pendingRows.length, skippedCount: rows.length - pendingRows.length } as const;
      }, { timeout: 15000 });
      if (!result.ok) return jsonError(result.error, result.status);

      const { createdCount, skippedCount } = result;
      await recordAudit(
        session,
        "BULK_STUDENT_IMPORT",
        "StudentProfile",
        null,
        `Imported ${createdCount} students (${skippedCount} skipped).`
      );
      return jsonOk({ createdCount, skippedCount }, 201);
    }

    const SCALAR_STR_FIELDS = [
      "name", "email", "phone", "rollNumber", "dateOfBirth", "gender", "bloodGroup",
      "photoDataUrl", "nationality", "motherTongue", "birthPlace", "previousSchool",
      "houseName", "documentsChecked", "address", "fatherName", "fatherPhone",
      "fatherOccupation", "motherName", "motherPhone", "guardianName", "guardianPhone",
      "emergencyContact", "medicalNotes", "udisePen", "apaarId", "aadhaarMasked",
      "category", "religion", "ekalyanId", "boardRegNo", "classroomId",
      "parentId", "transportRouteId", "feePaidTillMonth", "feeStartMonth",
    ] as const;
    for (const field of SCALAR_STR_FIELDS) {
      if (isNonStringValue(body[field])) {
        return jsonError(`Invalid field type for ${field}.`, 400);
      }
    }

    const name = optStr(body.name, 120) || "";
    const email = (optStr(body.email, 120) || "").toLowerCase();
    if (!name || !email) {
      return jsonError("Student name and email are required.", 400);
    }

    if (!isValidEmail(email)) return jsonError("Enter a valid email address.", 400);
    let guardianPhoneNorm: string | null = null;
    if (body.guardianPhone) {
      guardianPhoneNorm = normalizeIndianMobile(String(body.guardianPhone));
      if (!guardianPhoneNorm) return jsonError("Guardian phone must be a valid 10-digit Indian mobile number.", 400);
    }
    if (body.dateOfBirth) {
      const dobErr = validateStudentDob(String(body.dateOfBirth));
      if (dobErr) return jsonError(dobErr, 400);
    }
    if (body.admissionDate !== undefined && (!isISODate(body.admissionDate) || body.admissionDate > todayISO() ||
        body.admissionDate < "1900-01-01" || (body.dateOfBirth && body.admissionDate <= body.dateOfBirth)))
      return jsonError("Admission date must be after birth and no later than today.",400);
    const sib = decimal(body.siblingDiscount, 0);
    if (!Number.isFinite(sib) || sib < 0 || sib > 100) return jsonError("Sibling discount must be between 0 and 100%.", 400);
    if (body.classroomId) {
      const capErr = await classCapacityError(String(body.classroomId));
      if (capErr) return jsonError(capErr, capErr.includes("not found") ? 404 : 409);
    }
    if (body.transportRouteId) {
      const busErr = await busCapacityError(String(body.transportRouteId));
      if (busErr) return jsonError(busErr, busErr.includes("not found") ? 404 : 409);
    }
    if (body.parentId) {
      const parentExists = await prisma.parentProfile.findUnique({ where: { id: String(body.parentId) }, select: { id: true } });
      if (!parentExists) return jsonError("Parent profile not found.", 404);
    }
    if (body.category && !CATEGORY_OPTIONS.includes(String(body.category))) {
      return jsonError("Invalid social category.", 400);
    }
    if (body.bloodGroup && !BLOOD_GROUP_OPTIONS.includes(String(body.bloodGroup))) {
      return jsonError("Invalid blood group.", 400);
    }
    const optPhone = (raw: unknown, label: string) => {
      const v = String(raw || "").trim();
      if (!v) return null;
      const n = normalizeIndianMobile(v);
      if (!n) throw new Error(`${label} must be a valid 10-digit Indian mobile number.`);
      return n;
    };
    let fatherPhoneNorm: string | null = null;
    let motherPhoneNorm: string | null = null;
    let emergencyContactNorm: string | null = null;
    try {
      fatherPhoneNorm = optPhone(body.fatherPhone, "Father phone");
      motherPhoneNorm = optPhone(body.motherPhone, "Mother phone");
      emergencyContactNorm = optPhone(body.emergencyContact, "Emergency contact");
    } catch (e) {
      return jsonError((e as Error).message, 400);
    }
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return jsonError("A user with this email already exists.", 409);
    }

    const photoRaw = body.photoDataUrl ? String(body.photoDataUrl).trim() : "";
    if (
      photoRaw &&
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{10,220000}$/.test(photoRaw)
    ) {
      return jsonError("Student photo must be a PNG/JPEG image under 160 KB.", 400);
    }

    const [admissionNo] = await nextAdmissionNos(1);
    const passwordHash = hashPassword(generateTempPassword());

    const student = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          phone: body.phone ? String(body.phone).trim() : null,
          passwordHash,
          role: "STUDENT",
        },
      });
      const createdProfile = await tx.studentProfile.create({
        data: {
          userId: user.id,
          admissionNo,
          admissionDate:body.admissionDate ? new Date(body.admissionDate+"T00:00:00Z") : undefined,
          rollNumber: optStr(body.rollNumber, 30),
          dateOfBirth: optStr(body.dateOfBirth, 20),
          gender: optStr(body.gender, 20),
          bloodGroup: optStr(body.bloodGroup, 10),
          photoDataUrl: photoRaw,
          nationality: optStr(body.nationality, 60) || "Indian",
          motherTongue: optStr(body.motherTongue, 60),
          birthPlace: optStr(body.birthPlace, 120),
          previousSchool: optStr(body.previousSchool, 160),
          houseName: optStr(body.houseName, 60),
          documentsChecked: optStr(body.documentsChecked, 240),
          address: optStr(body.address, 250),
          fatherName: optStr(body.fatherName, 100),
          fatherPhone: fatherPhoneNorm,
          fatherOccupation: optStr(body.fatherOccupation, 100),
          motherName: optStr(body.motherName, 100),
          motherPhone: motherPhoneNorm,
          guardianName: optStr(body.guardianName, 100) || optStr(body.fatherName, 100),
          guardianPhone: guardianPhoneNorm,
          emergencyContact: emergencyContactNorm,
          medicalNotes: optStr(body.medicalNotes, 250),
          udisePen: optStr(body.udisePen, 40),
          apaarId: optStr(body.apaarId, 40),
          aadhaarMasked: optStr(body.aadhaarMasked, 20),
          category: optStr(body.category, 20) || "GENERAL",
          religion: optStr(body.religion, 40),
          rteQuota: Boolean(body.rteQuota),
          bplStatus: Boolean(body.bplStatus),
          ekalyanId: optStr(body.ekalyanId, 60),
          boardRegNo: optStr(body.boardRegNo, 60),
          siblingDiscount: sib,
          studentType: ["NEW_ADMISSION", "EXISTING", "STAFF_WARD", "HOSTELLER", "DAY_SCHOLAR"].includes(String(body.studentType || "").toUpperCase())
            ? String(body.studentType).toUpperCase()
            : "NEW_ADMISSION",
          familyGroupId: optStr(body.familyGroupId, 30)?.toUpperCase() || null,
          classroomId: optStr(body.classroomId, 64),
          parentId: optStr(body.parentId, 64),
          transportRouteId: optStr(body.transportRouteId, 64),
          enrollmentStatus: "ACTIVE",
        },
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
          classroom: true,
        },
      });
      await recordPlacement(tx,session.id,createdProfile,"ADMITTED",undefined,createdProfile.admissionDate);
      if (body.feePaidTillMonth || body.feeStartMonth) {
        await applyStudentFeeBaseline(tx, {
          studentId: createdProfile.id,
          actorId: session.id,
          feePaidTillMonth: optStr(body.feePaidTillMonth, 20),
          feeStartMonth: optStr(body.feeStartMonth, 20),
        });
      }
      return createdProfile;
    });

    await recordAudit(
      session,
      "STUDENT_ENROLLED",
      "StudentProfile",
      student.id,
      `Enrolled ${name} (${admissionNo}, ${student.studentType})${body.feePaidTillMonth ? ` · fee baseline: ${String(body.feePaidTillMonth)}` : ""}`,
      { operation: "CREATE", after: { name, admissionNo, studentType: student.studentType, classroom: student.classroom?.name || null, feePaidTillMonth: body.feePaidTillMonth || null, feeStartMonth: body.feeStartMonth || null } }
    );

    return jsonOk({ student }, 201);
  } catch (err) {
    if (err instanceof FeeBaselineError) return jsonError(err.message, 400);
    console.error("POST /api/students error:", err);
    return jsonError("Failed to enroll student.", 500);
  }
}
