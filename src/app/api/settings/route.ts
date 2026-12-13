import { consumePermit } from "@/lib/destructive-confirmation";
import { withLock } from "@/lib/lock";
import { safetyBackup } from "@/lib/safety-backup";
import { decisions } from "@/lib/student-history";
import { createHash } from "node:crypto";
import { defaultGrades, readOrder, nextGrade, sortRooms } from "@/lib/grade-order";
import { decimal, ruleError } from "@/lib/form-values";
import { teacherCanPromote, routineDestination, monthlyTerms } from "@/lib/promotion";
import { buildMonthlyCharge } from "@/lib/fee-jobs";
import { todayISO } from "@/lib/format";
import { canOpen, configurable } from "@/lib/access";
import type { UserRole } from "@/lib/auth";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { setSessionCookie } from "@/lib/auth";
import { parseMoney } from "@/lib/money";
import { generateTempPassword, isProtectedDemoAccount, passwordPolicyError } from "@/lib/security";
import { gradeRank, isValidEmail, sortByClassName } from "@/lib/validation";
import { hashPassword, verifyPassword } from "@/lib/password";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, requireSession, parseJsonBody } from "@/lib/api-utils";
import { resolveDocumentsRoot } from "@/lib/system-paths";

export async function GET() {
  const { session, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  try {
    const schoolConfig = await prisma.schoolConfig.findUnique({
      where: { id: "default" },
    });

    if (session.role !== "ADMIN" && session.role !== "PRINCIPAL") {
      const scopedConfig = schoolConfig
        ? session.role === "ACCOUNTANT"
          ? {
              id: schoolConfig.id,
              schoolName: schoolConfig.schoolName,
              tagline: schoolConfig.tagline,
              board: schoolConfig.board,
              udiseCode: schoolConfig.udiseCode,
              affiliationNo: schoolConfig.affiliationNo,
              academicSession: schoolConfig.academicSession,
              address: schoolConfig.address,
              phone: schoolConfig.phone,
              email: schoolConfig.email,
              principalName: schoolConfig.principalName,
              upiId: schoolConfig.upiId,
              upiPayeeName: schoolConfig.upiPayeeName,
              lateFinePerDay: schoolConfig.lateFinePerDay,
              lateFineCap: schoolConfig.lateFineCap,
              graceDays: schoolConfig.graceDays,
              concessionApprovalLimit: schoolConfig.concessionApprovalLimit,
              accountantExpenseLimit: schoolConfig.accountantExpenseLimit,
              accountantSignature: schoolConfig.accountantSignature,
            }
          : {
              id: schoolConfig.id,
              schoolName: schoolConfig.schoolName,
              tagline: schoolConfig.tagline,
              board: schoolConfig.board,
              udiseCode: schoolConfig.udiseCode,
              affiliationNo: schoolConfig.affiliationNo,
              academicSession: schoolConfig.academicSession,
              address: schoolConfig.address,
              phone: schoolConfig.phone,
              email: schoolConfig.email,
              principalName: schoolConfig.principalName,
              principalSignature: schoolConfig.principalSignature,
            }
        : null;
      return jsonOk({ schoolConfig: scopedConfig, users: [], auditLogs: [], classrooms: [] });
    }

    if (session.role === "PRINCIPAL") {
      const classrooms = await prisma.classroom
        .findMany({
          include: { _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } } },
          orderBy: { name: "asc" },
        })
        .then(sortByClassName);
      const academicConfig = schoolConfig
        ? {
            id: schoolConfig.id,
            schoolName: schoolConfig.schoolName,
            tagline: schoolConfig.tagline,
            board: schoolConfig.board,
            udiseCode: schoolConfig.udiseCode,
            affiliationNo: schoolConfig.affiliationNo,
            academicSession: schoolConfig.academicSession,
            address: schoolConfig.address,
            phone: schoolConfig.phone,
            email: schoolConfig.email,
            principalName: schoolConfig.principalName,
            principalSignature: schoolConfig.principalSignature,
          }
        : null;
      return jsonOk({ schoolConfig: academicConfig, users: [], auditLogs: [], classrooms });
    }

    const [users, classrooms] = await Promise.all([
      prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          blockedModules: true,
          phone: true,
          isActive: true,
          createdAt: true,
          mustChangePassword: true,
          lockedUntil: true,
          lastLoginAt: true,
        },
        orderBy: [{ role: "asc" }, { name: "asc" }],
      }),
      prisma.classroom.findMany({
        include: { _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } } },
        orderBy: { name: "asc" },
      }).then(sortByClassName),
    ]);

    return jsonOk({ schoolConfig, users, auditLogs: [], classrooms });
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return jsonError("Failed to fetch settings.", 500);
  }
}

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    // Self-service password change (any role)
    if (action === "change_password") {
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");
      if (isProtectedDemoAccount(session.email)) {
        return jsonError("Demo accounts can't change their password. Create your own staff account to try this.", 403);
      }
      const policy = passwordPolicyError(newPassword, session.email);
      if (policy) return jsonError(policy, 400);
      const user = await prisma.user.findUnique({ where: { id: session.id } });
      if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
        await recordAudit(session, "PASSWORD_CHANGE_FAILED", "User", session.id, `Failed password update in Settings by ${session.email}: incorrect current password.`, { operation: "AUTH", riskLevel: "WATCH" });
        return jsonError("Current password is incorrect.", 400);
      }
      await prisma.user.update({
        where: { id: session.id },
        data: {
          passwordHash: hashPassword(newPassword),
          mustChangePassword: false,
          passwordChangedAt: new Date(), // the new cookie below is issued after this; older sessions are rejected
        },
      });
      await setSessionCookie(session.id, session.role, { headers: request.headers });
      await recordAudit(
        session,
        "PASSWORD_CHANGED",
        "User",
        session.id,
        `User ${session.email} updated their password.`
      );
      return jsonOk({ ok: true });
    }

    if (action === "update_signatures") {
      if (!["ADMIN", "PRINCIPAL", "ACCOUNTANT"].includes(session.role)) {
        return jsonError("Only Principal, Accountant, or Owner / Admin can manage digital signatures.", 403);
      }
      if (session.role === "PRINCIPAL" && body.accountantSignature !== undefined) {
        return jsonError("Principal cannot modify the Accountant / Cashier signature.", 403);
      }
      if (session.role === "ACCOUNTANT" && body.principalSignature !== undefined) {
        return jsonError("Accountant cannot modify the Principal signature.", 403);
      }
      const validateSig = (v: unknown) => {
        if (v === undefined) return undefined;
        const s = String(v || "").trim();
        if (!s) return "";
        if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{10,350000}$/.test(s)) {
          return null;
        }
        return s;
      };
      const pSig = validateSig(body.principalSignature);
      const aSig = validateSig(body.accountantSignature);
      if (pSig === null || aSig === null) {
        return jsonError("Invalid signature image. Draw on the pad or upload a PNG/JPEG under 250 KB.", 400);
      }
      // Owner / Admin may revoke/clear outdated staff signatures, never draw/forge someone else's signature.
      if (session.role === "ADMIN" && ((pSig && pSig.length > 0) || (aSig && aSig.length > 0))) {
        return jsonError(
          "Owner / Admin cannot draw or upload a signature on behalf of Principal or Accountant. Each signatory must sign in with their own account to sign.",
          403
        );
      }
      const dataToSave: { principalSignature?: string; accountantSignature?: string } = {};
      if (pSig !== undefined && (session.role === "PRINCIPAL" || (session.role === "ADMIN" && pSig === ""))) {
        dataToSave.principalSignature = pSig;
      }
      if (aSig !== undefined && (session.role === "ACCOUNTANT" || (session.role === "ADMIN" && aSig === ""))) {
        dataToSave.accountantSignature = aSig;
      }

      const config = await prisma.schoolConfig.upsert({
        where: { id: "default" },
        update: dataToSave,
        create: { id: "default", ...dataToSave },
      });
      await recordAudit(
        session,
        "DIGITAL_SIGNATURE_UPDATED",
        "SchoolConfig",
        "default",
        `Updated digital signature (${Object.keys(dataToSave).join(", ") || "none"}).`,
        {
          operation: "UPDATE",
          after: { updatedFields: Object.keys(dataToSave), role: session.role },
        }
      );
      return jsonOk({
        principalSignature: session.role === "ADMIN" || session.role === "PRINCIPAL" ? config.principalSignature : undefined,
        accountantSignature: session.role === "ADMIN" || session.role === "ACCOUNTANT" ? config.accountantSignature : undefined,
      });
    }

    const teacher = session.role === "TEACHER";
    const promotion = ["promote_class","preview_promotion","promotion_roster","promotion_options","save_grade_order"].includes(action);
    if (session.role !== "ADMIN" && session.role !== "PRINCIPAL" && !(promotion && teacherCanPromote(session))) {
      return jsonError("Only System Admin or Principal can modify these settings.", 403);
    }

    if (promotion && (!canOpen(session, "students") || !canOpen(session, "promotion")))
      return jsonError("Class promotion access required.", 403);

    if (action === "save_grade_order") {
      if (session.role !== "ADMIN") return jsonError("Only the owner can change class order.", 403);
      const order: unknown = body.order;
      if (!Array.isArray(order) || order.some(g => typeof g !== "string") || new Set(order).size !== order.length)
        return jsonError("Include each grade exactly once.", 400);
      const saved = await prisma.$transaction(async tx => {
        const grades = defaultGrades((await tx.classroom.findMany({select:{gradeLevel:true}})).map(c=>c.gradeLevel));
        const cfg = await tx.schoolConfig.findUniqueOrThrow({where:{id:"default"}});
        if (body.previous !== cfg.gradeOrderJson || JSON.stringify(body.grades) !== JSON.stringify(grades))
          return jsonError("Classes or order changed. Refresh and review again.", 409);
        if (order.length && (grades.length !== order.length || grades.some(g=>!order.includes(g))))
          return jsonError("Include each grade exactly once.", 400);
        const numbered = order.map(gradeRank).filter(rank=>rank !== 99);
        if (numbered.some((rank,i)=> i && rank <= numbered[i-1]))
          return jsonError("Keep standard grades in ascending order. Sections belong in the same grade.", 400);
        return tx.schoolConfig.update({where:{id:"default"}, data:{gradeOrderJson:JSON.stringify(order)}});
      });
      if (saved instanceof Response) return saved;
      await recordAudit(session,"CLASS_ORDER_UPDATED","SchoolConfig","default","Updated promotion order.",
        {operation:"UPDATE",before:{order:body.previous},after:{order:saved.gradeOrderJson}});
      return jsonOk({ok:true});
    }

    if (action === "promotion_options") {
      const [rooms, cfg] = await prisma.$transaction([
        prisma.classroom.findMany({ select: { id:true, name:true, gradeLevel:true, section:true, classTeacherId:true, capacity:true,
          _count:{select:{students:{where:{enrollmentStatus:"ACTIVE"}}}} } }),
        prisma.schoolConfig.findUniqueOrThrow({where:{id:"default"}}),
      ]);
      const order = readOrder(cfg.gradeOrderJson);
      const sorted = sortRooms(rooms,order);
      const sources = sorted.filter(r=>!teacher || r.classTeacherId===session.teacherProfileId).map(r=>{
        const targets = sorted.filter(t=>nextGrade(r.gradeLevel,t.gradeLevel,order));
        const matching = targets.filter(t=>routineDestination(r,t,order));
        const suggested = matching.length === 1 ? matching[0].id : "";
        return {id:r.id,name:r.name,grade:r.gradeLevel,section:r.section,count:r._count.students,suggested,
          targets:(teacher ? matching.filter(t=>t.id===suggested) : targets).map(t=>({
            id:t.id,name:t.name,section:t.section,...(!teacher ? {capacity:t.capacity,count:t._count.students} : {})
          }))};
      });
      const history = teacher ? [] : await prisma.classMovement.findMany({
        where:{session:cfg.academicSession,kind:{in:decisions}}, orderBy:{movedAt:"desc"},take:50,
        select:{kind:true,id:true,actorId:true,movedAt:true,fromClass:true,toClass:true,student:{select:{admissionNo:true,user:{select:{name:true}}}}}
      });
      const actors = history.length ? await prisma.user.findMany({where:{id:{in:history.map(h=>h.actorId)}},select:{id:true,name:true}}) : [];
      return jsonOk({sources,session:cfg.academicSession,
        ...(!teacher ? {grades:defaultGrades(rooms.map(r=>r.gradeLevel)),previous:cfg.gradeOrderJson,order,
          history:history.map(({actorId,...h})=>({...h,actor:actors.find(a=>a.id===actorId)?.name || "Former staff"}))} : {})});
    }

    if (action === "promote_class" || action === "preview_promotion" || action === "promotion_roster") {
      if (["allowMerge","markGraduated"].some(k=>body[k] !== undefined && typeof body[k] !== "boolean"))
        return jsonError("Choose a valid promotion action.",400);
      const teacherScope = teacher ? { classroom: { classTeacherId: session.teacherProfileId ?? "" } } : {};
      if (teacher && (body.markGraduated || body.allowMerge || !body.fromClassroomId))
        return jsonError("Only leadership can graduate or merge classes.", 403);
      if (teacher && !await prisma.classroom.findFirst({
        where: { id: String(body.fromClassroomId), classTeacherId: session.teacherProfileId ?? "" }, select: { id: true },
      })) return jsonError("Only your own homeroom can be promoted.", 403);
      if (action === "promotion_roster") {
        const [roster, config] = await prisma.$transaction([
          prisma.studentProfile.findMany({
            where: { ...teacherScope, classroomId: String(body.fromClassroomId || ""), enrollmentStatus: "ACTIVE" },
            select: { id: true, admissionNo: true, rollNumber: true, user: { select: { name: true } } },
            orderBy: { admissionNo: "asc" },
          }),
          prisma.schoolConfig.findUnique({ where: { id: "default" }, select: { academicSession: true } }),
        ]);
        const moved = new Set((await prisma.classMovement.findMany({where:{
          session:config?.academicSession,kind:{in:decisions},studentId:{in:roster.map(r=>r.id)}},select:{studentId:true}})).map(m=>m.studentId));
        return jsonOk({ roster:roster.map(r=>({...r,moved:moved.has(r.id)})), session: config?.academicSession ?? "Unknown" });
      }
      const ids: unknown = body.studentIds;
      if (!Array.isArray(ids)) return jsonError("Select pupils explicitly.", 400);
      if (!ids.length ||
          ids.some(id => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length)
        return jsonError("Select one or more distinct students.", 400);
      const fromClassroomId = String(body.fromClassroomId || "");
      const toClassroomId = String(body.toClassroomId || "");
      const markGraduated = body.markGraduated === true;
      const repeat = body.repeat;
      if (repeat !== undefined && !["REPEAT_FAILED","REPEAT_OTHER"].includes(repeat))
        return jsonError("Choose a valid repeat decision.",400);
      if (repeat && teacher) return jsonError("The principal or owner must confirm a repeat year.",403);
      if (repeat && (markGraduated || toClassroomId || body.allowMerge)) return jsonError("Repeat students must remain in their current class.",400);
      const kind = repeat || (markGraduated ? "GRADUATED" : "PROMOTED");
      if (!fromClassroomId || (!repeat && !!toClassroomId === markGraduated)) {
        return jsonError("Source classroom and target destination are required.", 400);
      }

      const selection = { ...teacherScope, classroomId: fromClassroomId, enrollmentStatus: "ACTIVE",
        id: { in: ids as string[] } };
      const result = await prisma.$transaction(async tx => {
        const current = await tx.schoolConfig.findUniqueOrThrow({where:{id:"default"}});
        if (body.expectedOrder !== undefined && body.expectedOrder !== current.gradeOrderJson)
          return jsonError("Class order changed. Refresh and review the new destination.",409);
        const order = readOrder(current.gradeOrderJson);
        let occupied = 0;
        if (!markGraduated && !repeat) {
          if (fromClassroomId === toClassroomId) {
            return jsonError("Source and target class cannot be the same.", 400);
          }
          const [fromRoom, toRoom, movingCount, alreadyInTarget] = await Promise.all([
            tx.classroom.findUnique({ where: { id: fromClassroomId } }),
            tx.classroom.findUnique({ where: { id: toClassroomId } }),
            tx.studentProfile.count({ where: selection }),
            tx.studentProfile.count({ where: { classroomId: toClassroomId, enrollmentStatus: "ACTIVE" } }),
          ]);
          occupied = alreadyInTarget;
          if (teacher && (!fromRoom || !toRoom || fromRoom.classTeacherId !== session.teacherProfileId ||
              !routineDestination(fromRoom, toRoom, order))) return jsonError("Only the next grade in the same section is available.", 403);
          if (!fromRoom || !toRoom) return jsonError("Classroom not found.", 404);
          if (!nextGrade(fromRoom.gradeLevel, toRoom.gradeLevel, order)) {
            return jsonError(
              `${toRoom.name} is not the next grade after ${fromRoom.name}. Promotion must go to the next grade.`,
              400
            );
          }
          if (teacher) {
            const peers = await tx.classroom.findMany();
            if (peers.filter(r=>routineDestination(fromRoom,r,order)).length !== 1)
              return jsonError("Ask leadership to choose the section.",403);
          }
          if (teacher && alreadyInTarget > 0) {
            const outsiders = await tx.studentProfile.count({ where: {
              classroomId: toClassroomId, enrollmentStatus: "ACTIVE",
              movements: { none: { session: String(body.expectedSession || ""), fromClass: fromRoom.name, toClass: toRoom.name } },
            } });
            if (outsiders) return jsonError("Destination needs an office review. Ask the owner or principal.", 409);
          }
          if (teacher && movingCount + alreadyInTarget > toRoom.capacity)
            return jsonError("Insufficient seats. Ask the owner or principal.", 409);
          if (!teacher && alreadyInTarget > 0 && body.allowMerge !== true) {
            return jsonError(
              `${toRoom.name} still has ${alreadyInTarget} active students. Promote or graduate that class first (start from the highest class), then promote ${fromRoom.name}.`,
              409
            );
          }
          if (alreadyInTarget + movingCount > toRoom.capacity) {
            return jsonError(
              `${toRoom.name} capacity is ${toRoom.capacity}, but ${alreadyInTarget + movingCount} students would be in it. Increase capacity first.`,
              409
            );
          }
        }

        const config = current;
        const [source, target, roster] = await Promise.all([
          tx.classroom.findUnique({ where: { id: fromClassroomId } }),
          markGraduated || repeat ? null : tx.classroom.findUnique({ where: { id: toClassroomId } }),
          tx.studentProfile.findMany({ where: selection, select: { id: true } }),
        ]);
        if (!source) return jsonError("Classroom not found.", 404);
        if (roster.length !== ids.length || body.expectedSession !== config?.academicSession)
          return jsonError("Roster or academic session changed. Reload before continuing.", 409);
        if (!config || !config.academicSession) return jsonError("Check the session with the office.", 409);
        const alreadyMoved = await tx.classMovement.count({
            where: { studentId: { in: roster.map(row => row.id) }, session: config.academicSession, kind:{in:decisions} },
          });
        if (alreadyMoved) return jsonError("A selected student already has a decision in this session. Reload the roster.", 409);
        let changed = 0, missing = 0;
        const terms:string[] = [];
        if (target) {
          // Compare the same grade rules as the counter. Never return billing data to teachers.
          const structures = await tx.feeStructure.findMany({ where: { frequency: "MONTHLY" } });
          const pupils = await tx.studentProfile.findMany({ where: selection, select: {
            id:true, studentType: true, rteQuota: true, siblingDiscount: true,
            transportRoute: { select: { routeCode: true, monthlyFee: true } },
          } });
          const month = todayISO().slice(0, 7);
          for (const pupil of pupils) {
            const before = buildMonthlyCharge({ ...pupil, classroom: source }, structures, month);
            const after = buildMonthlyCharge({ ...pupil, classroom: target }, structures, month);
            if (!before || !after) missing++;
            else if (monthlyTerms(before) !== monthlyTerms(after)) changed++;
            terms.push(JSON.stringify([pupil.id,before && monthlyTerms(before),after && monthlyTerms(after)]));
          }
          if (teacher && (missing || changed)) return jsonError("This move needs office review. Ask the principal or owner.", 409);
        }
        // Recompute on confirmation. A review is not an authorization to skip any checks.
        const revision = createHash("sha256").update(JSON.stringify([
          config.academicSession, config.gradeOrderJson, source.id,source.name,target?.id,target?.name,target?.capacity,
          kind, occupied, [...ids].sort(),terms.sort()
        ])).digest("hex");
        if (action === "preview_promotion") {
          return jsonOk({ revision, count:roster.length,
            ...(session.role==="ADMIN" && target ? {changed,missing} : {}) });
        }
        if (body.revision !== undefined && body.revision !== revision) {
          return jsonError("The class or billing rules changed. Refresh and review again.",409);
        }
        if (roster.length) await tx.classMovement.createMany({ data: roster.map(student => ({
          studentId: student.id, actorId: session.id, session: config?.academicSession ?? "Unknown",
          kind, fromClass: source.name, toClass: repeat ? source.name : target?.name ?? null,
        })) });
        if (repeat) return {count:roster.length};
        return tx.studentProfile.updateMany({
          where: selection,
          data: markGraduated
            ? { enrollmentStatus: "GRADUATED", classroomId: null }
            : { classroomId: toClassroomId },
        });

      });
      if (result instanceof Response) return result;
      await recordAudit(
        session,
        repeat ? "CLASS_REPEAT" : "CLASS_PROMOTION",
        "Classroom",
        fromClassroomId,
        repeat ? `Recorded ${kind} for ${result.count} students.` : `Promoted ${result.count} active students (${markGraduated ? "GRADUATED" : `to ${toClassroomId}`}).`,
        {
          operation: "UPDATE",
          before: { fromClassroomId },
          after: { kind, count: result.count, markGraduated, toClassroomId: markGraduated ? null : toClassroomId },
        }
      );
      return jsonOk({ count: result.count });
    }

    if (session.role !== "ADMIN") {
      return jsonError("Only System Admin can modify school configuration, rules, or staff accounts.", 403);
    }

    if (action === "staff_access") {
      const { userId, blocked, previous } = body;
      if (typeof userId !== "string" || !Array.isArray(blocked) || typeof previous !== "string")
        return jsonError("Invalid access selection.", 400);
      const target = await prisma.user.findUnique({ where: { id: userId } });
      if (!target || !["PRINCIPAL","TEACHER","ACCOUNTANT","LIBRARIAN"].includes(target.role))
        return jsonError("Choose a non-admin staff account.", 400);
      const allowed = configurable(target.role as UserRole);
      if (blocked.some(key => !allowed.includes(key))) return jsonError("Invalid module.", 400);
      const blockedModules = allowed.filter(key => blocked.includes(key)).join(",");
      const result = await prisma.user.updateMany({
        where: { id: userId, role: target.role, blockedModules: previous }, data: { blockedModules },
      });
      if (!result.count) return jsonError("Access changed. Reload before editing.", 409);
      await recordAudit(session, "STAFF_ACCESS_UPDATED", "User", userId, "Changed staff module access",
        { operation: "UPDATE", before: { blockedModules: previous }, after: { blockedModules } });
      return jsonOk({ blockedModules });
    }

    if (action === "reset_demo_data") {
      const password = String(body.password || "");
      const confirmText = String(body.confirmText || "").trim();
      const maxGrade = String(body.maxGrade || "ALL").trim();
      if (confirmText !== "RESET DEMO DATA") {
        await recordAudit(session, "DEMO_RESET_DENIED", "Security", "default", `Rejected Reset Demo Data attempt by ${session.email}: confirmation phrase mismatch.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError('Type "RESET DEMO DATA" exactly to confirm database cleanup.', 400);
      }
      const adminUser = await prisma.user.findUnique({ where: { id: session.id } });
      if (!adminUser || !(await verifyPassword(password, adminUser.passwordHash))) {
        await recordAudit(session, "DEMO_RESET_DENIED", "Security", "default", `Rejected Reset Demo Data attempt by ${session.email}: invalid admin password.`, { operation: "AUTH", riskLevel: "HIGH" });
        return jsonError("Admin password verification failed.", 403);
      }

      if (!consumePermit(body.confirmationToken, session.id, "reset:" + maxGrade)) return jsonError("Confirmation expired or missing. Review and confirm again.", 409);
      await safetyBackup("reset");

      const maxRank = maxGrade === "ALL" ? 999 : gradeRank(maxGrade);
      const [allRooms, allStructures, studentCount, invoiceCount, receiptCount] = await Promise.all([
        prisma.classroom.findMany({ select: { id: true, name: true, gradeLevel: true } }),
        prisma.feeStructure.findMany({ select: { id: true, gradeLevel: true } }),
        prisma.studentProfile.count(),
        prisma.invoice.count(),
        prisma.payment.count(),
      ]);
      const dropRoomIds =
        maxGrade === "ALL"
          ? []
          : allRooms
              .filter((r) => {
                const rank = gradeRank(r.name);
                return rank < 999 && rank > maxRank;
              })
              .map((r) => r.id);
      const dropStructureIds =
        maxGrade === "ALL"
          ? []
          : allStructures
              .filter((s) => {
                const rank = gradeRank(s.gradeLevel);
                return rank < 999 && rank > maxRank;
              })
              .map((s) => s.id);

      const studentDocsToClean = await prisma.schoolDocument.findMany({
        where: { scope: "STUDENT" },
        select: { storageKey: true },
      });

      await prisma.$transaction(
        async (tx) => {
          await tx.feeApproval.deleteMany({});
          await tx.refund.deleteMany({});
          await tx.feeReminder.deleteMany({});
          await tx.payment.deleteMany({});
          await tx.invoiceItem.deleteMany({});
          await tx.invoice.deleteMany({});
          await tx.cautionDeposit.deleteMany({});
          await tx.attendance.deleteMany({});
          await tx.grade.deleteMany({});
          await tx.exam.deleteMany({});
          await tx.homeworkSubmission.deleteMany({});
          await tx.homework.deleteMany({});
          await tx.certificate.deleteMany({});
          await tx.libraryIssue.deleteMany({});
          await tx.gatePass.deleteMany({});
          await tx.staffLeave.deleteMany({});
          await tx.payrollRecord.deleteMany({});
          await tx.expenseRecord.deleteMany({});
          await tx.bankDeposit.deleteMany({});
          await tx.announcement.deleteMany({});
          await tx.admissionApplication.deleteMany({});
          await tx.registerScanBatch.deleteMany({});
          await tx.jobRun.deleteMany({});
          await tx.parentProfile.deleteMany({});
          await tx.studentProfile.deleteMany({});
          await tx.user.deleteMany({ where: { role: { in: ["STUDENT", "PARENT"] } } });
          const books = await tx.libraryBook.findMany({ select: { id: true, totalCopies: true } });
          for (const b of books) {
            await tx.libraryBook.update({ where: { id: b.id }, data: { availableCopies: b.totalCopies } });
          }
          if (dropRoomIds.length > 0) {
            await tx.timetableSlot.deleteMany({ where: { classroomId: { in: dropRoomIds } } });
            await tx.classSubject.deleteMany({ where: { classroomId: { in: dropRoomIds } } });
            await tx.classroom.deleteMany({ where: { id: { in: dropRoomIds } } });
          }
          if (dropStructureIds.length > 0) {
            await tx.feeStructure.deleteMany({ where: { id: { in: dropStructureIds } } });
          }
        },
        { timeout: 30000 }
      );

      if (studentDocsToClean.length > 0) {
        try {
          const docsRoot = resolveDocumentsRoot();
          for (const d of studentDocsToClean) {
            const p = path.join(docsRoot, path.basename(d.storageKey));
            if (fs.existsSync(p)) fs.unlinkSync(p);
          }
        } catch {}
      }

      await recordAudit(
        session,
        "DEMO_DATA_RESET",
        "SchoolConfig",
        "default",
        `Cleared demo data for production go-live (kept classes up to ${maxGrade}; removed ${studentCount} students, ${invoiceCount} invoices, ${receiptCount} receipts, ${dropRoomIds.length} higher classrooms).`,
        {
          operation: "DELETE",
          before: {
            students: studentCount,
            invoices: invoiceCount,
            receipts: receiptCount,
            droppedClassrooms: dropRoomIds.length,
            droppedFeeStructures: dropStructureIds.length,
            maxGradeKept: maxGrade,
          },
        }
      );

      return jsonOk({
        ok: true,
        removed: {
          students: studentCount,
          invoices: invoiceCount,
          receipts: receiptCount,
          classrooms: dropRoomIds.length,
          feeStructures: dropStructureIds.length,
        },
      });
    }

    if (action === "update_school_config") {
      const beforeCfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
      const schoolName = String(body.schoolName || "").trim().slice(0, 120);
      if (!schoolName) return jsonError("School name cannot be blank.", 400);
      const parsedFine =
        body.lateFinePerDay !== undefined && body.lateFinePerDay !== null && body.lateFinePerDay !== ""
          ? parseMoney(body.lateFinePerDay, { allowZero: true, max: 10000 })
          : undefined;
      if (parsedFine === null) return jsonError("Late fine per day must be between ₹0 and ₹10,000.", 400);

      const config = await prisma.schoolConfig.upsert({
        where: { id: "default" },
        update: {
          schoolName,
          tagline: String(body.tagline || "").trim(),
          board: String(body.board || "JAC / CBSE").trim(),
          udiseCode: String(body.udiseCode || "").trim(),
          affiliationNo: String(body.affiliationNo || "").trim(),
          academicSession: String(body.academicSession || "2026-27").trim(),
          address: String(body.address || "").trim(),
          phone: String(body.phone || "").trim(),
          email: String(body.email || "").trim(),
          principalName: String(body.principalName || "").trim(),
          ...(parsedFine !== undefined ? { lateFinePerDay: parsedFine } : {}),
          upiId: String(body.upiId || "dilipcentral@sbi").trim(),
          upiPayeeName: String(body.upiPayeeName || schoolName || "School Fees").trim(),
        },
        create: {
          id: "default",
          schoolName,
        },
      });
      await recordAudit(
        session,
        "SCHOOL_CONFIG_UPDATED",
        "SchoolConfig",
        "default",
        `Updated school details (${config.schoolName}, Session ${config.academicSession}).`,
        {
          operation: "UPDATE",
          before: beforeCfg ? { ...beforeCfg } as Record<string, unknown> : null,
          after: { ...config } as Record<string, unknown>,
        }
      );
      return jsonOk({ schoolConfig: config });
    }

    // Fee rules + on/off switches for every automatic job
    if (action === "update_fee_rules") {
      const beforeCfg = await prisma.schoolConfig.findUniqueOrThrow({ where: { id: "default" } });
      const lateFineMode = body.lateFineMode === undefined ? beforeCfg.lateFineMode : body.lateFineMode;
      if (!["SLAB", "FLAT"].includes(lateFineMode)) return jsonError("Invalid fine mode.", 400);
      let slabs = body.lateFineSlabsJson === undefined ? beforeCfg.lateFineSlabsJson || "[]" : body.lateFineSlabsJson;
      try {
        if (typeof slabs === "string") slabs = JSON.parse(slabs);
      } catch {
        return jsonError("Late fine slabs JSON is malformed.", 400);
      }
      const error = ruleError({ ...body, lateFineMode }, slabs);
      if (error) return jsonError(error, 400);
      const lateFineSlabsJson = JSON.stringify(slabs.map((s: {fromDay: number; toDay: number; type: string; amount: number}) => ({
        fromDay: Number(s.fromDay), toDay: Number(s.toDay), type: s.type, amount: Number(s.amount),
      })));
      const config = await prisma.schoolConfig.update({
        where: { id: "default" },
        data: {
          lateFineMode,
          lateFineSlabsJson,
          lateFinePerDay: decimal(body.lateFinePerDay, beforeCfg.lateFinePerDay),
          lateFineCap: decimal(body.lateFineCap, beforeCfg.lateFineCap),
          graceDays: decimal(body.graceDays, beforeCfg.graceDays),
          concessionApprovalLimit: decimal(body.concessionApprovalLimit, beforeCfg.concessionApprovalLimit),
          accountantExpenseLimit: decimal(body.accountantExpenseLimit, beforeCfg.accountantExpenseLimit),
          autoInvoiceEnabled: body.autoInvoiceEnabled ?? beforeCfg.autoInvoiceEnabled,
          autoInvoiceDay: decimal(body.autoInvoiceDay, beforeCfg.autoInvoiceDay),
          autoLateFineEnabled: body.autoLateFineEnabled ?? beforeCfg.autoLateFineEnabled,
          autoReminderEnabled: body.autoReminderEnabled ?? beforeCfg.autoReminderEnabled,
          autoReminderDaysBefore: decimal(body.autoReminderDaysBefore, beforeCfg.autoReminderDaysBefore),
        },
      });
      await recordAudit(
        session,
        "FEE_RULES_UPDATED",
        "SchoolConfig",
        "default",
        `Fee rules (${config.lateFineMode}): fine Rs.${config.lateFinePerDay}/day (cap Rs.${config.lateFineCap}, grace ${config.graceDays}d), approval above Rs.${config.concessionApprovalLimit}; ` +
          `auto invoices ${config.autoInvoiceEnabled ? `ON (day ${config.autoInvoiceDay})` : "OFF"}, auto late fines ${config.autoLateFineEnabled ? "ON" : "OFF"}, auto reminders ${config.autoReminderEnabled ? `ON (${config.autoReminderDaysBefore}d before)` : "OFF"}.`,
        {
          operation: "UPDATE",
          before: beforeCfg ? {
            lateFineMode: beforeCfg.lateFineMode,
            lateFinePerDay: beforeCfg.lateFinePerDay,
            lateFineCap: beforeCfg.lateFineCap,
            graceDays: beforeCfg.graceDays,
            concessionApprovalLimit: beforeCfg.concessionApprovalLimit,
            accountantExpenseLimit: beforeCfg.accountantExpenseLimit,
            autoInvoiceEnabled: beforeCfg.autoInvoiceEnabled,
            autoLateFineEnabled: beforeCfg.autoLateFineEnabled,
            autoReminderEnabled: beforeCfg.autoReminderEnabled,
          } : null,
          after: {
            lateFineMode: config.lateFineMode,
            lateFinePerDay: config.lateFinePerDay,
            lateFineCap: config.lateFineCap,
            graceDays: config.graceDays,
            concessionApprovalLimit: config.concessionApprovalLimit,
            accountantExpenseLimit: config.accountantExpenseLimit,
            autoInvoiceEnabled: config.autoInvoiceEnabled,
            autoLateFineEnabled: config.autoLateFineEnabled,
            autoReminderEnabled: config.autoReminderEnabled,
          },
        }
      );
      return jsonOk({ schoolConfig: config });
    }

    if (action === "create_staff_user") {
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const role = String(body.role || "ACCOUNTANT");
      if (!name || !isValidEmail(email) || !["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN"].includes(role)) {
        return jsonError("Valid name, email, and role are required.", 400);
      }
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) return jsonError("Email already exists.", 409);
      const tempPassword = generateTempPassword();
      const user = await prisma.user.create({
        data: {
          name,
          email,
          phone: body.phone ? String(body.phone) : null,
          role,
          passwordHash: hashPassword(tempPassword),
          mustChangePassword: true,
        },
        select: { id: true, name: true, email: true, role: true, isActive: true },
      });
      await recordAudit(
        session,
        "STAFF_USER_CREATED",
        "User",
        user.id,
        `Created ${role} account for ${name} (${email}).`,
        { operation: "CREATE", after: { name, email, role } }
      );
      // Temporary password is shown once to the admin; the user must change it at first sign-in
      return jsonOk({ user, tempPassword }, 201);
    }

    if (action === "toggle_user_active") {
      const userId = String(body.userId || "");
      if (typeof body.isActive !== "boolean") return jsonError("Select active status.", 400);
      const isActive = body.isActive;
      if (userId === session.id) {
        return jsonError("Cannot disable your own active admin account.", 400);
      }
      const targetUser = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true, isActive: true } });
      if (!targetUser) return jsonError("User account not found.", 404);
      await prisma.user.update({ where: { id: userId }, data: { isActive, ...(!isActive ? { passwordChangedAt: new Date() } : {}) } });
      await recordAudit(
        session,
        "USER_STATUS_CHANGED",
        "User",
        userId,
        `Set ${targetUser.email} active status to ${isActive}.`,
        {
          operation: "UPDATE",
          before: { email: targetUser.email, role: targetUser.role, isActive: targetUser.isActive },
          after: { email: targetUser.email, role: targetUser.role, isActive },
        }
      );
      return jsonOk({ ok: true });
    }

    return jsonError("Unknown settings action.", 400);
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return jsonError("Failed to update settings.", 500);
  }
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));
