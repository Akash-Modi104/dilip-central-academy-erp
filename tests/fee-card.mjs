// Inspection of the live fee card + collection flow (/api/fees/counter)
const B = "http://127.0.0.1:3999";
const jars = {}; const out = [];
const r2 = (n) => Math.round(n * 100) / 100;
async function api(who, method, path, body) {
  const headers = { "Content-Type": "application/json" }; if (jars[who]) headers.Cookie = jars[who];
  const res = await fetch(B + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const sc = res.headers.get("set-cookie"); if (sc && sc.includes("erp_session=")) jars[who] = sc.split(";")[0];
  const t = await res.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { status: res.status, data: d };
}
const ok = (area, name, cond, detail = "") => out.push({ area, name, pass: !!cond, detail: typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 220) });
const card = async (id) => (await api("acc", "GET", `/api/fees/counter?studentId=${id}`)).data.card;
const post = (body, who = "acc") => api(who, "POST", "/api/fees/counter", body);
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const thisMonth = today.slice(0, 7);

async function main() {
  await api("admin", "POST", "/api/auth/login", { email: "admin@school.edu.in", password: "password123" });
  await api("acc", "POST", "/api/auth/login", { email: "accountant@school.edu.in", password: "password123" });
  await api("teacher", "POST", "/api/auth/login", { email: "teacher@school.edu.in", password: "password123" });
  const classes = (await api("admin", "GET", "/api/academics")).data.classrooms;
  const cls = classes.find((c) => c.name === "Class V - A") || classes[5];
  const mk = async (name, studentType) => {
    const r = await api("admin", "POST", "/api/students", { name, email: `${name.replace(/\W/g, "").toLowerCase()}${Date.now()}@ex.in`, guardianPhone: "9835011111", classroomId: cls.id, studentType, dateOfBirth: "2015-05-05" });
    return r.data.student?.id || r.data.id;
  };

  const sum0 = (await api("acc", "GET", "/api/fees")).data.summary;
  // ---------- 1. paper-register onboarding ----------
  const A = "Paper register";
  const pid = await mk("Paper Kid One", "EXISTING");
  let c = await card(pid);
  ok(A, "new EXISTING student without payments asks for paper register", c?.setup === "PAPER_REGISTER", c?.setup);
  ok(A, "card has 12 months Apr–Mar", c.months.length === 12 && c.months[0].ym.endsWith("-04") && c.months[11].ym.endsWith("-03"));
  ok(A, "unbilled months show the fee (not zero) before setup", c.months.filter((m) => m.state === "UPCOMING").every((m) => m.amount > 0), c.months.map((m) => `${m.label}:${m.state}:${m.amount}`).join(" "));
  ok(A, "teacher can't save", (await post({ action: "skip_setup", studentId: pid }, "teacher")).status === 403);
  const sepIdx = c.months.findIndex((m) => m.ym.endsWith("-09"));
  const paidMonths = c.months.slice(0, sepIdx + 1).map((m) => m.ym);
  ok(A, "future month can't be marked paid on paper", (await post({ action: "paper_register", studentId: pid, version: c.version, startMonth: c.months[0].ym, paidMonths: [c.months[11].ym] })).status === 400);
  const pr = await post({ action: "paper_register", studentId: pid, version: c.version, startMonth: c.months[0].ym, paidMonths, previousDues: 750, advance: 200, paperRef: "Reg 2 p 14" });
  c = pr.data.card;
  ok(A, "save Apr–Sep paid + old dues 750 + advance 200", pr.status === 201 && c.setup === "NONE", pr.data.error || "");
  ok(A, "Apr–Sep show 'paid (paper)'", c.months.slice(0, sepIdx + 1).every((m) => m.state === "PAPER"), c.months.map((m) => m.state).join(","));
  ok(A, "Oct onwards still open", c.months.slice(sepIdx + 1).every((m) => ["UPCOMING", "DUE", "OVERDUE"].includes(m.state)));
  ok(A, "old dues appear as an other fee", c.otherDues.some((d) => d.title.startsWith("Previous dues") && d.balance === 750));
  ok(A, "advance 200 in wallet", c.student.wallet === 200, c.student.wallet);
  ok(A, "paid-up-to says Sep", (c.summary.paidUpTo || "").startsWith("Sep"), c.summary.paidUpTo);
  const db = (await api("acc", "GET", `/api/fees/accounts?view=daybook&date=${today}`)).data;
  ok(A, "paper records are NOT in today's day book", !Object.keys(db.receiptsByMode || {}).includes("PAPER_RECORD"), Object.keys(db.receiptsByMode || {}));
  const dash = (await api("admin", "GET", "/api/fees")).data;
  ok(A, "paper records are NOT in today's counter total", !(dash.dailyCollection?.byMethod || {}).PAPER_RECORD, dash.dailyCollection?.byMethod);
  ok(A, "setup not asked again", (await card(pid)).setup === "NONE");
  const sum1 = (await api("acc", "GET", "/api/fees")).data.summary;
  const paperAmt = r2(c.months.slice(0, sepIdx + 1).reduce((t, m) => t + m.amount, 0));
  ok(A, `paper ₹${paperAmt} NOT added to "Collected in system"`, r2(sum1.totalCollected) === r2(sum0.totalCollected), `${sum0.totalCollected} -> ${sum1.totalCollected}`);
  ok(A, "paper amount shown separately", r2(sum1.paperRecorded - (sum0.paperRecorded || 0)) === paperAmt, `${sum0.paperRecorded} -> ${sum1.paperRecorded}`);
  ok(A, "outstanding still right: billed − collected − paper", r2(sum1.outstanding) === r2(sum1.totalBilled - sum1.totalCollected - sum1.paperRecorded), sum1);
  const dsh = (await api("admin", "GET", "/api/dashboard")).data.stats;
  ok(A, "dashboard Collected = Fees Collected (both exclude paper)", r2(dsh.totalCollected) === r2(sum1.totalCollected), `${dsh.totalCollected} vs ${sum1.totalCollected}`);

  // ---------- 2. collect: ticked months + other fee, amounts from the card ----------
  const C = "Collect";
  const open = c.months.filter((m) => m.ym > paidMonths[paidMonths.length - 1] && m.ym <= thisMonth);
  const months = open.filter((m) => m.state === "UPCOMING").map((m) => m.ym);
  const billedIds = open.filter((m) => m.invoiceId).map((m) => m.invoiceId);
  const dues = c.otherDues.map((d) => d.id);
  const expected = r2(open.reduce((t, m) => t + m.balance, 0) + c.otherDues.reduce((t, d) => t + d.balance, 0));
  ok(C, "wrong expected total refused (screen out of date)", (await post({ action: "collect", studentId: pid, version: c.version, invoiceIds: [...billedIds, ...dues], months, amount: expected, expectedTotal: expected + 1, method: "CASH" })).status === 409);
  ok(C, "extra without 'keep as advance' refused", (await post({ action: "collect", studentId: pid, version: c.version, invoiceIds: [...billedIds, ...dues], months, amount: expected + 100, expectedTotal: expected, method: "CASH" })).status === 400);
  ok(C, "UPI without reference refused", (await post({ action: "collect", studentId: pid, version: c.version, invoiceIds: dues, months: [], amount: 750, expectedTotal: 750, method: "UPI" })).status === 400);
  ok(C, "advance more than balance refused", (await post({ action: "collect", studentId: pid, version: c.version, invoiceIds: dues, months: [], walletUse: 500, amount: 250, expectedTotal: 750, method: "CASH" })).status === 400);
  const col = await post({ action: "collect", studentId: pid, version: c.version, invoiceIds: [...billedIds, ...dues], months, walletUse: 200, amount: r2(expected - 200 + 50), keepExtra: true, expectedTotal: expected, method: "CASH" });
  ok(C, `collect ${open.length} month(s) + old dues using ₹200 advance, ₹50 extra kept`, col.status === 201, col.data.error || "");
  c = col.data.card || (await card(pid));
  ok(C, "those months now PAID", c.months.filter((m) => open.some((o) => o.ym === m.ym)).every((m) => m.state === "PAID"), c.months.map((m) => m.state).join(","));
  ok(C, "old dues cleared", c.otherDues.length === 0);
  ok(C, "wallet = 0 − 200 used + 50 extra = 50", c.student.wallet === 50, c.student.wallet);
  ok(C, "receipts add up: cash applied + advance applied = total", r2(col.data.receipts.reduce((t, r) => t + r.amount, 0)) === expected, col.data.receipts.map((r) => `${r.method}:${r.amount}`).join(" "));
  ok(C, "advance used is applied before cash (oldest first)", col.data.receipts[0].method === "ADVANCE_CREDIT");
  ok(C, "status line shows nothing due now", c.summary.dueNow === 0 && c.summary.unbilledPastMonths.length === 0, c.summary);
  ok(C, "same month can't be paid twice", (await post({ action: "collect", studentId: pid, version: c.version, invoiceIds: [], months: [open[0].ym], amount: 100, expectedTotal: 100, method: "CASH" })).status >= 400);

  // months in order
  const later = c.months.filter((m) => m.ym > thisMonth && m.state === "UPCOMING");
  if (later.length >= 2) {
    const skip = await post({ action: "collect", studentId: pid, version: c.version, months: [later[1].ym], amount: later[1].amount, expectedTotal: later[1].amount, method: "CASH" });
    ok(C, `paying ${later[1].longLabel} while ${later[0].longLabel} is open is refused`, skip.status === 400 && /first/.test(skip.data.error || ""), skip.data.error);
  }

  // ---------- 3. advance months + wallet-only payment ----------
  const V = "Advance months";
  const fut = c.months.filter((m) => m.ym > thisMonth && m.state === "UPCOMING").slice(0, 3);
  const futTotal = r2(fut.reduce((t, m) => t + m.amount, 0));
  const adv = await post({ action: "collect", studentId: pid, version: c.version, months: fut.map((m) => m.ym), amount: futTotal, expectedTotal: futTotal, method: "UPI", reference: "UTR9988776655" });
  c = adv.data.card;
  ok(V, `pay ${fut.length} future months in advance (₹${futTotal})`, adv.status === 201 && fut.every((f) => c.months.find((m) => m.ym === f.ym).state === "PAID"), adv.data.error || "");
  const mr = await api("admin", "POST", "/api/fees", { action: "run_monthly_invoices", billingMonth: fut[0].ym });
  const after = await card(pid);
  ok(V, "monthly bill run later does NOT bill an advance-paid month again", after.months.find((m) => m.ym === fut[0].ym).state === "PAID" && after.months.find((m) => m.ym === fut[0].ym).invoiceId === c.months.find((m) => m.ym === fut[0].ym).invoiceId, mr.data);
  const nxt = after.months.find((m) => m.state === "UPCOMING" || m.state === "DUE");
  if (nxt && nxt.balance > 50) {
    // wallet (50) only, part of a month
    const w = await post({ action: "collect", studentId: pid, version: after.version, months: nxt.invoiceId ? [] : [nxt.ym], invoiceIds: nxt.invoiceId ? [nxt.invoiceId] : [], walletUse: 50, amount: 0, expectedTotal: nxt.balance });
    const c2 = w.data.card;
    ok(V, "advance-only part payment (₹50, no cash) allowed and month becomes part paid", w.status === 201 && c2.student.wallet === 0 && c2.months.find((m) => m.ym === nxt.ym).paid === 50, w.data.error || c2?.months.find((m) => m.ym === nxt.ym));
  }

  // ---------- 4. stale screen / double click ----------
  const S = "Consistency";
  const sid = await mk("Stale Kid", "EXISTING");
  let s1 = await card(sid);
  await post({ action: "skip_setup", studentId: sid, version: s1.version });
  s1 = await card(sid);
  const m1 = s1.months.find((m) => m.state === "UPCOMING");
  const body = { action: "collect", studentId: sid, version: s1.version, months: [m1.ym], amount: m1.amount, expectedTotal: m1.amount, method: "CASH" };
  const [x, y] = await Promise.all([post(body), post(body)]);
  ok(S, "double click on Confirm saves once (second refused as out of date)", [x.status, y.status].sort().join(",") === "201,409", `${x.status},${y.status}`);
  const s2 = await card(sid);
  const m2 = s2.months.find((m) => m.state === "UPCOMING");
  const old = s2.version;
  await api("acc", "POST", "/api/fees", { studentId: sid, title: "Exam fee T", category: "EXAM", amount: 300, dueDate: today, items: [{ head: "Exam", category: "EXAM", amount: 300 }] }); // someone else adds a bill
  const st = await post({ action: "collect", studentId: sid, version: old, months: [m2.ym], amount: m2.amount, expectedTotal: m2.amount, method: "CASH" });
  ok(S, "change by someone else in between → refused with fresh card", st.status === 409 && st.data.stale && st.data.card?.otherDues.some((d) => d.title === "Exam fee T"), st.data.error);
  ok(S, "card version changes when anything money-related changes", st.data.card.version !== old);

  // the card's quote = what the monthly bill run charges
  const q = (await card(sid)).months.find((m) => m.state === "UPCOMING" && m.ym > thisMonth);
  if (q) {
    await api("admin", "POST", "/api/fees", { action: "run_monthly_invoices", billingMonth: q.ym });
    const billedNow = (await card(sid)).months.find((m) => m.ym === q.ym);
    ok(S, `card quote for ${q.longLabel} (₹${q.amount}) = amount billed by the monthly run`, billedNow.invoiceId && billedNow.amount === q.amount, `${q.amount} vs ${billedNow.amount} ${billedNow.state}`);
  }

  // ---------- 5. new admission ----------
  const N = "New admission";
  const nid = await mk("New Admit Kid", "NEW_ADMISSION");
  let n = await card(nid);
  ok(N, "NEW_ADMISSION student gets the admission setup", n.setup === "NEW_ADMISSION", n.setup);
  ok(N, "fees outside the session refused", (await post({ action: "new_admission", studentId: nid, version: n.version, startMonth: "2031-01", feeIds: [] })).status === 400);
  const na = await post({ action: "new_admission", studentId: nid, version: n.version, startMonth: thisMonth, feeIds: n.startupFees.map((f) => f.id) });
  n = na.data.card;
  ok(N, "setup saved", na.status === 201 && n.setup === "NONE", na.data.error || "");
  ok(N, "months before joining are 'before joining' and not charged", n.months.filter((m) => m.ym < thisMonth).every((m) => m.state === "NOT_JOINED" && m.balance === 0));
  ok(N, n.startupFees.length ? "admission fees billed as one due" : "no one-time fees set for this class (nothing billed)", n.startupFees.length ? n.otherDues.some((d) => d.category === "ADMISSION") : n.otherDues.length === 0, n.otherDues.map((d) => d.title));
  ok(N, "status line counts joining month + admission fees as due now", n.summary.dueNow + n.summary.unbilledPastAmount > 0 || n.startupFees.length === 0, n.summary);
  const prevM = n.months.find((m) => m.ym < thisMonth);
  if (prevM) {
    ok(N, "collecting a month before joining refused", (await post({ action: "collect", studentId: nid, version: n.version, months: [prevM.ym], amount: 100, expectedTotal: 0, method: "CASH" })).status === 400);
    await api("admin", "POST", "/api/fees", { action: "run_monthly_invoices", billingMonth: prevM.ym });
    ok(N, "monthly bill run skips months before joining", (await card(nid)).months.find((m) => m.ym === prevM.ym).state === "NOT_JOINED");
  }

  // ---------- 5b. books / uniform / other charges / caution on the same page ----------
  const K = "Add-ons";
  await api("admin", "POST", "/api/fees/enterprise", { action: "add_catalog_item", name: "Class V Book Set", sku: `BK-T-${Date.now() % 100000}`, category: "BOOKS", unitPrice: 650, gstRate: 0, stockQty: 10 });
  let k = await card(sid);
  const item = k.chargeOptions.catalog.find((c) => c.stock >= 3);
  if (item) {
    const r = await post({ action: "add_charge", studentId: sid, version: k.version, kind: "catalog", items: [{ catalogItemId: item.id, qty: 2 }] });
    k = r.data.card;
    const added = k.otherDues.find((d) => d.id === r.data.invoiceId);
    ok(K, `add 2 × ${item.name} → billed ₹${r2(item.price * 2)} and stock −2`, r.status === 201 && added && r2(added.balance) === r2(item.price * 2) && k.chargeOptions.catalog.find((c) => c.id === item.id).stock === item.stock - 2, r.data.error || "");
    ok(K, "more than stock refused", (await post({ action: "add_charge", studentId: sid, kind: "catalog", items: [{ catalogItemId: item.id, qty: 999 }] })).status === 400);
    const rm = await post({ action: "remove_charge", studentId: sid, invoiceId: r.data.invoiceId });
    ok(K, "remove unpaid store charge → stock back", rm.status === 200 && rm.data.card.chargeOptions.catalog.find((c) => c.id === item.id).stock === item.stock && !rm.data.card.otherDues.some((d) => d.id === r.data.invoiceId), rm.data.error || "");
  } else ok(K, "store has an item with stock", false);
  const cu = await post({ action: "add_charge", studentId: sid, kind: "custom", title: "Science trip", amount: 450, category: "ACTIVITY" });
  ok(K, "custom charge ₹450 added and payable", cu.status === 201 && cu.data.card.otherDues.some((d) => d.id === cu.data.invoiceId && d.balance === 450), cu.data.error || "");
  ok(K, "custom charge without name refused", (await post({ action: "add_charge", studentId: sid, kind: "custom", title: "", amount: 10 })).status === 400);
  const f1 = cu.data.card.chargeOptions.fees[0];
  if (f1) {
    const fr = await post({ action: "add_charge", studentId: sid, kind: "fee", feeId: f1.id });
    ok(K, `fee from Fee Setup added (${f1.title})`, fr.status === 201, fr.data.error || "");
    ok(K, "same fee twice while unpaid refused", (await post({ action: "add_charge", studentId: sid, kind: "fee", feeId: f1.id })).status === 409);
  }
  // pay the custom charge together with a month in one payment
  k = await card(sid);
  const mo = k.months.find((m) => ["DUE", "OVERDUE", "PARTIAL", "UPCOMING"].includes(m.state));
  const tot = r2(450 + mo.balance);
  const pay = await post({ action: "collect", studentId: sid, version: k.version, months: mo.invoiceId ? [] : [mo.ym], invoiceIds: [...(mo.invoiceId ? [mo.invoiceId] : []), cu.data.invoiceId], amount: tot, expectedTotal: tot, method: "CASH" });
  ok(K, "month + custom charge paid in one go", pay.status === 201 && !pay.data.card.otherDues.some((d) => d.id === cu.data.invoiceId), pay.data.error || "");
  ok(K, "paid charge can't be removed", (await post({ action: "remove_charge", studentId: sid, invoiceId: cu.data.invoiceId })).status === 400);
  const cd = await post({ action: "caution_deposit", studentId: sid, amount: 2000, method: "CASH" });
  ok(K, "caution deposit recorded (separate CD- receipt)", cd.status === 201 && /^CD-/.test(cd.data.deposit?.receiptNo || "") && cd.data.card.chargeOptions.cautionHeld >= 2000, cd.data.error || "");
  ok(K, "student concession needs a reason", (await api("admin", "POST", "/api/fees", { action: "update_student_concession", studentId: sid, siblingDiscount: 10, rteQuota: false })).status === 400);
  const sc = await api("admin", "POST", "/api/fees", { action: "update_student_concession", studentId: sid, siblingDiscount: 10, rteQuota: false, reason: "Second child" });
  const kq = await card(sid);
  ok(K, "10% concession lowers the next unbilled month's amount", sc.status === 200 && kq.months.some((m) => m.state === "UPCOMING" && m.discount > 0), sc.data.error || "");
  ok(K, "accountant can't change standing concession", (await api("acc", "POST", "/api/fees", { action: "update_student_concession", studentId: sid, siblingDiscount: 50, reason: "x test" })).status === 403);

  // ---------- 6. integrity ----------
  const G = "Integrity";
  for (const id of [pid, sid, nid]) {
    const l = (await api("acc", "GET", `/api/fees/invoices?studentId=${id}`)).data.invoices;
    const bad = l.filter((v) => r2(v.payments.filter((p) => p.status !== "REVERSED" && p.chequeStatus !== "BOUNCED").reduce((t, p) => t + p.amount, 0)) !== r2(v.paidAmount) || v.paidAmount > r2(v.amount - v.discount + v.lateFine) + 0.005);
    ok(G, `student ${id.slice(-5)}: every bill paid = its receipts, never over`, bad.length === 0, bad.map((b) => b.invoiceNo));
  }

  for (const r of out) console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.area} | ${r.name}${r.pass ? "" : `  -> ${r.detail}`}`);
  console.log(`\n${out.filter((r) => r.pass).length}/${out.length} passed`);
}
main().catch((e) => { console.error("SCRIPT ERROR", e); process.exit(1); });
