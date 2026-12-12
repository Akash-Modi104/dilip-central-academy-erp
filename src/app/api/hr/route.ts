import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateTempPassword } from "@/lib/security";
import { isISODate, parseMoney } from "@/lib/money";
import { toCsv } from "@/lib/zip";
import { isValidEmail } from "@/lib/validation";
import { hashPassword } from "@/lib/password";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("hr")([
    "PRINCIPAL",
    "ADMIN",
    "ACCOUNTANT",
    "TEACHER",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const format = request.nextUrl.searchParams.get("format") || "";

    if (session.role === "TEACHER") {
      if (format === "neft_csv") {
        await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Security", null, `Blocked TEACHER from exporting NEFT salary CSV.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError("Salary & NEFT payroll export is restricted to Owner / Admin and Accountant.", 403);
      }
      const teacherId = session.teacherProfileId ?? "__none__";
      const [teachers, leaves, payrolls] = await Promise.all([
        prisma.teacherProfile.findMany({
          where: { id: teacherId },
          include: { user: { select: { name: true, email: true, phone: true } } },
        }),
        prisma.staffLeave.findMany({
          where: { teacherId },
          include: {
            teacher: { select: { id: true, user: { select: { name: true } } } },
            substitute: { select: { id: true, user: { select: { name: true } } } },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.payrollRecord.findMany({
          where: { teacherId },
          include: {
            teacher: {
              include: { user: { select: { name: true } } },
            },
          },
          orderBy: { month: "desc" },
        }),
      ]);
      return jsonOk({ teachers, leaves, payrolls });
    }

    if (session.role === "PRINCIPAL") {
      if (format === "neft_csv") {
        await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Security", null, `Blocked PRINCIPAL from exporting NEFT salary CSV.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError("Salary & NEFT payroll data is restricted to Owner / Admin and Accountant.", 403);
      }
      const [schoolConfig, teachers, leaves, staffUsers] = await Promise.all([
        prisma.schoolConfig.findUnique({
          where: { id: "default" },
          select: { schoolName: true, academicSession: true, principalName: true },
        }),
        prisma.teacherProfile.findMany({
          select: {
            id: true,
            userId: true,
            employeeId: true,
            department: true,
            designation: true,
            qualification: true,
            joiningDate: true,
            clBalance: true,
            slBalance: true,
            elBalance: true,
            status: true,
            user: { select: { name: true, email: true, phone: true, isActive: true } },
          },
          orderBy: { employeeId: "asc" },
        }),
        prisma.staffLeave.findMany({
          include: {
            teacher: { select: { id: true, user: { select: { name: true } } } },
            substitute: { select: { id: true, user: { select: { name: true } } } },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.user.findMany({
          where: { role: { in: ["PRINCIPAL", "ACCOUNTANT", "LIBRARIAN", "ADMIN"] } },
          select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, lastLoginAt: true },
          orderBy: [{ role: "asc" }, { name: "asc" }],
        }),
      ]);
      return jsonOk({ schoolConfig, teachers, leaves, payrolls: [], staffUsers, salaryHidden: true });
    }

    const [schoolConfig, teachers, leaves, payrolls, staffUsers] = await Promise.all([
      prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      prisma.teacherProfile.findMany({
        include: { user: { select: { name: true, email: true, phone: true, isActive: true } } },
        orderBy: { employeeId: "asc" },
      }),
      prisma.staffLeave.findMany({
        include: {
          teacher: { include: { user: { select: { name: true } } } },
          substitute: { select: { id: true, user: { select: { name: true } } } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.payrollRecord.findMany({
        include: {
          teacher: { include: { user: { select: { name: true } } } },
        },
        orderBy: [{ month: "desc" }, { teacherId: "asc" }],
      }),
      session.role === "ADMIN"
        ? prisma.user.findMany({
            where: { role: { in: ["PRINCIPAL", "ACCOUNTANT", "LIBRARIAN", "ADMIN"] } },
            select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, lastLoginAt: true },
            orderBy: [{ role: "asc" }, { name: "asc" }],
          })
        : Promise.resolve([]),
    ]);

    if (format === "neft_csv") {
      const csv = toCsv(
        [
          "EmpID",
          "StaffName",
          "Month",
          "BankAccount",
          "IFSC",
          "PAN",
          "Basic",
          "DA",
          "HRA",
          "EPF",
          "PT",
          "TDS",
          "NetPay",
          "Status",
        ],
        payrolls.map((p) => [
          p.teacher.employeeId,
          p.teacher.user.name,
          p.month,
          p.teacher.bankAccount || "",
          p.teacher.ifscCode || "",
          p.teacher.panNumber || "",
          p.baseSalary,
          p.daAllowance,
          p.hraAllowance,
          p.epfDeduction,
          p.professionalTax,
          p.tdsDeduction,
          p.netPay,
          p.status,
        ])
      );
      await recordAudit(
        session,
        "PAYROLL_NEFT_CSV_EXPORTED",
        "PayrollRecord",
        null,
        `Exported Staff Salary & Bank NEFT Payroll CSV (${payrolls.length} payroll row(s)).`,
        { operation: "EXPORT", riskLevel: "HIGH" }
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="neft-salary-sheet.csv"',
        },
      });
    }

    return jsonOk({ schoolConfig, teachers, leaves, payrolls, staffUsers });
  } catch (err) {
    console.error("GET /api/hr error:", err);
    return jsonError("Failed to fetch HR & payroll data.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("hr")([
    "PRINCIPAL",
    "ADMIN",
    "ACCOUNTANT",
    "TEACHER",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    if (action === "request_leave") {
      const teacherId =
        session.role === "TEACHER"
          ? session.teacherProfileId
          : String(body.teacherId || "");
      const leaveType = String(body.leaveType || "CL");
      const startDate = String(body.startDate || "");
      const endDate = String(body.endDate || "");
      const reason = String(body.reason || "").trim();
      const substituteId = body.substituteId ? String(body.substituteId) : null;

      if (!teacherId || !isISODate(startDate) || !isISODate(endDate) || !reason) {
        return jsonError("Teacher, valid YYYY-MM-DD dates, and reason are required.", 400);
      }
      if (endDate < startDate) {
        return jsonError("Leave end date cannot be before start date.", 400);
      }
      if (!["CL", "SL", "EL", "LOP"].includes(leaveType)) {
        return jsonError("Leave type must be CL, SL, EL or LOP.", 400);
      }
      if (substituteId && substituteId === teacherId) {
        return jsonError("A teacher cannot be their own substitute.", 400);
      }
      const teacherExists = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, select: { id: true } });
      if (!teacherExists) return jsonError("Staff profile not found.", 404);
      if (substituteId) {
        const subExists = await prisma.teacherProfile.findUnique({ where: { id: substituteId }, select: { id: true } });
        if (!subExists) return jsonError("Substitute teacher not found.", 404);
      }
      const overlapping = await prisma.staffLeave.findFirst({
        where: {
          teacherId,
          status: { in: ["PENDING", "APPROVED"] },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      });
      if (overlapping) {
        return jsonError(
          `This overlaps an existing ${overlapping.status.toLowerCase()} leave (${overlapping.startDate} to ${overlapping.endDate}).`,
          409
        );
      }

      const leave = await prisma.staffLeave.create({
        data: {
          teacherId,
          leaveType,
          startDate,
          endDate,
          reason,
          substituteId,
          status: "PENDING",
        },
        include: {
          teacher: { include: { user: { select: { name: true } } } },
        },
      });
      await recordAudit(
        session,
        "LEAVE_REQUESTED",
        "StaffLeave",
        leave.id,
        `Leave requested for ${leave.teacher.user.name} (${leaveType}: ${startDate} to ${endDate}): ${reason}`,
        { operation: "CREATE", after: { leaveType, startDate, endDate, status: "PENDING" } }
      );
      return jsonOk({ leave }, 201);
    }

    if (session.role !== "PRINCIPAL" && session.role !== "ADMIN" && session.role !== "ACCOUNTANT") {
      return jsonError("Only Principal, Admin, or Accountant can perform this HR action.", 403);
    }

    if (action === "create_staff") {
      if (session.role !== "ADMIN") {
        return jsonError("Only Owner / Admin can onboard staff and set salaries.", 403);
      }
      const name = String(body.name || "").trim().slice(0, 100);
      const email = String(body.email || "").trim().toLowerCase();
      const baseSalary =
        body.baseSalary === undefined || body.baseSalary === null || body.baseSalary === ""
          ? 35000
          : parseMoney(body.baseSalary);
      if (baseSalary === null) {
        return jsonError("Base salary must be a positive amount (up to ₹1,00,00,000).", 400);
      }
      const daAllowance =
        body.daAllowance === undefined || body.daAllowance === null || body.daAllowance === ""
          ? Math.round(baseSalary * 0.17)
          : parseMoney(body.daAllowance, { allowZero: true });
      const hraAllowance =
        body.hraAllowance === undefined || body.hraAllowance === null || body.hraAllowance === ""
          ? Math.round(baseSalary * 0.15)
          : parseMoney(body.hraAllowance, { allowZero: true });
      if (daAllowance === null || hraAllowance === null) {
        return jsonError("DA and HRA allowances cannot be negative.", 400);
      }
      if (!name || !isValidEmail(email)) {
        return jsonError("Valid staff name and email address are required.", 400);
      }
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        return jsonError("A user with this email already exists.", 409);
      }

      const existingIds = await prisma.teacherProfile.findMany({
        where: { employeeId: { startsWith: "EMP-JH-" } },
        select: { employeeId: true },
      });
      const maxEmp = existingIds.reduce((m, r) => {
        const n = parseInt(r.employeeId.slice("EMP-JH-".length), 10);
        return Number.isFinite(n) && n > m ? n : m;
      }, 100);
      const employeeId = `EMP-JH-${maxEmp + 1}`;

      const tempPassword = generateTempPassword();
      const teacher = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name,
            email,
            phone: body.phone ? String(body.phone).trim() : null,
            role: "TEACHER",
            passwordHash: hashPassword(tempPassword),
            mustChangePassword: true,
          },
        });
        return tx.teacherProfile.create({
          data: {
            userId: user.id,
            employeeId,
            department: String(body.department || "General"),
            designation: String(body.designation || "TGT"),
            qualification: String(body.qualification || "B.Ed."),
            baseSalary,
            daAllowance,
            hraAllowance,
            bankAccount: body.bankAccount ? String(body.bankAccount) : null,
            ifscCode: body.ifscCode ? String(body.ifscCode) : null,
            panNumber: body.panNumber ? String(body.panNumber) : null,
            status: "ACTIVE",
          },
          include: { user: { select: { name: true, email: true, phone: true } } },
        });
      });

      await recordAudit(
        session,
        "STAFF_CREATED",
        "TeacherProfile",
        teacher.id,
        `Onboarded ${name} (${employeeId}).`
      );

      return jsonOk({ teacher, tempPassword }, 201);
    }

    if (action === "create_office_user") {
      if (session.role !== "ADMIN") {
        return jsonError("Only Owner / Admin can create non-teaching staff accounts.", 403);
      }
      const name = String(body.name || "").trim().slice(0, 100);
      const email = String(body.email || "").trim().toLowerCase();
      const role = String(body.role || "ACCOUNTANT").toUpperCase();
      if (!["PRINCIPAL", "ACCOUNTANT", "LIBRARIAN", "ADMIN"].includes(role)) {
        return jsonError("Role must be PRINCIPAL, ACCOUNTANT, LIBRARIAN, or ADMIN.", 400);
      }
      if (!name || !isValidEmail(email)) {
        return jsonError("Valid name and email are required.", 400);
      }
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) return jsonError("A user with this email already exists.", 409);

      const tempPassword = generateTempPassword();
      const createdUser = await prisma.user.create({
        data: {
          name,
          email,
          phone: body.phone ? String(body.phone).trim().slice(0, 24) : null,
          role,
          passwordHash: hashPassword(tempPassword),
          mustChangePassword: true,
        },
        select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, lastLoginAt: true },
      });
      await recordAudit(
        session,
        "STAFF_USER_CREATED",
        "User",
        createdUser.id,
        `Created ${role} account for ${name} (${email}).`,
        { operation: "CREATE", after: { name, email, role } }
      );
      return jsonOk({ staffUser: createdUser, tempPassword }, 201);
    }

    if (action === "generate_payroll") {
      if (session.role !== "ADMIN" && session.role !== "ACCOUNTANT") {
        return jsonError("Payroll generation is restricted to Owner / Admin and Accountant.", 403);
      }
      const month = String(body.month || new Date().toISOString().slice(0, 7));
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return jsonError("Month must be valid YYYY-MM (01-12).", 400);
      const activeTeachers = await prisma.teacherProfile.findMany({ where: { status: "ACTIVE" } });
      const existing = await prisma.payrollRecord.findMany({ where: { month }, select: { teacherId: true, status: true } });
      const paidIds = new Set(existing.filter((e) => e.status === "PAID").map((e) => e.teacherId));

      // Unpaid (LOP) leave approved in this month
      const [y, m] = month.split("-").map(Number);
      const daysInMonth = new Date(y, m, 0).getDate();
      const monthStart = `${month}-01`;
      const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;
      const lopLeaves = await prisma.staffLeave.findMany({
        where: { status: "APPROVED", leaveType: "LOP", startDate: { lte: monthEnd }, endDate: { gte: monthStart } },
      });
      const lopDays = (tid: string) =>
        lopLeaves
          .filter((l) => l.teacherId === tid)
          .reduce((t, l) => {
            const s0 = l.startDate < monthStart ? monthStart : l.startDate;
            const e0 = l.endDate > monthEnd ? monthEnd : l.endDate;
            return t + Math.max(0, Math.round((new Date(e0).getTime() - new Date(s0).getTime()) / 86400000) + 1);
          }, 0);

      // Jharkhand Professional Tax: annual slab, deducted monthly (annual / 12)
      const jharkhandPtMonthly = (monthlyGross: number) => {
        const annual = monthlyGross * 12;
        const yearly = annual <= 300000 ? 0 : annual <= 500000 ? 1200 : annual <= 800000 ? 1800 : annual <= 1000000 ? 2100 : 2500;
        return Math.round((yearly / 12) * 100) / 100;
      };
      const r2 = (n: number) => Math.round(n * 100) / 100;

      const toWrite = activeTeachers.filter((t) => !paidIds.has(t.id)); // never change a payslip already PAID
      await prisma.$transaction(
        toWrite.map((t) => {
          const gross = t.baseSalary + t.daAllowance + t.hraAllowance;
          const epf = Math.round(t.baseSalary * 0.12);
          const pt = jharkhandPtMonthly(gross);
          const tds = t.baseSalary >= 45000 ? 1500 : t.baseSalary >= 35000 ? 500 : 0;
          const lop = lopDays(t.id);
          const lopDeduction = r2((gross / daysInMonth) * lop);
          const netPay = Math.max(0, r2(gross - epf - pt - tds - lopDeduction));
          const data = {
            baseSalary: t.baseSalary,
            daAllowance: t.daAllowance,
            hraAllowance: t.hraAllowance,
            epfDeduction: epf,
            professionalTax: pt,
            tdsDeduction: tds,
            lopDeduction,
            netPay,
            notes: `Payroll ${month}: EPF 12% of basic, Jharkhand PT slab ₹${pt}/month${lop ? `, ${lop} day(s) unpaid leave` : ""}`,
          };
          return prisma.payrollRecord.upsert({
            where: { teacherId_month: { teacherId: t.id, month } },
            update: data,
            create: { teacherId: t.id, month, status: "PENDING", ...data },
          });
        })
      );
      await recordAudit(
        session,
        "PAYROLL_GENERATED",
        "PayrollRecord",
        month,
        `Generated payroll for ${toWrite.length} staff (${month})${paidIds.size ? `; ${paidIds.size} already-paid payslips left unchanged` : ""}.`
      );

      return jsonOk({ ok: true, count: activeTeachers.length });
    }

    return jsonError("Unsupported HR action.", 400);
  } catch (err) {
    console.error("POST /api/hr error:", err);
    return jsonError("Failed to process HR request.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = await forModule("hr")([
    "PRINCIPAL",
    "ADMIN",
    "ACCOUNTANT",
    "TEACHER",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    if (action === "edit_staff") {
      if (session.role !== "ADMIN" && session.role !== "PRINCIPAL") {
        await recordAudit(session, "PERMISSION_LIMIT_DENIED", "TeacherProfile", String(body.id || ""), `Blocked ${session.role} from editing staff profile.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError("Only Owner / Admin or Principal can edit staff and teacher details.", 403);
      }
      const id = String(body.id || "").trim();
      if (!id) return jsonError("Teacher ID is required.", 400);

      const existing = await prisma.teacherProfile.findUnique({
        where: { id },
        include: { user: { select: { id: true, name: true, email: true, phone: true, isActive: true } } },
      });
      if (!existing) return jsonError("Faculty / teacher profile not found.", 404);

      const touchesFinancial =
        body.baseSalary !== undefined ||
        body.daAllowance !== undefined ||
        body.hraAllowance !== undefined ||
        body.bankAccount !== undefined ||
        body.ifscCode !== undefined ||
        body.panNumber !== undefined;

      if (session.role === "PRINCIPAL" && touchesFinancial) {
        await recordAudit(session, "PERMISSION_LIMIT_DENIED", "TeacherProfile", id, `Blocked Principal from editing salary/bank/PAN for ${existing.user.name}.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError("Salary, allowance, bank account & PAN details can only be edited by Owner / Admin.", 403);
      }

      const nextName = body.name !== undefined ? String(body.name || "").trim().slice(0, 100) : existing.user.name;
      if (!nextName || nextName.length < 2) {
        return jsonError("Staff name must be at least 2 characters.", 400);
      }
      const nextPhone = body.phone !== undefined ? (String(body.phone || "").trim().slice(0, 24) || null) : existing.user.phone;
      const nextDept = body.department !== undefined ? (String(body.department || "").trim().slice(0, 80) || existing.department) : existing.department;
      const nextDesig = body.designation !== undefined ? (String(body.designation || "").trim().slice(0, 60) || existing.designation) : existing.designation;
      const nextQual = body.qualification !== undefined ? (String(body.qualification || "").trim().slice(0, 120) || existing.qualification) : existing.qualification;
      const nextStatus = body.status !== undefined ? String(body.status || "").toUpperCase() : existing.status;
      if (!["ACTIVE", "ON_LEAVE", "INACTIVE"].includes(nextStatus)) {
        return jsonError("Invalid staff status (use ACTIVE, ON_LEAVE, or INACTIVE).", 400);
      }

      const parseBal = (v: unknown, fallback: number) => {
        if (v === undefined || v === null || v === "") return fallback;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 && n <= 90 ? Math.round(n) : NaN;
      };
      const nextCl = parseBal(body.clBalance, existing.clBalance);
      const nextSl = parseBal(body.slBalance, existing.slBalance);
      const nextEl = parseBal(body.elBalance, existing.elBalance);
      if (Number.isNaN(nextCl) || Number.isNaN(nextSl) || Number.isNaN(nextEl)) {
        return jsonError("Leave balances (CL/SL/EL) must be between 0 and 90.", 400);
      }

      let nextBase = existing.baseSalary;
      let nextDa = existing.daAllowance;
      let nextHra = existing.hraAllowance;
      let nextBank = existing.bankAccount;
      let nextIfsc = existing.ifscCode;
      let nextPan = existing.panNumber;
      let nextActive = existing.user.isActive;

      if (session.role === "ADMIN") {
        if (body.baseSalary !== undefined) {
          const parsed = parseMoney(body.baseSalary);
          if (parsed === null) return jsonError("Base salary must be a positive amount.", 400);
          nextBase = parsed;
        }
        if (body.daAllowance !== undefined) {
          const parsed = parseMoney(body.daAllowance, { allowZero: true });
          if (parsed === null) return jsonError("DA allowance cannot be negative.", 400);
          nextDa = parsed;
        }
        if (body.hraAllowance !== undefined) {
          const parsed = parseMoney(body.hraAllowance, { allowZero: true });
          if (parsed === null) return jsonError("HRA allowance cannot be negative.", 400);
          nextHra = parsed;
        }
        if (body.bankAccount !== undefined) {
          nextBank = String(body.bankAccount || "").trim().slice(0, 32) || null;
        }
        if (body.ifscCode !== undefined) {
          nextIfsc = String(body.ifscCode || "").trim().toUpperCase().slice(0, 16) || null;
        }
        if (body.panNumber !== undefined) {
          nextPan = String(body.panNumber || "").trim().toUpperCase().slice(0, 16) || null;
        }
        if (body.isActive !== undefined && existing.user.id !== session.id) {
          nextActive = Boolean(body.isActive);
        }
      }

      const compOrBankChanged =
        nextBase !== existing.baseSalary ||
        nextDa !== existing.daAllowance ||
        nextHra !== existing.hraAllowance ||
        nextBank !== existing.bankAccount ||
        nextIfsc !== existing.ifscCode;

      const updated = await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: existing.user.id },
          data: { name: nextName, phone: nextPhone, isActive: nextActive },
        });
        return tx.teacherProfile.update({
          where: { id },
          data: {
            department: nextDept,
            designation: nextDesig,
            qualification: nextQual,
            status: nextStatus,
            clBalance: nextCl,
            slBalance: nextSl,
            elBalance: nextEl,
            baseSalary: nextBase,
            daAllowance: nextDa,
            hraAllowance: nextHra,
            bankAccount: nextBank,
            ifscCode: nextIfsc,
            panNumber: nextPan,
          },
          include: { user: { select: { name: true, email: true, phone: true, isActive: true } } },
        });
      });

      await recordAudit(
        session,
        "STAFF_UPDATED",
        "TeacherProfile",
        id,
        `Updated faculty details for ${updated.user.name} (${existing.employeeId}).`,
        {
          operation: "UPDATE",
          riskLevel: compOrBankChanged ? "HIGH" : "NORMAL",
          before: {
            name: existing.user.name,
            department: existing.department,
            designation: existing.designation,
            qualification: existing.qualification,
            status: existing.status,
            baseSalary: existing.baseSalary,
          },
          after: {
            name: nextName,
            department: nextDept,
            designation: nextDesig,
            qualification: nextQual,
            status: nextStatus,
            baseSalary: nextBase,
          },
        }
      );

      if (session.role === "PRINCIPAL") {
        const { baseSalary: _b, daAllowance: _d, hraAllowance: _h, bankAccount: _bk, ifscCode: _i, panNumber: _p, ...safeTeacher } = updated;
        void _b; void _d; void _h; void _bk; void _i; void _p;
        return jsonOk({ teacher: safeTeacher });
      }
      return jsonOk({ teacher: updated });
    }

    if (action === "edit_office_user") {
      if (session.role !== "ADMIN") {
        await recordAudit(session, "PERMISSION_LIMIT_DENIED", "User", String(body.userId || ""), `Blocked ${session.role} from editing school staff account.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError("Only Owner / Admin can edit leadership and office staff accounts.", 403);
      }
      const userId = String(body.userId || "").trim();
      if (!userId) return jsonError("Staff user ID is required.", 400);
      const target = await prisma.user.findUnique({ where: { id: userId } });
      if (!target || ["STUDENT", "PARENT", "TEACHER"].includes(target.role)) {
        return jsonError("Non-teaching staff account not found.", 404);
      }
      const nextName = body.name !== undefined ? String(body.name || "").trim().slice(0, 100) : target.name;
      const nextPhone = body.phone !== undefined ? (String(body.phone || "").trim().slice(0, 24) || null) : target.phone;
      const nextRole = body.role !== undefined ? String(body.role || "").toUpperCase() : target.role;
      if (!["PRINCIPAL", "ACCOUNTANT", "LIBRARIAN", "ADMIN"].includes(nextRole)) {
        return jsonError("Invalid staff role.", 400);
      }
      if (userId === session.id && (nextRole !== target.role || body.isActive === false)) {
        return jsonError("Cannot demote or disable your own active Admin account.", 400);
      }
      const nextActive = body.isActive !== undefined && userId !== session.id ? Boolean(body.isActive) : target.isActive;
      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: { name: nextName, phone: nextPhone, role: nextRole, isActive: nextActive,
          ...(target.role !== nextRole || !nextActive ? { passwordChangedAt: new Date() } : {}),
          ...(target.role !== nextRole ? { blockedModules: "" } : {}),
        },
        select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, lastLoginAt: true },
      });
      await recordAudit(
        session,
        "STAFF_USER_UPDATED",
        "User",
        userId,
        `Updated staff account ${updatedUser.email} (Role: ${nextRole}, Active: ${nextActive}).`,
        {
          operation: "UPDATE",
          riskLevel: nextRole !== target.role || nextActive !== target.isActive ? "HIGH" : "NORMAL",
          before: { name: target.name, phone: target.phone, role: target.role, isActive: target.isActive },
          after: { name: nextName, phone: nextPhone, role: nextRole, isActive: nextActive },
        }
      );
      return jsonOk({ staffUser: updatedUser });
    }

    if (action === "review_leave") {
      if (session.role !== "ADMIN" && session.role !== "PRINCIPAL") {
        return jsonError("Only Owner / Admin or Principal can approve or reject staff leaves.", 403);
      }
      const id = String(body.id || "");
      const status = String(body.status || "");
      if (!id || !["APPROVED", "REJECTED"].includes(status)) {
        return jsonError("Valid leave id and status are required.", 400);
      }

      const existingLeave = await prisma.staffLeave.findUnique({
        where: { id },
        include: { teacher: true },
      });
      if (!existingLeave) {
        return jsonError("Leave request not found.", 404);
      }
      if (existingLeave.status !== "PENDING") {
        return jsonError(
          `Leave request is already ${existingLeave.status}.`,
          409
        );
      }

      const startMs = new Date(existingLeave.startDate).getTime();
      const endMs = new Date(existingLeave.endDate).getTime();
      const days =
        Number.isFinite(startMs) && Number.isFinite(endMs)
          ? Math.max(1, Math.round((endMs - startMs) / 86400000) + 1)
          : 1;

      if (status === "APPROVED") {
        if (
          existingLeave.leaveType === "CL" &&
          existingLeave.teacher.clBalance < days
        ) {
          return jsonError(
            `Insufficient CL balance (${existingLeave.teacher.clBalance} left for ${days} day(s)). Reject or mark as LOP.`,
            400
          );
        }
        if (
          existingLeave.leaveType === "SL" &&
          existingLeave.teacher.slBalance < days
        ) {
          return jsonError(
            `Insufficient SL balance (${existingLeave.teacher.slBalance} left for ${days} day(s)). Reject or mark as LOP.`,
            400
          );
        }
        if (
          existingLeave.leaveType === "EL" &&
          existingLeave.teacher.elBalance < days
        ) {
          return jsonError(
            `Insufficient EL balance (${existingLeave.teacher.elBalance} left for ${days} day(s)). Reject or mark as LOP.`,
            400
          );
        }
      }

      const leave = await prisma.$transaction(async (tx) => {
        const claimed = await tx.staffLeave.updateMany({
          where: { id, status: "PENDING" },
          data: {
            status,
            substituteId: body.substituteId ? String(body.substituteId) : undefined,
            reviewedById: session.id,
          },
        });
        if (claimed.count !== 1) return null;

        if (status === "APPROVED") {
          if (existingLeave.leaveType === "CL") {
            await tx.teacherProfile.update({
              where: { id: existingLeave.teacherId },
              data: { clBalance: Math.max(0, existingLeave.teacher.clBalance - days) },
            });
          } else if (existingLeave.leaveType === "SL") {
            await tx.teacherProfile.update({
              where: { id: existingLeave.teacherId },
              data: { slBalance: Math.max(0, existingLeave.teacher.slBalance - days) },
            });
          } else if (existingLeave.leaveType === "EL") {
            await tx.teacherProfile.update({
              where: { id: existingLeave.teacherId },
              data: { elBalance: Math.max(0, existingLeave.teacher.elBalance - days) },
            });
          }
        }
        return tx.staffLeave.findUnique({ where: { id } });
      });
      if (!leave) {
        return jsonError("Leave request was already reviewed.", 409);
      }

      await recordAudit(
        session,
        "LEAVE_REVIEWED",
        "StaffLeave",
        id,
        `Marked ${existingLeave.leaveType} leave (${days}d) ${status}.`
      );
      return jsonOk({ leave });
    }

    if (action === "pay_payroll") {
      if (session.role !== "ADMIN" && session.role !== "ACCOUNTANT") {
        return jsonError("Payroll disbursement is restricted to Owner / Admin and Accountant.", 403);
      }
      const id = String(body.id || "");
      if (!id) return jsonError("Payroll record id is required.", 400);
      const existingPr = await prisma.payrollRecord.findUnique({ where: { id } });
      if (!existingPr) return jsonError("Payroll record not found.", 404);
      if (existingPr.status === "PAID") {
        return jsonError("This payslip has already been marked PAID.", 409);
      }
      const claimed = await prisma.payrollRecord.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "PAID", paidAt: new Date() },
      });
      if (claimed.count !== 1) {
        return jsonError("This payslip has already been marked PAID.", 409);
      }
      const payroll = await prisma.payrollRecord.findUniqueOrThrow({ where: { id } });
      await recordAudit(
        session,
        "PAYROLL_DISBURSED",
        "PayrollRecord",
        id,
        `Disbursed ₹${payroll.netPay} for ${payroll.month}.`
      );
      return jsonOk({ payroll });
    }

    return jsonError("Unsupported HR patch action.", 400);
  } catch (err) {
    console.error("PATCH /api/hr error:", err);
    return jsonError("Failed to update HR record.", 500);
  }
}
