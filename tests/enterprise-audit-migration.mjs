// Verification suite for Zero-Integration Enterprise Fees, Comprehensive Audit Diffs & Paper Migration OCR
const base = new URL(process.env.BASE || "http://127.0.0.1:3999");
if (base.hostname === "localhost") base.hostname = "127.0.0.1";
const B = base.origin;
const jars = {};
const results = [];
const r2 = (n) => Math.round(n * 100) / 100;
const today = (days = 0) => new Date(Date.now() + 5.5 * 3600e3 + days * 864e5).toISOString().slice(0, 10);

function ok(area, name, cond, detail = "") {
  results.push({ area, name, pass: !!cond, detail });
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
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

const login = (who, email, password = "password123") =>
  api(who, "POST", "/api/auth/login", { email, password });

async function main() {
  for (const [who, email] of [
    ["admin", "admin@school.edu.in"],
    ["acc", "accountant@school.edu.in"],
    ["principal", "principal@school.edu.in"],
    ["teacher", "teacher@school.edu.in"],
  ]) {
    const r = await login(who, email);
    ok("Auth", `login ${who}`, r.status === 200, r.status);
  }

  // Pick 2 students from Class I
  const stRes = await api("admin", "GET", "/api/students?page=1&pageSize=10");
  const stRows = stRes.data?.students || [];
  const s1 = stRows[0];
  const s2 = stRows[1];
  ok("Setup", "found 2 active test students", Boolean(s1 && s2), `${s1?.admissionNo}, ${s2?.admissionNo}`);

  // 1. Caution Deposit Liability Ledger
  const cdCollect = await api("acc", "POST", "/api/fees/enterprise", {
    action: "collect_caution_deposit",
    studentId: s1.id,
    amount: 2500,
    method: "CASH",
    notes: "Lab & Admission Caution Test",
  });
  ok("Caution", "collect refundable caution deposit", cdCollect.status === 201 && cdCollect.data?.deposit?.receiptNo?.startsWith("CD-"), cdCollect.data?.deposit?.receiptNo);

  const cdPrincipalBlocked = await api("principal", "POST", "/api/fees/enterprise", {
    action: "collect_caution_deposit",
    studentId: s1.id,
    amount: 1000,
  });
  ok("Caution", "principal blocked from caution deposit API", cdPrincipalBlocked.status === 403, cdPrincipalBlocked.status);

  // Create a ₹600 due invoice on s1, then settle caution deposit with ₹600 deduction applied to dues + ₹1900 refund
  const invForCaution = await api("acc", "POST", "/api/fees", {
    action: "create_invoice",
    studentId: s1.id,
    title: "Test Caution Settle Invoice",
    category: "OTHER",
    amount: 600,
    dueDate: today(5),
    allowDuplicate: true,
    items: [{ head: "Lab Breakage Test", category: "LAB", amount: 600 }],
  });
  ok("Caution", "raise ₹600 invoice for caution adjustment", invForCaution.status === 201);

  const cdSettle = await api("acc", "POST", "/api/fees/enterprise", {
    action: "settle_caution_deposit",
    depositId: cdCollect.data.deposit.id,
    mode: "PARTIAL_REFUND",
    deductionAmount: 600,
    deductionReason: "Settled pending fee dues",
    refundMethod: "BANK_TRANSFER",
    refundRef: "NEFT-CD-TEST-01",
    applyDeductionToDues: true,
  });
  ok(
    "Caution",
    "partial refund settles ₹600 dues and refunds ₹1900",
    cdSettle.status === 200 && cdSettle.data?.deposit?.refundAmount === 1900 && cdSettle.data?.adjustedAgainstInvoices === 600,
    JSON.stringify(cdSettle.data?.deposit?.status)
  );

  const cdSettleTwice = await api("acc", "POST", "/api/fees/enterprise", {
    action: "settle_caution_deposit",
    depositId: cdCollect.data.deposit.id,
    mode: "REFUND",
  });
  ok("Caution", "double settlement blocked", cdSettleTwice.status === 400);

  // 2. Store Catalog (Uniform / Books) + Stock Decrement + GST + Oversell Block
  const addSku = await api("admin", "POST", "/api/fees/enterprise", {
    action: "add_catalog_item",
    sku: `TST-UNI-${Date.now().toString().slice(-4)}`,
    name: "Winter Blazer Set",
    category: "UNIFORM",
    unitPrice: 1000,
    gstRate: 5,
    stockQty: 3,
  });
  ok("Store", "add taxable uniform item (5% GST, stock 3)", addSku.status === 201);
  const itemId = addSku.data.item.id;

  const oversell = await api("acc", "POST", "/api/fees/enterprise", {
    action: "sell_catalog_items",
    studentId: s1.id,
    items: [{ catalogItemId: itemId, qty: 4 }],
    collectNow: true,
    method: "CASH",
  });
  ok("Store", "overselling beyond stock (4 > 3) rejected cleanly", oversell.status === 409, oversell.data?.error);

  const storeSale = await api("acc", "POST", "/api/fees/enterprise", {
    action: "sell_catalog_items",
    studentId: s1.id,
    items: [{ catalogItemId: itemId, qty: 2 }],
    collectNow: true,
    method: "CASH",
  });
  ok(
    "Store",
    "sell 2 blazers = ₹2000 + 5% GST ₹100 = ₹2100 PAID immediately",
    storeSale.status === 201 && storeSale.data?.invoice?.amount === 2100 && storeSale.data?.invoice?.status === "PAID",
    `amt=${storeSale.data?.invoice?.amount}`
  );

  // 3. Family / Multi-Sibling Group & Consolidated Checkout + Post-Dated Cheque (PDC) Guard
  const famLink = await api("acc", "POST", "/api/fees/enterprise", {
    action: "link_family_group",
    studentIds: [s1.id, s2.id],
    familyGroupId: `FAM-TEST-${Date.now().toString().slice(-3)}`,
  });
  ok("Family", "link 2 siblings into household group", famLink.status === 200 && famLink.data?.count === 2);

  const invS1 = await api("acc", "POST", "/api/fees", {
    action: "create_invoice",
    studentId: s1.id,
    title: "Sibling 1 Term Test",
    category: "TUITION",
    amount: 400,
    dueDate: today(10),
    allowDuplicate: true,
    items: [{ head: "Term Test", category: "TUITION", amount: 400 }],
  });
  const invS2 = await api("acc", "POST", "/api/fees", {
    action: "create_invoice",
    studentId: s2.id,
    title: "Sibling 2 Term Test",
    category: "TUITION",
    amount: 500,
    dueDate: today(10),
    allowDuplicate: true,
    items: [{ head: "Term Test", category: "TUITION", amount: 500 }],
  });
  ok("Family", "raise invoices on both siblings", invS1.status === 201 && invS2.status === 201);

  const counterCheck = await api("acc", "GET", `/api/fees/counter?studentId=${s1.id}`);
  ok(
    "Family",
    "counter automatically surfaces linked sibling dues",
    counterCheck.status === 200 && (counterCheck.data?.siblings || []).some((sb) => sb.id === s2.id)
  );

  // Collect via Family Consolidated Checkout using a Future PDC cheque (pdcDate = today + 15 days)
  const pdcFuture = today(15);
  const famPay = await api("acc", "POST", "/api/payments", {
    action: "collect_family",
    studentId: s1.id,
    invoiceIds: [invS1.data.invoice.id, invS2.data.invoice.id],
    amount: 900,
    method: "CHEQUE",
    chequeNo: "CHQ-PDC-99881",
    bankName: "SBI Mandu",
    pdcDate: pdcFuture,
    reference: `FAMCHQ${Date.now().toString().slice(-5)}`,
  });
  ok(
    "Family & PDC",
    "consolidated ₹900 family PDC creates shared familyBatchNo across both siblings",
    famPay.status === 201 &&
      Boolean(famPay.data?.familyBatchNo) &&
      famPay.data?.createdPayments?.length === 2,
    famPay.data?.familyBatchNo
  );

  // Confirm PDC appears in Enterprise PDC Queue marked isMatured: false
  const entAfterPdc = await api("acc", "GET", "/api/fees/enterprise");
  const pdcRow = (entAfterPdc.data?.pdcQueue || []).find((p) => p.chequeNo === "CHQ-PDC-99881");
  ok("Family & PDC", "future PDC appears in maturity queue as NOT matured", Boolean(pdcRow) && pdcRow.isMatured === false);

  // 4. Financial Statements: Trial Balance, Income & Expenditure, Balance Sheet & GST Summary
  const stmts = entAfterPdc.data?.statements;
  const drTotal = r2((stmts?.trialBalance || []).reduce((s, r) => s + r.debit, 0));
  const crTotal = r2((stmts?.trialBalance || []).reduce((s, r) => s + r.credit, 0));
  ok("Financials", "Trial Balance Debits equal Credits exactly", Math.abs(drTotal - crTotal) < 0.02, `Dr=${drTotal} Cr=${crTotal}`);
  const gst5 = (stmts?.gstSummary || []).find((g) => g.rate === 5);
  ok("Financials", "GST 5% slab captures store blazer tax", Boolean(gst5) && gst5.gstAmount >= 100, JSON.stringify(gst5));

  // 5. Tiered / Slab-Based Late Fines + Student-Type Fee Templates
  const slabUpdate = await api("admin", "POST", "/api/settings", {
    action: "update_fee_rules",
    lateFineMode: "SLAB",
    lateFineSlabsJson: JSON.stringify([
      { fromDay: 1, toDay: 15, type: "FIXED", amount: 75 },
      { fromDay: 16, toDay: 365, type: "FIXED", amount: 250 },
    ]),
    lateFinePerDay: 20,
    lateFineCap: 500,
    graceDays: 0,
  });
  ok("Slabs", "Admin enables SLAB late fine rules", slabUpdate.status === 200);

  const overdueInv = await api("acc", "POST", "/api/fees", {
    action: "create_invoice",
    studentId: s1.id,
    title: "Overdue Slab Verification Invoice",
    category: "TUITION",
    amount: 1000,
    dueDate: today(-5),
    allowDuplicate: true,
    items: [{ head: "Slab Fine Test", category: "TUITION", amount: 1000 }],
  });
  const runFines = await api("acc", "POST", "/api/fees", { action: "auto_apply_late_fines" });
  const fetchedOverdue = await api("acc", "GET", `/api/fees/invoices?q=${encodeURIComponent(overdueInv.data.invoice.invoiceNo)}`);
  const updatedInv = (fetchedOverdue.data?.invoices || []).find((i) => i.id === overdueInv.data.invoice.id);
  ok("Slabs", "5-day overdue invoice gets ₹75 fixed slab fine", runFines.status === 200 && updatedInv?.lateFine === 75, `fine=${updatedInv?.lateFine}`);

  const tmplRes = await api("admin", "POST", "/api/fees", {
    action: "create_structure",
    title: "Staff Ward Concession Tuition",
    gradeLevel: "All",
    category: "TUITION",
    amount: 500,
    frequency: "MONTHLY",
    applicableTo: "STAFF_WARD",
    gstRate: 0,
  });
  ok("Templates", "create STAFF_WARD fee structure template", tmplRes.status === 201 && tmplRes.data?.feeStructure?.applicableTo === "STAFF_WARD");

  // 6. Paper Register & Book Migration OCR Workflow
  const migPrincipalMoneyBlock = await api("principal", "POST", "/api/migration", {
    registerType: "FEE_MEMOS",
    title: "Unauthorized fee migration test",
    rows: [{ admissionNo: s1.admissionNo, memoNo: "M-1", amount: 500, paidAmount: 500 }],
  });
  ok("Migration", "principal blocked from FEE_MEMOS migration", migPrincipalMoneyBlock.status === 403);

  const migMemo = await api("acc", "POST", "/api/migration", {
    registerType: "FEE_MEMOS",
    title: "Carbon Cash Memo Book #12",
    notes: "Scanned Page 14",
    extractedText: `${s1.admissionNo} | MEMO-9901 | Tuition | 1200 | 1200 | CASH`,
    rows: [
      {
        admissionNo: s1.admissionNo,
        memoNo: "MEMO-9901",
        title: "Dec Fee Cash Memo",
        billingMonth: "2026-12",
        amount: 1200,
        paidAmount: 1200,
        method: "CASH",
        date: today(),
      },
    ],
  });
  ok("Migration", "import historical cash fee memo batch MIG-*", migMemo.status === 201 && migMemo.data?.importedCount === 1);

  const migMemoDup = await api("acc", "POST", "/api/migration", {
    registerType: "FEE_MEMOS",
    title: "Duplicate Memo Guard Test",
    rows: [{ admissionNo: s1.admissionNo, memoNo: "MEMO-9901", title: "Dup", amount: 1200, paidAmount: 1200, method: "CASH", date: today() }],
  });
  ok("Migration", "duplicate Paper Memo # skipped cleanly", migMemoDup.status === 201 && migMemoDup.data?.skippedCount === 1);

  const migBooks = await api("principal", "POST", "/api/migration", {
    registerType: "LIBRARY_BOOKS",
    title: "Library Accession Ledger Pg 2",
    rows: [{ accessionNo: `LIB-MIG-${Date.now().toString().slice(-4)}`, title: "Jharkhand General Knowledge", author: "Prabhat", category: "Reference", shelf: "R-4", totalCopies: 3 }],
  });
  ok("Migration", "principal can migrate library accession books", migBooks.status === 201 && migBooks.data?.importedCount === 1);

  // 7. System-Wide Activity & Audit Diff Trail Verification
  const stuEdit = await api("admin", "PATCH", `/api/students/${s1.id}`, {
    studentType: "STAFF_WARD",
  });
  ok("Audit", "update studentType to STAFF_WARD", stuEdit.status === 200);

  const adminAudit = await api("admin", "GET", "/api/audit?operation=UPDATE&search=STAFF_WARD");
  const diffLog = (adminAudit.data?.logs || []).find((l) => l.action === "STUDENT_UPDATED" && (l.changesSummary || "").includes("STAFF_WARD"));
  ok("Audit", "UPDATE log captures exact field before->after diff", Boolean(diffLog), diffLog?.changesSummary);

  const principalAuditMoney = await api("principal", "GET", "/api/audit?search=CAUTION_DEPOSIT");
  ok(
    "Audit",
    "Principal Audit scope strictly excludes CautionDeposit & RegisterScanBatch money logs",
    principalAuditMoney.status === 200 && (principalAuditMoney.data?.logs || []).length === 0
  );

  // Reset lateFineMode back to FLAT cleanly so defaults stay crisp
  await api("admin", "POST", "/api/settings", { action: "update_fee_rules", lateFineMode: "FLAT", lateFinePerDay: 20, lateFineCap: 500, graceDays: 0 });

  for (const r of results) {
    console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.area} | ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
  }
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error("SCRIPT ERROR", e);
  process.exit(1);
});
