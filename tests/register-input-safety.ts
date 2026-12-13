import assert from "node:assert/strict";
import { parseRegisterOcrText, type MigrationStudentRow, type MigrationMemoRow } from "../src/lib/register-ocr";
import { parseMoney } from "../src/lib/money";
const students = parseRegisterOcrText("DCA-901 | Rani Kumari | Amar Kumar | | Female | 9876543210 | GENERAL | | -500", "STUDENTS") as MigrationStudentRow[];
assert.equal(students[0].className, "");
assert.equal(parseMoney(students[0].openingDue), null);
const memos = parseRegisterOcrText("DCA-901 | Rani Kumari | | Tuition | 2026-04 | -100 | -100 | CASH | 2026-04-01", "FEE_MEMOS") as MigrationMemoRow[];
assert.equal(memos[0].memoNo, "");
assert.equal(parseMoney(memos[0].amount), null);
console.log("OCR preserves missing class and memo and rejects negative source amounts");
import { registerError } from "../src/lib/register-check";
const [blank] = parseRegisterOcrText("DCA-901 | Rani | M1 | Tuition | 2026-04 | 500 | | CASH | wrong", "FEE_MEMOS") as MigrationMemoRow[];
assert.equal(blank.paidAmount, "");
assert.equal(blank.date, "wrong");
const correct = { ...blank, date:"2026-04-15", paidAmount:"100" };
assert.equal(registerError("FEE_MEMOS",correct),"");
for (const patch of [{date:"2026-02-29"},{method:"unknown"},{paidAmount:""},{paidAmount:"501"},{memoNo:""},{billingMonth:"2026-13"}]) {
  assert.ok(registerError("FEE_MEMOS",{...correct,...patch}));
}
