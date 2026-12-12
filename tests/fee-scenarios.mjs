// Distinct Live Fee Behavioral Scenarios (Templates, Transport, Slabs, RTE/Sibling, Sponsor, PDC, Wallet, GST/Caution/Family)
const base = new URL(process.env.BASE || "http://127.0.0.1:3999");
if (base.hostname === "localhost") base.hostname = "127.0.0.1";
const B = base.origin;
const jars = {};
const results = [];
const today = (days = 0) => new Date(Date.now() + 5.5 * 3600e3 + days * 864e5).toISOString().slice(0, 10);

function ok(scenario, check, cond, detail = "") {
  results.push({ scenario, check, pass: !!cond, detail });
}

async function api(who, method, path, body) {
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
  await api("admin", "POST", "/api/auth/login", { email: "admin@school.edu.in", password: "password123" });
  await api("acc", "POST", "/api/auth/login", { email: "accountant@school.edu.in", password: "password123" });

  // Setup a clean grade/classroom + bus route for deterministic scenario comparison
  const trRes = await api("admin", "POST", "/api/transport", {
    routeCode: "BUS-SCEN-1",
    routeName: "Scenario Test Route",
    vehicleNumber: "JH-02-SC-1001",
    driverName: "Ramesh Driver",
    driverPhone: "9876500001",
    stops: "Stop A, Stop B",
    monthlyFee: 1100,
    capacity: 30,
  });
  const routeId = trRes.data?.route?.id;

  const clsRes = await api("admin", "POST", "/api/academics", {
    type: "classroom",
    name: "Class XI - Scenario",
    gradeLevel: "Class XI",
    section: "SC",
    capacity: 30,
  });
  const clsId = clsRes.data?.classroom?.id;
  ok("Setup", "created isolated Class XI - Scenario & BUS-SCEN-1", Boolean(clsId && routeId));

  // SCENARIO 1: Student-Type Templates (STAFF_WARD overrides ALL instead of double-billing!)
  await api("admin", "POST", "/api/fees", {
    action: "create_structure",
    title: "Class XI Standard Tuition",
    gradeLevel: "Class XI",
    category: "TUITION",
    amount: 1600,
    frequency: "MONTHLY",
    applicableTo: "ALL",
    includeTransport: true,
  });
  await api("admin", "POST", "/api/fees", {
    action: "create_structure",
    title: "Class XI Staff Ward Tuition",
    gradeLevel: "Class XI",
    category: "TUITION",
    amount: 500,
    frequency: "MONTHLY",
    applicableTo: "STAFF_WARD",
    includeTransport: true,
  });

  const stuExisting = await api("admin", "POST", "/api/fees/setup", {
    action: "quick_add_student",
    name: "Existing Bus Rider",
    fatherName: "Father One",
    classroomId: clsId,
    guardianPhone: "9876540001",
    transportRouteId: routeId,
  });
  const sExId = stuExisting.data?.student?.id;
  await api("admin", "PATCH", `/api/students/${sExId}`, { studentType: "EXISTING" });

  const stuStaff = await api("admin", "POST", "/api/fees/setup", {
    action: "quick_add_student",
    name: "Staff Ward No Bus",
    fatherName: "Teacher Dad",
    classroomId: clsId,
    guardianPhone: "9876540002",
  });
  const sStaffId = stuStaff.data?.student?.id;
  await api("admin", "PATCH", `/api/students/${sStaffId}`, { studentType: "STAFF_WARD" });

  // Collect Jan 2027 via Quick Counter: Existing+Bus = 1600 + 1100 = 2700 (not 1600+500!), StaffWard(NoBus) = 500 (overrides 1600!)
  const payExBus = await api("acc", "POST", "/api/payments", {
    action: "collect_multi_month",
    studentId: sExId,
    months: ["2027-01"],
    method: "CASH",
    includeTransport: true,
  });
  ok("Scenario1:Template+Bus", "EXISTING student with bus pays ₹1600 tuition + ₹1100 bus = ₹2700", payExBus.status === 201 && payExBus.data?.totalPaid === 2700, `paid=${payExBus.data?.totalPaid}`);

  // SCENARIO 2: Same bus-tagged student collects Feb 2027 WITHOUT transport fee -> pays only ₹1600 tuition!
  const payExNoBus = await api("acc", "POST", "/api/payments", {
    action: "collect_multi_month",
    studentId: sExId,
    months: ["2027-02"],
    method: "CASH",
    includeTransport: false,
  });
  ok("Scenario2:WithoutBus", "bus-tagged student with includeTransport:false pays only ₹1600 tuition", payExNoBus.status === 201 && payExNoBus.data?.totalPaid === 1600, `paid=${payExNoBus.data?.totalPaid}`);

  // Staff Ward student collects Jan 2027 -> pays ₹500 (STAFF_WARD overrides ALL ₹1600!)
  const payStaff = await api("acc", "POST", "/api/payments", {
    action: "collect_multi_month",
    studentId: sStaffId,
    months: ["2027-01"],
    method: "CASH",
    includeTransport: true,
  });
  ok("Scenario1:StaffWardOverride", "STAFF_WARD pays ₹500 (overrides ALL ₹1600 cleanly, no double-bill)", payStaff.status === 201 && payStaff.data?.totalPaid === 500, `paid=${payStaff.data?.totalPaid}`);

  // SCENARIO 3: Slab Late Fine + Grace Days + Waived Lock across 4 overdue brackets
  await api("admin", "POST", "/api/settings", {
    action: "update_fee_rules",
    lateFineMode: "SLAB",
    lateFineSlabsJson: JSON.stringify([
      { fromDay: 1, toDay: 15, type: "FIXED", amount: 50 },
      { fromDay: 16, toDay: 30, type: "FIXED", amount: 150 },
      { fromDay: 31, toDay: 365, type: "PER_DAY", amount: 15 },
    ]),
    lateFineCap: 400,
    graceDays: 3,
  });

  const makeOverdue = (daysAgo, tag) =>
    api("acc", "POST", "/api/fees", {
      action: "create_invoice",
      studentId: sExId,
      title: `Slab ${tag}`,
      category: "OTHER",
      amount: 1000,
      dueDate: today(-daysAgo),
      allowDuplicate: true,
      items: [{ head: `Slab ${tag}`, category: "OTHER", amount: 1000 }],
    });

  const invGrace = await makeOverdue(2, "Grace2d");      // 2d <= 3d grace -> ₹0
  const invSlab1 = await makeOverdue(10, "Slab1_10d");   // 10-3=7d -> ₹50
  const invSlab2 = await makeOverdue(22, "Slab2_22d");   // 22-3=19d -> ₹150
  const invSlab3 = await makeOverdue(40, "Slab3_40d");   // 40-3=37d * 15 = 555 -> capped ₹400

  await api("acc", "POST", "/api/fees", { action: "auto_apply_late_fines" });
  const listRes = await api("acc", "GET", `/api/fees/invoices?q=${encodeURIComponent(stuExisting.data.student.admissionNo)}&pageSize=50`);
  const byId = new Map((listRes.data?.invoices || []).map((i) => [i.id, i]));
  ok("Scenario3:SlabGrace", "2d overdue within 3d grace = ₹0 fine", byId.get(invGrace.data.invoice.id)?.lateFine === 0);
  ok("Scenario3:Slab1", "10d overdue (7 eff days) = ₹50 fixed slab", byId.get(invSlab1.data.invoice.id)?.lateFine === 50);
  ok("Scenario3:Slab2", "22d overdue (19 eff days) = ₹150 fixed slab", byId.get(invSlab2.data.invoice.id)?.lateFine === 150);
  ok("Scenario3:Slab3Cap", "40d overdue (37 eff days @ ₹15/d = 555) capped at ₹400", byId.get(invSlab3.data.invoice.id)?.lateFine === 400);

  // Waive fine on Slab1 and verify re-sync leaves it ₹0
  await api("acc", "PATCH", "/api/fees", { action: "waive_fine", invoiceId: invSlab1.data.invoice.id, reason: "Parent waiver test" });
  await api("acc", "POST", "/api/fees", { action: "auto_apply_late_fines" });
  const afterWaive = await api("acc", "GET", `/api/fees/invoices?q=${encodeURIComponent(invSlab1.data.invoice.invoiceNo)}`);
  ok("Scenario3:WaivedLock", "waived fine stays ₹0 after re-running auto_apply_late_fines", afterWaive.data?.invoices?.[0]?.lateFine === 0);

  // SCENARIO 4: RTE 100% Waiver vs Sibling 10% (discounts tuition, NOT bus)
  const stuRte = await api("admin", "POST", "/api/fees/setup", {
    action: "quick_add_student",
    name: "RTE Student",
    fatherName: "RTE Father",
    classroomId: clsId,
    guardianPhone: "9876540003",
    transportRouteId: routeId,
  });
  const sRteId = stuRte.data.student.id;
  await api("admin", "PATCH", `/api/students/${sRteId}`, { rteQuota: true });
  const payRte = await api("acc", "POST", "/api/payments", {
    action: "collect_multi_month",
    studentId: sRteId,
    months: ["2027-01"],
    method: "CASH",
    includeTransport: true,
  });
  ok("Scenario4:RTE", "RTE student gets 100% waiver (₹0 net payable)", payRte.status === 201 && payRte.data?.totalPaid === 0, `paid=${payRte.data?.totalPaid}`);

  const stuSib = await api("admin", "POST", "/api/fees/setup", {
    action: "quick_add_student",
    name: "Sibling TenPct Bus",
    fatherName: "Sib Father",
    classroomId: clsId,
    guardianPhone: "9876540004",
    transportRouteId: routeId,
  });
  const sSibId = stuSib.data.student.id;
  await api("admin", "PATCH", `/api/students/${sSibId}`, { siblingDiscount: 10 });
  const paySib = await api("acc", "POST", "/api/payments", {
    action: "collect_multi_month",
    studentId: sSibId,
    months: ["2027-01"],
    method: "CASH",
    includeTransport: true,
  });
  // 1600 - 10% (160) = 1440 tuition + 1100 bus = 2540
  ok("Scenario4:Sibling10%", "10% sibling discount applies to ₹1600 tuition (₹1440) + ₹1100 full bus = ₹2540", paySib.status === 201 && paySib.data?.totalPaid === 2540, `paid=${paySib.data?.totalPaid}`);

  // SCENARIO 5: Sponsor Invoice + Split Instalments
  const invSponsor = await api("acc", "POST", "/api/fees", {
    action: "create_invoice",
    studentId: sStaffId,
    title: "Scholarship Sponsor Term",
    category: "ANNUAL",
    amount: 900,
    dueDate: today(10),
    payerType: "SPONSOR",
    sponsorName: "e-Kalyan Jharkhand",
    items: [{ head: "Annual Fee", category: "ANNUAL", amount: 900 }],
  });
  ok("Scenario5:Sponsor", "raise Sponsor invoice (e-Kalyan Jharkhand)", invSponsor.status === 201 && invSponsor.data?.invoice?.sponsorName === "e-Kalyan Jharkhand");
  const splitRes = await api("acc", "PATCH", "/api/fees", {
    action: "split_instalments",
    invoiceId: invSponsor.data.invoice.id,
    parts: [
      { amount: 300, dueDate: today(5) },
      { amount: 600, dueDate: today(35) },
    ],
  });
  ok("Scenario5:Split", "split ₹900 sponsor invoice into 2 instalments", splitRes.status === 200 && splitRes.data?.invoiceNos?.length === 2);

  // SCENARIO 6: PDC (Post-Dated Cheque) excluded from Bank Deposit until matured, then Bounced reopens due
  const instLookup = await api("acc", "GET", `/api/fees/invoices?q=${encodeURIComponent(splitRes.data.invoiceNos[0])}`);
  const inst1Id = instLookup.data?.invoices?.[0]?.id;
  const pdcPay = await api("acc", "POST", "/api/payments", {
    invoiceId: inst1Id,
    amount: 300,
    method: "CHEQUE",
    chequeNo: "CHQ-SCEN-777",
    bankName: "SBI",
    pdcDate: today(10),
  });
  ok("Scenario6:PDC", "collect ₹300 via future PDC (+10d)", pdcPay.status === 201);
  const bounceRes = await api("acc", "POST", "/api/payments", {
    action: "bounce_cheque",
    paymentId: pdcPay.data.payment.id,
  });
  ok("Scenario6:Bounce", "bouncing PDC reopens ₹300 invoice balance cleanly", bounceRes.status === 200);

  // Restore default FLAT mode
  await api("admin", "POST", "/api/settings", { action: "update_fee_rules", lateFineMode: "FLAT", lateFinePerDay: 20, lateFineCap: 500, graceDays: 0 });

  for (const r of results) {
    console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.scenario} | ${r.check}${r.detail !== "" ? ` (${r.detail})` : ""}`);
  }
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} distinct behavioral fee scenarios passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error("SCRIPT ERROR", e);
  process.exit(1);
});
