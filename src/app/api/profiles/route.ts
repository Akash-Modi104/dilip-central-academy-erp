import { canOpen } from "@/lib/access";
import { teacherClassroomFilter } from "@/lib/classroom-access";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { decisions } from "@/lib/student-history";
import { isISODate } from "@/lib/money";
import { todayISO } from "@/lib/format";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";
import { invoiceNetPayable } from "@/lib/format";
import { r2 } from "@/lib/fee-ledger";
import { recordAudit } from "@/lib/audit";
import { compareClassNames } from "@/lib/validation";
import { canAccessDocumentVault, canViewDocument, loadDocumentContext } from "@/lib/document-auth";

function mapProfileDoc(d: {
  id: string;
  templateCode: string;
  title: string;
  category: string;
  documentNo: string | null;
  issuedBy: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  verificationStatus: string;
  uploadedByName: string;
  verifiedByName: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: d.id,
    templateCode: d.templateCode,
    title: d.title,
    category: d.category,
    documentNo: d.documentNo,
    issuedBy: d.issuedBy,
    fileName: d.fileName,
    mimeType: d.mimeType,
    fileSize: d.fileSize,
    verificationStatus: d.verificationStatus,
    uploadedByName: d.uploadedByName,
    verifiedByName: d.verifiedByName,
    verifiedAt: d.verifiedAt,
    createdAt: d.createdAt,
  };
}

async function getTeacherAllowedClassIds(teacherProfileId: string | null): Promise<string[]> {
  if (!teacherProfileId) return [];
  const rooms = await prisma.classroom.findMany({
    where: teacherClassroomFilter(teacherProfileId), select: { id: true },
  });
  return rooms.map(room => room.id);
}

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("profiles")();
  if (errorResponse) return errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const type = (sp.get("type") || "").toUpperCase();
    const id = (sp.get("id") || "").trim();
    const q = (sp.get("q") || "").trim();
    const role = session.role;

    const leadership = role === "ADMIN" || role === "PRINCIPAL";
    const canSeeStudentMoney = canOpen(session, "fees") && (role === "ADMIN" || role === "ACCOUNTANT");
    const office = leadership || canSeeStudentMoney;
    const studentAccess = role === "LIBRARIAN" ? canOpen(session, "library") :
      role === "ACCOUNTANT" ? (canOpen(session, "fees") || canOpen(session, "transport")) :
      role === "STUDENT" || canOpen(session, "students");
    const canContact = office || role === "TEACHER";
    const canSeeStudentAcademics = role !== "LIBRARIAN" && role !== "ACCOUNTANT";
    const canSeeAttendanceDetail = canOpen(session, "attendance");
    const canSeeStudentSensitiveIds = role === "ADMIN" || role === "PRINCIPAL";
    const isSelfTeacher = (userId: string) => role === "TEACHER" && userId === session.id;

    // -----------------------------------------------------------------
    // SINGLE PROFILE 360° DOSSIER MODE (?type=STUDENT|TEACHER|PRINCIPAL&id=...)
    // -----------------------------------------------------------------
    if (type && id) {
      if (type === "STUDENT") {
        if (!studentAccess) return jsonError("Student profile access is restricted.", 403);
        if (role === "STUDENT" && id !== session.studentProfileId) {
          return jsonError("Students can only view their own 360° profile.", 403);
        }
        if (role === "PARENT" && !session.childIds.includes(id)) {
          return jsonError("Parents can only view their linked children's profiles.", 403);
        }
        const stu = await prisma.studentProfile.findUnique({
          where: { id },
          include: {
            movements: { select: { id:true,kind:true,session: true, fromClass: true, toClass: true, movedAt: true }, orderBy: { movedAt: "desc" } },
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                isActive: true,
                lastLoginAt: true,
                createdAt: true,
              },
            },
            classroom: {
              include: {
                classTeacher: { include: { user: { select: { name: true } } } },
              },
            },
            transportRoute: true,
            parent: { include: { user: { select: { name: true, email: true, phone: true } } } },
          },
        });
        if (!stu) return jsonError("Student profile not found.", 404);

        if (role === "TEACHER") {
          const allowedClasses = await getTeacherAllowedClassIds(session.teacherProfileId);
          if (!stu.classroomId || !allowedClasses.includes(stu.classroomId)) {
            return jsonError("Teachers can only view 360° profiles for students in their assigned classes.", 403);
          }
        }

        const isOwnOrChildFinancial = (role === "STUDENT" && stu.id === session.studentProfileId) || (role === "PARENT" && session.childIds.includes(stu.id));
        const includeMoney = canSeeStudentMoney || isOwnOrChildFinancial;
        const docCtx = await loadDocumentContext(session);
        const canSeeStudentDocs = canOpen(session, "documents") && canAccessDocumentVault(role);

        const [
          attendances,
          grades,
          homeworks,
          certificates,
          libraryIssues,
          gatePasses,
          invoices,
          cautionDeposits,
          auditLogs,
          rawStudentDocs,
        ] = await Promise.all([
          canSeeAttendanceDetail
            ? prisma.attendance.findMany({
                where: { studentId: stu.id },
                include: { classroom: { select: { name: true } } },
                orderBy: { date: "desc" },
                take: 30,
              })
            : Promise.resolve([]),
          canOpen(session, "exams")
            ? prisma.grade.findMany({
                where: { studentId: stu.id },
                include: {
                  exam: {
                    include: {
                      subject: { select: { name: true, code: true } },
                      classroom: { select: { name: true } },
                    },
                  },
                },
                orderBy: { updatedAt: "desc" },
              })
            : Promise.resolve([]),
          canOpen(session, "homework") && stu.classroomId
            ? prisma.homework.findMany({
                where: { classroomId: stu.classroomId },
                include: {
                  subject: { select: { name: true } },
                  teacher: { include: { user: { select: { name: true } } } },
                },
                orderBy: { dueDate: "desc" },
                take: 10,
              })
            : Promise.resolve([]),
          canOpen(session, "certificates")
            ? prisma.certificate.findMany({
                where: { studentId: stu.id },
                orderBy: { issuedAt: "desc" },
              })
            : Promise.resolve([]),
          prisma.libraryIssue.findMany({
            where: { studentId: stu.id },
            include: { book: { select: { title: true, accessionNo: true, author: true } } },
            orderBy: { issuedDate: "desc" },
            take: 20,
          }),
          canOpen(session, "front-office") && canContact
            ? prisma.gatePass.findMany({
                where: { studentId: stu.id },
                orderBy: { createdAt: "desc" },
                take: 15,
              })
            : Promise.resolve([]),
          includeMoney
            ? prisma.invoice.findMany({
                where: { studentId: stu.id, status: { not: "VOID" } },
                include: {
                  payments: { orderBy: { paidAt: "desc" } },
                  items: true,
                },
                orderBy: { dueDate: "desc" },
              })
            : Promise.resolve([]),
          includeMoney
            ? prisma.cautionDeposit.findMany({
                where: { studentId: stu.id },
                orderBy: { receivedAt: "desc" },
              })
            : Promise.resolve([]),
          role === "ADMIN"
            ? prisma.auditLog.findMany({
                where: { entity: "StudentProfile", entityId: stu.id },
                orderBy: { createdAt: "desc" },
                take: 15,
              })
            : Promise.resolve([]),
          canSeeStudentDocs
            ? prisma.schoolDocument.findMany({
                where: { scope: "STUDENT", studentId: stu.id },
                orderBy: { createdAt: "desc" },
              })
            : Promise.resolve([]),
        ]);

        const attTotal = attendances.length;
        const attPresent = attendances.filter((a) => ["PRESENT", "LATE", "HALF_DAY"].includes(a.status)).length;
        const attSummary = {
          total: attTotal,
          present: attendances.filter((a) => a.status === "PRESENT").length,
          absent: attendances.filter((a) => a.status === "ABSENT").length,
          late: attendances.filter((a) => a.status === "LATE").length,
          halfDay: attendances.filter((a) => a.status === "HALF_DAY").length,
          excused: attendances.filter((a) => a.status === "EXCUSED").length,
          ratePct: attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : null,
        };

        const gradedNonAbsent = grades.filter((g) => !g.isAbsent && g.exam.maxMarks > 0);
        const avgScorePct =
          gradedNonAbsent.length > 0
            ? Math.round(
                (gradedNonAbsent.reduce((s, g) => s + ((g.marksObtained + g.graceMarks) / g.exam.maxMarks) * 100, 0) /
                  gradedNonAbsent.length) *
                  10
              ) / 10
            : null;

        let feeSummary: Record<string, unknown> | null = null;
        if (includeMoney) {
          let totalBilled = 0;
          let systemPaid = 0;
          let paperPaid = 0;
          let overdueAmount = 0;
          const todayStr = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
          const allPayments: Array<Record<string, unknown>> = [];
          for (const inv of invoices) {
            const net = invoiceNetPayable(inv);
            totalBilled = r2(totalBilled + net);
            const activePays = inv.payments.filter((p) => p.status === "ACTIVE" && p.chequeStatus !== "BOUNCED");
            const pPaper = r2(activePays.filter((p) => p.method === "PAPER_RECORD").reduce((s, p) => s + p.amount, 0));
            const pSys = r2(inv.paidAmount - pPaper);
            paperPaid = r2(paperPaid + pPaper);
            systemPaid = r2(systemPaid + Math.max(0, pSys));
            const bal = Math.max(0, r2(net - inv.paidAmount));
            if (bal > 0 && inv.dueDate < todayStr) {
              overdueAmount = r2(overdueAmount + bal);
            }
            for (const p of inv.payments) {
              allPayments.push({
                id: p.id,
                receiptNo: p.receiptNo,
                invoiceNo: inv.invoiceNo,
                invoiceTitle: inv.title,
                amount: p.amount,
                advanceCredited: p.advanceCredited,
                method: p.method,
                reference: p.reference,
                status: p.status,
                chequeStatus: p.chequeStatus,
                paidAt: p.paidAt,
              });
            }
          }
          allPayments.sort((a, b) => new Date(String(b.paidAt)).getTime() - new Date(String(a.paidAt)).getTime());
          const totalOutstanding = Math.max(0, r2(totalBilled - systemPaid - paperPaid));
          feeSummary = {
            totalBilled,
            systemPaid,
            paperPaid,
            totalOutstanding,
            overdueAmount,
            advanceCredit: stu.advanceCredit,
            siblingDiscount: stu.siblingDiscount,
            feeStartMonth: stu.feeStartMonth,
            feeSetupStatus: stu.feeSetupStatus,
            cautionHeld: r2(cautionDeposits.filter((c) => c.status === "HELD").reduce((s, c) => s + c.amount, 0)),
            invoices: invoices.slice(0, 20).map((inv) => ({
              id: inv.id,
              invoiceNo: inv.invoiceNo,
              title: inv.title,
              category: inv.category,
              billingMonth: inv.billingMonth,
              amount: inv.amount,
              discount: inv.discount,
              lateFine: inv.lateFine,
              netPayable: invoiceNetPayable(inv),
              paidAmount: inv.paidAmount,
              balance: Math.max(0, r2(invoiceNetPayable(inv) - inv.paidAmount)),
              dueDate: inv.dueDate,
              status: inv.status,
            })),
            payments: allPayments.slice(0, 25),
            cautionDeposits,
          };
        }

        await recordAudit(session, "PROFILE_360_VIEWED", "StudentProfile", stu.id, `Viewed 360° profile for student ${stu.user.name} (${stu.admissionNo}).`, {
          operation: "VIEW",
        });

        return jsonOk({
          type: "STUDENT",
          viewerRole: role,
          permissions: {
            canSeeMoney: includeMoney,
            canSeeAcademics: canSeeStudentAcademics,
            canSeeSensitiveIds: canSeeStudentSensitiveIds,
            canSeeAudit: role === "ADMIN",
            canSeeDocuments: canSeeStudentDocs,
            canUploadDocuments: canSeeStudentDocs,
          },
          profile: {
            id: stu.id,
            name: stu.user.name,
            email: office ? stu.user.email : null,
            phone: office ? stu.user.phone : null,
            isActive: stu.user.isActive,
            lastLoginAt: role === "ADMIN" ? stu.user.lastLoginAt : null,
            admissionNo: stu.admissionNo,
            movements: canSeeStudentAcademics ? stu.movements : [],
            rollNumber: stu.rollNumber,
            enrollmentStatus: stu.enrollmentStatus,
            studentType: office ? stu.studentType : "STUDENT",
            classroom: stu.classroom
              ? {
                  id: stu.classroom.id,
                  name: stu.classroom.name,
                  gradeLevel: stu.classroom.gradeLevel,
                  section: stu.classroom.section,
                  roomNumber: stu.classroom.roomNumber,
                  classTeacherName: stu.classroom.classTeacher?.user.name || null,
                }
              : null,
            dateOfBirth: leadership ? stu.dateOfBirth : null,
            gender: stu.gender,
            bloodGroup: leadership ? stu.bloodGroup : null,
            photoDataUrl: stu.photoDataUrl,
            nationality: leadership ? stu.nationality : null,
            motherTongue: canSeeStudentSensitiveIds ? stu.motherTongue : null,
            birthPlace: canSeeStudentSensitiveIds ? stu.birthPlace : null,
            previousSchool: leadership ? stu.previousSchool : null,
            houseName: stu.houseName,
            documentsChecked: canSeeStudentSensitiveIds ? stu.documentsChecked : null,
            address: leadership ? stu.address : null,
            category: canSeeStudentSensitiveIds ? stu.category : null,
            religion: canSeeStudentSensitiveIds ? stu.religion : null,
            rteQuota: office && stu.rteQuota,
            bplStatus: canSeeStudentSensitiveIds ? stu.bplStatus : false,
            udisePen: canSeeStudentSensitiveIds ? stu.udisePen : null,
            apaarId: canSeeStudentSensitiveIds ? stu.apaarId : null,
            aadhaarMasked: canSeeStudentSensitiveIds ? stu.aadhaarMasked : null,
            ekalyanId: canSeeStudentSensitiveIds ? stu.ekalyanId : null,
            boardRegNo: leadership ? stu.boardRegNo : null,
            medicalNotes: leadership ? stu.medicalNotes : null,
            familyGroupId: office ? stu.familyGroupId : null,
            fatherName: canContact ? stu.fatherName : null,
            fatherPhone: canContact ? stu.fatherPhone : null,
            fatherOccupation: canSeeStudentSensitiveIds ? stu.fatherOccupation : null,
            motherName: canContact ? stu.motherName : null,
            motherPhone: canContact ? stu.motherPhone : null,
            guardianName: canContact ? stu.guardianName : null,
            guardianPhone: canContact ? stu.guardianPhone : null,
            emergencyContact: canContact ? stu.emergencyContact : null,
            parentAccount: leadership && stu.parent ? stu.parent.user : null,
            admissionDate: stu.movements.find(m=>m.kind==="REGISTER_ADMITTED")?.movedAt ?? (stu.movements.some(m=>m.kind==="IMPORTED") ? null : stu.admissionDate),
            transport: canOpen(session, "transport") && stu.transportRoute
              ? {
                  routeCode: stu.transportRoute.routeCode,
                  routeName: stu.transportRoute.routeName,
                  vehicleNumber: stu.transportRoute.vehicleNumber,
                  driverName: stu.transportRoute.driverName,
                  driverPhone: stu.transportRoute.driverPhone,
                  monthlyFee: includeMoney ? stu.transportRoute.monthlyFee : null,
                }
              : null,
            attSummary,
            attendances: attendances.map((a) => ({
              id: a.id,
              date: a.date,
              status: a.status,
              remarks: a.remarks,
              classroomName: a.classroom.name,
              createdAt: a.createdAt,
            })),
            avgScorePct,
            grades: grades.map((g) => ({
              id: g.id,
              examTitle: g.exam.title,
              term: g.exam.term,
              examDate: g.exam.examDate,
              subjectName: g.exam.subject.name,
              subjectCode: g.exam.subject.code,
              maxMarks: g.exam.maxMarks,
              marksObtained: g.marksObtained,
              graceMarks: g.graceMarks,
              isAbsent: g.isAbsent,
              letterGrade: g.letterGrade,
              division: g.division,
              remarks: g.remarks,
              updatedAt: g.updatedAt,
            })),
            homeworks: homeworks.map((h) => ({
              id: h.id,
              title: h.title,
              dueDate: h.dueDate,
              subjectName: h.subject.name,
              teacherName: h.teacher.user.name,
              createdAt: h.createdAt,
            })),
            certificates: certificates.map((c) => ({
              id: c.id,
              certificateNo: c.certificateNo,
              type: c.type,
              status: c.status,
              issuedAt: c.issuedAt,
              issuedByName: c.issuedByName,
              reason: c.reason,
              feeCleared: includeMoney ? c.feeCleared : null,
              overrideReason: role === "ADMIN" ? c.overrideReason : null,
            })),
            libraryIssues: (canOpen(session, "library") ? libraryIssues : []).map((li) => ({
              id: li.id,
              title: li.book.title,
              accessionNo: li.book.accessionNo,
              issuedDate: li.issuedDate,
              dueDate: li.dueDate,
              returnDate: li.returnDate,
              status: li.status,
              fineAmount: includeMoney || role === "LIBRARIAN" ? li.fineAmount : null,
            })),
            gatePasses: gatePasses.map((gp) => ({
              id: gp.id,
              passNo: gp.passNo,
              passType: gp.passType,
              visitorName: gp.visitorName,
              purpose: gp.purpose,
              approvedBy: gp.approvedBy,
              inTime: gp.inTime,
              outTime: gp.outTime,
              createdAt: gp.createdAt,
            })),
            feeSummary,
            auditLogs: auditLogs.map((l) => ({
              id: l.id,
              action: l.action,
              details: l.details,
              actorName: l.actorName,
              createdAt: l.createdAt,
            })),
            documents: rawStudentDocs
              .filter((d) => canViewDocument(session, { ...d, student: { classroomId: stu.classroomId } }, docCtx))
              .map(mapProfileDoc),
          },
        });
      }

      if (type === "TEACHER") {
        const t = await prisma.teacherProfile.findUnique({
          where: { id },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                isActive: true,
                lastLoginAt: true,
                createdAt: true,
              },
            },
            homeroomClasses: {
              include: { _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } } },
            },
            classSubjects: {
              include: {
                classroom: { select: { id: true, name: true } },
                subject: { select: { id: true, name: true, code: true } },
              },
            },
            timetableSlots: {
              include: {
                classroom: { select: { name: true } },
                subject: { select: { name: true, code: true } },
              },
              orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
            },
            homeworks: {
              include: {
                classroom: { select: { name: true } },
                subject: { select: { name: true } },
              },
              orderBy: { createdAt: "desc" },
              take: 10,
            },
          },
        });
        if (!t) return jsonError("Teacher profile not found.", 404);

        const canSeeSalary = canOpen(session, "hr") && (role === "ADMIN" || role === "ACCOUNTANT" || isSelfTeacher(t.userId));
        const canSeeLeaves = canOpen(session, "hr") && (leadership || role === "ACCOUNTANT" || isSelfTeacher(t.userId));
        const canSeeContact = office || isSelfTeacher(t.userId);
        const canSeeTeacherDocs = canOpen(session, "documents") && (leadership || role === "ACCOUNTANT" || isSelfTeacher(t.userId));
        const docCtx = await loadDocumentContext(session);

        const [leaves, payrolls, auditLogs, rawTeacherDocs] = await Promise.all([
          canSeeLeaves
            ? prisma.staffLeave.findMany({
                where: { teacherId: t.id },
                include: { substitute: { include: { user: { select: { name: true } } } } },
                orderBy: { createdAt: "desc" },
                take: 15,
              })
            : Promise.resolve([]),
          canSeeSalary
            ? prisma.payrollRecord.findMany({
                where: { teacherId: t.id },
                orderBy: { month: "desc" },
                take: 12,
              })
            : Promise.resolve([]),
          role === "ADMIN"
            ? prisma.auditLog.findMany({
                where: { actorId: t.userId },
                orderBy: { createdAt: "desc" },
                take: 15,
              })
            : Promise.resolve([]),
          canSeeTeacherDocs
            ? prisma.schoolDocument.findMany({
                where: { scope: "TEACHER", teacherId: t.id },
                orderBy: { createdAt: "desc" },
              })
            : Promise.resolve([]),
        ]);

        await recordAudit(session, "PROFILE_360_VIEWED", "TeacherProfile", t.id, `Viewed 360° profile for faculty ${t.user.name} (${t.employeeId}).`, {
          operation: "VIEW",
        });

        return jsonOk({
          type: "TEACHER",
          viewerRole: role,
          permissions: {
            canSeeSalary,
            canSeeLeaves,
            canSeeContact,
            canSeeAudit: role === "ADMIN",
            canSeeDocuments: canSeeTeacherDocs,
            canUploadDocuments: canSeeTeacherDocs,
          },
          profile: {
            id: t.id,
            userId: t.userId,
            name: t.user.name,
            email: canSeeContact ? t.user.email : null,
            phone: canSeeContact ? t.user.phone : null,
            isActive: t.user.isActive,
            lastLoginAt: role === "ADMIN" || isSelfTeacher(t.userId) ? t.user.lastLoginAt : null,
            employeeId: t.employeeId,
            department: t.department,
            designation: t.designation,
            qualification: t.qualification,
            joiningDate: t.joiningDate,
            status: t.status,
            homeroomClasses: (leadership || isSelfTeacher(t.userId) ? t.homeroomClasses : []).map((c) => ({
              id: c.id,
              name: c.name,
              roomNumber: c.roomNumber,
              studentCount: c._count.students,
            })),
            classSubjects: (leadership || isSelfTeacher(t.userId) ? t.classSubjects : []).map((cs) => ({
              id: cs.id,
              classroomName: cs.classroom.name,
              subjectName: cs.subject.name,
              subjectCode: cs.subject.code,
            })),
            timetableSlots: (leadership || isSelfTeacher(t.userId) ? t.timetableSlots : []).map((sl) => ({
              id: sl.id,
              dayOfWeek: sl.dayOfWeek,
              startTime: sl.startTime,
              endTime: sl.endTime,
              room: sl.room,
              classroomName: sl.classroom.name,
              subjectName: sl.subject.name,
            })),
            homeworks: (leadership || isSelfTeacher(t.userId) ? t.homeworks : []).map((h) => ({
              id: h.id,
              title: h.title,
              dueDate: h.dueDate,
              classroomName: h.classroom.name,
              subjectName: h.subject.name,
              createdAt: h.createdAt,
            })),
            leaveBalances: canSeeLeaves
              ? { clBalance: t.clBalance, slBalance: t.slBalance, elBalance: t.elBalance }
              : null,
            leaves: leaves.map((l) => ({
              id: l.id,
              leaveType: l.leaveType,
              startDate: l.startDate,
              endDate: l.endDate,
              reason: l.reason,
              status: l.status,
              substituteName: l.substitute?.user.name || null,
              createdAt: l.createdAt,
            })),
            compensation: canSeeSalary
              ? {
                  baseSalary: t.baseSalary,
                  daAllowance: t.daAllowance,
                  hraAllowance: t.hraAllowance,
                  grossMonthly: r2(t.baseSalary + t.daAllowance + t.hraAllowance),
                  bankAccount: t.bankAccount,
                  ifscCode: t.ifscCode,
                  panNumber: t.panNumber,
                  payrolls: payrolls.map((pr) => ({
                    id: pr.id,
                    month: pr.month,
                    baseSalary: pr.baseSalary,
                    allowances: r2(pr.daAllowance + pr.hraAllowance + pr.otherAllowances),
                    deductions: r2(pr.epfDeduction + pr.esiDeduction + pr.professionalTax + pr.tdsDeduction + pr.lopDeduction),
                    netPay: pr.netPay,
                    status: pr.status,
                    paidAt: pr.paidAt,
                  })),
                }
              : null,
            auditLogs: auditLogs.map((l) => ({
              id: l.id,
              action: l.action,
              entity: l.entity,
              details: l.details,
              createdAt: l.createdAt,
            })),
            documents: rawTeacherDocs
              .filter((d) => canViewDocument(session, d, docCtx))
              .map(mapProfileDoc),
          },
        });
      }

      if (type === "PRINCIPAL") {
        const principalUser = await prisma.user.findUnique({
          where: { id },
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            isActive: true,
            lastLoginAt: true,
            createdAt: true,
          },
        });
        if (!principalUser || principalUser.role !== "PRINCIPAL") {
          return jsonError("Principal profile not found.", 404);
        }

        const isSelfPrincipal = role === "PRINCIPAL" && session.id === principalUser.id;
        const canSeeGovernance = role === "ADMIN" || role === "PRINCIPAL";
        const canSeeAudit = role === "ADMIN" || isSelfPrincipal;

        const canSeePrincipalDocs = role === "ADMIN" || role === "PRINCIPAL";
        const [
          schoolConfig,
          announcements,
          certificatesIssued,
          reviewedLeavesCount,
          schoolStats,
          auditLogs,
          rawPrincipalDocs,
        ] = await Promise.all([
          prisma.schoolConfig.findUnique({
            where: { id: "default" },
            select: {
              schoolName: true,
              board: true,
              udiseCode: true,
              affiliationNo: true,
              academicSession: true,
              address: true,
              phone: true,
              email: true,
              principalName: true,
              principalSignature: true,
            },
          }),
          prisma.announcement.findMany({
            where:
              role === "ADMIN" || role === "PRINCIPAL"
                ? { authorId: principalUser.id }
                : { authorId: principalUser.id, audience: { in: ["ALL", `${role}S`] } },
            orderBy: { publishedAt: "desc" },
            take: 15,
          }),
          canSeeGovernance
            ? prisma.certificate.findMany({
                where: { issuedByName: principalUser.name },
                include: { student: { include: { user: { select: { name: true } } } } },
                orderBy: { issuedAt: "desc" },
                take: 15,
              })
            : Promise.resolve([]),
          canSeeGovernance
            ? prisma.staffLeave.count({ where: { reviewedById: principalUser.id } })
            : Promise.resolve(0),
          canSeeGovernance
            ? Promise.all([
                prisma.studentProfile.count({ where: { enrollmentStatus: "ACTIVE" } }),
                prisma.teacherProfile.count({ where: { status: "ACTIVE" } }),
                prisma.classroom.count(),
                prisma.exam.count({ where: { status: "SCHEDULED" } }),
              ])
            : Promise.resolve([0, 0, 0, 0] as [number, number, number, number]),
          canSeeAudit
            ? prisma.auditLog.findMany({
                where: { actorId: principalUser.id, operation: { not: "VIEW" } },
                orderBy: { createdAt: "desc" },
                take: 15,
              })
            : Promise.resolve([]),
          canSeePrincipalDocs
            ? prisma.schoolDocument.findMany({
                where: { scope: "PRINCIPAL", principalUserId: principalUser.id },
                orderBy: { createdAt: "desc" },
              })
            : Promise.resolve([]),
        ]);

        await recordAudit(session, "PROFILE_360_VIEWED", "User", principalUser.id, `Viewed 360° profile for Principal ${principalUser.name}.`, {
          operation: "VIEW",
        });

        const isOfficialHead =
          (schoolConfig?.principalName || "").trim().toLowerCase() === principalUser.name.trim().toLowerCase() ||
          Boolean(schoolConfig?.principalName);

        return jsonOk({
          type: "PRINCIPAL",
          viewerRole: role,
          permissions: {
            canSeeGovernance,
            canSeeAudit,
            canSeeSignatureStatus: canSeeGovernance,
            canSeeDocuments: canSeePrincipalDocs,
            canUploadDocuments: canSeePrincipalDocs,
          },
          profile: {
            id: principalUser.id,
            name: principalUser.name,
            officialHeadName: schoolConfig?.principalName || principalUser.name,
            isOfficialHead,
            email: role === "STUDENT" || role === "PARENT" ? schoolConfig?.email || principalUser.email : principalUser.email,
            phone: role === "STUDENT" || role === "PARENT" ? schoolConfig?.phone || null : principalUser.phone,
            isActive: principalUser.isActive,
            createdAt: principalUser.createdAt,
            lastLoginAt: role === "ADMIN" || isSelfPrincipal ? principalUser.lastLoginAt : null,
            signatureConfigured: canSeeGovernance ? Boolean(schoolConfig?.principalSignature) : null,
            school: schoolConfig
              ? {
                  schoolName: schoolConfig.schoolName,
                  board: schoolConfig.board,
                  udiseCode: schoolConfig.udiseCode,
                  affiliationNo: schoolConfig.affiliationNo,
                  academicSession: schoolConfig.academicSession,
                  address: schoolConfig.address,
                  phone: schoolConfig.phone,
                  email: schoolConfig.email,
                }
              : null,
            governanceStats: canSeeGovernance
              ? {
                  activeStudents: schoolStats[0],
                  activeTeachers: schoolStats[1],
                  classrooms: schoolStats[2],
                  scheduledExams: schoolStats[3],
                  leavesReviewed: reviewedLeavesCount,
                  certificatesSigned: certificatesIssued.length,
                }
              : null,
            announcements: announcements.map((a) => ({
              id: a.id,
              title: a.title,
              audience: a.audience,
              priority: a.priority,
              publishedAt: a.publishedAt,
            })),
            certificatesIssued: certificatesIssued.map((c) => ({
              id: c.id,
              certificateNo: c.certificateNo,
              type: c.type,
              studentName: c.student.user.name,
              admissionNo: c.student.admissionNo,
              status: c.status,
              issuedAt: c.issuedAt,
            })),
            auditLogs: auditLogs.map((l) => ({
              id: l.id,
              action: l.action,
              entity: l.entity,
              details: l.details,
              createdAt: l.createdAt,
            })),
            documents: rawPrincipalDocs.map(mapProfileDoc),
          },
        });
      }

      return jsonError("Unknown profile type. Use STUDENT, TEACHER, or PRINCIPAL.", 400);
    }

    // -----------------------------------------------------------------
    // DIRECTORY LIST MODE (?tab=STUDENTS|TEACHERS|PRINCIPALS&q=...)
    // -----------------------------------------------------------------
    const classroomFilter = sp.get("classroomId") || "ALL";
    const statusFilter = sp.get("status") || "ALL";
    const deptFilter = sp.get("department") || "ALL";

    let studentWhere: Record<string, unknown> = {};
    if (role === "STUDENT") {
      studentWhere = { id: session.studentProfileId ?? "__none__" };
    } else if (role === "PARENT") {
      studentWhere = { id: { in: session.childIds.length ? session.childIds : ["__none__"] } };
    } else if (role === "TEACHER") {
      const allowedClasses = await getTeacherAllowedClassIds(session.teacherProfileId);
      studentWhere = { classroomId: { in: allowedClasses.length ? allowedClasses : ["__none__"] } };
    }

    const andStudent: Array<Record<string, unknown>> = [studentAccess ? studentWhere : { id: { in: [] } }];
    if (classroomFilter !== "ALL") andStudent.push({ classroomId: classroomFilter });
    if (statusFilter !== "ALL") andStudent.push({ enrollmentStatus: statusFilter });
    if (q) {
      andStudent.push({
        OR: [
          { user: { name: { contains: q } } },
          { admissionNo: { contains: q.toUpperCase() } },
          { rollNumber: { contains: q.toUpperCase() } },
          ...(canContact ? [{ fatherName: { contains: q } }, { guardianPhone: { contains: q } }] : []),
          { classroom: { name: { contains: q } } },
        ],
      });
    }

    const andTeacher: Array<Record<string, unknown>> = [];
    if (deptFilter !== "ALL") andTeacher.push({ department: deptFilter });
    if (statusFilter !== "ALL" && ["ACTIVE", "ON_LEAVE", "INACTIVE"].includes(statusFilter)) {
      andTeacher.push({ status: statusFilter });
    }
    if (q) {
      andTeacher.push({
        OR: [
          { user: { name: { contains: q } } },
          { employeeId: { contains: q.toUpperCase() } },
          { department: { contains: q } },
          { designation: { contains: q } },
        ],
      });
    }

    const [
      students,
      teachers,
      principals,
      classrooms,
      schoolConfig,
    ] = await Promise.all([
      prisma.studentProfile.findMany({
        where: { AND: andStudent },
        select: {
          id: true,
          admissionNo: true,
          rollNumber: true,
          enrollmentStatus: true,
          studentType: true,
          fatherName: true,
          guardianPhone: canContact,
          rteQuota: true,
          user: { select: { name: true } },
          classroom: { select: { id: true, name: true } },
        },
        orderBy: { admissionNo: "asc" },
      }),
      prisma.teacherProfile.findMany({
        where: andTeacher.length ? { AND: andTeacher } : undefined,
        select: {
          id: true,
          userId: true,
          employeeId: true,
          department: true,
          designation: true,
          qualification: true,
          status: true,
          user: {
            select: {
              name: true,
              email: role !== "STUDENT" && role !== "PARENT",
              phone: role !== "STUDENT" && role !== "PARENT",
            },
          },
          homeroomClasses: { select: { id: true, name: true } },
          _count: { select: { classSubjects: true } },
        },
        orderBy: { employeeId: "asc" },
      }),
      prisma.user.findMany({
        where: {
          role: "PRINCIPAL",
          ...(q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }] } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: role !== "STUDENT" && role !== "PARENT",
          isActive: true,
          lastLoginAt: role === "ADMIN",
        },
        orderBy: { name: "asc" },
      }),
      prisma.classroom.findMany({ where: role === "TEACHER" ? teacherClassroomFilter(session.teacherProfileId) : {}, select: { id: true, name: true } }),
      prisma.schoolConfig.findUnique({
        where: { id: "default" },
        select: { schoolName: true, principalName: true, academicSession: true },
      }),
    ]);

    classrooms.sort((a, b) => compareClassNames(a.name, b.name));
    const departments = Array.from(new Set(teachers.map((t) => t.department))).sort();

    return jsonOk({
      viewerRole: role,
      schoolConfig,
      classrooms,
      departments,
      counts: {
        students: students.length,
        teachers: teachers.length,
        principals: principals.length,
      },
      students: students.map((s) => ({
        id: s.id,
        name: s.user.name,
        admissionNo: s.admissionNo,
        rollNumber: s.rollNumber,
        className: s.classroom?.name || "Unassigned",
        classroomId: s.classroom?.id || null,
        enrollmentStatus: s.enrollmentStatus,
        studentType: office ? s.studentType : "STUDENT",
        fatherName: canContact ? s.fatherName : null,
        guardianPhone: "guardianPhone" in s ? s.guardianPhone : null,
        rteQuota: office && s.rteQuota,
      })),
      teachers: teachers.map((t) => ({
        id: t.id,
        isSelf: t.userId === session.id,
        employeeId: t.employeeId,
        name: t.user.name,
        department: t.department,
        designation: t.designation,
        qualification: t.qualification,
        status: t.status,
        email: (office || isSelfTeacher(t.userId)) && "email" in t.user ? t.user.email : null,
        phone: (office || isSelfTeacher(t.userId)) && "phone" in t.user ? t.user.phone : null,
        homeroomClasses: leadership || isSelfTeacher(t.userId) ? t.homeroomClasses.map((c) => c.name) : [],
        subjectAssignments: t._count.classSubjects,
      })),
      principals,
    });
  } catch (err) {
    console.error("GET /api/profiles error:", err);
    return jsonError("Failed to fetch profiles.", 500);
  }
}

// A verified paper entry records a past fact. It never updates current placement or billing.
export async function POST(request:NextRequest) {
  const {session,errorResponse}=await forModule("profiles")(["ADMIN"]);
  if(errorResponse) return errorResponse;
  const {body,errorResponse:bad}=await parseJsonBody(request);
  if(bad) return bad;
  const {studentId,date,kind}=body;
  const origin=typeof body.origin==="string"?body.origin.trim():"";
  const destination=typeof body.destination==="string"?body.destination.trim():"";
  if(typeof studentId!=="string" || !studentId || !["ADMITTED","PROMOTED","REPEAT_FAILED","REPEAT_OTHER"].includes(kind))
    return jsonError("Choose a student and a register event.",400);
  if(!isISODate(date) || date<"1900-04-01" || date>todayISO() || !origin || origin.length>100)
    return jsonError("Enter the recorded class and a valid date up to today.",400);
  if(kind==="PROMOTED" && (!destination || destination.length>100 || destination.toLowerCase()===origin.toLowerCase()))
    return jsonError("Enter the new class from the register.",400);
  const start=Number(date.slice(0,4))-(Number(date.slice(5,7))<4?1:0);
  const year=start+"-"+String(start+1).slice(-2);
  const event=await prisma.$transaction(async tx=>{
    const config=await tx.schoolConfig.findUniqueOrThrow({where:{id:"default"}});
    const student=await tx.studentProfile.findUnique({where:{id:studentId},include:{movements:true}});
    if(!student) return jsonError("Student not found.",404);
    if(student.dateOfBirth && date<=student.dateOfBirth) return jsonError("Event must be after birth.",400);
    const joined=student.movements.find(m=>["ADMITTED","REGISTER_ADMITTED"].includes(m.kind));
    const when=new Date(date+"T00:00:00Z");
    if(kind==="ADMITTED"){
      if(joined) return jsonError("Joining details already recorded.",409);
      if(student.movements.some(m=>m.movedAt<when)) return jsonError("Check the joining date against earlier records.",409);
    } else {
      const current=Number(config.academicSession.slice(0,4));
      if(!current || start>=current) return jsonError("Use Class Promotion for the current session.",400);
      if(joined && when<joined.movedAt) return jsonError("Result predates admission.",409);
      if(student.movements.some(m=>m.session===year && (decisions.includes(m.kind) || ["REGISTER_PROMOTED","REGISTER_REPEAT_FAILED","REGISTER_REPEAT_OTHER"].includes(m.kind))))
        return jsonError("A decision already exists for this session.",409);
    }
    return tx.classMovement.create({data:{studentId,actorId:session.id,kind:"REGISTER_"+kind,
      session:year,movedAt:when,fromClass:kind==="ADMITTED"?"":origin,toClass:kind==="PROMOTED"?destination:origin}});
  });
  if(event instanceof Response) return event;
  await recordAudit(session,"STUDENT_HISTORY_RECORDED","StudentProfile",studentId,
    "Paper register · "+kind+" · "+date,{operation:"CREATE",after:{eventId:event.id,year,kind,date}});
  return jsonOk({id:event.id},201);
}
