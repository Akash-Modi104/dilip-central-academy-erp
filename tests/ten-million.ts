import assert from "node:assert/strict";
import { invoiceNetPayable, schoolDateAfter } from "../src/lib/format";
import { invoiceStatus } from "../src/lib/fee-ledger";
import { whole, ruleError } from "../src/lib/form-values";
import { parseMoney } from "../src/lib/money";

assert.equal(schoolDateAfter(0, Date.parse("2028-02-28T18:29:59Z")), "2028-02-28");
assert.equal(schoolDateAfter(0, Date.parse("2028-02-28T18:30:00Z")), "2028-02-29");
assert.equal(schoolDateAfter(14, Date.parse("2026-12-31T18:30:00Z")), "2027-01-15");
for (const value of ["--", "2--", " ", "0x10", "2e2", false, [], null, 2.2]) assert.ok(Number.isNaN(whole(value)));
assert.equal(parseMoney(-0.001, {allowZero:true}), null);
assert.equal(ruleError({autoInvoiceDay:28}, []), null);
assert.ok(ruleError({autoInvoiceDay:29}, []));

// Cartesian product of unique integer paise amounts, concessions, fines and payments.
// The reference uses integer arithmetic only, including the payment threshold.
let checked = 0;
for (let a = 1; a <= 100; a++) {
  for (let d = 0; d < 100; d++) {
    for (let f = 0; f < 10; f++) {
      const gross = a * 101, rebate = d * 101, fine = f * 13;
      const due = Math.max(0, gross - rebate + fine);
      const overdue = (a + f) % 2 === 0;
      for (let p = 0; p < 100; p++) {
        const paid = p * 101;
        const inv = { amount: gross / 100, discount: rebate / 100, lateFine: fine / 100, paidAmount: paid / 100,
          status: "UNPAID", dueDate: overdue ? "2026-12-12" : "2026-12-13" };
        const status = !due ? "WAIVED" : paid >= due ? "PAID" : overdue ? "OVERDUE" : paid ? "PARTIAL" : "UNPAID";
        if (invoiceNetPayable(inv) !== due / 100 || invoiceStatus(inv, "2026-12-13") !== status)
          throw Error(JSON.stringify({inv, due, status}));
        checked++;
      }
    }
  }
}
assert.equal(checked, 10_000_000);
console.log("PASS", checked, "distinct fee calculation inputs plus validation and IST boundaries");
