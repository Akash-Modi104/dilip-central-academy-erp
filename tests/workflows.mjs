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
  const move = { action: "promote_class", fromClassroomId: hw.classroomId, markGraduated: true };
  await request("principal", "/api/settings", move);
  assert.equal(await db.classMovement.count({ where: { studentId: entry.studentId, toClass: null } }), 1);
  console.log(checks, "workflow requests passed, including register, access, cash reconciliation, reviews and class history");
} finally { await db.$disconnect(); }
