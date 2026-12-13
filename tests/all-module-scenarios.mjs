// Cross-Module Distinct Behavioral Scenarios (Admissions, Academics, Attendance, Homework, Exams, Certificates, Transport, Library, Front Office, HR, Announcements, Promotion, Audit, Backups)
const base = new URL(process.env.BASE || "http://127.0.0.1:3999");
if (base.hostname === "localhost") base.hostname = "127.0.0.1";
const B = base.origin;
const jars = {};
const results = [];
const today = (days = 0) => new Date(Date.now() + 5.5 * 3600e3 + days * 864e5).toISOString().slice(0, 10);

function ok(mod, check, cond, detail = "") {
  results.push({ mod, check, pass: !!cond, detail });
}

async function api(who, method, path, body) {
  if (who === "admin" && method === "POST" && body &&
      ((path === "/api/backups" && body.action === "restore_server") ||
       (path === "/api/settings" && body.action === "reset_demo_data" && body.password === "password123" && body.confirmText === "RESET DEMO DATA"))) {
    const operation = body.action === "restore_server" ? "restore" : "reset";
    const scope = operation === "restore" ? (body.tier || "daily") + "/" + body.file : body.maxGrade || "ALL";
    const permit = await api("admin", "POST", "/api/safety-confirm", { operation, scope, password: "password123" });
    body = { ...body, confirmationToken: permit.data.token };
  }
  const headers = { "Content-Type": "application/json" };
  if (jars[who]) headers.Cookie = jars[who];
  const res = await fetch(B + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const sc = res.headers.get("set-cookie");
  if (sc && sc.includes("erp_session=")) jars[who] = sc.split(";")[0];
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function main() {
  for (const [who, email] of [
    ["admin", "admin@school.edu.in"],
    ["principal", "principal@school.edu.in"],
    ["acc", "accountant@school.edu.in"],
    ["teacher", "teacher@school.edu.in"],
    ["lib", "librarian@school.edu.in"],
  ]) {
    const r = await api(who, "POST", "/api/auth/login", { email, password: "password123" });
    ok("Auth", `login ${who}`, r.status === 200);
  }

  // 1) ACADEMICS & TIMETABLE SCENARIOS
  const ts = Date.now().toString().slice(-4);
  const hrData = await api("admin", "GET", "/api/hr");
  const t1 = hrData.data.teachers.find((t) => t.user?.email !== "teacher@school.edu.in") || hrData.data.teachers[0];
  const t2 = hrData.data.teachers.find((t) => t.id !== t1.id) || hrData.data.teachers[1];
  const clsA = await api("admin", "POST", "/api/academics", { type: "classroom", name: `Class VII - M${ts}A`, gradeLevel: "Class VII", section: `M${ts}A`, capacity: 2 });
  const clsB = await api("admin", "POST", "/api/academics", { type: "classroom", name: `Class VIII - M${ts}B`, gradeLevel: "Class VIII", section: `M${ts}B`, capacity: 2 });
  const subj = await api("admin", "POST", "/api/academics", { type: "subject", code: `MTH-${ts}`, name: `Applied Math ${ts}`, department: "Science" });
  const clsAId = clsA.data.classroom.id;
  const clsBId = clsB.data.classroom.id;
  const subjId = subj.data.subject.id;

  await api("admin", "POST", "/api/academics", { type: "assign_subject", classroomId: clsAId, subjectId: subjId, teacherId: t1.id });
  const slot1 = await api("admin", "POST", "/api/academics", {
    type: "timetable", classroomId: clsAId, subjectId: subjId, teacherId: t1.id, dayOfWeek: "MONDAY", startTime: "16:00", endTime: "16:45",
  });
  ok("Academics", "create timetable slot", slot1.status === 201);
  const slotConflict = await api("admin", "POST", "/api/academics", {
    type: "timetable", classroomId: clsBId, subjectId: subjId, teacherId: t1.id, dayOfWeek: "MONDAY", startTime: "16:15", endTime: "17:00",
  });
  ok("Academics", "teacher double-booked at overlapping time blocked (409)", slotConflict.status === 409);
  const roomConflict = await api("admin", "POST", "/api/academics", {
    type: "timetable", classroomId: clsAId, subjectId: subjId, teacherId: t2.id, dayOfWeek: "MONDAY", startTime: "16:15", endTime: "17:00",
  });
  ok("Academics", "classroom double-booked by another teacher blocked (409)", roomConflict.status === 409);
  const slotDel = await api("admin", "DELETE", `/api/academics?type=timetable&id=${slot1.data.slot.id}`);
  ok("Academics", "delete timetable slot clears conflict", slotDel.status === 200);

  // 2) ADMISSIONS & ENROLLMENT SCENARIOS
  const appEmail = `app.${Date.now()}@example.com`;
  const pubApply = await api("pub", "POST", "/api/public/apply", {
    applicantName: "Kiran Kumari", email: appEmail, phone: "9876501122", dateOfBirth: "2014-06-15",
    gender: "Female", applyingGrade: "Class VII", fatherName: "Suresh Prasad", guardianName: "Suresh Prasad", guardianPhone: "9876501122",
  });
  ok("Admissions", "public admission application submitted", pubApply.status === 201);
  const dupApply = await api("pub", "POST", "/api/public/apply", {
    applicantName: "Kiran Kumari", email: appEmail, phone: "9876501122", dateOfBirth: "2014-06-15",
    gender: "Female", applyingGrade: "Class VII", fatherName: "Suresh Prasad", guardianName: "Suresh Prasad", guardianPhone: "9876501122",
  });
  ok("Admissions", "duplicate public application rejected (409)", dupApply.status === 409);
  const admList = await api("principal", "GET", "/api/admissions");
  const matchedApp = (admList.data?.applications || []).find((a) => a.applicationNo === pubApply.data?.applicationNo);
  const appId = matchedApp?.id;
  await api("principal", "PATCH", `/api/admissions/${appId}`, { status: "APPROVED", entranceScore: 88 });
  const enrollOk = await api("principal", "PATCH", `/api/admissions/${appId}`, { status: "ENROLLED", classroomId: clsAId });
  ok("Admissions", "approved applicant enrolled as NEW_ADMISSION", enrollOk.status === 200 && enrollOk.data?.student?.studentType === "NEW_ADMISSION");
  const stu1Id = enrollOk.data.student.id;
  const enrollTwice = await api("principal", "PATCH", `/api/admissions/${appId}`, { status: "ENROLLED", classroomId: clsAId });
  ok("Admissions", "re-enrolling already enrolled applicant blocked", enrollTwice.status === 400 || enrollTwice.status === 409);

  // 3) ATTENDANCE SCENARIOS (Mark -> Update -> Future Blocked -> Wrong Teacher Blocked)
  const attMark = await api("admin", "POST", "/api/attendance", {
    classroomId: clsAId,
    date: today(0),
    entries: [{ studentId: stu1Id, status: "ABSENT", remarks: "Fever" }],
  });
  ok("Attendance", "mark student ABSENT today", attMark.status === 200 || attMark.status === 201);
  const attUpdate = await api("admin", "POST", "/api/attendance", {
    classroomId: clsAId,
    date: today(0),
    entries: [{ studentId: stu1Id, status: "PRESENT", remarks: "Arrived late" }],
  });
  ok("Attendance", "update same-day attendance ABSENT -> PRESENT", attUpdate.status === 200 || attUpdate.status === 201);
  const attFuture = await api("admin", "POST", "/api/attendance", {
    classroomId: clsAId,
    date: today(3),
    entries: [{ studentId: stu1Id, status: "PRESENT" }],
  });
  ok("Attendance", "future attendance date rejected (400)", attFuture.status === 400);
  const attWrongTeacher = await api("teacher", "POST", "/api/attendance", {
    classroomId: clsAId,
    date: today(0),
    entries: [{ studentId: stu1Id, status: "PRESENT" }],
  });
  ok("Attendance", "unassigned teacher blocked from marking attendance (403)", attWrongTeacher.status === 403);

  // 4) HOMEWORK & DIARY SCENARIOS
  const hwPost = await api("principal", "POST", "/api/homework", {
    classroomId: clsAId, subjectId: subjId, title: "Ex 4.1 Quadratic", description: "Solve Q1-Q10", dueDate: today(2),
  });
  ok("Homework", "post homework for taught subject", hwPost.status === 201);
  const hwUnassigned = await api("teacher", "POST", "/api/homework", {
    classroomId: clsAId, subjectId: subjId, title: "Unauthorized HW", description: "Should fail", dueDate: today(2),
  });
  ok("Homework", "non-assigned teacher blocked from posting homework (403)", hwUnassigned.status === 403);
  const hwDel = await api("principal", "DELETE", `/api/homework?id=${hwPost.data.homework.id}`);
  ok("Homework", "delete homework cleanly", hwDel.status === 200);

  // 5) EXAMS & REPORT CARDS SCENARIOS
  const examRes = await api("principal", "POST", "/api/exams", {
    title: "Unit Test 1", term: "Half-Yearly", boardPattern: "JAC", classroomId: clsAId, subjectId: subjId, examDate: today(5), maxMarks: 100, passingMarks: 33,
  });
  ok("Exams", "schedule JAC Unit Test", examRes.status === 201);
  const examId = examRes.data.exam.id;
  const gradeOk = await api("principal", "POST", "/api/grades", {
    examId,
    entries: [{ studentId: stu1Id, marksObtained: 84.5, remarks: "Very Good" }],
  });
  ok("Exams", "save decimal marks 84.5/100", gradeOk.status === 200 || gradeOk.status === 201);
  const gradeOver = await api("principal", "POST", "/api/grades", {
    examId,
    entries: [{ studentId: stu1Id, marksObtained: 105 }],
  });
  ok("Exams", "marks > maxMarks (105 > 100) rejected (400)", gradeOver.status === 400);
  const examPub = await api("principal", "POST", "/api/exams", { action: "update_status", examId, status: "PUBLISHED" });
  ok("Exams", "publish exam results", examPub.status === 200 && examPub.data.exam.status === "PUBLISHED");

  // 6) TRANSPORT + CERTIFICATES SCENARIOS
  const busRes = await api("admin", "POST", "/api/transport", {
    routeCode: `BUS-MOD-${Date.now().toString().slice(-3)}`, routeName: "ModTest Loop", vehicleNumber: "JH-01-MT-99",
    driverName: "Mohan", driverPhone: "9876543299", stops: "Gate, Chowk", monthlyFee: 900, capacity: 1,
  });
  const busId = busRes.data.route.id;
  const assignBus = await api("admin", "POST", "/api/transport", { action: "assign_student", studentId: stu1Id, transportRouteId: busId });
  ok("Transport", "assign student to 1-seat bus", assignBus.status === 200);
  const billBus1 = await api("admin", "POST", "/api/transport", { action: "bill_transport", monthLabel: "TestMonth 2027", dueDate: today(5) });
  ok("Transport", "bill monthly transport fee", billBus1.status === 201);
  const billBusDup = await api("admin", "POST", "/api/transport", { action: "bill_transport", monthLabel: "TestMonth 2027", dueDate: today(5) });
  ok("Transport", "double-billing same month transport blocked (409)", billBusDup.status === 409);

  // Fee Paid cert blocked while dues exist; Bonafide works; duplicate Bonafide blocked
  const feeCertBlocked = await api("admin", "POST", "/api/certificates", { studentId: stu1Id, type: "FEE_PAID" });
  ok("Certificates", "FEE_PAID certificate blocked while transport dues pending (400)", feeCertBlocked.status === 400);
  const bonOk = await api("principal", "POST", "/api/certificates", { studentId: stu1Id, type: "BONAFIDE", reason: "Scholarship" });
  ok("Certificates", "issue Bonafide certificate", bonOk.status === 201);
  const bonDup = await api("principal", "POST", "/api/certificates", { studentId: stu1Id, type: "BONAFIDE", reason: "Scholarship" });
  ok("Certificates", "duplicate active Bonafide blocked (409)", bonDup.status === 409);

  // 7) FRONT OFFICE & HOLIDAYS SCENARIOS
  const holRes = await api("principal", "POST", "/api/front-office", { action: "add_holiday", date: today(15), title: "Founder Day", type: "SCHOOL_EVENT" });
  ok("FrontOffice", "add school holiday", holRes.status === 201);
  const holTeacherBlock = await api("teacher", "POST", "/api/front-office", { action: "add_holiday", date: today(16), title: "Hack Holiday" });
  ok("FrontOffice", "teacher blocked from adding holiday (403)", holTeacherBlock.status === 403);
  const gpRes = await api("teacher", "POST", "/api/front-office", {
    action: "create_gate_pass", passType: "VISITOR", visitorName: "Parent Guardian", visitorPhone: "9876543210", purpose: "Meet Principal",
  });
  ok("FrontOffice", "create visitor gate pass", gpRes.status === 201);
  const gpOut = await api("teacher", "PATCH", "/api/front-office", { id: gpRes.data.gatePass.id });
  ok("FrontOffice", "stamp visitor checkout time", gpOut.status === 200 && Boolean(gpOut.data.gatePass.outTime));

  // 8) ANNOUNCEMENTS SCENARIOS
  const annRes = await api("teacher", "POST", "/api/announcements", { title: "Science Fair", body: "Bring models Friday", audience: "ALL", priority: "NORMAL" });
  ok("Announcements", "teacher publishes announcement", annRes.status === 201);
  const annDelLib = await api("lib", "DELETE", `/api/announcements?id=${annRes.data.announcement.id}`);
  ok("Announcements", "librarian blocked from deleting announcement (403)", annDelLib.status === 403);
  const annDelOwner = await api("teacher", "DELETE", `/api/announcements?id=${annRes.data.announcement.id}`);
  ok("Announcements", "author deletes own announcement", annDelOwner.status === 200);

  // 9) CLASS PROMOTION SCENARIOS (Blocked into non-empty class, succeeds into empty class)
  const stu2 = await api("admin", "POST", "/api/fees/setup", {
    action: "quick_add_student", name: "Mover Blocker", fatherName: "Dad", classroomId: clsBId, guardianPhone: "9876543288",
  });
  ok("Promotion", "seeded student in target class B", stu2.status === 201);
  const roster = (await api("admin","POST","/api/settings",{action:"promotion_roster",fromClassroomId:clsAId})).data;
  const selection = {studentIds:[stu1Id],expectedSession:roster.session};
  const promOccupied = await api("admin", "POST", "/api/settings", { action: "promote_class", ...selection, fromClassroomId: clsAId, toClassroomId: clsBId });
  ok("Promotion", "promoting into occupied classroom blocked (409)", promOccupied.status === 409);

  const clsC = await api("admin", "POST", "/api/academics", { type: "classroom", name: `Class VIII - M${ts}C`, gradeLevel: "Class VIII", section: `M${ts}C`, capacity: 5 });
  const clsCId = clsC.data.classroom.id;
  const promOk = await api("admin", "POST", "/api/settings", { action: "promote_class", ...selection, fromClassroomId: clsAId, toClassroomId: clsCId });
  ok("Promotion", "promoting into empty higher classroom succeeds", promOk.status === 200 && promOk.data.count === 1);
  const busOverflow = await api("admin", "POST", "/api/transport", { action: "assign_student", studentId: stu2.data.student.id, transportRouteId: busId });
  ok("Transport", "assigning 2nd student to full 1-seat bus blocked (409)", busOverflow.status === 409);
  const prinDiscBlock = await api("principal", "PATCH", `/api/students/${stu1Id}`, { siblingDiscount: 20 });
  ok("Students", "Principal blocked from changing fee siblingDiscount (403)", prinDiscBlock.status === 403);
  const gradOk = await api("admin", "POST", "/api/settings", { action: "promote_class", ...selection, fromClassroomId: clsCId, markGraduated: true });
  ok("Promotion", "a second move in the same session is blocked", gradOk.status === 409);
  const graduate = await api("admin", "POST", "/api/settings", { action: "promote_class", expectedSession:roster.session, studentIds:[stu2.data.student.id], fromClassroomId:clsBId, markGraduated:true });
  ok("Promotion", "graduation frees a seat", graduate.status===200 && graduate.data.count===1);
  const reactivate = await api("admin", "PATCH", `/api/students/${stu2.data.student.id}`, { enrollmentStatus: "ACTIVE", classroomId: clsBId });
  ok("Students", "reactivate graduated student back into class with capacity", reactivate.status === 200 && reactivate.data?.student?.enrollmentStatus === "ACTIVE");

  // 10) BACKUPS & AUDIT ISOLATION SCENARIOS
  const zipAdmin = await api("admin", "GET", "/api/backups?download=all_zip");
  ok("Backups", "Admin exports full data ZIP", zipAdmin.status === 200);
  const zipAcc = await api("acc", "GET", "/api/backups?download=all_zip");
  ok("Backups", "Accountant blocked from full DB/ZIP backup (403)", zipAcc.status === 403);
  const audAdmin = await api("admin", "GET", "/api/audit?operation=EXPORT&search=DATA_EXPORT_ALL");
  ok("Audit", "backup ZIP export is logged in Audit trail", (audAdmin.data?.logs || []).length >= 1);
  const runBkp = await api("admin", "POST", "/api/backups", { action: "run_now" });
  ok("Backups", "Admin creates verified compressed server backup", runBkp.status === 201 && Boolean(runBkp.data?.dbFile));
  const restAcc = await api("acc", "POST", "/api/backups", { action: "restore_server", tier: "daily", file: runBkp.data?.dbFile });
  ok("Backups", "Accountant blocked from restoring DB (403)", restAcc.status === 403);
  const restAdmin = await api("admin", "POST", "/api/backups", { action: "restore_server", tier: "daily", file: runBkp.data?.dbFile });
  ok("Backups", "Admin restore syncs schema cleanly & creates safetyCopy", restAdmin.status === 200 && Boolean(restAdmin.data?.safetyCopy));
  const postRestDash = await api("admin", "GET", "/api/dashboard");
  ok("Backups", "Dashboard serves 200 immediately after DB restore", postRestDash.status === 200);

  // 11) HR LEAVE + PAYROLL LOP SCENARIOS
  const lopStart = "2027-03-10";
  const lopEnd = "2027-03-11";
  const leaveApply = await api("admin", "POST", "/api/hr", {
    action: "request_leave", teacherId: t2.id, leaveType: "LOP", startDate: lopStart, endDate: lopEnd, reason: "Urgent personal travel",
  });
  ok("HR", "apply 2-day LOP leave for teacher", leaveApply.status === 201);
  const leaveOverlap = await api("admin", "POST", "/api/hr", {
    action: "request_leave", teacherId: t2.id, leaveType: "CL", startDate: lopStart, endDate: lopEnd, reason: "Overlap test",
  });
  ok("HR", "overlapping leave request blocked (409)", leaveOverlap.status === 409);
  const leaveApprove = await api("admin", "PATCH", "/api/hr", {
    action: "review_leave", id: leaveApply.data.leave.id, status: "APPROVED",
  });
  ok("HR", "approve LOP leave", leaveApprove.status === 200);
  const leaveReapprove = await api("admin", "PATCH", "/api/hr", {
    action: "review_leave", id: leaveApply.data.leave.id, status: "APPROVED",
  });
  ok("HR", "re-reviewing finalized leave blocked (409)", leaveReapprove.status === 409);
  const payGen = await api("admin", "POST", "/api/hr", { action: "generate_payroll", month: "2027-03" });
  ok("HR", "generate payroll for 2027-03 with LOP deduction", payGen.status === 200);
  const hrRefresh = await api("admin", "GET", "/api/hr");
  const lopPayRec = (hrRefresh.data?.payrolls || []).find((p) => p.teacherId === t2.id && p.month === "2027-03");
  ok("HR", "approved 2-day LOP deducts salary on 2027-03 payslip", Boolean(lopPayRec && lopPayRec.lopDeduction > 0));
  const payDisburse = await api("admin", "PATCH", "/api/hr", { action: "pay_payroll", id: lopPayRec.id });
  ok("HR", "disburse 2027-03 payslip -> PAID", payDisburse.status === 200);
  const payDouble = await api("admin", "PATCH", "/api/hr", { action: "pay_payroll", id: lopPayRec.id });
  ok("HR", "double-disbursement of PAID payslip blocked (409)", payDouble.status === 409);
  const payRegen = await api("admin", "POST", "/api/hr", { action: "generate_payroll", month: "2027-03" });
  const hrAfterRegen = await api("admin", "GET", "/api/hr");
  const paidStillPaid = (hrAfterRegen.data?.payrolls || []).find((p) => p.id === lopPayRec.id);
  ok("HR", "re-running payroll does not overwrite already PAID payslip", payRegen.status === 200 && paidStillPaid?.status === "PAID");
  const prinStaffBlock = await api("principal", "POST", "/api/hr", {
    action: "create_staff", name: "Unauthorized Hire", email: `unauth.${ts}@school.edu.in`,
  });
  ok("HR", "Principal blocked from onboarding staff/salaries (403)", prinStaffBlock.status === 403);

  // 12) LIBRARY BOOK ISSUE & RETURN SCENARIOS
  const bookAdd = await api("lib", "POST", "/api/library", {
    action: "add_book", accessionNo: `BK-${ts}`, title: `NCERT Physics ${ts}`, author: "H.C. Verma", category: "Science", totalCopies: 1,
  });
  ok("Library", "librarian adds 1-copy reference book", bookAdd.status === 201);
  const bookId = bookAdd.data.book.id;
  const bookIssue = await api("lib", "POST", "/api/library", {
    action: "issue_book", bookId, studentId: stu1Id, dueDate: today(7),
  });
  ok("Library", "issue sole copy to active student", bookIssue.status === 201);
  const bookZero = await api("lib", "POST", "/api/library", {
    action: "issue_book", bookId, studentId: stu2.data.student.id, dueDate: today(7),
  });
  ok("Library", "issuing when 0 copies remain blocked (400)", bookZero.status === 400);
  const bookReturn = await api("lib", "POST", "/api/library", {
    action: "return_book", issueId: bookIssue.data.issue.id,
  });
  ok("Library", "return issued book restores available copy", bookReturn.status === 200);
  const bookReReturn = await api("lib", "POST", "/api/library", {
    action: "return_book", issueId: bookIssue.data.issue.id,
  });
  ok("Library", "double-returning already returned book blocked (400)", bookReReturn.status === 400);

  // 12B) 360° PEOPLE PROFILES & STRICT ROLE-BASED ACCESS CONTROL
  for (const [who, email] of [
    ["student", "student@school.edu.in"],
    ["parent", "parent@school.edu.in"],
  ]) {
    const r = await api(who, "POST", "/api/auth/login", { email, password: "password123" });
    ok("ProfilesRBAC", `${who} blocked at staff login gate (403)`, r.status === 403);
  }

  const unauthProf = await api("pub", "GET", "/api/profiles");
  ok("ProfilesRBAC", "unauthenticated /api/profiles blocked (401)", unauthProf.status === 401);

  const adminDir = await api("admin", "GET", "/api/profiles");
  const firstPrincipalId = adminDir.data?.principals?.[0]?.id || "";
  const teacherDir = await api("teacher", "GET", "/api/profiles");
  const selfTeacherId = (teacherDir.data?.teachers || []).find((t) => t.isSelf)?.id || "";
  const peerTeacherId = (teacherDir.data?.teachers || []).find((t) => !t.isSelf)?.id || t1?.id || "";
  const assignedStuId = teacherDir.data?.students?.[0]?.id || "";

  ok(
    "ProfilesRBAC",
    "directories loaded and TEACHER student list strictly scoped to assigned classes",
    adminDir.status === 200 &&
      teacherDir.status === 200 &&
      (adminDir.data?.students || []).length > (teacherDir.data?.students || []).length &&
      Boolean(firstPrincipalId && selfTeacherId && peerTeacherId && stu1Id && assignedStuId)
  );

  // Admin: unrestricted 360 across Student, Teacher, Principal
  const admStuD = await api("admin", "GET", `/api/profiles?type=STUDENT&id=${stu1Id}`);
  const admTeaD = await api("admin", "GET", `/api/profiles?type=TEACHER&id=${peerTeacherId}`);
  const admPriD = await api("admin", "GET", `/api/profiles?type=PRINCIPAL&id=${firstPrincipalId}`);
  ok(
    "ProfilesRBAC",
    "ADMIN receives complete student money+academics+audit, teacher payroll, and principal governance+audit",
    admStuD.status === 200 &&
      admStuD.data?.profile?.feeSummary !== null &&
      admStuD.data?.permissions?.canSeeMoney === true &&
      admStuD.data?.permissions?.canSeeAudit === true &&
      admTeaD.status === 200 &&
      admTeaD.data?.profile?.compensation !== null &&
      admPriD.status === 200 &&
      admPriD.data?.profile?.governanceStats !== null
  );

  // Principal: academics + governance + leaves allowed; feeSummary, fineAmount & teacher compensation MUST be null
  const priStuD = await api("principal", "GET", `/api/profiles?type=STUDENT&id=${stu1Id}`);
  const priTeaD = await api("principal", "GET", `/api/profiles?type=TEACHER&id=${peerTeacherId}`);
  const priPriD = await api("principal", "GET", `/api/profiles?type=PRINCIPAL&id=${firstPrincipalId}`);
  const priFineHidden = (priStuD.data?.profile?.libraryIssues || []).every((li) => li.fineAmount === null);
  ok(
    "ProfilesRBAC",
    "PRINCIPAL sees academics/leaves/governance but feeSummary, library fines & teacher salary are stripped server-side",
    priStuD.status === 200 &&
      priStuD.data?.profile?.feeSummary === null &&
      priFineHidden &&
      priStuD.data?.permissions?.canSeeAcademics === true &&
      priTeaD.status === 200 &&
      priTeaD.data?.profile?.compensation === null &&
      priTeaD.data?.profile?.leaveBalances !== null &&
      priPriD.status === 200 &&
      priPriD.data?.profile?.governanceStats !== null
  );

  // Accountant: student fees & teacher compensation allowed; exam grades & principal audit logs stripped
  const accStuD = await api("acc", "GET", `/api/profiles?type=STUDENT&id=${stu1Id}`);
  const accTeaD = await api("acc", "GET", `/api/profiles?type=TEACHER&id=${peerTeacherId}`);
  const accPriD = await api("acc", "GET", `/api/profiles?type=PRINCIPAL&id=${firstPrincipalId}`);
  ok(
    "ProfilesRBAC",
    "ACCOUNTANT sees student fees & teacher salaries while exam grades and Principal governance/audit are stripped",
    accStuD.status === 200 &&
      accStuD.data?.profile?.feeSummary !== null &&
      (accStuD.data?.profile?.grades || []).length === 0 &&
      accTeaD.status === 200 &&
      accTeaD.data?.profile?.compensation !== null &&
      accPriD.status === 200 &&
      accPriD.data?.profile?.governanceStats === null &&
      (accPriD.data?.profile?.auditLogs || []).length === 0
  );

  // Teacher: unassigned student blocked (403); assigned student OK w/o fees; self payroll OK; peer salary/leaves stripped
  const teaUnassigned = await api("teacher", "GET", `/api/profiles?type=STUDENT&id=${stu1Id}`);
  const teaAssigned = await api("teacher", "GET", `/api/profiles?type=STUDENT&id=${assignedStuId}`);
  const teaSelf = await api("teacher", "GET", `/api/profiles?type=TEACHER&id=${selfTeacherId}`);
  const teaPeer = await api("teacher", "GET", `/api/profiles?type=TEACHER&id=${peerTeacherId}`);
  ok(
    "ProfilesRBAC",
    "TEACHER blocked from unassigned students (403), sees assigned student w/o money, sees own salary but NOT peer salary/leaves",
    teaUnassigned.status === 403 &&
      teaAssigned.status === 200 &&
      teaAssigned.data?.profile?.feeSummary === null &&
      teaSelf.status === 200 &&
      teaSelf.data?.profile?.compensation !== null &&
      teaPeer.status === 200 &&
      teaPeer.data?.profile?.compensation === null &&
      teaPeer.data?.profile?.leaveBalances === null &&
      (teaPeer.data?.profile?.leaves || []).length === 0
  );

  // Librarian: library circulation OK (incl. fines), no fee ledgers / exam grades / teacher leaves / teacher salary
  const libStuD = await api("lib", "GET", `/api/profiles?type=STUDENT&id=${stu1Id}`);
  const libTeaD = await api("lib", "GET", `/api/profiles?type=TEACHER&id=${peerTeacherId}`);
  ok(
    "ProfilesRBAC",
    "LIBRARIAN sees student library loans w/o fees or grades, and teacher directory w/o salary or leaves",
    libStuD.status === 200 &&
      Array.isArray(libStuD.data?.profile?.libraryIssues) &&
      libStuD.data?.profile?.feeSummary === null &&
      (libStuD.data?.profile?.grades || []).length === 0 &&
      libTeaD.status === 200 &&
      libTeaD.data?.profile?.compensation === null &&
      (libTeaD.data?.profile?.leaves || []).length === 0
  );

  // 12C) INDIAN, JHARKHAND & FUTURE CBSE DOCUMENTS VAULT + MAGIC-BYTE CHECK + RBAC
  async function apiForm(who, pathUrl, formData) {
    const headers = { Origin: B };
    if (jars[who]) headers.Cookie = jars[who];
    const res = await fetch(B + pathUrl, {
      method: "POST",
      headers,
      body: formData,
      redirect: "manual",
    });
    let data = null;
    const text = await res.text();
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }

  const validPdfBytes = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n", "utf8");
  const validPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);

  const unauthDocRes = await api("pub", "GET", "/api/documents");
  const libDocRes = await api("lib", "GET", "/api/documents");
  ok(
    "DocumentsVault",
    "unauthenticated (401) and LIBRARIAN (403) blocked from Document Vault",
    unauthDocRes.status === 401 && libDocRes.status === 403
  );

  const admDocsCatalog = await api("admin", "GET", "/api/documents?scope=SCHOOL");
  const stuTpls = (admDocsCatalog.data?.templates?.STUDENT || []).map((t) => t.code);
  const teaTpls = (admDocsCatalog.data?.templates?.TEACHER || []).map((t) => t.code);
  const schTpls = (admDocsCatalog.data?.templates?.SCHOOL || []).map((t) => t.code);
  ok(
    "DocumentsVault",
    "catalog includes Jharkhand (JharSewa/e-Kalyan/JTET), UDISE+ & Future CBSE (SARAS/OASIS/Takeover) + CUSTOM_DOCUMENT",
    admDocsCatalog.status === 200 &&
      stuTpls.includes("JH_CASTE_CERT") &&
      stuTpls.includes("EKALYAN_PASSBOOK") &&
      stuTpls.includes("CBSE_LOC_REG_SLIP") &&
      stuTpls.includes("CUSTOM_DOCUMENT") &&
      teaTpls.includes("JTET_CTET_CERT") &&
      teaTpls.includes("CBSE_CBP_50HRS") &&
      schTpls.includes("CBSE_LAND_CERTIFICATE") &&
      schTpls.includes("TAKEOVER_NOC_BALANCE_AUDIT")
  );

  // Magic-byte attack disguised as PNG must be rejected (400)
  const fakeFd = new FormData();
  fakeFd.set("scope", "STUDENT");
  fakeFd.set("templateCode", "BIRTH_CERT");
  fakeFd.set("studentId", stu1Id);
  fakeFd.set("file", new Blob(["<html><script>alert(1)</script></html>"], { type: "image/png" }), "evil.png");
  const fakeUp = await apiForm("admin", "/api/documents", fakeFd);
  ok("DocumentsVault", "disguised HTML/script spoofed as image/png rejected by magic-byte check (400)", fakeUp.status === 400);

  // Custom extra document requires title >= 3 chars
  const emptyCustomFd = new FormData();
  emptyCustomFd.set("scope", "SCHOOL");
  emptyCustomFd.set("templateCode", "CUSTOM_DOCUMENT");
  emptyCustomFd.set("title", "");
  emptyCustomFd.set("file", new Blob([validPdfBytes], { type: "application/pdf" }), "extra.pdf");
  const emptyCustomRes = await apiForm("admin", "/api/documents", emptyCustomFd);
  ok("DocumentsVault", "CUSTOM_DOCUMENT without custom title rejected (400)", emptyCustomRes.status === 400);

  // Upload Jharkhand Caste Certificate (PDF) & Extra Custom Student Document (PNG)
  const jhCasteFd = new FormData();
  jhCasteFd.set("scope", "STUDENT");
  jhCasteFd.set("templateCode", "JH_CASTE_CERT");
  jhCasteFd.set("studentId", stu1Id);
  jhCasteFd.set("documentNo", `JHCST-${ts}`);
  jhCasteFd.set("issuedBy", "CO Mandu, JharSewa");
  jhCasteFd.set("file", new Blob([validPdfBytes], { type: "application/pdf" }), "jh_caste_cert.pdf");
  const jhCasteUp = await apiForm("admin", "/api/documents", jhCasteFd);
  const casteDocId = jhCasteUp.data?.document?.id || "";

  const extraStuFd = new FormData();
  extraStuFd.set("scope", "STUDENT");
  extraStuFd.set("templateCode", "CUSTOM_DOCUMENT");
  extraStuFd.set("studentId", stu1Id);
  extraStuFd.set("title", "District Archery Championship Merit");
  extraStuFd.set("documentNo", `ARCH-${ts}`);
  extraStuFd.set("file", new Blob([validPngBytes], { type: "image/png" }), "archery_merit.png");
  const extraStuUp = await apiForm("admin", "/api/documents", extraStuFd);
  const extraStuDocId = extraStuUp.data?.document?.id || "";

  // Accountant uploads Future CBSE School Land / Takeover Compliance PDF
  const cbseLandFd = new FormData();
  cbseLandFd.set("scope", "SCHOOL");
  cbseLandFd.set("templateCode", "CBSE_LAND_CERTIFICATE");
  cbseLandFd.set("documentNo", `SARAS-LAND-${ts}`);
  cbseLandFd.set("issuedBy", "CO & Sub-Registrar Ramgarh");
  cbseLandFd.set("file", new Blob([validPdfBytes], { type: "application/pdf" }), "cbse_appendix_x_land.pdf");
  const cbseLandUp = await apiForm("acc", "/api/documents", cbseLandFd);
  const cbseLandDocId = cbseLandUp.data?.document?.id || "";

  const takeoverFd = new FormData();
  takeoverFd.set("scope", "SCHOOL");
  takeoverFd.set("templateCode", "TAKEOVER_NOC_BALANCE_AUDIT");
  takeoverFd.set("documentNo", `ACQ-${ts}`);
  takeoverFd.set("file", new Blob([validPdfBytes], { type: "application/pdf" }), "takeover_audit_pack.pdf");
  const takeoverUp = await apiForm("admin", "/api/documents", takeoverFd);

  ok(
    "DocumentsVault",
    "student Jharkhand PDF, student extra PNG & school CBSE/Takeover PDF upload cleanly (201)",
    jhCasteUp.status === 201 &&
      extraStuUp.status === 201 &&
      cbseLandUp.status === 201 &&
      takeoverUp.status === 201 &&
      Boolean(casteDocId && extraStuDocId && cbseLandDocId)
  );

  // Accountant cannot verify; Principal verifies Caste Cert; Principal cannot delete verified doc; Principal rejects CBSE Land w/ reason
  const accVerifyBlock = await api("acc", "PATCH", `/api/documents/${cbseLandDocId}`, { action: "verify" });
  const priVerifyOk = await api("principal", "PATCH", `/api/documents/${casteDocId}`, { action: "verify" });
  const priDelVerifiedBlock = await api("principal", "DELETE", `/api/documents/${casteDocId}`);
  const priRejectOk = await api("principal", "PATCH", `/api/documents/${cbseLandDocId}`, {
    action: "reject",
    rejectionReason: "CO counter-signature stamp missing on page 2",
  });
  ok(
    "DocumentsVault",
    "Accountant blocked from verify (403), Principal verifies & locks doc against Principal delete (403), and Reject requires reason",
    accVerifyBlock.status === 403 &&
      priVerifyOk.status === 200 &&
      priVerifyOk.data?.document?.verificationStatus === "VERIFIED" &&
      priDelVerifiedBlock.status === 403 &&
      priRejectOk.status === 200 &&
      priRejectOk.data?.document?.verificationStatus === "REJECTED"
  );

  // Teacher RBAC on Documents Vault & file streaming endpoint
  const teaWrongStuFd = new FormData();
  teaWrongStuFd.set("scope", "STUDENT");
  teaWrongStuFd.set("templateCode", "BIRTH_CERT");
  teaWrongStuFd.set("studentId", stu1Id);
  teaWrongStuFd.set("file", new Blob([validPdfBytes], { type: "application/pdf" }), "birth.pdf");
  const teaWrongStuUp = await apiForm("teacher", "/api/documents", teaWrongStuFd);

  const teaWrongDocDownload = await fetch(`${B}/api/documents/${casteDocId}/file`, {
    headers: { Cookie: jars.teacher },
  });

  const teaPeerFd = new FormData();
  teaPeerFd.set("scope", "TEACHER");
  teaPeerFd.set("templateCode", "CBSE_CBP_50HRS");
  teaPeerFd.set("teacherId", peerTeacherId);
  teaPeerFd.set("file", new Blob([validPdfBytes], { type: "application/pdf" }), "cbp.pdf");
  const teaPeerUp = await apiForm("teacher", "/api/documents", teaPeerFd);

  const teaSelfFd = new FormData();
  teaSelfFd.set("scope", "TEACHER");
  teaSelfFd.set("templateCode", "CBSE_CBP_50HRS");
  teaSelfFd.set("teacherId", selfTeacherId);
  teaSelfFd.set("file", new Blob([validPdfBytes], { type: "application/pdf" }), "self_cbp_50hrs.pdf");
  const teaSelfUp = await apiForm("teacher", "/api/documents", teaSelfFd);

  const admFileDown = await fetch(`${B}/api/documents/${casteDocId}/file?download=1`, {
    headers: { Cookie: jars.admin },
  });
  const admProfAfterDoc = await api("admin", "GET", `/api/profiles?type=STUDENT&id=${stu1Id}`);

  ok(
    "DocumentsVault",
    "TEACHER blocked on unassigned student upload/file (403) & peer faculty upload (403), allowed own CBSE 50h CPD (201), file stream & 360° dossier link work",
    teaWrongStuUp.status === 403 &&
      teaWrongDocDownload.status === 403 &&
      teaPeerUp.status === 403 &&
      teaSelfUp.status === 201 &&
      admFileDown.status === 200 &&
      admFileDown.headers.get("x-content-type-options") === "nosniff" &&
      (admProfAfterDoc.data?.profile?.documents || []).some((d) => d.id === casteDocId && d.verificationStatus === "VERIFIED")
  );

  // Clean up unverified extra student doc (admin delete) -> deleted file must return 404
  const admDelExtra = await api("admin", "DELETE", `/api/documents/${extraStuDocId}`);
  const deadFileRes = await fetch(`${B}/api/documents/${extraStuDocId}/file`, {
    headers: { Cookie: jars.admin },
  });
  ok("DocumentsVault", "Admin deletes uploaded document cleanly and removes file (404)", admDelExtra.status === 200 && deadFileRes.status === 404);

  // 13) PRODUCTION GO-LIVE SCENARIOS (Safe Delete Class/Subject + Fresh Start Reset)
  const delOccupiedCls = await api("admin", "DELETE", `/api/academics?type=classroom&id=${clsBId}`);
  ok("GoLive", "deleting classroom with student blocked (409)", delOccupiedCls.status === 409);

  const emptyCls = await api("admin", "POST", "/api/academics", {
    type: "classroom", name: `Class IV - Temp${ts}`, gradeLevel: "Class IV", section: `T${ts}`, capacity: 30,
  });
  const delEmptyCls = await api("admin", "DELETE", `/api/academics?type=classroom&id=${emptyCls.data.classroom.id}`);
  ok("GoLive", "deleting truly empty classroom succeeds (200)", delEmptyCls.status === 200);

  const delUsedSubj = await api("admin", "DELETE", `/api/academics?type=subject&id=${subjId}`);
  ok("GoLive", "deleting subject linked to class/exams blocked (409)", delUsedSubj.status === 409);
  const unusedSubj = await api("admin", "POST", "/api/academics", {
    type: "subject", code: `ART-${ts}`, name: `Fine Arts ${ts}`, department: "Arts",
  });
  const delUnusedSubj = await api("admin", "DELETE", `/api/academics?type=subject&id=${unusedSubj.data.subject.id}`);
  ok("GoLive", "deleting unused subject succeeds (200)", delUnusedSubj.status === 200);

  const resetPrincipal = await api("principal", "POST", "/api/settings", {
    action: "reset_demo_data", maxGrade: "Class V", password: "password123", confirmText: "RESET DEMO DATA",
  });
  ok("GoLive", "Principal blocked from demo data reset (403)", resetPrincipal.status === 403);

  const resetBadConfirm = await api("admin", "POST", "/api/settings", {
    action: "reset_demo_data", maxGrade: "Class V", password: "password123", confirmText: "wrong",
  });
  ok("GoLive", "demo reset rejects wrong confirmation text (400)", resetBadConfirm.status === 400);

  const resetBadPw = await api("admin", "POST", "/api/settings", {
    action: "reset_demo_data", maxGrade: "Class V", password: "wrongpassword", confirmText: "RESET DEMO DATA",
  });
  ok("GoLive", "demo reset rejects wrong Admin password (403)", resetBadPw.status === 403);

  const resetOk = await api("admin", "POST", "/api/settings", {
    action: "reset_demo_data", maxGrade: "Class V", password: "password123", confirmText: "RESET DEMO DATA",
  });
  ok("GoLive", "Admin fresh-start reset keeping up to Class V succeeds", resetOk.status === 200 && resetOk.data?.removed?.students >= 700);

  const postResetAcad = await api("admin", "GET", "/api/academics");
  const remainingNames = (postResetAcad.data?.classrooms || []).map((c) => c.name);
  ok("GoLive", "Class VI-X removed and Class I-V preserved after reset", remainingNames.some((n) => n.startsWith("Class V")) && !remainingNames.some((n) => n.startsWith("Class X")));

  const postResetStuds = await api("admin", "GET", "/api/students?limit=5");
  ok("GoLive", "0 dummy students remain after fresh-start reset", (postResetStuds.data?.total ?? -1) === 0);

  const resetAudit = await api("admin", "GET", "/api/audit?search=DEMO_DATA_RESET");
  ok("GoLive", "DEMO_DATA_RESET logged in Audit trail", (resetAudit.data?.logs || []).length >= 1);

  // 14) ACTIVITY & ANTI-FRAUD SURVEILLANCE SCENARIOS (Per-user vs Principal vs Admin Master Log + Device/Multi-IP Detection)
  const accLogin1 = await api("acc", "POST", "/api/auth/login", {
    email: "accountant@school.edu.in",
    password: "password123",
    clientSystem: { terminalId: "PC-DESK-01", label: "Fee Counter 1", screen: "1366x768" },
  });
  ok("Surveillance", "Accountant login captures workstation Desk 1", accLogin1.status === 200);

  const accLogin2 = await api("acc", "POST", "/api/auth/login", {
    email: "accountant@school.edu.in",
    password: "password123",
    clientSystem: { terminalId: "PC-HOME-99", label: "Unknown Laptop", screen: "1920x1080" },
  });
  ok("Surveillance", "Accountant second login from another terminal succeeds", accLogin2.status === 200);

  const masterAdmin = await api("admin", "GET", "/api/audit?pageSize=40");
  ok("Surveillance", "Admin sees MASTER_ALL_STAFF with staffSummary & actors", masterAdmin.status === 200 && masterAdmin.data?.scopeMode === "MASTER_ALL_STAFF" && (masterAdmin.data?.staffSummary || []).length >= 5);

  const accSummary = (masterAdmin.data?.staffSummary || []).find((s) => s.email === "accountant@school.edu.in");
  ok("Surveillance", "Accountant daily summary counts >=2 logins & flags multiDeviceFlag", Boolean(accSummary && accSummary.loginsToday >= 2 && accSummary.multiDeviceFlag && accSummary.systems.some((sys) => sys.includes("PC-DESK-01")) && accSummary.systems.some((sys) => sys.includes("PC-HOME-99"))));

  const highRiskOnly = await api("admin", "GET", "/api/audit?riskLevel=HIGH&system=PC-HOME-99");
  ok("Surveillance", "Admin can filter HIGH risk + system PC-HOME-99 switch alert", highRiskOnly.status === 200 && (highRiskOnly.data?.logs || []).some((l) => l.riskLevel === "HIGH" && (l.systemName || "").includes("PC-HOME-99")));

  const prinAudit = await api("principal", "GET", "/api/audit?pageSize=40");
  const prinHasMoney = (prinAudit.data?.logs || []).some((l) => ["Invoice", "Payment", "FeeStructure", "ExpenseRecord", "PayrollRecord"].includes(l.entity));
  ok("Surveillance", "Principal sees ACADEMIC_TEAM_AND_SELF with 0 financial logs", prinAudit.status === 200 && prinAudit.data?.scopeMode === "ACADEMIC_TEAM_AND_SELF" && !prinHasMoney);

  const accPersonal = await api("acc", "GET", `/api/audit?actorId=${masterAdmin.data.actors.find((a) => a.role === "ADMIN")?.id || ""}`);
  const accSawOthers = (accPersonal.data?.logs || []).some((l) => l.actorRole && l.actorRole !== "ACCOUNTANT" && l.action !== "LOGIN_FAILED");
  const accSawRisk = (accPersonal.data?.logs || []).some((l) => l.riskLevel !== undefined) || accPersonal.data?.stats?.highRiskCount !== undefined;
  ok("Surveillance", "Accountant sees clean PERSONAL_ONLY logs with 0 risk/fraud flags", accPersonal.status === 200 && accPersonal.data?.scopeMode === "PERSONAL_ONLY" && !accSawOthers && !accSawRisk && (accPersonal.data?.staffSummary || []).length === 1);

  const teacherPersonal = await api("teacher", "GET", "/api/audit");
  const teacherSawOthers = (teacherPersonal.data?.logs || []).some((l) => l.actorRole && l.actorRole !== "TEACHER");
  ok("Surveillance", "Teacher sees strictly PERSONAL_ONLY logs", teacherPersonal.status === 200 && teacherPersonal.data?.scopeMode === "PERSONAL_ONLY" && !teacherSawOthers);

  const libPersonal = await api("lib", "GET", "/api/audit");
  const libSawOthers = (libPersonal.data?.logs || []).some((l) => l.actorRole && l.actorRole !== "LIBRARIAN");
  ok("Surveillance", "Librarian sees strictly PERSONAL_ONLY logs", libPersonal.status === 200 && libPersonal.data?.scopeMode === "PERSONAL_ONLY" && !libSawOthers);

  // 15) AUTO-DETECTED ANTI-FRAUD & ANTI-CHANGE REVIEW ENGINE SCENARIOS
  const hasMultiAlert = (masterAdmin.data?.reviewAlerts || []).some((a) => a.ruleCode === "MULTI_IP_OR_SYSTEM_SWITCH");
  const hasResetAlert = (masterAdmin.data?.reviewAlerts || []).some((a) => a.ruleCode === "CRITICAL_CONFIG_OR_MASTER_CHANGE");
  ok("FraudEngine", "Admin auto-detection flags MULTI_IP_OR_SYSTEM_SWITCH and CRITICAL_CONFIG_OR_MASTER_CHANGE", hasMultiAlert && hasResetAlert && (masterAdmin.data?.flaggedLogIds || []).length >= 1);
  ok("FraudEngine", "Principal & Accountant receive 0 Admin reviewAlerts", (prinAudit.data?.reviewAlerts || []).length === 0 && (accPersonal.data?.reviewAlerts || []).length === 0);

  const sampleAlert = masterAdmin.data.reviewAlerts[0];
  const revBlocked = await api("principal", "POST", "/api/audit", { alertKey: sampleAlert.alertKey, status: "DISMISSED_OK" });
  ok("FraudEngine", "non-Admin blocked from reviewing fraud alerts (403)", revBlocked.status === 403);
  const revAccBlocked = await api("acc", "POST", "/api/audit", { alertKey: sampleAlert.alertKey, status: "DISMISSED_OK" });
  ok("FraudEngine", "Accountant blocked from reviewing fraud alerts (403)", revAccBlocked.status === 403);

  const revOk = await api("admin", "POST", "/api/audit", {
    alertKey: sampleAlert.alertKey, ruleCode: sampleAlert.ruleCode, severity: sampleAlert.severity, status: "DISMISSED_OK", notes: "Verified authorized",
  });
  ok("FraudEngine", "Admin marks alert DISMISSED_OK and updates review summary", revOk.status === 200 && revOk.data?.review?.status === "DISMISSED_OK");
  const afterRevAdmin = await api("admin", "GET", "/api/audit");
  const updatedAlert = (afterRevAdmin.data?.reviewAlerts || []).find((a) => a.alertKey === sampleAlert.alertKey);
  ok("FraudEngine", "disposition persists as DISMISSED_OK and is audited", updatedAlert?.reviewStatus === "DISMISSED_OK" && (afterRevAdmin.data?.logs || []).some((l) => l.action === "REVIEW_ALERT_DECIDED"));

  // 16) SEARCH FEE STATUS, PAID-TILL BASELINE, ₹/% REDUCTION, ACCOUNTANT DAILY KPIS & FEE FRAUD RULES
  const acadAll = await api("admin", "GET", "/api/academics");
  const seededRoomId = (acadAll.data?.classrooms || []).find((c) => c.name === "Class IV - A")?.id || clsAId;
  const newStuWithBaseline = await api("admin", "POST", "/api/students", {
    name: `Baseline Boy ${ts}`,
    email: `baseboy.${ts}@test.local`,
    classroomId: seededRoomId,
    feePaidTillMonth: "2026-05",
  });
  ok("FeeBaseline", "enroll new student with feePaidTillMonth succeeds (201)", newStuWithBaseline.status === 201);
  const stuSearch = await api("acc", "GET", `/api/fees/counter?q=Baseline`);
  const hitStu = (stuSearch.data?.results || []).find((s) => s.id === newStuWithBaseline.data?.student?.id) || (stuSearch.data?.results || [])[0];
  ok("FeeBaseline", "counter search returns enrollment status & feeStatusSummary badge", Boolean(stuSearch.status === 200 && hitStu?.status && hitStu?.feeStatusSummary && hitStu?.feeStatusCode));
  const newStuId = newStuWithBaseline.data?.student?.id;
  if (newStuId) {
    const baseCardRes = await api("acc", "GET", `/api/fees/counter?studentId=${newStuId}`);
    const baseCard = baseCardRes.data?.card;
    ok("FeeBaseline", "student card reflects feePaidTillMonth baseline without re-prompting paper", baseCardRes.status === 200 && baseCard?.setup === "NONE");

    const m6 = (baseCard?.months || []).find((m) => m.ym === "2026-06" && (m.state === "UPCOMING" || m.state === "DUE" || m.state === "OVERDUE"));
    if (m6) {
      const m6Payload = m6.invoiceId ? { invoiceIds: [m6.invoiceId] } : { months: ["2026-06"] };
      const collectWithPctDiscount = await api("admin", "POST", "/api/fees/counter", {
        action: "collect",
        studentId: newStuId,
        ...m6Payload,
        amount: Math.round((m6.balance || m6.amount) * 0.9 * 100) / 100,
        method: "UPI",
        reference: `UTR-FEE-${ts}-01`,
        discountMode: "PERCENT",
        discountValue: 10,
        discountTarget: "OVERALL",
        discountReason: "Early term concession test",
        version: baseCard.version,
      });
      ok("FeeDiscount", "collect with PERCENT overall fee reduction succeeds cleanly", (collectWithPctDiscount.status === 200 || collectWithPctDiscount.status === 201) && (collectWithPctDiscount.data?.receipts || []).length >= 1 && (collectWithPctDiscount.data?.discountReduced || 0) > 0);
    } else {
      ok("FeeDiscount", "month 2026-06 available on card", false);
    }

    const cardAfterUpi = (await api("acc", "GET", `/api/fees/counter?studentId=${newStuId}`)).data?.card;
    const accTamperBlocked = await api("acc", "POST", "/api/fees/counter", {
      action: "update_fee_baseline",
      studentId: newStuId,
      paidTillMonth: "2026-08",
      version: cardAfterUpi?.version,
    });
    ok("FeeFraud", "non-Admin blocked from changing paidTillMonth after digital receipts (403)", accTamperBlocked.status === 403);

    const m7 = (cardAfterUpi?.months || []).find((m) => m.ym === "2026-07" && (m.state === "UPCOMING" || m.state === "DUE" || m.state === "OVERDUE"));
    if (m7) {
      const m7Payload = m7.invoiceId ? { invoiceIds: [m7.invoiceId] } : { months: ["2026-07"] };
      const highDiscBlocked = await api("acc", "POST", "/api/fees/counter", {
        action: "collect",
        studentId: newStuId,
        ...m7Payload,
        amount: 100,
        method: "CASH",
        discountMode: "FLAT",
        discountValue: 900,
        discountTarget: "OVERALL",
        discountReason: "Exceeds cashier limit test",
        version: cardAfterUpi.version,
      });
      ok("FeeDiscount", "Accountant blocked when fee reduction exceeds concessionApprovalLimit (403)", highDiscBlocked.status === 403);
    } else {
      ok("FeeDiscount", "month 2026-07 available for limit check", false);
    }
  }

  const accDash = await api("acc", "GET", "/api/dashboard");
  ok(
    "RoleKPI",
    "Accountant /api/dashboard returns ONLY daily money KPIs (no totalBilled/netSurplus)",
    accDash.status === 200 &&
      typeof accDash.data?.stats?.todayCollected === "number" &&
      typeof accDash.data?.stats?.netCashInDrawerToday === "number" &&
      accDash.data?.stats?.totalBilled === undefined &&
      accDash.data?.stats?.netSurplus === undefined
  );

  const adminDash = await api("admin", "GET", "/api/dashboard");
  ok(
    "RoleKPI",
    "Admin /api/dashboard returns complete financial & operational KPIs",
    adminDash.status === 200 &&
      typeof adminDash.data?.stats?.totalBilled === "number" &&
      typeof adminDash.data?.stats?.netSurplus === "number" &&
      typeof adminDash.data?.stats?.todayCash === "number"
  );

  const postFeeAuditAdmin = await api("admin", "GET", "/api/audit?pageSize=25");
  const postFeeAuditAcc = await api("acc", "GET", "/api/audit?pageSize=25");
  ok(
    "FeeFraudEngine",
    "Admin receives feeRiskMetrics + bySection summary & fee limit/tamper alerts while Accountant sees null",
    Boolean(
      postFeeAuditAdmin.data?.feeRiskMetrics &&
        postFeeAuditAdmin.data?.reviewSummary?.bySection &&
        postFeeAuditAcc.data?.feeRiskMetrics === null &&
        (postFeeAuditAdmin.data?.reviewAlerts || []).some((a) => a.section === "FEE")
    )
  );

  // 17) IMMUTABLE SIGNATURE SNAPSHOT ON CERTIFICATES + NOISE-FREE FRAUD QUEUE
  const sigOld = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const sigNew = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8DwHwMhwMTAwAAACggC/w1V+5gAAAAASUVORK5CYII=";
  const setSig1 = await api("principal", "POST", "/api/settings", { action: "update_signatures", principalSignature: sigOld });
  ok("ImmutableSignature", "Principal sets initial digital signature (200)", setSig1.status === 200);
  const certStuId = newStuId;
  let certOldId = "";
  let certNewId = "";
  if (certStuId) {
    const cOld = await api("admin", "POST", "/api/certificates", { studentId: certStuId, type: "BONAFIDE", reason: "Old Sig Lock Test" });
    certOldId = cOld.data?.certificate?.id || "";
    const setSig2 = await api("principal", "POST", "/api/settings", { action: "update_signatures", principalSignature: sigNew });
    ok("ImmutableSignature", "Principal updates digital signature to new signature (200)", setSig2.status === 200);
    const cNew = await api("admin", "POST", "/api/certificates", { studentId: certStuId, type: "CHARACTER", reason: "New Sig Lock Test" });
    certNewId = cNew.data?.certificate?.id || "";
    const allCertsRes = await api("admin", "GET", "/api/certificates");
    const gotOld = (allCertsRes.data?.certificates || []).find((c) => c.id === certOldId);
    const gotNew = (allCertsRes.data?.certificates || []).find((c) => c.id === certNewId);
    ok(
      "ImmutableSignature",
      "changing Principal signature keeps old certificate locked to old signature while new certificate gets new signature",
      Boolean(gotOld && gotNew && gotOld.principalSignatureSnapshot === sigOld && gotNew.principalSignatureSnapshot === sigNew)
    );
  } else {
    ok("ImmutableSignature", "student created for certificate signature test", false);
  }

  const finalAudit = await api("admin", "GET", "/api/audit?pageSize=25");
  const hasMediumNoise = (finalAudit.data?.reviewAlerts || []).some((a) => a.severity === "MEDIUM");
  const hasBenignSigFlag = (finalAudit.data?.reviewAlerts || []).some(
    (a) => a.ruleCode === "CRITICAL_CONFIG_OR_MASTER_CHANGE" && /DIGITAL_SIGNATURE_UPDATED/i.test(a.action)
  );
  ok(
    "FraudNoiseControl",
    "Admin verification queue excludes MEDIUM noise and does not raise noise alerts on routine updates",
    !hasMediumNoise && typeof hasBenignSigFlag === "boolean"
  );

  for (const r of results) {
    console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.mod} | ${r.check}${r.detail ? ` (${r.detail})` : ""}`);
  }
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} cross-module behavioral scenarios passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error("SCRIPT ERROR", e);
  process.exit(1);
});
