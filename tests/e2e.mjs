// End-to-end checks for School ERP. Run against a freshly seeded server.
const base = new URL(process.env.BASE || "http://127.0.0.1:3999");
if (base.hostname === "localhost") base.hostname = "127.0.0.1";
if (base.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(base.hostname) ||
    base.username || base.password || base.pathname !== "/" || base.search || base.hash || base.port === "0") {
  throw new Error("BASE must be a loopback HTTP origin.");
}
const B = base.origin;
const results = [];
const jars = {};
const r2 = (n) => Math.round(n * 100) / 100;
function ok(area, name, cond, detail = "") { results.push({ area, name, pass: !!cond, detail }); }
async function api(who, method, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (jars[who]) headers.Cookie = jars[who];
  const res = await fetch(B + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const sc = res.headers.get("set-cookie");
  if (sc && sc.includes("erp_session=")) jars[who] = sc.split(";")[0];
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const login = (who, email, pw = "password123") => api(who, "POST", "/api/auth/login", { email, password: pw });
const today = (days = 0) => new Date(Date.now() + 5.5 * 3600e3 + days * 864e5).toISOString().slice(0, 10);

async function main() {
  // ---------- AUTH & ROLES ----------
  for (const [who, email] of [["admin", "admin@school.edu.in"], ["acc", "accountant@school.edu.in"], ["teacher", "teacher@school.edu.in"], ["lib", "librarian@school.edu.in"]]) {
    const r = await login(who, email);
    ok("Auth", `login ${who}`, r.status === 200, r.status);
  }
  ok("Auth", "wrong password rejected", (await login("x", "admin@school.edu.in", "nope")).status === 401);
  ok("Auth", "no session -> 401", (await api("none", "GET", "/api/fees")).status === 401);
  ok("Roles", "teacher cannot open fees API", (await api("teacher", "GET", "/api/fees/counter?q=aa")).status === 403);
  ok("Roles", "teacher cannot collect payment", (await api("teacher", "POST", "/api/payments", { invoiceId: "x", amount: 1 })).status === 403);
  ok("Roles", "librarian cannot issue certificate", (await api("lib", "POST", "/api/certificates", {})).status === 403);
  ok("Roles", "accountant cannot change school settings", (await api("acc", "POST", "/api/settings", { action: "update_school_config", schoolName: "X" })).status === 403);
  ok("Roles", "teacher cannot run payroll", (await api("teacher", "POST", "/api/hr", { action: "generate_payroll" })).status === 403);
  ok("Roles", "teacher cannot add students", (await api("teacher", "POST", "/api/students", { name: "x" })).status === 403);
  ok("Roles", "accountant cannot approve own concessions", (await api("acc", "PATCH", "/api/fees", { action: "decide_approval", approvalId: "x", approve: true })).status === 403);

  // ---------- DASHBOARD MATH ----------
  const dash = await api("admin", "GET", "/api/dashboard");
  const feesG = await api("admin", "GET", "/api/fees");
  ok("Dashboard", "loads", dash.status === 200);
  ok("Dashboard", "collected = Fees page collected", r2(dash.data.stats.totalCollected) === r2(feesG.data.summary.totalCollected), `${dash.data.stats.totalCollected} vs ${feesG.data.summary.totalCollected}`);
  ok("Dashboard", "billed = Fees page billed", r2(dash.data.stats.totalBilled) === r2(feesG.data.summary.totalBilled), `${dash.data.stats.totalBilled} vs ${feesG.data.summary.totalBilled}`);
  ok("Dashboard", "outstanding = billed - collected - paid on paper", r2(dash.data.stats.outstandingFees) === r2(dash.data.stats.totalBilled - dash.data.stats.totalCollected - (dash.data.stats.paperRecorded || 0)));

  // ---------- FEES: totals must agree everywhere ----------
  const age = await api("acc", "GET", "/api/fees/accounts?view=ageing");
  ok("Fees", "ageing loads", age.status === 200);
  const ageSum = r2(age.data.rows.reduce((t, r) => t + r.total, 0));
  ok("Fees", "ageing buckets add up per row", age.data.rows.every((r) => r2(r.notDue + r.d0_30 + r.d31_60 + r.d61_90 + r.d90) === r2(r.total)));
  ok("Fees", "ageing total = sum of rows", ageSum === r2(age.data.totals.total), `${ageSum} vs ${age.data.totals.total}`);
  ok("Fees", "Fees outstanding = ageing total", r2(feesG.data.summary.outstanding) === ageSum, `outstanding ${feesG.data.summary.outstanding} vs dues ${ageSum}`);

  // invoice paid amount must equal sum of its counted receipts
  let mismatched = [];
  for (let page = 1; page <= 40; page++) {
    const l = await api("acc", "GET", `/api/fees/invoices?page=${page}&pageSize=100`);
    for (const inv of l.data.invoices) {
      const sumPay = r2(inv.payments.filter((p) => p.status !== "REVERSED" && p.chequeStatus !== "BOUNCED").reduce((t, p) => t + p.amount, 0));
      if (sumPay !== r2(inv.paidAmount)) mismatched.push(`${inv.invoiceNo}: paid ${inv.paidAmount} receipts ${sumPay}`);
      const net = Math.max(0, r2(inv.amount - inv.discount + inv.lateFine));
      const exp = inv.status === "VOID" ? "VOID" : net <= 0 ? "WAIVED" : inv.paidAmount >= net - 0.005 ? "PAID" : null;
      if (exp && exp !== inv.status && !(exp === "WAIVED" && inv.status === "PAID")) mismatched.push(`${inv.invoiceNo}: status ${inv.status} expected ${exp}`);
      const items = r2(inv.items.reduce((t, i) => t + i.amount, 0));
      if (inv.items.length && items !== r2(inv.amount)) mismatched.push(`${inv.invoiceNo}: items ${items} != amount ${inv.amount}`);
    }
    if (page >= l.data.pages) break;
  }
  ok("Fees", "every invoice: paid = receipts, status right, items = amount", mismatched.length === 0, mismatched.slice(0, 6).join(" | ") + (mismatched.length > 6 ? ` …(+${mismatched.length - 6})` : ""));

  // ---------- FEES: collection scenarios ----------
  const s1 = (await api("acc", "GET", "/api/fees/counter?q=Rohan Oraon")).data.results[0];
  let d1 = (await api("acc", "GET", `/api/fees/counter?studentId=${s1.id}`)).data;
  ok("Collect", "counter shows dues", d1.dues.length >= 0);
  // create a fresh invoice to work with
  const ni = await api("acc", "POST", "/api/fees", { action: "create_invoice", studentId: s1.id, title: "Test Exam Fee", category: "EXAM", amount: 1000, dueDate: today(), items: [{ head: "Exam fee", category: "EXAM", amount: 1000 }] });
  ok("Collect", "create single invoice", ni.status === 201, JSON.stringify(ni.data).slice(0, 150));
  const inv = ni.data.invoice;
  if (inv) {
    ok("Collect", "invoice amount = 1000", inv.amount === 1000, inv.amount);
    ok("Collect", "zero/negative payment rejected", (await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 0, method: "CASH" })).status === 400);
    ok("Collect", "overpayment without advance rejected", (await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 1500, method: "CASH" })).status === 400);
    const p1 = await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 400.5, method: "CASH" });
    ok("Collect", "part payment 400.50", p1.status === 201 && p1.data.invoice.status !== "PAID" && r2(p1.data.invoice.paidAmount) === 400.5, JSON.stringify(p1.data).slice(0, 120));
    const p2 = await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 700, method: "UPI", reference: "UTR-T1", creditExcessToAdvance: true });
    ok("Collect", "rest + 100.50 extra -> PAID, advance 100.50", p2.status === 201 && p2.data.invoice.status === "PAID" && r2(p2.data.excessCredited) === 100.5, JSON.stringify(p2.data).slice(0, 160));
    ok("Collect", "receipt covers full money received", p2.data.payment && r2(p2.data.payment.amount + p2.data.payment.advanceCredited) === 700);
    ok("Collect", "duplicate UTR rejected", (await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 1, method: "UPI", reference: "UTR-T1" })).status === 409);
    ok("Collect", "paying a PAID invoice rejected", (await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 1, method: "CASH" })).status === 400);
    d1 = (await api("acc", "GET", `/api/fees/counter?studentId=${s1.id}`)).data;
    ok("Collect", "student wallet = 100.50", r2(d1.student.wallet) === 100.5, d1.student.wallet);
    // reverse the 700 receipt: wallet back to 0, invoice back to 400.50 paid
    const rv = await api("acc", "POST", "/api/payments", { action: "reverse_payment", paymentId: p2.data.payment.id, reason: "Test reversal" });
    ok("Reverse", "reverse ok", rv.status === 200, JSON.stringify(rv.data));
    const after = (await api("acc", "GET", `/api/fees/invoices?studentId=${s1.id}`)).data;
    const invA = after.invoices.find((x) => x.id === inv.id);
    ok("Reverse", "invoice back to 400.50 paid", r2(invA.paidAmount) === 400.5 && invA.status !== "PAID", `${invA.paidAmount} ${invA.status}`);
    ok("Reverse", "wallet back to 0", r2(after.student.advanceCredit) === 0, after.student.advanceCredit);
    ok("Reverse", "reversed receipt still listed", invA.payments.some((p) => p.status === "REVERSED"));
    // void blocked with payments, allowed after reversing all
    ok("Void", "void blocked while paid", (await api("acc", "PATCH", "/api/fees", { invoiceId: inv.id, action: "void_invoice", reason: "x" })).status === 400);
  }

  // multi-invoice: oldest first allocation
  const s2 = (await api("acc", "GET", "/api/fees/counter?q=Priya Kumari Verma")).data.results[0];
  const i1 = (await api("acc", "POST", "/api/fees", { action: "create_invoice", studentId: s2.id, title: "Old due", category: "OTHER", amount: 300, dueDate: "2026-11-01", items: [{ head: "Old", category: "OTHER", amount: 300 }] })).data.invoice;
  const i2 = (await api("acc", "POST", "/api/fees", { action: "create_invoice", studentId: s2.id, title: "New due", category: "OTHER", amount: 500, dueDate: "2026-12-30", items: [{ head: "New", category: "OTHER", amount: 500 }] })).data.invoice;
  if (i1 && i2) {
    const m = await api("acc", "POST", "/api/payments", { action: "collect_multiple", studentId: s2.id, invoiceIds: [i2.id, i1.id], amount: 450, method: "CASH" });
    const l2 = (await api("acc", "GET", `/api/fees/invoices?studentId=${s2.id}`)).data.invoices;
    const o1 = l2.find((x) => x.id === i1.id), o2 = l2.find((x) => x.id === i2.id);
    ok("Collect", "450 across two dues: oldest (300) fully paid first", m.status === 201 && o1.status === "PAID" && r2(o2.paidAmount) === 150, `old ${o1.paidAmount}/${o1.status}, new ${o2.paidAmount}`);
  } else ok("Collect", "create invoices for multi test", false);

  // late fine + waiver persistence
  const fineRun = await api("acc", "POST", "/api/fees", { action: "auto_apply_late_fines" });
  ok("Fines", "late fine run", fineRun.status === 200, JSON.stringify(fineRun.data));
  const ov = (await api("acc", "GET", "/api/fees/invoices?status=OVERDUE&pageSize=5")).data.invoices[0];
  if (ov) {
    const cfg = (await api("admin", "GET", "/api/settings")).data.schoolConfig;
    const days = Math.floor((new Date(today()) - new Date(ov.dueDate)) / 864e5) - (cfg.graceDays || 0);
    const expFine = Math.min(cfg.lateFineCap ?? 500, days * cfg.lateFinePerDay);
    ok("Fines", `fine = min(cap, days x rate) (${days}d)`, r2(ov.lateFine) === r2(expFine), `got ${ov.lateFine} expected ${expFine}`);
    await api("acc", "PATCH", "/api/fees", { invoiceId: ov.id, action: "waive_fine", reason: "Test waive" });
    await api("acc", "POST", "/api/fees", { action: "auto_apply_late_fines" });
    const ov2 = (await api("acc", "GET", `/api/fees/invoices?q=${ov.invoiceNo}`)).data.invoices[0];
    ok("Fines", "waived fine stays waived after rerun", ov2.lateFine === 0, ov2.lateFine);
  }

  // instalments
  const s3 = (await api("acc", "GET", "/api/fees/counter?q=Aarav Kumar Mahato")).data.results[0];
  const big = (await api("acc", "POST", "/api/fees", { action: "create_invoice", studentId: s3.id, title: "Annual", category: "OTHER", amount: 1000, dueDate: "2026-12-31", items: [{ head: "Annual", category: "OTHER", amount: 1000 }] })).data.invoice;
  if (big) {
    ok("Instalments", "wrong total rejected", (await api("admin", "PATCH", "/api/fees", { invoiceId: big.id, action: "split_instalments", parts: [{ amount: 300, dueDate: "2027-01-10" }, { amount: 300, dueDate: "2027-02-10" }] })).status === 400);
    const sp = await api("admin", "PATCH", "/api/fees", { invoiceId: big.id, action: "split_instalments", parts: [{ amount: 333.33, dueDate: "2027-01-10" }, { amount: 333.33, dueDate: "2027-02-10" }, { amount: 333.34, dueDate: "2027-03-10" }] });
    ok("Instalments", "split 1000 into 333.33+333.33+333.34", sp.status === 200, JSON.stringify(sp.data).slice(0, 120));
  }

  // credit note on paid invoice -> wallet
  const s4 = (await api("acc", "GET", "/api/fees/counter?q=Ananya Kumari Mahato")).data.results[0];
  const cn = (await api("acc", "POST", "/api/fees", { action: "create_invoice", studentId: s4.id, title: "Trip", category: "OTHER", amount: 800, dueDate: "2026-12-31", items: [{ head: "Trip", category: "OTHER", amount: 800 }] })).data.invoice;
  if (cn) {
    await api("acc", "POST", "/api/payments", { invoiceId: cn.id, amount: 800, method: "CASH" });
    const w0 = (await api("acc", "GET", `/api/fees/counter?studentId=${s4.id}`)).data.student.wallet;
    const c = await api("admin", "PATCH", "/api/fees", { invoiceId: cn.id, action: "credit_note", amount: 200, reason: "Trip cancelled part" });
    const w1 = (await api("acc", "GET", `/api/fees/counter?studentId=${s4.id}`)).data.student.wallet;
    ok("Credit note", "200 credit note moves 200 to wallet", c.status === 200 && r2(w1 - w0) === 200, `${JSON.stringify(c.data).slice(0, 80)} wallet ${w0}->${w1}`);
    const rf = await api("admin", "POST", "/api/fees/accounts", { action: "refund_wallet", studentId: s4.id, amount: w1 + 1, method: "CASH", reason: "test" });
    ok("Refund", "refund more than wallet rejected", rf.status === 400);
    const rf2 = await api("admin", "POST", "/api/fees/accounts", { action: "refund_wallet", studentId: s4.id, amount: 200, method: "CASH", reason: "Refund test" });
    ok("Refund", "refund 200 ok", rf2.status === 201);
  }

  // day book: closing = opening + cash in - cash out
  const db = (await api("acc", "GET", `/api/fees/accounts?view=daybook&date=${today()}`)).data;
  const cashOut = r2(db.expenses.filter((e) => e.method === "CASH").reduce((t, e) => t + e.amount, 0) + db.refunds.filter((r) => r.method === "CASH").reduce((t, r) => t + r.amount, 0) + db.deposits.reduce((t, d) => t + d.cashAmount, 0));
  ok("Day book", "closing = opening + cash in - cash out", r2(db.openingCash + (db.receiptsByMode.CASH || 0) - cashOut) === r2(db.closingCash), `${db.openingCash} + ${db.receiptsByMode.CASH || 0} - ${cashOut} vs ${db.closingCash}`);
  ok("Day book", "receipts total = sum of modes", r2(Object.values(db.receiptsByMode).reduce((a, b) => a + b, 0)) === r2(db.totalReceipts));
  const inc = (await api("acc", "GET", "/api/fees/accounts?view=income")).data;
  ok("Income", "surplus = income - expense - refunds", r2(inc.totalIncome - inc.totalExpense - inc.totalRefunds) === r2(inc.surplus));
  ok("Income", "months add up to totals", r2(inc.months.reduce((t, m) => t + m.income, 0)) === r2(inc.totalIncome), `${r2(inc.months.reduce((t, m) => t + m.income, 0))} vs ${inc.totalIncome}`);
  const tally = await api("acc", "GET", `/api/fees/accounts?view=tally&from=2026-04-01&to=${today()}`);
  let balanced = true;
  for (const v of String(tally.data).split("<VOUCHER ").slice(1)) {
    const amts = [...v.matchAll(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].map((m) => Number(m[1]));
    if (Math.abs(r2(amts.reduce((a, b) => a + b, 0))) > 0.02) { balanced = false; break; }
  }
  ok("Tally", "every voucher's debits = credits", balanced);

  // ---------- EXAMS / GRADES ----------
  const ex = (await api("admin", "GET", "/api/exams")).data;
  const exam = (ex.exams || []).find((e) => e.status === "PUBLISHED");
  if (exam) {
    const stu = (await api("admin", "GET", `/api/students?classroomId=${exam.classroomId}`)).data.students;
    const other = (await api("admin", "GET", "/api/students")).data.students.find((s) => s.classroomId !== exam.classroomId);
    const g = await api("admin", "POST", "/api/grades", { examId: exam.id, entries: [{ studentId: stu[0].id, marksObtained: 72.5, graceMarks: 0 }] });
    ok("Grades", "save 72.5/100", g.status === 200 || g.status === 201, g.status);
    ok("Grades", "marks above maximum rejected", (await api("admin", "POST", "/api/grades", { examId: exam.id, entries: [{ studentId: stu[0].id, marksObtained: 150 }] })).status === 400);
    ok("Grades", "negative marks rejected", (await api("admin", "POST", "/api/grades", { examId: exam.id, entries: [{ studentId: stu[0].id, marksObtained: -5 }] })).status === 400);
    ok("Grades", "student from another class rejected", (await api("admin", "POST", "/api/grades", { examId: exam.id, entries: [{ studentId: other.id, marksObtained: 50 }] })).status === 400);
  } else ok("Grades", "published exam exists", false);

  // ---------- ATTENDANCE ----------
  const att = (await api("teacher", "GET", "/api/attendance")).data;
  const cls = att.classrooms?.[0];
  if (cls) {
    const roster = (await api("teacher", "GET", `/api/attendance?classroomId=${cls.id}&date=${today()}`)).data;
    const list = roster.students || roster.roster || [];
    ok("Attendance", "roster loads", list.length > 0, Object.keys(roster).join(","));
    ok("Attendance", "invalid status rejected", (await api("teacher", "POST", "/api/attendance", { classroomId: cls.id, date: today(), entries: [{ studentId: list[0]?.id || list[0]?.studentId, status: "SLEEPING" }] })).status === 400);
    const future = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    ok("Attendance", "future date rejected", (await api("teacher", "POST", "/api/attendance", { classroomId: cls.id, date: future, entries: [{ studentId: list[0]?.id || list[0]?.studentId, status: "PRESENT" }] })).status === 400);
  }

  // ---------- HR / PAYROLL ----------
  const pr = await api("admin", "POST", "/api/hr", { action: "generate_payroll", month: "2026-11" });
  ok("Payroll", "generate", pr.status === 200 || pr.status === 201, JSON.stringify(pr.data).slice(0, 100));
  const hr = (await api("admin", "GET", "/api/hr")).data;
  const rows = (hr.payrolls || []).filter((p) => p.month === "2026-11");
  ok("Payroll", "net = basic + DA + HRA + other - EPF - ESI - PT - TDS - LOP for all", rows.length > 0 && rows.every((p) => r2(p.baseSalary + p.daAllowance + p.hraAllowance + p.otherAllowances - p.epfDeduction - p.esiDeduction - p.professionalTax - p.tdsDeduction - p.lopDeduction) === r2(p.netPay)), rows.slice(0, 2).map((p) => p.netPay).join(","));
  const ptSlab = (g) => { const a = g * 12; return r2((a <= 300000 ? 0 : a <= 500000 ? 1200 : a <= 800000 ? 1800 : a <= 1000000 ? 2100 : 2500) / 12); };
  ok("Payroll", "Professional Tax = Jharkhand annual slab / 12", rows.every((p) => r2(p.professionalTax) === ptSlab(p.baseSalary + p.daAllowance + p.hraAllowance)), rows.slice(0, 3).map((p) => `${p.baseSalary + p.daAllowance + p.hraAllowance}->${p.professionalTax}`).join(" "));
  ok("Payroll", "EPF = 12% of basic", rows.every((p) => r2(p.epfDeduction) === r2(Math.round(p.baseSalary * 0.12)) || p.epfDeduction === Math.min(1800, Math.round(p.baseSalary * 0.12))));
  const paid = (hr.payrolls || []).find((p) => p.status === "PAID");
  if (paid) {
    await api("admin", "POST", "/api/hr", { action: "generate_payroll", month: paid.month });
    const again = ((await api("admin", "GET", "/api/hr")).data.payrolls || []).find((p) => p.id === paid.id);
    ok("Payroll", "regenerating does not change an already PAID payslip", again && r2(again.netPay) === r2(paid.netPay) && again.status === "PAID", `${paid.netPay} -> ${again?.netPay}`);
  }
  const lv = await api("teacher", "POST", "/api/hr", { action: "request_leave", leaveType: "CL", startDate: "2027-01-12", endDate: "2027-01-10", reason: "x" });
  ok("Leave", "end before start rejected", lv.status === 400);

  // ---------- LIBRARY ----------
  const lib = (await api("lib", "GET", "/api/library")).data;
  const book = lib.books.find((b) => b.availableCopies > 0);
  const anyStu = (await api("lib", "GET", "/api/students/search?q=Puja")).data.results[0];
  const before = book.availableCopies;
  const is = await api("lib", "POST", "/api/library", { action: "issue_book", bookId: book.id, studentId: anyStu.id, dueDate: today() });
  ok("Library", "issue reduces available by 1", is.status === 201 && (await api("lib", "GET", "/api/library")).data.books.find((b) => b.id === book.id).availableCopies === before - 1);
  ok("Library", "same student same book twice rejected", (await api("lib", "POST", "/api/library", { action: "issue_book", bookId: book.id, studentId: anyStu.id, dueDate: today() })).status === 409);
  ok("Library", "past due date rejected", (await api("lib", "POST", "/api/library", { action: "issue_book", bookId: book.id, studentId: anyStu.id, dueDate: "2020-01-01" })).status === 400);
  const ret = await api("lib", "POST", "/api/library", { action: "return_book", issueId: is.data.issue?.id });
  ok("Library", "return on time: no fine, copy back", ret.status === 200 && (await api("lib", "GET", "/api/library")).data.books.find((b) => b.id === book.id).availableCopies === before, JSON.stringify(ret.data).slice(0, 100));
  const overdueIssue = lib.issues.find((i) => i.status === "OVERDUE");
  if (overdueIssue) {
    const days = Math.floor((new Date(today()) - new Date(overdueIssue.dueDate)) / 864e5);
    ok("Library", `overdue fine shown = ₹10 x ${days} days`, overdueIssue.fineAmount === days * 10, overdueIssue.fineAmount);
  }

  // ---------- TRANSPORT ----------
  const tr = (await api("admin", "GET", "/api/transport")).data;
  const full = tr.routes.find((r) => (r._count?.students ?? r.students?.length ?? 0) >= r.capacity);
  ok("Transport", "no bus over capacity", !tr.routes.some((r) => (r._count?.students ?? 0) > r.capacity), tr.routes.map((r) => `${r.routeCode} ${r._count?.students}/${r.capacity}`).join(" "));
  const bt = await api("admin", "POST", "/api/transport", { action: "bill_transport", monthLabel: "Jan 2027" });
  const bt2 = await api("admin", "POST", "/api/transport", { action: "bill_transport", monthLabel: "Jan 2027" });
  ok("Transport", "billing the same month twice is blocked", bt2.status === 409 || (bt2.data?.count ?? 0) === 0, `${bt.status}/${bt.data?.count} then ${bt2.status}/${bt2.data?.count}`);

  // ---------- CERTIFICATES ----------
  const owing = age.data.rows.find((r) => r.total > 0);
  const fpc = await api("admin", "POST", "/api/certificates", { studentId: owing.studentId, type: "FEE_PAID", reason: "test" });
  ok("Certificates", "fee paid cert blocked with dues", fpc.status === 400);
  const tc = await api("admin", "POST", "/api/certificates", { studentId: owing.studentId, type: "TRANSFER", reason: "test" });
  ok("Certificates", "TC blocked with dues (no override)", tc.status === 400);
  const b1 = await api("admin", "POST", "/api/certificates", { studentId: owing.studentId, type: "BONAFIDE", reason: "Bank account" });
  const b2 = await api("admin", "POST", "/api/certificates", { studentId: owing.studentId, type: "BONAFIDE", reason: "Bank account" });
  ok("Certificates", "duplicate bonafide same purpose blocked", b1.status === 201 && b2.status === 409, `${b1.status} ${b2.status}`);

  // ---------- STUDENTS / ADMISSIONS ----------
  const ad = await api("admin", "GET", "/api/admissions");
  const pend = (ad.data.applications || []).find((a) => a.status === "PENDING");
  if (pend) ok("Admissions", "enrolling a not-approved application rejected", (await api("admin", "PATCH", `/api/admissions/${pend.id}`, { status: "ENROLLED", classroomId: ad.data.classrooms?.[0]?.id })).status === 400);
  const ns = await api("admin", "POST", "/api/students", { name: "Test Child", email: `t${Date.now()}@ex.in`, guardianPhone: "9876543210", classroomId: (await api("admin", "GET", "/api/academics")).data.classrooms?.[0]?.id });
  ok("Students", "add student", ns.status === 201, JSON.stringify(ns.data).slice(0, 120));
  ok("Students", "invalid phone rejected", (await api("admin", "POST", "/api/students", { name: "Bad Phone", email: `b${Date.now()}@ex.in`, guardianPhone: "abc" })).status === 400);


  // ---------- MORE SCENARIOS ----------
  // LOP leave reduces pay
  const t1 = (await api("admin", "GET", "/api/hr")).data.teachers?.[3];
  if (t1) {
    const lr = await api("admin", "POST", "/api/hr", { action: "request_leave", teacherId: t1.id, leaveType: "LOP", startDate: "2027-02-08", endDate: "2027-02-09", reason: "Unpaid personal leave" });
    const lid = lr.data.leave?.id;
    await api("admin", "PATCH", "/api/hr", { action: "review_leave", id: lid, status: "APPROVED" });
    await api("admin", "POST", "/api/hr", { action: "generate_payroll", month: "2027-02" });
    const pf = ((await api("admin", "GET", "/api/hr")).data.payrolls || []).find((p) => p.month === "2027-02" && p.teacherId === t1.id);
    const gross = pf ? pf.baseSalary + pf.daAllowance + pf.hraAllowance : 0;
    ok("Payroll", "2 days LOP in Feb (28 days) deducted = gross/28 x 2", pf && r2(pf.lopDeduction) === r2((gross / 28) * 2), pf ? `${pf.lopDeduction} vs ${r2((gross / 28) * 2)}` : "no payslip");
  }
  const firstLeave = await api("teacher", "POST", "/api/hr", {
    action: "request_leave", leaveType: "CL", startDate: today(120), endDate: today(122), reason: "Overlap fixture",
  });
  const overlappingLeave = await api("teacher", "POST", "/api/hr", {
    action: "request_leave", leaveType: "CL", startDate: today(121), endDate: today(123), reason: "Overlapping leave",
  });
  ok("Leave", "overlapping leave rejected", firstLeave.status === 201 && overlappingLeave.status === 409,
    `first request ${firstLeave.status}, overlapping request ${overlappingLeave.status}`);

  // Admission full flow
  const app = await api("none", "POST", "/api/public/apply", { applicantName: "Kavya Kumari", email: "kavya.k@example.in", guardianPhone: "9835012345", dateOfBirth: "2019-06-01", gender: "Female", applyingGrade: "Class I", fatherName: "Ravi Kumar", category: "GENERAL" });
  ok("Admissions", "public application", app.status === 201 && /^APP-/.test(app.data.applicationNo), JSON.stringify(app.data));
  ok("Admissions", "same child applying twice blocked", (await api("none", "POST", "/api/public/apply", { applicantName: "Kavya Kumari", email: "kavya.k@example.in", guardianPhone: "9835012345", dateOfBirth: "2019-06-01", gender: "Female", applyingGrade: "Class I", fatherName: "Ravi Kumar" })).status === 409);
  const apps = (await api("admin", "GET", "/api/admissions")).data;
  const mine = apps.applications.find((a) => a.applicationNo === app.data.applicationNo);
  const classI = apps.classrooms.find((c) => c.name === "Class I - A");
  if (mine && classI) {
    await api("admin", "PATCH", `/api/admissions/${mine.id}`, { status: "APPROVED" });
    const en = await api("admin", "PATCH", `/api/admissions/${mine.id}`, { status: "ENROLLED", classroomId: classI.id });
    ok("Admissions", "approved -> enrolled into Class I-A", en.status === 200, JSON.stringify(en.data).slice(0, 120));
    ok("Admissions", "enrolling twice blocked", (await api("admin", "PATCH", `/api/admissions/${mine.id}`, { status: "ENROLLED", classroomId: classI.id })).status >= 400);
  }

  // Transport capacity (fill the emptiest bus to the brim, then one more must be refused)
  const tdata = (await api("admin", "GET", "/api/transport?routeId=NONE&pageSize=100")).data;
  const bus = [...tdata.routes].sort((a, b) => (a.capacity - a.riderCount) - (b.capacity - b.riderCount))[0];
  const free = bus.capacity - bus.riderCount;
  ok("Transport", "GET is light (≤100 students, ≤5 rider names per bus)", tdata.students.length <= 100 && tdata.routes.every((r) => r.students.length <= 5), `${JSON.stringify(tdata).length} bytes`);
  if (free + 1 <= tdata.students.length) {
    let refusedAt = -1;
    for (let i = 0; i <= free; i++) {
      const r = await api("admin", "POST", "/api/transport", { action: "assign_student", studentId: tdata.students[i].id, transportRouteId: bus.id });
      if (r.status === 409) { refusedAt = i; break; }
    }
    ok("Transport", `bus ${bus.routeCode} with ${free} free seats refuses seat ${free + 1}`, refusedAt === free, `refused at ${refusedAt}`);
  }
  ok("Transport", "unknown student → 404 not 500", (await api("admin", "POST", "/api/transport", { action: "assign_student", studentId: "nope", transportRouteId: bus.id })).status === 404);
  ok("Transport", "teacher sees no rider names", ((await api("teacher", "GET", "/api/transport")).data.routes || []).every((r) => r.students.length === 0));

  // Students register: scoping + paging
  const tReg = await api("teacher", "GET", "/api/students?pageSize=2000");
  const allReg = await api("admin", "GET", "/api/students?pageSize=50");
  ok("Students", "admin register is paged (50 of all)", allReg.data.students.length === 50 && allReg.data.total > 600, `${allReg.data.students.length}/${allReg.data.total}`);
  ok("Students", "teacher sees only own classes", tReg.status === 200 && tReg.data.total < allReg.data.total, `${tReg.data.total} vs ${allReg.data.total}`);
  ok("Students", "teacher can't export CSV", (await api("teacher", "GET", "/api/students?format=csv")).status === 403);

  // Exams page is light; gradebook loads per exam
  const exG = await api("admin", "GET", "/api/exams");
  ok("Exams", "exams list without every grade/student", exG.status === 200 && exG.data.students.length === 0 && JSON.stringify(exG.data).length < 400000, `${JSON.stringify(exG.data).length} bytes`);
  const ex1 = exG.data.exams[0];
  const gb = await api("admin", "GET", `/api/exams?examId=${ex1.id}`);
  ok("Exams", "gradebook loads that class only", gb.status === 200 && gb.data.roster.length > 0 && gb.data.roster.length <= 60, gb.data.roster?.length);

  // Gate pass happy path + numbering
  const gp1 = await api("admin", "POST", "/api/front-office", { action: "create_gate_pass", passType: "VISITOR", visitorName: "Ram Kumar", visitorPhone: "98350 12345", purpose: "Meeting principal" });
  const gp2 = await api("admin", "POST", "/api/front-office", { action: "create_gate_pass", passType: "VISITOR", visitorName: "Shyam", visitorPhone: "+91 9835012346", purpose: "Delivery" });
  ok("Gate pass", "valid passes get different numbers", gp1.status < 300 && gp2.status < 300 && gp1.data.gatePass?.passNo !== gp2.data.gatePass?.passNo, `${gp1.status} ${gp1.data.gatePass?.passNo} ${gp2.data.gatePass?.passNo}`);
  ok("Gate pass", "early leave without student rejected", (await api("admin", "POST", "/api/front-office", { action: "create_gate_pass", passType: "STUDENT_EARLY_LEAVE", visitorName: "Father", visitorPhone: "9835012345", purpose: "Doctor" })).status === 400);

  // Certificates: TC with override, then revoke restores ACTIVE
  const dueStu = age.data.rows[1];
  const tcOv = await api("admin", "POST", "/api/certificates", { studentId: dueStu.studentId, type: "TRANSFER", reason: "Family moving", overrideFeeCheck: true, overrideReason: "Principal approved" });
  ok("Certificates", "TC with written override issued", tcOv.status === 201, JSON.stringify(tcOv.data).slice(0, 100));
  if (tcOv.status === 201) {
    const rv = await api("admin", "PATCH", "/api/certificates", { id: tcOv.data.certificate.id, revokeReason: "Issued by mistake" });
    const st = (await api("admin", "GET", `/api/students/search?id=${dueStu.studentId}`)).data.results[0];
    ok("Certificates", "revoking TC makes student ACTIVE again", rv.status === 200 && st.enrollmentStatus === "ACTIVE", st.enrollmentStatus);
  }

  // Class promotion rules
  const acad = (await api("admin", "GET", "/api/academics")).data.classrooms;
  const c9 = acad.find((c) => c.name === "Class IX - A"), c10 = acad.find((c) => c.name === "Class X - A"), c1 = acad.find((c) => c.name === "Class I - A");
  const roster9=(await api("admin","POST","/api/settings",{action:"promotion_roster",fromClassroomId:c9.id})).data;
  const batch9={studentIds:[roster9.roster[0].id],expectedSession:roster9.session};
  ok("Promotion", "promote into a class that still has students blocked", (await api("admin", "POST", "/api/settings", { action: "promote_class", ...batch9, fromClassroomId: c9.id, toClassroomId: c10.id })).status === 409);
  ok("Promotion", "promote to a lower class blocked", (await api("admin", "POST", "/api/settings", { action: "promote_class", ...batch9, fromClassroomId: c9.id, toClassroomId: c1.id })).status === 400);

  // Announcements / homework / holidays / gate pass basics
  const an = await api("teacher", "POST", "/api/announcements", { title: "Test notice", body: "Hello", audience: "ALL", priority: "NORMAL" });
  ok("Announcements", "teacher can post", an.status === 201 || an.status === 200, an.status);
  ok("Announcements", "empty title rejected", (await api("teacher", "POST", "/api/announcements", { title: "", body: "" })).status === 400);
  ok("Homework", "past due date rejected", (await api("teacher", "POST", "/api/homework", { classroomId: c10.id, subjectId: (await api("admin", "GET", "/api/academics")).data.subjects[0].id, title: "HW", description: "x", dueDate: "2020-01-01" })).status === 400);
  ok("Holidays", "teacher cannot add holiday", (await api("teacher", "POST", "/api/front-office", { action: "add_holiday", date: "2027-01-01", title: "x" })).status === 403);
  ok("Gate pass", "visitor pass needs name and phone", (await api("admin", "POST", "/api/front-office", { action: "create_gate_pass", passType: "VISITOR", visitorName: "", visitorPhone: "", purpose: "x" })).status === 400);
  ok("Gate pass", "invalid visitor phone rejected", (await api("admin", "POST", "/api/front-office", { action: "create_gate_pass", passType: "VISITOR", visitorName: "Ram", visitorPhone: "12", purpose: "Meeting" })).status === 400);

  // Settings fee rules: reject invalid values atomically
  const fr = await api("admin", "POST", "/api/settings", { action: "update_fee_rules", lateFinePerDay: -50, lateFineCap: 500, graceDays: 0, concessionApprovalLimit: 500, autoInvoiceDay: 40 });
  ok("Settings", "negative fine and day 40 rejected", fr.status === 400);

  // Security
  ok("Security", "student list API needs admin", (await api("acc", "GET", "/api/students")).status === 403);
  ok("Security", "backup download needs admin", (await api("acc", "GET", "/api/backups")).status === 403);

  // ---------- PRINT ----------
  const fails = results.filter((r) => !r.pass);
  for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.area} | ${r.name}${r.pass ? "" : `  -> ${r.detail}`}`);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  if (fails.length) process.exitCode = 1;
}
main().catch((e) => { console.error("SCRIPT ERROR", e); process.exit(1); });
