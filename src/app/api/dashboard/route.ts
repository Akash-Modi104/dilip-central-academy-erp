import { canOpen } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { paperRecordedTotal } from "@/lib/fee-card";
import { jsonError, jsonOk, requireSession } from "@/lib/api-utils";
import { invoiceNetPayable, todayISO } from "@/lib/format";
import { compareClassNames } from "@/lib/validation";
import { withCurrentFeeReminderMessage } from "@/lib/fee-reminders";

export async function GET() {
  const { session, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  try {
    const today = todayISO();
    const dayNames = [
      "SUNDAY",
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
      "SATURDAY",
    ];
    const todayDay = dayNames[new Date(today).getUTCDay()];

    const audienceFilter =
      session.role === "ADMIN" || session.role === "PRINCIPAL"
        ? undefined
        : { in: ["ALL", `${session.role}S`] };

    const [schoolConfig, announcements, upcomingHolidays] = await Promise.all([
      prisma.schoolConfig.findUnique({ where: { id: "default" } }),
      prisma.announcement.findMany({
        where: audienceFilter ? { audience: audienceFilter } : undefined,
        include: { author: { select: { name: true, role: true } } },
        orderBy: { publishedAt: "desc" },
        take: 5,
      }),
      prisma.holiday.findMany({
        where: { date: { gte: today } },
        orderBy: { date: "asc" },
        take: 4,
      }),
    ]);

    const identity = schoolConfig && { schoolName: schoolConfig.schoolName, academicSession: schoolConfig.academicSession, udiseCode: schoolConfig.udiseCode };
    if (!canOpen(session, "announcements")) announcements.length = 0;
    if (!canOpen(session, "front-office")) upcomingHolidays.length = 0;
    if (session.role === "ADMIN") {
      const todayStart = new Date(`${today}T00:00:00.000+05:30`);
      const [
        totalStudents,
        totalTeachers,
        pendingAdmissions,
        pendingLeaves,
        pendingFeeApprovals,
        openGatePasses,
        todayAttendance,
        invoices,
        todayPayments,
        todayReversedPayments,
        todayRefunds,
        expenses,
        payrolls,
        upcomingExams,
        classrooms,
        issuedBooks,
        overdueBooks,
        transportRiders,
        advanceAgg,
        staffUsers,
      ] = await Promise.all([
        prisma.studentProfile.count({ where: { enrollmentStatus: "ACTIVE" } }),
        prisma.teacherProfile.count({ where: { status: "ACTIVE" } }),
        prisma.admissionApplication.count({ where: { status: { in: ["PENDING", "TEST_SCHEDULED"] } } }),
        prisma.staffLeave.count({ where: { status: "PENDING" } }),
        prisma.feeApproval.count({ where: { status: "PENDING" } }),
        prisma.gatePass.count({ where: { outTime: null } }),
        prisma.attendance.findMany({ where: { date: today } }),
        prisma.invoice.findMany({ where: { status: { not: "VOID" } } }),
        prisma.payment.findMany({
          where: {
            status: "ACTIVE",
            method: { notIn: ["ADVANCE_CREDIT", "PAPER_RECORD"] },
            OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }],
            paidAt: { gte: todayStart },
          },
          select: { amount: true, advanceCredited: true, method: true },
        }),
        prisma.payment.findMany({
          where: { status: "REVERSED", reversedAt: { gte: todayStart } },
          select: { amount: true, advanceCredited: true },
        }),
        prisma.refund.findMany({
          where: { kind: "WALLET_REFUND", createdAt: { gte: todayStart } },
          select: { amount: true, method: true },
        }),
        prisma.expenseRecord.findMany(),
        prisma.payrollRecord.findMany({ select: { status: true, netPay: true } }),
        prisma.exam.findMany({
          where: { status: "SCHEDULED" },
          include: { classroom: true, subject: true },
          orderBy: { examDate: "asc" },
          take: 5,
        }),
        prisma.classroom.findMany({
          include: { _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } } },
        }),
        prisma.libraryIssue.count({ where: { status: { in: ["ISSUED", "OVERDUE"] } } }),
        prisma.libraryIssue.count({ where: { status: "OVERDUE" } }),
        prisma.studentProfile.count({ where: { enrollmentStatus: "ACTIVE", transportRouteId: { not: null } } }),
        prisma.studentProfile.aggregate({ where: { advanceCredit: { gt: 0 } }, _sum: { advanceCredit: true } }),
        prisma.user.count({ where: { role: { notIn: ["STUDENT", "PARENT"] }, isActive: true } }),
      ]);

      const grossBilled = Math.round(invoices.reduce((s, inv) => s + inv.amount, 0) * 100) / 100;
      const totalConcessions = Math.round(invoices.reduce((s, inv) => s + inv.discount, 0) * 100) / 100;
      const totalLateFines = Math.round(invoices.reduce((s, inv) => s + inv.lateFine, 0) * 100) / 100;
      const totalBilled = invoices.reduce((s, inv) => s + invoiceNetPayable(inv), 0);
      const paperRecorded = await paperRecordedTotal();
      const totalCollected = Math.round((invoices.reduce((s, inv) => s + inv.paidAmount, 0) - paperRecorded) * 100) / 100;
      const outstandingFees = Math.max(0, Math.round((totalBilled - totalCollected - paperRecorded) * 100) / 100);
      const overdueInvoices = invoices.filter(
        (inv) => inv.status !== "PAID" && inv.status !== "WAIVED" && inv.dueDate < today && invoiceNetPayable(inv) > inv.paidAmount
      );
      const overdueAmount = overdueInvoices.reduce((s, inv) => s + Math.max(0, invoiceNetPayable(inv) - inv.paidAmount), 0);
      const todayCollected = todayPayments.reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayCash = todayPayments.filter((p) => p.method === "CASH").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayUpi = todayPayments.filter((p) => p.method === "UPI").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayBank = todayPayments.filter((p) => p.method === "BANK_TRANSFER").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayCheque = todayPayments.filter((p) => p.method === "CHEQUE" || p.method === "DD").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayCard = todayPayments.filter((p) => p.method === "CARD").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayExpensesList = expenses.filter((e) => e.expenseDate === today);
      const todayExpenses = todayExpensesList.reduce((s, e) => s + e.amount, 0);
      const todayCashExpenses = todayExpensesList.filter((e) => e.method === "CASH").reduce((s, e) => s + e.amount, 0);
      const todayCashRefunds = todayRefunds.filter((r) => r.method === "CASH").reduce((s, r) => s + r.amount, 0);
      const netCashInDrawerToday = Math.round((todayCash - todayCashExpenses - todayCashRefunds) * 100) / 100;
      const todayReversedCount = todayReversedPayments.length;
      const todayReversedAmount = todayReversedPayments.reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
      const payrollPaid = payrolls.filter((p) => p.status === "PAID").reduce((s, p) => s + p.netPay, 0);
      const payrollPending = payrolls.filter((p) => p.status === "PENDING").reduce((s, p) => s + p.netPay, 0);
      const netSurplus = Math.round(totalCollected - totalExpenses - payrollPaid);
      const collectionRatePct = totalBilled > 0 ? Math.round(((totalCollected + paperRecorded) / totalBilled) * 100) : 0;
      const presentCount = todayAttendance.filter(
        (a) => a.status === "PRESENT" || a.status === "LATE" || a.status === "HALF_DAY"
      ).length;
      const absentCount = todayAttendance.filter((a) => a.status === "ABSENT").length;
      const lateCount = todayAttendance.filter((a) => a.status === "LATE").length;
      const halfDayCount = todayAttendance.filter((a) => a.status === "HALF_DAY").length;
      const attendanceRate =
        todayAttendance.length > 0
          ? Math.round((presentCount / todayAttendance.length) * 100)
          : null;
      const classesMarkedToday = new Set(todayAttendance.map((a) => a.classroomId)).size;
      const seatCapacity = classrooms.reduce((s, c) => s + c.capacity, 0);
      const seatUtilizationPct = seatCapacity > 0 ? Math.round((totalStudents / seatCapacity) * 100) : 0;
      classrooms.sort((a, b) => compareClassNames(a.name, b.name));

      return jsonOk({
        role: "ADMIN",
        schoolConfig,
        stats: {
          totalStudents,
          totalTeachers,
          staffUsers,
          pendingAdmissions,
          pendingLeaves,
          pendingFeeApprovals,
          openGatePasses,
          attendanceRate,
          attendanceMarkedToday: todayAttendance.length,
          presentCount,
          absentCount,
          lateCount,
          halfDayCount,
          classesMarkedToday,
          grossBilled,
          totalConcessions,
          totalLateFines,
          totalBilled,
          totalCollected,
          paperRecorded,
          collectionRatePct,
          activeInvoiceCount: invoices.length,
          todayCollected,
          todayTxCount: todayPayments.length,
          todayCash,
          todayUpi,
          todayBank,
          todayCheque,
          todayCard,
          todayExpenses,
          todayCashExpenses,
          todayCashRefunds,
          netCashInDrawerToday,
          todayReversedCount,
          todayReversedAmount,
          outstandingFees,
          overdueInvoicesCount: overdueInvoices.length,
          overdueAmount,
          totalExpenses,
          expenseCount: expenses.length,
          payrollPaid,
          payrollPending,
          netSurplus,
          advanceWallets: advanceAgg._sum.advanceCredit || 0,
          classroomCount: classrooms.length,
          seatCapacity,
          seatUtilizationPct,
          issuedBooks,
          overdueBooks,
          transportRiders,
        },
        upcomingExams,
        upcomingHolidays,
        announcements,
        classrooms,
      });
    }

    // PRINCIPAL: Academic, Student, Exam, Leave, Certificate & Ops overview ONLY — zero financial/salary data
    if (session.role === "PRINCIPAL") {
      const [
        totalStudents,
        totalTeachers,
        pendingAdmissions,
        pendingLeaves,
        openGatePasses,
        todayAttendance,
        upcomingExams,
        publishedExamsCount,
        classrooms,
        issuedBooks,
        overdueBooks,
        certificatesCount,
      ] = await Promise.all([
        prisma.studentProfile.count({ where: { enrollmentStatus: "ACTIVE" } }),
        prisma.teacherProfile.count({ where: { status: "ACTIVE" } }),
        prisma.admissionApplication.count({ where: { status: { in: ["PENDING", "TEST_SCHEDULED"] } } }),
        prisma.staffLeave.count({ where: { status: "PENDING" } }),
        prisma.gatePass.count({ where: { outTime: null } }),
        prisma.attendance.findMany({ where: { date: today } }),
        prisma.exam.findMany({
          where: { status: "SCHEDULED" },
          include: { classroom: true, subject: true },
          orderBy: { examDate: "asc" },
          take: 5,
        }),
        prisma.exam.count({ where: { status: "PUBLISHED" } }),
        prisma.classroom.findMany({
          include: { _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } } },
        }),
        prisma.libraryIssue.count({ where: { status: { in: ["ISSUED", "OVERDUE"] } } }),
        prisma.libraryIssue.count({ where: { status: "OVERDUE" } }),
        prisma.certificate.count({ where: { status: "ACTIVE" } }),
      ]);

      const presentCount = todayAttendance.filter(
        (a) => a.status === "PRESENT" || a.status === "LATE" || a.status === "HALF_DAY"
      ).length;
      const attendanceRate =
        todayAttendance.length > 0
          ? Math.round((presentCount / todayAttendance.length) * 100)
          : null;
      const classesMarkedToday = new Set(todayAttendance.map((a) => a.classroomId)).size;
      const seatCapacity = classrooms.reduce((s, c) => s + c.capacity, 0);
      const seatUtilizationPct = seatCapacity > 0 ? Math.round((totalStudents / seatCapacity) * 100) : 0;
      classrooms.sort((a, b) => compareClassNames(a.name, b.name));

      const academicConfig = schoolConfig
        ? {
            schoolName: schoolConfig.schoolName,
            tagline: schoolConfig.tagline,
            board: schoolConfig.board,
            udiseCode: schoolConfig.udiseCode,
            academicSession: schoolConfig.academicSession,
          }
        : null;

      return jsonOk({
        role: "PRINCIPAL",
        schoolConfig: academicConfig,
        stats: {
          totalStudents,
          totalTeachers,
          pendingAdmissions,
          pendingLeaves,
          openGatePasses,
          attendanceRate,
          attendanceMarkedToday: todayAttendance.length,
          classesMarkedToday,
          classroomCount: classrooms.length,
          seatCapacity,
          seatUtilizationPct,
          upcomingExamsCount: upcomingExams.length,
          publishedExamsCount,
          issuedBooks,
          overdueBooks,
          certificatesCount,
        },
        upcomingExams: canOpen(session, "exams") ? upcomingExams : [],
        upcomingHolidays,
        announcements,
        classrooms: canOpen(session, "academics") ? classrooms : [],
      });
    }

    if ((session.role === "ACCOUNTANT" && !canOpen(session, "fees")) ||
        (session.role === "LIBRARIAN" && !canOpen(session, "library"))) {
      return jsonOk({ role: session.role, schoolConfig: identity, stats: {}, upcomingHolidays, announcements });
    }
    if (session.role === "ACCOUNTANT") {
      const todayStart = new Date(`${today}T00:00:00.000+05:30`);
      const [
        todayPayments,
        todayReversedPayments,
        todayExpensesList,
        todayRefundsList,
        todayDepositsList,
        pendingFeeApprovals,
        pendingPayrolls,
      ] = await Promise.all([
        prisma.payment.findMany({
          where: {
            status: "ACTIVE",
            method: { notIn: ["ADVANCE_CREDIT", "PAPER_RECORD"] },
            OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }],
            paidAt: { gte: todayStart },
          },
          select: { amount: true, advanceCredited: true, method: true },
        }),
        prisma.payment.findMany({
          where: { status: "REVERSED", reversedAt: { gte: todayStart } },
          select: { amount: true, advanceCredited: true },
        }),
        prisma.expenseRecord.findMany({
          where: { expenseDate: today },
          select: { amount: true, method: true },
        }),
        prisma.refund.findMany({
          where: { kind: "WALLET_REFUND", createdAt: { gte: todayStart } },
          select: { amount: true, method: true },
        }),
        prisma.bankDeposit.findMany({
          where: { depositDate: today },
          select: { cashAmount: true },
        }),
        prisma.feeApproval.count({ where: { status: "PENDING" } }),
        prisma.payrollRecord.count({ where: { status: "PENDING" } }),
      ]);
      const todayCollected = todayPayments.reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayCash = todayPayments.filter((p) => p.method === "CASH").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayUpi = todayPayments.filter((p) => p.method === "UPI").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayBank = todayPayments.filter((p) => p.method === "BANK_TRANSFER").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayCheque = todayPayments.filter((p) => p.method === "CHEQUE" || p.method === "DD").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayCard = todayPayments.filter((p) => p.method === "CARD").reduce((s, p) => s + p.amount + p.advanceCredited, 0);
      const todayDigital = Math.round((todayUpi + todayBank + todayCheque + todayCard) * 100) / 100;
      const todayCashTxCount = todayPayments.filter((p) => p.method === "CASH").length;
      const todayDigitalTxCount = todayPayments.length - todayCashTxCount;
      const todayExpenses = todayExpensesList.reduce((s, e) => s + e.amount, 0);
      const todayCashExpenses = todayExpensesList.filter((e) => e.method === "CASH").reduce((s, e) => s + e.amount, 0);
      const todayRefunds = todayRefundsList.reduce((s, r) => s + r.amount, 0);
      const todayCashRefunds = todayRefundsList.filter((r) => r.method === "CASH").reduce((s, r) => s + r.amount, 0);
      const todayCashDeposited = todayDepositsList.reduce((s, d) => s + d.cashAmount, 0);
      const netCashInDrawerToday = Math.round((todayCash - todayCashExpenses - todayCashRefunds - todayCashDeposited) * 100) / 100;
      const todayReversedCount = todayReversedPayments.length;
      const todayReversedAmount = todayReversedPayments.reduce((s, p) => s + p.amount + p.advanceCredited, 0);

      return jsonOk({
        role: "ACCOUNTANT",
        schoolConfig: identity,
        stats: {
          todayCollected,
          todayTxCount: todayPayments.length,
          todayCash,
          todayCashTxCount,
          todayUpi,
          todayBank,
          todayCheque,
          todayCard,
          todayDigital,
          todayDigitalTxCount,
          todayExpenses,
          todayExpensesCount: todayExpensesList.length,
          todayCashExpenses,
          todayRefunds,
          todayCashRefunds,
          todayCashDeposited,
          netCashInDrawerToday,
          todayReversedCount,
          todayReversedAmount,
          pendingFeeApprovals,
          pendingPayrolls: canOpen(session, "hr") ? pendingPayrolls : undefined,
          concessionLimit: schoolConfig?.concessionApprovalLimit ?? 500,
          expenseLimit: schoolConfig?.accountantExpenseLimit ?? 5000,
        },
        upcomingHolidays,
        announcements,
      });
    }

    if (session.role === "LIBRARIAN") {
      const [books, issuedCount, overdueIssues] = await Promise.all([
        prisma.libraryBook.findMany(),
        prisma.libraryIssue.count({ where: { status: "ISSUED" } }),
        prisma.libraryIssue.findMany({ where: { status: "OVERDUE" }, select: { dueDate: true } }),
      ]);
      const totalCopies = books.reduce((s, b) => s + b.totalCopies, 0);
      const availableCopies = books.reduce((s, b) => s + b.availableCopies, 0);
      const todayMs = new Date(today).getTime();
      const overdueFineAccrued = overdueIssues.reduce(
        (s, i) => s + Math.max(0, Math.floor((todayMs - new Date(i.dueDate).getTime()) / 86400000)) * 10,
        0
      );
      const utilizationPct = totalCopies > 0 ? Math.round(((totalCopies - availableCopies) / totalCopies) * 100) : 0;
      return jsonOk({
        role: "LIBRARIAN",
        schoolConfig: identity,
        stats: {
          uniqueTitles: books.length,
          totalCopies,
          availableCopies,
          issuedCount,
          overdueCount: overdueIssues.length,
          overdueFineAccrued,
          utilizationPct,
        },
        upcomingHolidays,
        announcements,
      });
    }

    if (session.role === "TEACHER") {
      const teacherId = session.teacherProfileId;
      const [slots, assignedClasses, exams, myLeaves, homeworks] = await Promise.all([
        prisma.timetableSlot.findMany({
          where: { teacherId: teacherId ?? "", dayOfWeek: todayDay },
          include: { classroom: true, subject: true },
          orderBy: { startTime: "asc" },
        }),
        prisma.classSubject.findMany({
          where: { teacherId: teacherId ?? "" },
          include: {
            classroom: { include: { _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } } } },
            subject: true,
          },
        }),
        prisma.exam.findMany({
          where: {
            classroom: {
              classSubjects: { some: { teacherId: teacherId ?? "" } },
            },
          },
          include: { classroom: true, subject: true },
          orderBy: { examDate: "asc" },
          take: 5,
        }),
        prisma.staffLeave.findMany({
          where: { teacherId: teacherId ?? "" },
          orderBy: { createdAt: "desc" },
          take: 4,
        }),
        prisma.homework.count({ where: { teacherId: teacherId ?? "" } }),
      ]);

      if (!canOpen(session, "academics")) { assignedClasses.length = 0; slots.length = 0; }
      if (!canOpen(session, "exams")) exams.length = 0;
      if (!canOpen(session, "hr")) myLeaves.length = 0;
      const uniqueClassMap = new Map(assignedClasses.map((c) => [c.classroomId, c.classroom._count.students]));
      const studentsCount = [...uniqueClassMap.values()].reduce((s, n) => s + n, 0);

      return jsonOk({
        role: "TEACHER",
        schoolConfig: identity,
        stats: {
          assignedClassesCount: uniqueClassMap.size,
          subjectsCount: assignedClasses.length,
          todayClassesCount: slots.length,
          pendingLeavesCount: myLeaves.filter((l) => l.status === "PENDING").length,
          homeworksCount: canOpen(session, "homework") ? homeworks : 0,
          studentsCount,
          examsCount: exams.length,
        },
        todaySlots: slots,
        assignedClasses,
        upcomingExams: exams,
        upcomingHolidays,
        announcements,
      });
    }

    if (session.role === "STUDENT") {
      const studentId = session.studentProfileId;
      const [student, attendances, grades, invoices, slots, feeReminders, homeworks] =
        await Promise.all([
          prisma.studentProfile.findUnique({
            where: { id: studentId ?? "" },
            include: {
              classroom: true,
              transportRoute: true,
              user: { select: { name: true, email: true } },
            },
          }),
          prisma.attendance.findMany({
            where: { studentId: studentId ?? "" },
            orderBy: { date: "desc" },
            take: 30,
          }),
          prisma.grade.findMany({
            where: {
              studentId: studentId ?? "",
              exam: { status: "PUBLISHED" },
            },
            include: { exam: { include: { subject: true } } },
            orderBy: { updatedAt: "desc" },
          }),
          prisma.invoice.findMany({
            where: { studentId: studentId ?? "" },
            orderBy: { dueDate: "asc" },
          }),
          prisma.timetableSlot.findMany({
            where: { classroomId: session.classroomId ?? "", dayOfWeek: todayDay },
            include: {
              subject: true,
              teacher: { include: { user: { select: { name: true } } } },
            },
            orderBy: { startTime: "asc" },
          }),
          prisma.feeReminder.findMany({
            where: { studentId: studentId ?? "" },
            orderBy: { sentAt: "desc" },
            take: 5,
          }),
          prisma.homework.findMany({
            where: { classroomId: session.classroomId ?? "__none__" },
            include: { subject: true },
            orderBy: { dueDate: "asc" },
            take: 4,
          }),
        ]);

      const presentCount = attendances.filter(
        (a) => a.status === "PRESENT" || a.status === "LATE" || a.status === "HALF_DAY"
      ).length;
      const attendanceRate =
        attendances.length > 0
          ? Math.round((presentCount / attendances.length) * 100)
          : 100;

      const avgPct =
        grades.length > 0
          ? Math.round(
              grades.reduce(
                (acc, g) =>
                  acc + (g.isAbsent ? 0 : (g.marksObtained / g.exam.maxMarks) * 100),
                0
              ) / grades.length
            )
          : 0;

      const dueAmount = invoices.reduce(
        (acc, inv) => acc + Math.max(0, invoiceNetPayable(inv) - inv.paidAmount),
        0
      );

      return jsonOk({
        role: "STUDENT",
        schoolConfig: identity,
        student,
        stats: {
          attendanceRate,
          averageScore: avgPct,
          publishedGradesCount: grades.length,
          dueAmount,
        },
        todaySlots: slots,
        recentGrades: grades.slice(0, 5),
        homeworks,
        invoices,
        feeReminders: feeReminders.map(withCurrentFeeReminderMessage),
        upcomingHolidays,
        announcements,
      });
    }

    // PARENT
    const [children, feeReminders] = await Promise.all([
      prisma.studentProfile.findMany({
        where: { id: { in: session.childIds } },
        include: {
          user: { select: { name: true, email: true } },
          classroom: true,
          transportRoute: true,
          attendances: { orderBy: { date: "desc" }, take: 20 },
          grades: {
            where: { exam: { status: "PUBLISHED" } },
            include: { exam: { include: { subject: true } } },
          },
          invoices: true,
        },
      }),
      prisma.feeReminder.findMany({
        where: { studentId: { in: session.childIds } },
        orderBy: { sentAt: "desc" },
        take: 5,
      }),
    ]);

    const childSummaries = children.map((child) => {
      const present = child.attendances.filter(
        (a) => a.status === "PRESENT" || a.status === "LATE" || a.status === "HALF_DAY"
      ).length;
      const attendanceRate =
        child.attendances.length > 0
          ? Math.round((present / child.attendances.length) * 100)
          : 100;
      const avgScore =
        child.grades.length > 0
          ? Math.round(
              child.grades.reduce(
                (sum, g) =>
                  sum + (g.isAbsent ? 0 : (g.marksObtained / g.exam.maxMarks) * 100),
                0
              ) / child.grades.length
            )
          : 0;
      const outstanding = child.invoices.reduce(
        (sum, inv) => sum + Math.max(0, invoiceNetPayable(inv) - inv.paidAmount),
        0
      );
      return {
        id: child.id,
        name: child.user.name,
        admissionNo: child.admissionNo,
        classroom: child.classroom?.name ?? "Unassigned",
        transportRoute: child.transportRoute?.routeName ?? null,
        attendanceRate,
        avgScore,
        outstanding,
        recentGrades: child.grades.slice(0, 3),
      };
    });

    return jsonOk({
      role: "PARENT",
      schoolConfig,
      stats: {
        childrenCount: children.length,
        totalOutstanding: childSummaries.reduce((s, c) => s + c.outstanding, 0),
        avgAttendance:
          childSummaries.length > 0
            ? Math.round(
                childSummaries.reduce((s, c) => s + c.attendanceRate, 0) /
                  childSummaries.length
              )
            : 100,
      },
      children: childSummaries,
      feeReminders: feeReminders.map(withCurrentFeeReminderMessage),
      upcomingHolidays,
      announcements,
    });
  } catch (err) {
    console.error("Dashboard API error:", err);
    return jsonError("Failed to load dashboard.", 500);
  }
}
