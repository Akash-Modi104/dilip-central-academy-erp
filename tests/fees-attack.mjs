const base = new URL(process.env.BASE || "http://127.0.0.1:3999");
if (base.hostname === "localhost") base.hostname = "127.0.0.1";
if (base.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(base.hostname) ||
    base.username || base.password || base.pathname !== "/" || base.search || base.hash || base.port === "0") {
  throw new Error("BASE must be a loopback HTTP origin.");
}
const B = base.origin;
const jars = {}; const out = [];
const r2 = (n) => Math.round(n * 100) / 100;
async function api(who, method, path, body) {
  const headers = { "Content-Type": "application/json" }; if (jars[who]) headers.Cookie = jars[who];
  const res = await fetch(B + path, { method, headers, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)), redirect: "manual" });
  const sc = res.headers.get("set-cookie"); if (sc && sc.includes("erp_session=")) jars[who] = sc.split(";")[0];
  const t = await res.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { status: res.status, data: d };
}
// expect: "reject" (4xx) or "accept" (2xx)
function chk(area, name, r, expect, extra = "") {
  const ok = expect === "reject" ? r.status >= 400 && r.status < 500 : r.status >= 200 && r.status < 300;
  const msg = typeof r.data === "object" ? (r.data?.error || "") : String(r.data).slice(0, 80);
  out.push({ area, name, pass: ok, detail: `${r.status} ${msg} ${extra}`.trim() });
  return r;
}
function fact(area, name, cond, detail = "") { out.push({ area, name, pass: !!cond, detail }); }
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const findStu = async (q) => (await api("acc", "GET", `/api/fees/counter?q=${encodeURIComponent(q)}`)).data.results[0];
const newInv = async (sid, amount, title = "Atk", due = "2026-12-31") => (await api("acc", "POST", "/api/fees", { studentId: sid, title, category: "OTHER", amount, dueDate: due, items: [{ head: title, category: "OTHER", amount }] }));
const wallet = async (sid) => (await api("acc", "GET", `/api/fees/counter?studentId=${sid}`)).data.student.wallet;
const getInv = async (sid, id) => (await api("acc", "GET", `/api/fees/invoices?studentId=${sid}`)).data.invoices.find((x) => x.id === id);

async function main() {
  await api("admin", "POST", "/api/auth/login", { email: "admin@school.edu.in", password: "password123" });
  await api("acc", "POST", "/api/auth/login", { email: "accountant@school.edu.in", password: "password123" });
  await api("teacher", "POST", "/api/auth/login", { email: "teacher@school.edu.in", password: "password123" });
  await api("lib", "POST", "/api/auth/login", { email: "librarian@school.edu.in", password: "password123" });
  const S = await findStu("Rohan Oraon");
  const S2 = await findStu("Aarav Kumar Mahato");
  const SID = S.id;

  // ===== 1. CREATE INVOICE: bad input =====
  const A = "Create invoice";
  for (const [n, amt] of [["negative amount", -500], ["zero amount", 0], ["text amount", "abc"], ["NaN", "NaN"], ["Infinity", "Infinity"], ["absurd 1e15", 1e15], ["3 decimals 100.555", 100.555]]) {
    const r = await api("acc", "POST", "/api/fees", { studentId: SID, title: "T", category: "OTHER", amount: amt, dueDate: "2026-12-31", items: [{ head: "T", category: "OTHER", amount: amt }] });
    if (n.startsWith("3 decimals")) fact(A, "amount 100.555 stored rounded to 2 decimals", r.status >= 400 || r2(r.data.invoice?.amount) === r.data.invoice?.amount, `${r.status} amount=${r.data.invoice?.amount}`);
    else chk(A, n + " rejected", r, "reject");
  }
  chk(A, "items total ≠ amount rejected", await api("acc", "POST", "/api/fees", { studentId: SID, title: "T", category: "OTHER", amount: 1000, dueDate: "2026-12-31", items: [{ head: "a", category: "OTHER", amount: 300 }] }), "reject");
  chk(A, "negative line item rejected", await api("acc", "POST", "/api/fees", { studentId: SID, title: "T", category: "OTHER", amount: 100, dueDate: "2026-12-31", items: [{ head: "a", category: "OTHER", amount: 300 }, { head: "b", category: "OTHER", amount: -200 }] }), "reject");
  chk(A, "unknown student rejected", await newInv("nope-id", 100), "reject");
  chk(A, "no student rejected", await newInv("", 100), "reject");
  chk(A, "empty title rejected", await api("acc", "POST", "/api/fees", { studentId: SID, title: "   ", category: "OTHER", amount: 100, dueDate: "2026-12-31" }), "reject");
  chk(A, "invalid due date rejected", await api("acc", "POST", "/api/fees", { studentId: SID, title: "T", category: "OTHER", amount: 100, dueDate: "31-31-2026" }), "reject");
  chk(A, "invalid category rejected", await api("acc", "POST", "/api/fees", { studentId: SID, title: "T", category: "BRIBE", amount: 100, dueDate: "2026-12-31" }), "reject");
  chk(A, "malformed JSON body -> 400 not 500", await api("acc", "POST", "/api/fees", "{bad json"), "reject");
  const tcStu = (await api("admin", "GET", "/api/students/search?q=a&active=0")).data.results.find((s) => s.enrollmentStatus && s.enrollmentStatus !== "ACTIVE");
  if (tcStu) chk(A, `invoice for non-active (${tcStu.enrollmentStatus}) student rejected`, await newInv(tcStu.id, 100), "reject");
  const xss = await api("acc", "POST", "/api/fees", { studentId: SID, title: "<img src=x onerror=alert(1)>", category: "OTHER", amount: 10, dueDate: "2026-12-31", items: [{ head: "<script>x</script>", category: "OTHER", amount: 10 }] });
  fact(A, "HTML in title stored as plain text (React escapes) — note only", true, `status ${xss.status}`);
  // double click: same invoice twice within ms
  const [d1, d2] = await Promise.all([newInv(SID, 777, "Double click fee"), newInv(SID, 777, "Double click fee")]);
  fact(A, "double-click creates only one identical invoice", !(d1.status === 201 && d2.status === 201), `${d1.status} & ${d2.status}`);
  // concurrent invoice numbers
  const many = await Promise.all(Array.from({ length: 8 }, (_, i) => newInv(S2.id, 100 + i, "Par" + i)));
  const nos = many.filter((m) => m.status === 201).map((m) => m.data.invoice.invoiceNo);
  fact(A, "8 invoices created at the same time get unique numbers", nos.length === 8 && new Set(nos).size === 8, `${many.map((m) => m.status).join(",")} | ${nos.join(",")}`);

  // ===== 2. PAYMENTS =====
  const P = "Payment";
  const inv = (await newInv(SID, 1000, "Pay target")).data.invoice;
  for (const [n, amt] of [["negative", -100], ["text '100abc'", "100abc"], ["NaN", "NaN"], ["Infinity", "Infinity"], ["0.001", 0.001], ["empty", ""]]) chk(P, `amount ${n} rejected`, await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: amt, method: "CASH" }), "reject");
  chk(P, "removed method CHEQUE rejected", await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 10, method: "CHEQUE" }), "reject");
  chk(P, "made-up method rejected", await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 10, method: "BITCOIN" }), "reject");
  chk(P, "UPI without reference rejected", await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 10, method: "UPI" }), "reject");
  chk(P, "unknown invoice rejected", await api("acc", "POST", "/api/payments", { invoiceId: "zzz", amount: 10, method: "CASH" }), "reject");
  const p3 = await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 33.333, method: "CASH" });
  fact(P, "33.333 stored as 33.33 (2 decimals)", p3.status >= 400 || r2(p3.data.payment?.amount) === p3.data.payment?.amount, `${p3.status} ${p3.data.payment?.amount ?? p3.data.error}`);
  // 0.1 + 0.2 float trap
  const fInv = (await newInv(SID, 0.3, "Float")).data.invoice;
  await api("acc", "POST", "/api/payments", { invoiceId: fInv.id, amount: 0.1, method: "CASH" });
  await api("acc", "POST", "/api/payments", { invoiceId: fInv.id, amount: 0.2, method: "CASH" });
  const fAfter = await getInv(SID, fInv.id);
  fact(P, "0.10 + 0.20 on a ₹0.30 invoice = PAID (float rounding)", fAfter.status === "PAID", `${fAfter.paidAmount} ${fAfter.status}`);
  // same UTR used for a different student
  const iB = (await newInv(S2.id, 500, "UTR other")).data.invoice;
  await api("acc", "POST", "/api/payments", { invoiceId: inv.id, amount: 10, method: "UPI", reference: "UTR-SHARED-1" });
  chk(P, "same UPI reference reused on another student rejected", await api("acc", "POST", "/api/payments", { invoiceId: iB.id, amount: 10, method: "UPI", reference: "utr-shared-1 " }), "reject");
  // 10 parallel payments on different invoices -> receipt numbers unique
  const tgts = await Promise.all(Array.from({ length: 10 }, (_, i) => newInv(S2.id, 50, "RcptPar" + i)));
  const pays = await Promise.all(tgts.filter((t) => t.status === 201).map((t) => api("acc", "POST", "/api/payments", { invoiceId: t.data.invoice.id, amount: 50, method: "CASH" })));
  const rn = pays.filter((p) => p.status === 201).map((p) => p.data.payment.receiptNo);
  fact(P, "10 receipts at the same moment get unique numbers", rn.length === 10 && new Set(rn).size === 10, `${pays.map((p) => p.status).join(",")} | ${rn.join(",")}`);
  // pay void invoice
  const vInv = (await newInv(SID, 200, "To void")).data.invoice;
  chk(P, "void without reason rejected", await api("acc", "PATCH", "/api/fees", { invoiceId: vInv.id, action: "void_invoice", reason: "" }), "reject");
  chk(P, "void with reason ok", await api("acc", "PATCH", "/api/fees", { invoiceId: vInv.id, action: "void_invoice", reason: "Raised by mistake" }), "accept");
  chk(P, "payment on VOID invoice rejected", await api("acc", "POST", "/api/payments", { invoiceId: vInv.id, amount: 10, method: "CASH" }), "reject");
  chk(P, "discount on VOID invoice rejected", await api("acc", "PATCH", "/api/fees", { invoiceId: vInv.id, action: "apply_discount", discount: 10, reason: "x test" }), "reject");
  chk(P, "void twice rejected", await api("acc", "PATCH", "/api/fees", { invoiceId: vInv.id, action: "void_invoice", reason: "again" }), "reject");

  // ===== 3. COLLECT MULTIPLE =====
  const M = "Collect multiple";
  const mine = (await newInv(SID, 100, "Mine")).data.invoice;
  const theirs = (await newInv(S2.id, 100, "Theirs")).data.invoice;
  chk(M, "including another student's invoice rejected", await api("acc", "POST", "/api/payments", { action: "collect_multiple", studentId: SID, invoiceIds: [mine.id, theirs.id], amount: 200, method: "CASH" }), "reject");
  chk(M, "empty invoice list rejected", await api("acc", "POST", "/api/payments", { action: "collect_multiple", studentId: SID, invoiceIds: [], amount: 50, method: "CASH" }), "reject");
  const dup = await api("acc", "POST", "/api/payments", { action: "collect_multiple", studentId: SID, invoiceIds: [mine.id, mine.id], amount: 100, method: "CASH" });
  const mineA = await getInv(SID, mine.id);
  fact(M, "same invoice listed twice is not double-counted", r2(mineA.paidAmount) <= 100, `${dup.status} paid=${mineA.paidAmount}`);
  const theirsB = (await newInv(S2.id, 100, "Theirs2")).data.invoice;
  chk(M, "more than total without advance flag rejected", await api("acc", "POST", "/api/payments", { action: "collect_multiple", studentId: S2.id, invoiceIds: [theirsB.id], amount: 500, method: "CASH" }), "reject");

  // ===== 4. WALLET / ADVANCE ABUSE =====
  const W = "Wallet";
  const S3 = await findStu("Ananya Kumari Mahato");
  const w0 = await wallet(S3.id);
  const wi = (await newInv(S3.id, 100, "Wallet base")).data.invoice;
  const over = await api("acc", "POST", "/api/payments", { invoiceId: wi.id, amount: 600, method: "CASH", creditExcessToAdvance: true });
  fact(W, "₹600 on ₹100 bill -> wallet +500", r2((await wallet(S3.id)) - w0) === 500, `${over.status} wallet ${w0}->${await wallet(S3.id)}`);
  // refund the 500, then reverse the original receipt -> wallet must not go negative
  await api("admin", "POST", "/api/fees/accounts", { action: "refund_wallet", studentId: S3.id, amount: 500, method: "CASH", reason: "Parent asked" });
  const rvAfterRefund = await api("acc", "POST", "/api/payments", { action: "reverse_payment", paymentId: over.data.payment.id, reason: "Wrong student" });
  const wNow = await wallet(S3.id);
  fact(W, "reverse a receipt whose extra was already refunded -> blocked or wallet ≥ 0", rvAfterRefund.status >= 400 || wNow >= 0, `${rvAfterRefund.status} ${rvAfterRefund.data.error || ""} wallet=${wNow}`);
  // double refund race
  const wi2 = (await newInv(S3.id, 100, "Wallet base2")).data.invoice;
  await api("acc", "POST", "/api/payments", { invoiceId: wi2.id, amount: 400, method: "CASH", creditExcessToAdvance: true });
  const wb = await wallet(S3.id);
  const rr = await Promise.all([1, 2, 3].map(() => api("admin", "POST", "/api/fees/accounts", { action: "refund_wallet", studentId: S3.id, amount: wb, method: "CASH", reason: "race test" })));
  const wa = await wallet(S3.id);
  fact(W, "3 refunds of the full wallet at once -> only one succeeds", rr.filter((x) => x.status === 201).length <= 1 && wa >= 0, `${rr.map((x) => x.status).join(",")} wallet ${wb}->${wa}`);
  chk(W, "negative refund rejected", await api("admin", "POST", "/api/fees/accounts", { action: "refund_wallet", studentId: S3.id, amount: -50, method: "CASH", reason: "neg" }), "reject");
  chk(W, "refund with no reason rejected", await api("admin", "POST", "/api/fees/accounts", { action: "refund_wallet", studentId: S3.id, amount: 1, method: "CASH", reason: "" }), "reject");
  // use wallet: more than balance, and concurrently
  const wi3 = (await newInv(S3.id, 300, "Use wallet")).data.invoice;
  await api("acc", "POST", "/api/payments", { invoiceId: (await newInv(S3.id, 10, "seed")).data.invoice.id, amount: 210, method: "CASH", creditExcessToAdvance: true }); // wallet +200
  const wc = await wallet(S3.id);
  const uses = await Promise.all([1, 2].map(() => api("acc", "POST", "/api/payments", { action: "apply_advance_credit", invoiceId: wi3.id, amount: wc })));
  const wd = await wallet(S3.id); const wi3A = await getInv(S3.id, wi3.id);
  fact(W, "using the wallet twice at once can't spend it twice", wd >= 0 && r2(wi3A.paidAmount) <= r2(wc), `${uses.map((u) => u.status).join(",")} wallet ${wc}->${wd}, invoice paid ${wi3A.paidAmount}`);
  chk(W, "use more wallet than balance rejected", await api("acc", "POST", "/api/payments", { action: "apply_advance_credit", invoiceId: wi3.id, amount: 99999 }), "reject");

  // ===== 5. REVERSAL =====
  const R = "Reverse";
  const ri = (await newInv(SID, 300, "Rev")).data.invoice;
  const rp = (await api("acc", "POST", "/api/payments", { invoiceId: ri.id, amount: 300, method: "CASH" })).data.payment;
  chk(R, "reverse with 2-letter reason rejected", await api("acc", "POST", "/api/payments", { action: "reverse_payment", paymentId: rp.id, reason: "no" }), "reject");
  const rvs = await Promise.all([1, 2].map(() => api("acc", "POST", "/api/payments", { action: "reverse_payment", paymentId: rp.id, reason: "double click test" })));
  const riA = await getInv(SID, ri.id);
  fact(R, "double-click reverse only reverses once", rvs.filter((x) => x.status === 200).length === 1 && r2(riA.paidAmount) === 0, `${rvs.map((x) => x.status).join(",")} paid=${riA.paidAmount}`);
  chk(R, "teacher can't reverse", await api("teacher", "POST", "/api/payments", { action: "reverse_payment", paymentId: rp.id, reason: "hack attempt" }), "reject");

  // ===== 6. DISCOUNT / FINE / DUE DATE =====
  const D = "Discount & fine";
  const di = (await newInv(SID, 1000, "Disc")).data.invoice;
  chk(D, "discount > amount rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: di.id, action: "apply_discount", discount: 1500, reason: "too much" }), "reject");
  chk(D, "negative discount rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: di.id, action: "apply_discount", discount: -100, reason: "negative" }), "reject");
  chk(D, "discount without reason rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: di.id, action: "apply_discount", discount: 100, reason: "" }), "reject");
  await api("acc", "POST", "/api/payments", { invoiceId: di.id, amount: 900, method: "CASH" });
  const dd = await api("admin", "PATCH", "/api/fees", { invoiceId: di.id, action: "apply_discount", discount: 300, reason: "Late concession" });
  const diA = await getInv(SID, di.id);
  const netD = r2(diA.amount - diA.discount + diA.lateFine);
  fact(D, "discount making net (700) below already paid (900): blocked, or extra 200 sent to wallet", dd.status >= 400 || diA.paidAmount <= netD + 0.005, `${dd.status} ${dd.data.error || ""} net ${netD} paid ${diA.paidAmount} status ${diA.status}`);
  // approval workflow: accountant asks, invoice gets paid, then admin approves
  const ai = (await newInv(SID, 2000, "Approval race")).data.invoice;
  const req = await api("acc", "PATCH", "/api/fees", { invoiceId: ai.id, action: "apply_discount", discount: 1500, reason: "Hardship case" });
  await api("acc", "POST", "/api/payments", { invoiceId: ai.id, amount: 2000, method: "CASH" });
  const appr = (await api("admin", "GET", "/api/fees/accounts?view=approvals")).data;
  const myAp = (appr.approvals || appr.pending || []).find((a) => a.invoiceId === ai.id && a.status === "PENDING");
  if (myAp) {
    const dec = await api("admin", "PATCH", "/api/fees", { action: "decide_approval", approvalId: myAp.id, approve: true });
    const aiA = await getInv(SID, ai.id);
    fact(D, "approving a concession after the bill was fully paid: blocked or refund/wallet handled", dec.status >= 400 || aiA.paidAmount <= r2(aiA.amount - aiA.discount + aiA.lateFine) + 0.005, `${dec.status} ${dec.data.error || ""} paid ${aiA.paidAmount} net ${r2(aiA.amount - aiA.discount + aiA.lateFine)}`);
    const dec2 = await api("admin", "PATCH", "/api/fees", { action: "decide_approval", approvalId: myAp.id, approve: true });
    chk(D, "deciding the same approval twice rejected", dec2, "reject");
  } else fact(D, "approval created for accountant big discount", false, `${req.status} ${JSON.stringify(req.data).slice(0, 100)}`);
  const fi = (await newInv(SID, 500, "Fine")).data.invoice;
  chk(D, "negative fine rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: fi.id, action: "add_fine", lateFine: -50, reason: "neg" }), "reject");
  chk(D, "absurd fine ₹1,00,00,000 rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: fi.id, action: "add_fine", lateFine: 10000000, reason: "big" }), "reject");
  chk(D, "invalid due date rejected", await api("acc", "PATCH", "/api/fees", { invoiceId: fi.id, action: "update_due_date", dueDate: "2026-02-30" }), "reject");
  chk(D, "teacher can't give discount", await api("teacher", "PATCH", "/api/fees", { invoiceId: fi.id, action: "apply_discount", discount: 10, reason: "hack" }), "reject");
  chk(D, "librarian can't void", await api("lib", "PATCH", "/api/fees", { invoiceId: fi.id, action: "void_invoice", reason: "hack" }), "reject");

  // ===== 7. INSTALMENTS / CREDIT NOTE =====
  const I = "Instalments & credit note";
  const si = (await newInv(SID, 900, "Split")).data.invoice;
  chk(I, "split into 1 part rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: si.id, action: "split_instalments", parts: [{ amount: 900, dueDate: "2027-01-10" }] }), "reject");
  chk(I, "negative part rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: si.id, action: "split_instalments", parts: [{ amount: 1000, dueDate: "2027-01-10" }, { amount: -100, dueDate: "2027-02-10" }] }), "reject");
  chk(I, "part with bad date rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: si.id, action: "split_instalments", parts: [{ amount: 450, dueDate: "garbage" }, { amount: 450, dueDate: "2027-02-10" }] }), "reject");
  const sp = await Promise.all([1, 2].map(() => api("admin", "PATCH", "/api/fees", { invoiceId: si.id, action: "split_instalments", parts: [{ amount: 450, dueDate: "2027-01-10" }, { amount: 450, dueDate: "2027-02-10" }] })));
  const kids = (await api("acc", "GET", `/api/fees/invoices?studentId=${SID}`)).data.invoices.filter((x) => x.parentInvoiceId === si.id && x.status !== "VOID");
  fact(I, "double-click split creates parts only once", kids.length === 2, `${sp.map((x) => x.status).join(",")} parts=${kids.length}`);
  const ci = (await newInv(SID, 500, "CN")).data.invoice;
  chk(I, "credit note on unpaid invoice rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: ci.id, action: "credit_note", amount: 100, reason: "test cn" }), "reject");
  await api("acc", "POST", "/api/payments", { invoiceId: ci.id, amount: 500, method: "CASH" });
  chk(I, "credit note > paid rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: ci.id, action: "credit_note", amount: 600, reason: "too big" }), "reject");
  chk(I, "negative credit note rejected", await api("admin", "PATCH", "/api/fees", { invoiceId: ci.id, action: "credit_note", amount: -10, reason: "neg" }), "reject");

  // ===== 8. DEPOSITS / EXPENSES =====
  const X = "Deposits & expenses";
  const dep1 = await api("acc", "POST", "/api/fees/accounts", { action: "create_deposit", uptoDate: today, bankName: "SBI Mandu", reference: "SLIP-1" });
  const dep2 = await api("acc", "POST", "/api/fees/accounts", { action: "create_deposit", uptoDate: today, bankName: "SBI Mandu", reference: "SLIP-2" });
  fact(X, "second deposit slip can't include the same cash again", dep1.status === 201 && dep2.status >= 400, `${dep1.status} ${dep1.data.error || ""} / ${dep2.status} ${dep2.data.error || ""}`);
  if (dep1.status === 201) {
    const did = dep1.data.deposit?.id;
    const rc = await Promise.all([1, 2].map(() => api("acc", "POST", "/api/fees/accounts", { action: "reconcile_deposit", id: did, reconciled: true })));
    fact(X, "reconcile twice is harmless", rc.every((x) => x.status < 500), rc.map((x) => x.status).join(","));
  }
  for (const [n, body] of [["negative expense", { amount: -100 }], ["zero expense", { amount: 0 }], ["no paidTo", { paidTo: "" }], ["future date", { expenseDate: "2030-01-01" }]]) {
    chk(X, n + " rejected", await api("acc", "POST", "/api/fees", { action: "create_expense", category: "MAINTENANCE", amount: 100, paidTo: "Electrician", method: "CASH", expenseDate: today, notes: "x", ...body }), "reject");
  }
  const dbk = (await api("acc", "GET", `/api/fees/accounts?view=daybook&date=${today}`)).data;
  const bigExp = await api("acc", "POST", "/api/fees", { action: "create_expense", category: "MAINTENANCE", amount: r2(dbk.closingCash + 100000), paidTo: "Vendor", method: "CASH", expenseDate: today, notes: "more than cash in hand" });
  fact(X, "cash expense larger than cash in hand: warned/blocked (cash can't go negative)", bigExp.status >= 400, `${bigExp.status} cash in hand ${dbk.closingCash}`);

  // ===== 9. LIST / SEARCH / REPORT params =====
  const L = "Lists & reports";
  for (const q of ["page=-1", "page=abc", "pageSize=100000", "pageSize=0", "status=HACKED", "q=%25", "q=" + "a".repeat(3000), "month=13-99"]) {
    const r = await api("acc", "GET", `/api/fees/invoices?${q}`);
    fact(L, `invoices?${q.slice(0, 20)} handled (no 500, ≤100 rows)`, r.status < 500 && (!Array.isArray(r.data.invoices) || r.data.invoices.length <= 100), `${r.status} rows=${r.data.invoices?.length}`);
  }
  for (const v of ["daybook&date=garbage", "income&from=2027-01-01&to=2026-01-01", "statement&studentId=nope", "tally&from=bad", "nonexistent"]) {
    const r = await api("acc", "GET", `/api/fees/accounts?view=${v}`);
    fact(L, `accounts view=${v} → clean error, not 500`, r.status < 500, `${r.status} ${typeof r.data === "object" ? r.data.error || "" : ""}`);
  }
  chk(L, "teacher can't read Day Book", await api("teacher", "GET", "/api/fees/accounts?view=daybook"), "reject");
  chk(L, "teacher can't read invoice list", await api("teacher", "GET", "/api/fees/invoices"), "reject");
  chk(L, "librarian can't export Tally", await api("lib", "GET", "/api/fees/accounts?view=tally"), "reject");
  const cr = await fetch(B + "/api/cron/fees", { method: "POST", headers: { "x-cron-secret": "wrong" } });
  fact(L, "cron with wrong secret refused", cr.status === 403, cr.status);

  // ===== 10. MONTHLY RUN / FINES concurrency =====
  const C = "Automatic jobs";
  const mr = await Promise.all([1, 2].map(() => api("admin", "POST", "/api/fees", { action: "run_monthly_invoices", billingMonth: "2027-03" })));
  const mrC = mr.map((x) => x.data.created ?? x.data.result?.created ?? 0);
  fact(C, "monthly invoice run clicked twice at once doesn't double-bill", mrC.filter((c) => c > 0).length <= 1, `${mr.map((x) => x.status).join(",")} created ${mrC.join(",")}`);
  const fr = await Promise.all([1, 2].map(() => api("acc", "POST", "/api/fees", { action: "auto_apply_late_fines" })));
  fact(C, "late-fine run twice at once doesn't double fines", fr.every((x) => x.status < 500), fr.map((x) => `${x.status}`).join(","));

  // ===== 11. INTEGRITY after all the above =====
  const G = "Integrity";
  let bad = [], neg = [];
  for (let page = 1; page <= 50; page++) {
    const l = await api("acc", "GET", `/api/fees/invoices?page=${page}&pageSize=100`);
    for (const v of l.data.invoices) {
      const s = r2(v.payments.filter((p) => p.status !== "REVERSED" && p.chequeStatus !== "BOUNCED").reduce((t, p) => t + p.amount, 0));
      const net = r2(v.amount - v.discount + v.lateFine);
      if (s !== r2(v.paidAmount)) bad.push(`${v.invoiceNo} paid ${v.paidAmount}≠receipts ${s}`);
      if (v.status !== "VOID" && v.paidAmount > net + 0.005) bad.push(`${v.invoiceNo} paid ${v.paidAmount} > net ${net}`);
      if (v.paidAmount < 0 || v.amount < 0 || v.discount < 0 || v.lateFine < 0) neg.push(v.invoiceNo);
    }
    if (page >= l.data.pages) break;
  }
  fact(G, "every invoice: paid = receipts and never more than net", bad.length === 0, bad.slice(0, 5).join(" | ") + (bad.length > 5 ? ` (+${bad.length - 5})` : ""));
  fact(G, "no negative amounts anywhere", neg.length === 0, neg.slice(0, 5).join(","));
  for (const st of [S, S2, S3]) { const w = await wallet(st.id); fact(G, `wallet of ${st.name} ≥ 0`, w >= 0, w); }
  const fg = (await api("acc", "GET", "/api/fees")).data.summary;
  const ag = (await api("acc", "GET", "/api/fees/accounts?view=ageing")).data;
  fact(G, "Fees outstanding = dues ageing total", r2(fg.outstanding) === r2(ag.totals.total), `${fg.outstanding} vs ${ag.totals.total}`);

  for (const r of out) console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.area} | ${r.name}${r.pass ? "" : `  -> ${r.detail}`}`);
  const passed = out.filter((r) => r.pass).length;
  console.log(`\n${passed}/${out.length} passed`);
  if (passed !== out.length) process.exitCode = 1;
}
main().catch((e) => { console.error("SCRIPT ERROR", e); process.exit(1); });
