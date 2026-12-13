import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

assert.match(process.env.DATABASE_URL, /\/school-erp-tests\.[^/]+\/erp\.sqlite$/);
assert.equal(new URL(process.env.BASE).hostname, "127.0.0.1");
const db = new PrismaClient();
const cookies = {};
let checks = 0;
async function request(who, path, body, status = 200, method = body ? "POST" : "GET") {
  const res = await fetch(process.env.BASE + path, { method, redirect: "manual",
    headers: { Cookie: cookies[who] || "", "Content-Type": "application/json" },
    body: body && JSON.stringify(body) });
  const cookie = res.headers.get("set-cookie");
  if (cookie) cookies[who] = cookie.split(";")[0];
  const data = await res.json().catch(() => ({}));
  assert.equal(res.status, status, [who, path, data.error, res.status, status].join(" "));
  checks++;
  return data;
}

try {
  for (const who of ["admin", "teacher", "accountant", "principal", "librarian"]) {
    await request(who, "/api/auth/login", { email: who + "@school.edu.in", password: "password123" });
  }
  const teacher = (await request("teacher", "/api/auth/me")).user;
  const pupils = await db.studentProfile.findMany({ select: { id: true, admissionNo: true }, orderBy: { admissionNo: "asc" } });
  assert.ok(pupils.length > 300);
  for (const actor of ["admin", "principal"]) {
    const directory = await request(actor, "/api/profiles");
    assert.equal(directory.counts.students, pupils.length);
    assert.deepEqual(directory.students.map(row => row.id), pupils.map(row => row.id));
    const last = pupils.at(-1);
    const matches = await request(actor, "/api/profiles?q=" + encodeURIComponent(last.admissionNo));
    assert.ok(matches.students.some(row => row.id === last.id));
  }
  const teacherList = await request("teacher", "/api/profiles");
  const assigned = await db.studentProfile.findMany({ where: { classroom: { OR: [
    { classTeacherId: teacher.teacherProfileId }, { classSubjects: { some: { teacherId: teacher.teacherProfileId } } },
  ] } }, select: { id: true }, orderBy: { admissionNo: "asc" } });
  assert.equal(teacherList.counts.students, assigned.length);
  assert.deepEqual(teacherList.students.map(row => row.id), assigned.map(row => row.id));
  console.log("Directory verified for", pupils.length, "pupils and", assigned.length, "assigned to teacher");
  const settings = { action: "staff_access", userId: teacher.id, previous: "", blocked: ["homework"] };
  await request("principal", "/api/settings", settings, 403);
  await request("admin", "/api/settings", { ...settings, blocked: ["fees"] }, 400);
  await request("admin", "/api/settings", settings);
  await request("admin", "/api/settings", settings, 409);
  await request("teacher", "/homework", undefined, 307);
  await request("teacher", "/api/homework", undefined, 403);
  await request("teacher", "/api/homework/work?id=test", undefined, 403);
  await request("teacher", "/api/homework", {}, 403);
  await request("admin", "/api/settings", { ...settings, previous: "homework", blocked: [] });
  const hw = (await request("teacher", "/api/homework")).homeworks.find(h => h.teacherId === teacher.teacherProfileId && h.title.includes("Trigonometry"));
  assert.ok(hw);
  const url = "/api/homework/work";
  const roster = (await request("teacher", url + "?id=" + hw.id)).rows;
  assert.ok(roster.length);
  const entry = { action: "paper", studentId: roster[0].id, homeworkId: hw.id };
  await request("accountant", url, entry, 403);
  await request("teacher", url, { ...entry, studentId: "unknown" }, 409);
  await request("teacher", url, entry);
  await request("teacher", url, entry, 409);
  await request("teacher", url, { ...entry, action: "review", text: "शाबाश" });
  await request("teacher", url, { ...entry, action: "review", text: "overwrite" }, 409);
  await request("admin", "/api/homework?id=" + hw.id, undefined, 409, "DELETE");
  assert.equal((await request("teacher", url + "?id=" + hw.id)).rows[0].submissions[0].feedback, "शाबाश");
  const exam = await db.exam.findFirstOrThrow({ where: { classroomId: hw.classroomId, status: "PUBLISHED" } });
  const grade = { studentId: entry.studentId, marksObtained: 0 };
  // Negative requests must leave the grade, book count and configuration unchanged.
  const beforeGrade = await db.grade.findMany({ where: { examId: exam.id }, orderBy: { id: "asc" } });
  const beforeConfig = await db.schoolConfig.findUniqueOrThrow({ where: { id: "default" } });
  const bookCount = await db.libraryBook.count();
  const classCount = await db.classroom.count();
  const examCount = await db.exam.count();
  const schedule = { title: "Test", classroomId: exam.classroomId, subjectId: exam.subjectId, examDate: "2030-01-01", maxMarks: 100, passingMarks: 33 };
  for (const bad of [null, false, true, [], [2], {}, "", " ", "--", "2--", "1e2", "0x10", -1, 1.25]) {
    await request("admin", "/api/exams", { ...schedule, maxMarks: bad }, 400);
    await request("admin", "/api/exams", { ...schedule, passingMarks: bad }, 400);
    await request("admin", "/api/grades", { examId: exam.id, entries: [{ ...grade, marksObtained: bad }] }, 400);
    await request("admin", "/api/grades", { examId: exam.id, entries: [{ ...grade, graceMarks: bad }] }, 400);
    await request("admin", "/api/academics", { type: "classroom", gradeLevel: "4", name: "QA", capacity: bad }, 400);
    await request("admin", "/api/library", { action: "add_book", title: "QA", author: "Test", totalCopies: bad }, 400);
    await request("admin", "/api/settings", { action: "update_fee_rules", autoInvoiceDay: bad }, 400);
    await request("admin", "/api/transport", { routeCode: "QA", routeName: "Village", vehicleNumber: "JH01", driverName: "Test", driverPhone: "9876543210", monthlyFee: 200, capacity: bad }, 400);
  }
  for (const patch of [{maxMarks:0}, {maxMarks:1001}, {passingMarks:101}, {examDate:"2030-02-29"}, {title:"   "}])
    await request("admin", "/api/exams", { ...schedule, ...patch }, 400);
  const invoicesBefore = await db.invoice.count();
  for (const qty of [0, -1, 1.5, 101, "--", null, true, [1]]) {
    await request("admin", "/api/fees/enterprise", {action:"sell_catalog_items", studentId:grade.studentId, items:[{catalogItemId:"sample",qty}]}, 400);
  }
  assert.equal(await db.invoice.count(), invoicesBefore);
  for (const approve of [null, "false", 1, [], undefined]) {
    await request("admin", "/api/fees", {action:"decide_approval", approvalId:"sample", approve}, 400, "PATCH");
  }
  const tuitionBefore = await db.feeStructure.findMany({orderBy:{id:"asc"}});
  const first = {gradeLevel:"Class I", amount:101, dueDay:10};
  for (const patch of [{amount:"--"}, {amount:""}, {amount:-1}, {dueDay:0}, {dueDay:29}, {dueDay:1.5}, {includeTransport:"false"}, {gradeLevel:"Class I"}]) {
    await request("admin", "/api/fees/setup", {action:"save_grade_tuitions", grades:[first, {...first, gradeLevel:"Class II", ...patch}]}, 400);
  }
  assert.deepEqual(await db.feeStructure.findMany({orderBy:{id:"asc"}}), tuitionBefore);
  const slab = {fromDay:1, toDay:5, amount:20, type:"FIXED"};
  for (const patch of [{autoInvoiceEnabled:"false"}, {autoInvoiceDay:29}, {graceDays:61}, {lateFinePerDay:-0.001},
    {lateFineMode:"SLAB", lateFineSlabsJson:[slab, {...slab,fromDay:5,toDay:7}]}])
    await request("admin", "/api/settings", {action:"update_fee_rules", ...patch}, 400);
  await request("admin", "/api/grades", {examId:exam.id, entries:[{...grade, marksObtained:exam.maxMarks, graceMarks:1}]}, 400);
  await request("admin", "/api/grades", {examId:exam.id, entries:[grade], publish:"false"}, 400);
  assert.deepEqual(await db.grade.findMany({where:{examId:exam.id},orderBy:{id:"asc"}}), beforeGrade);
  assert.deepEqual(await db.schoolConfig.findUnique({where:{id:"default"}}), beforeConfig);
  assert.equal(await db.libraryBook.count(), bookCount);
  assert.equal(await db.classroom.count(), classCount);
  assert.equal(await db.exam.count(), examCount);
  const {book} = await request("admin", "/api/library", { action:"add_book", title:"QA", author:"Test", totalCopies:3 }, 201);
  const loan = {action:"issue_book", studentId:grade.studentId, bookId:book.id};
  await request("admin", "/api/library", {...loan,dueDate:"2032-02-31"}, 400);
  const attempts = await Promise.all([1,2].map(() => fetch(process.env.BASE+"/api/library", {method:"POST",
    headers:{Cookie:cookies.admin,"Content-Type":"application/json"}, body:JSON.stringify(loan)})));
  assert.deepEqual(attempts.map(r=>r.status).sort(), [201,409]);
  checks += 2;
  assert.equal(await db.libraryIssue.count({where:{bookId:book.id}}),1);
  assert.equal((await db.libraryBook.findUniqueOrThrow({where:{id:book.id}})).availableCopies,2);
  await request("teacher", "/api/grades", { examId: exam.id, entries: [grade] }, 403);
  await request("admin", "/api/grades", { examId: exam.id, entries: [grade, grade] }, 400);
  await request("admin", "/api/grades", { examId: exam.id, entries: [{ ...grade, marksObtained: "" }] }, 400);
  await request("admin", "/api/exams?id=" + exam.id, undefined, 409, "DELETE");
  const mark = { studentId: entry.studentId, status: "ABSENT" };
  await request("admin", "/api/attendance", { classroomId: hw.classroomId, entries: [mark, mark] }, 400);
  const baseline = (await request("admin", "/api/audit")).feeRiskMetrics;
  const invoice = await db.invoice.findFirstOrThrow();
  await db.payment.createMany({ data: Array.from({ length: 1005 }, (_, i) => ({
    invoiceId: invoice.id, receiptNo: "WORK-" + i, method: "CASH", amount: 100, advanceCredited: 1,
  })) });
  await db.refund.create({ data: { refundNo: "WORK-R", studentId: invoice.studentId, amount: 345,
    method: "CASH", kind: "WALLET_REFUND", reason: "Test", createdById: teacher.id, createdBy: "Test" } });
  const result = await request("admin", "/api/audit");
  const metrics = result.feeRiskMetrics;
  assert.equal(metrics.cashCollectedLookback - baseline.cashCollectedLookback, 101505);
  assert.equal(metrics.cashRefunds - baseline.cashRefunds, 345);
  assert.equal(metrics.undepositedCashGap, Math.max(0, metrics.cashCollectedLookback - metrics.cashRefunds - metrics.cashDepositedLookback - metrics.cashExpenseTotalLookback));
  const alert = result.reviewAlerts.find(a => a.ruleCode === "FEE_CASH_UNDEPOSITED_GAP");
  assert.ok(alert);
  const review = { alertKey: alert.alertKey, status: "INVESTIGATING", notes: "Check slips" };
  await request("admin", "/api/audit", { ...review, alertKey: "absent" }, 409);
  const saved = (await request("admin", "/api/audit", review)).review;
  assert.equal(saved.ruleCode, alert.ruleCode);
  await request("admin", "/api/audit", review, 409);
  await request("admin", "/api/audit", { ...review, previousReview: saved.reviewedAt, status: "DISMISSED_OK" });
  assert.equal((await request("accountant", "/api/audit")).feeRiskMetrics, null);
  const directory = await request("teacher", "/api/students");
  assert.ok(directory.students.length);
  for (const student of directory.students) {
    for (const field of ["aadhaarMasked", "familyGroupId", "advanceCredit", "siblingDiscount", "medicalNotes", "transportRoute"])
      assert.ok(!(field in student), field);
  }
  assert.equal((await request("teacher", "/api/dashboard")).schoolConfig.accountantSignature, undefined);
  const libraryView = await request("librarian", "/api/profiles?type=STUDENT&id=" + entry.studentId);
  for (const field of ["guardianPhone", "address", "dateOfBirth", "familyGroupId", "parentAccount", "medicalNotes"])
    assert.equal(libraryView.profile[field], null, field);
  const own = { action: "promotion_roster", fromClassroomId: hw.classroomId };
  const teacherRoster = await request("teacher", "/api/settings", own);
  assert.ok(teacherRoster.roster.length >= 5);
  const otherClass = await db.classroom.findFirstOrThrow({ where: { classTeacherId: { not: teacher.teacherProfileId } } });
  await request("teacher", "/api/settings", { ...own, fromClassroomId: otherClass.id }, 403);
  await request("admin", "/api/settings", { ...settings, blocked: ["promotion"] });
  await request("teacher", "/api/settings", own, 403);
  await request("admin", "/api/settings", { ...settings, previous: "promotion", blocked: [] });
  const next = await db.classroom.create({ data: { name: "Class XI - A", gradeLevel: "Class XI", section: "A", capacity: 30 } });
  const pupil = teacherRoster.roster.at(-1).id;
  const routine = { action: "promote_class", fromClassroomId: hw.classroomId, toClassroomId: next.id,
    expectedSession: teacherRoster.session, studentIds: [pupil] };
  await request("teacher", "/api/settings", { ...routine, allowMerge: true }, 403);
  await request("teacher", "/api/settings", { ...routine, markGraduated: true }, 403);
  await request("teacher", "/api/settings", { ...routine, toClassroomId: otherClass.id }, 403);
  const monthly = await db.feeStructure.findMany({ where: { gradeLevel: "Class X", frequency: "MONTHLY" } });
  assert.ok(monthly.length);
  await db.feeStructure.createMany({ data: monthly.map(({ id, ...row }) => ({ ...row, gradeLevel: "Class XI", amount: row.amount + 500 })) });
  await request("teacher", "/api/settings", routine, 409);
  assert.equal((await db.studentProfile.findUniqueOrThrow({ where: { id: pupil } })).classroomId, hw.classroomId);
  await db.feeStructure.deleteMany({ where: { gradeLevel: "Class XI" } });
  await db.feeStructure.createMany({ data: monthly.map(({ id, ...row }) => ({ ...row, gradeLevel: "Class XI" })) });
  const records = () => Promise.all([
    db.invoice.findMany({ where: { studentId: pupil }, include: { payments: true } }),
    db.attendance.findMany({ where: { studentId: pupil } }),
  ]);
  const before = await records();
  assert.equal((await request("teacher", "/api/settings", routine)).count, 1);
  assert.deepEqual(await records(), before);
  await request("teacher", "/api/profiles?type=STUDENT&id=" + pupil, undefined, 403);
  await request("teacher", "/api/settings", { ...routine, studentIds: [teacherRoster.roster.at(-2).id] });
  const move = { action: "promote_class", fromClassroomId: hw.classroomId, markGraduated: true };
  const preview = { ...move, action: "promotion_roster" };
  await request("teacher", "/api/settings", preview, 403);
  const list = await request("principal", "/api/settings", preview);
  assert.ok(list.roster.length > 1);
  const selected = { ...move, expectedSession: list.session, studentIds: [entry.studentId] };
  await request("principal", "/api/settings", { ...selected, studentIds: [] }, 400);
  await request("principal", "/api/settings", { ...selected, studentIds: [entry.studentId, entry.studentId] }, 400);
  await request("principal", "/api/settings", { ...selected, expectedSession: "old" }, 409);
  await request("principal", "/api/settings", { ...selected, studentIds: [entry.studentId, "missing"] }, 409);
  assert.equal((await request("principal", "/api/settings", selected)).count, 1);
  await request("principal", "/api/settings", selected, 409);
  assert.equal((await request("admin", "/api/settings", preview)).roster.length, list.roster.length - 1);
  assert.equal(await db.classMovement.count({ where: { studentId: entry.studentId, toClass: null } }), 1);
  const dest = await db.classroom.create({ data: { name: "Class XI - Test", gradeLevel: "Class XI", section: "Test", capacity: 2 } });
  const remaining = list.roster.filter(row => row.id !== entry.studentId);
  const promote = { ...selected, markGraduated: false, toClassroomId: dest.id, studentIds: [remaining[0].id] };
  assert.equal((await request("admin", "/api/settings", promote)).count, 1);
  const second = { ...promote, studentIds: [remaining[1].id] };
  await request("principal", "/api/settings", second, 409);
  await db.classroom.update({ where: { id: dest.id }, data: { capacity: 1 } });
  await request("principal", "/api/settings", { ...second, allowMerge: true }, 409);
  await db.classroom.update({ where: { id: dest.id }, data: { capacity: 2 } });
  await request("principal", "/api/settings", { ...second, allowMerge: true });
  assert.equal(await db.studentProfile.count({ where: { classroomId: dest.id } }), 2);
  console.log(checks, "workflow requests passed, including register, access, cash reconciliation, reviews and class history");
} finally { await db.$disconnect(); }
