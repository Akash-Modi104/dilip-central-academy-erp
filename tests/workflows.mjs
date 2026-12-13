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
  const options = {action:"promotion_options"};
  const originalPlan = await request("admin","/api/settings",options);
  const ownPlan = await request("teacher","/api/settings",options);
  assert.ok(ownPlan.sources.every(r=>r.id!==otherClass.id));
  assert.equal(ownPlan.history,undefined);
  assert.ok(ownPlan.sources.flatMap(s=>s.targets).every(t=>!("count" in t) && !("capacity" in t)));
  for (const role of ["accountant","librarian"]) await request(role,"/api/settings",options,403);
  const ukg = originalPlan.sources.find(s=>s.grade==="UKG" && s.section==="B");
  const oneB = originalPlan.sources.find(s=>s.grade==="Class I" && s.section==="B");
  assert.equal(ukg.suggested,oneB.id);
  assert.equal(originalPlan.sources.find(s=>s.grade==="Class X").targets.length,0);
  const newRoom = (gradeLevel,section)=>({type:"classroom",name:gradeLevel+" - "+section,gradeLevel,section,capacity:4});
  const firstC = (await request("admin","/api/academics",newRoom("Class I","C"),201)).classroom;
  const beforeC = (await request("principal","/api/settings",options)).sources.find(s=>s.id===firstC.id);
  assert.equal(beforeC.suggested,"");
  const secondC = (await request("admin","/api/academics",newRoom("Class II","C"),201)).classroom;
  await request("admin","/api/academics",newRoom("Class II","c"),409);
  const afterC = (await request("principal","/api/settings",options)).sources.find(s=>s.id===firstC.id);
  assert.equal(afterC.suggested,secondC.id);
  assert.deepEqual(afterC.targets.map(t=>t.section),["A","B","C"]);
  await request("admin","/api/academics",newRoom("Prep","A"),201);
  const standard=await request("admin","/api/settings",options);
  const order=standard.grades.filter(g=>g!=="Prep");
  order.splice(order.indexOf("Class I"),0,"Prep");
  const saveOrder={action:"save_grade_order",grades:standard.grades,previous:standard.previous,order};
  for (const role of ["teacher","principal","accountant"]) await request(role,"/api/settings",saveOrder,403);
  await request("admin","/api/settings",{...saveOrder,order:[...order,order[0]]},400);
  await request("admin","/api/settings",{...saveOrder,order:[...order].reverse()},400);
  await request("admin","/api/settings",saveOrder);
  await request("admin","/api/settings",saveOrder,409);
  const custom=await request("admin","/api/settings",options);
  assert.equal(custom.sources.find(s=>s.id===ukg.id).targets[0].name,"Prep - A");
  const ukgPupil=(await request("admin","/api/settings",{action:"promotion_roster",fromClassroomId:ukg.id})).roster[0];
  const stale={action:"promote_class",studentIds:[ukgPupil.id],fromClassroomId:ukg.id,toClassroomId:oneB.id,expectedSession:standard.session,expectedOrder:standard.previous};
  await request("admin","/api/settings",stale,409);
  await request("admin","/api/settings",{...stale,expectedOrder:custom.previous},400);
  await request("admin","/api/settings",{...saveOrder,previous:custom.previous,order:[]});
  assert.equal((await db.studentProfile.findUniqueOrThrow({where:{id:ukgPupil.id}})).classroomId,ukg.id);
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
  await request("teacher", "/api/settings", {...routine,action:"preview_promotion"}, 409);
  const movePreview = await request("admin","/api/settings",{...routine,action:"preview_promotion"});
  assert.equal(movePreview.changed,1);
  assert.equal((await request("principal","/api/settings",{...routine,action:"preview_promotion"})).changed,undefined);
  assert.equal(await db.classMovement.count({where:{studentId:pupil}}),0);
  assert.equal((await db.studentProfile.findUniqueOrThrow({ where: { id: pupil } })).classroomId, hw.classroomId);
  await db.feeStructure.deleteMany({ where: { gradeLevel: "Class XI" } });
  await db.feeStructure.createMany({ data: monthly.map(({ id, ...row }) => ({ ...row, gradeLevel: "Class XI" })) });
  await request("admin","/api/settings",{...routine,revision:movePreview.revision},409);
  const teacherCheck = await request("teacher","/api/settings",{...routine,action:"preview_promotion"});
  assert.equal(teacherCheck.changed,undefined);
  assert.equal(teacherCheck.count,1);
  routine.revision=teacherCheck.revision;
  const records = () => Promise.all([
    db.invoice.findMany({ where: { studentId: pupil }, include: { payments: true } }),
    db.attendance.findMany({ where: { studentId: pupil } }),
  ]);
  const before = await records();
  assert.equal((await request("teacher", "/api/settings", routine)).count, 1);
  assert.deepEqual(await records(), before);
  await request("teacher", "/api/profiles?type=STUDENT&id=" + pupil, undefined, 403);
  await request("teacher", "/api/settings", { ...routine, revision:undefined, studentIds: [teacherRoster.roster.at(-2).id] });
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
  await request("admin","/api/settings",{...selected,fromClassroomId:dest.id,studentIds:[remaining[0].id]},409);
  const lastPlan=await request("principal","/api/settings",options);
  assert.ok(lastPlan.history.some(h=>h.fromClass && h.toClass===dest.name && h.actor));
  const repeatId=remaining[2].id;
  const repeatMove={action:"promote_class",studentIds:[repeatId],fromClassroomId:hw.classroomId,expectedSession:list.session,repeat:"REPEAT_FAILED"};
  const snapshot=()=>Promise.all([db.studentProfile.findUniqueOrThrow({where:{id:repeatId}}),
    db.invoice.findMany({where:{studentId:repeatId},include:{payments:true}}), db.attendance.findMany({where:{studentId:repeatId}})]);
  const initial=await snapshot();
  await request("teacher","/api/settings",repeatMove,403);
  await request("admin","/api/settings",{...repeatMove,markGraduated:true},400);
  await request("principal","/api/settings",{...repeatMove,toClassroomId:dest.id},400);
  await request("principal","/api/settings",{...repeatMove,repeat:"absent"},400);
  const reviewRepeat=await request("principal","/api/settings",{...repeatMove,action:"preview_promotion"});
  await request("principal","/api/settings",{...repeatMove,repeat:"REPEAT_OTHER",revision:reviewRepeat.revision},409);
  await request("principal","/api/settings",{...repeatMove,revision:reviewRepeat.revision});
  await request("admin","/api/settings",repeatMove,409);
  assert.deepEqual(await snapshot(),initial);
  const viewJourney=async who=>(await request(who,"/api/profiles?type=STUDENT&id="+repeatId)).profile;
  assert.equal((await viewJourney("teacher")).movements[0].kind,"REPEAT_FAILED");
  for (const role of ["librarian","accountant"]) assert.deepEqual((await viewJourney(role)).movements,[]);
  const oldJoin={studentId:repeatId,kind:"ADMITTED",date:"2022-04-04",origin:"Class VI - A"};
  await request("principal","/api/profiles",oldJoin,403);
  await request("admin","/api/profiles",{...oldJoin,date:"2022-02-31"},400);
  await request("admin","/api/profiles",oldJoin,201);
  await request("admin","/api/profiles",oldJoin,409);
  const oldResult={...oldJoin,kind:"PROMOTED",date:"2023-03-26",destination:"Class VII - B"};
  await request("admin","/api/profiles",oldResult,201);
  await request("admin","/api/profiles",{...oldResult,kind:"REPEAT_FAILED"},409);
  await request("admin","/api/profiles",{...oldResult,date:"2024-03-25",kind:"REPEAT_OTHER",origin:"Class VII - B"},201);
  const journey=await viewJourney("admin");
  assert.equal(journey.admissionDate.slice(0,10),oldJoin.date);
  assert.deepEqual(journey.movements.map(m=>m.kind),["REPEAT_FAILED","REGISTER_REPEAT_OTHER","REGISTER_PROMOTED","REGISTER_ADMITTED"]);
  assert.deepEqual(await snapshot(),initial);
  await request("admin","/api/students/"+repeatId,undefined,409,"DELETE");
  const direct={name:"Journey Test",email:"journey@example.test",classroomId:firstC.id,admissionDate:"2025-04-21",dateOfBirth:"2018-01-03"};
  await request("admin","/api/students",{...direct,admissionDate:"2015-01-01"},400);
  const enrolled=(await request("admin","/api/students",direct,201)).student;
  await request("admin","/api/students/"+enrolled.id,{classroomId:secondC.id},200,"PATCH");
  const eventList=(await request("principal","/api/profiles?type=STUDENT&id="+enrolled.id)).profile.movements;
  assert.deepEqual(eventList.map(m=>m.kind),["REASSIGNED","ADMITTED"]);
  assert.equal(eventList[1].toClass,firstC.name);
  assert.equal(eventList[0].toClass,secondC.name);
  assert.equal(eventList[1].movedAt.slice(0,10),direct.admissionDate);
  const tcStudent=(await request("admin","/api/fees/setup",{action:"quick_add_student",name:"Rani Kumari",fatherName:"Amar Kumar",guardianPhone:"9876543201",classroomId:firstC.id,openingDue:1200},201)).student;
  const studentId=tcStudent.id;
  const tcBody={studentId,type:"TRANSFER",reason:"Moved away",overrideFeeCheck:true,overrideReason:"Guardian will settle later"};
  const certUrl="/api/certificates";
  await request("admin",certUrl,{...tcBody,overrideFeeCheck:"false"},400);
  const tc=(await request("admin",certUrl,tcBody,201)).certificate;
  assert.equal(tc.feeCleared,false);
  const dueList=()=>request("accountant","/api/fees/invoices?status=TC_DUES&q="+encodeURIComponent(tcStudent.admissionNo));
  const bill=(await dueList()).invoices.find(i=>i.studentId===studentId);
  const payment={invoiceId:bill.id,method:"CASH",amount:400,expectedBalance:1200};
  await request("teacher","/api/payments",payment,403);
  await request("accountant","/api/payments",{...payment,amount:1200.01},400);
  await request("accountant","/api/payments",{...payment,creditExcessToAdvance:true},400);
  const firstReceipt=await request("accountant","/api/payments",payment,201);
  await request("accountant","/api/payments",payment,409);
  assert.equal((await dueList()).invoices.find(i=>i.id===bill.id).paidAmount,400);
  const clearance={studentId,type:"FEE_PAID"};
  await request("admin",certUrl,clearance,400);
  const lastReceipt=await request("accountant","/api/payments",{...payment,expectedBalance:800,amount:800},201);
  assert.notEqual(firstReceipt.payment.receiptNo,lastReceipt.payment.receiptNo);
  assert.equal((await dueList()).invoices.some(i=>i.id===bill.id),false);
  await request("admin",certUrl,clearance,201);
  assert.equal((await db.certificate.findUniqueOrThrow({where:{id:tc.id}})).feeCleared,false);
  assert.equal((await db.studentProfile.findUniqueOrThrow({where:{id:studentId}})).enrollmentStatus,"TC_ISSUED");
  assert.equal(await db.invoice.count({where:{studentId}}),1);
  await request("accountant","/api/safety-confirm",{operation:"reset",scope:"ALL",password:"password123"},403);
  await request("admin","/api/safety-confirm",{operation:"reset",scope:"ALL",password:"wrong"},403);
  const scope="reset-safety-test";
  const permit=await request("admin","/api/safety-confirm",{operation:"restore",scope,password:"password123"});
  assert.equal(permit.expiresIn,120);
  assert.match(permit.token,/^[a-f0-9]{64}$/);
  await request("admin","/api/settings",{action:"reset_demo_data",confirmText:"RESET DEMO DATA",password:"password123",maxGrade:"ALL",confirmationToken:permit.token},409);
  await request("admin","/api/settings",{action:"reset_demo_data",confirmText:"RESET DEMO DATA",password:"password123",maxGrade:"ALL"},409);
  const batchBody={registerType:"OPENING_DUES",title:"Retry check",rows:[{admissionNo:tcStudent.admissionNo,amount:123,dueDate:"2026-04-01"}]};
  const beforeRetry=await db.invoice.count();
  const imported=await request("admin","/api/migration",batchBody,201);
  assert.equal(imported.importedCount,1);
  await request("admin","/api/migration",batchBody,409);
  assert.equal(await db.invoice.count(),beforeRetry+1);
  const invalidBatch=await request("admin","/api/migration",{registerType:"STUDENTS",rows:[{name:"Invalid Class",admissionNo:"BAD-ROOM",className:"Missing Class - Z"},{name:"Invalid Phone",admissionNo:"BAD-PHONE",phone:"12345"}]},201);
  assert.equal(invalidBatch.importedCount,0);
  assert.equal(invalidBatch.skippedCount,2);
  const memo={admissionNo:enrolled.admissionNo,amount:500,paidAmount:100,method:"CASH",date:"2026-04-15",memoNo:"VERIFY-991"};
  const beforeBills=await db.invoice.count();
  const rejected=await request("accountant","/api/migration",{registerType:"FEE_MEMOS",rows:[{...memo,paidAmount:""},{...memo,date:"bogus"},{...memo,method:"unknown"}]},201);
  assert.equal(rejected.skippedCount,3);
  assert.equal(await db.invoice.count(),beforeBills);
  console.log(checks, "workflow requests passed, including register, access, cash reconciliation, reviews and class history");
} finally { await db.$disconnect(); }
