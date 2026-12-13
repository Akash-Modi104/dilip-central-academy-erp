import { withLock } from "@/lib/lock";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { monthOrderError } from "@/lib/fee-card";
import { parseMoney, normalizeRef, isISODate, isYearMonth, PAY_METHODS } from "@/lib/money";
import { docYear, lastInvoiceSeq, lastReceiptSeq } from "@/lib/sequence";
import { invoiceNetPayable, todayISO } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";
import { StaleInvoiceError, changeInvoicePaid, nextSeriesNo, r2 } from "@/lib/fee-ledger";
import { resolveStructuresForStudent } from "@/lib/fee-jobs";

async function POST_(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")([
    "ADMIN",
    "ACCOUNTANT",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    // Common checks for every way of collecting money
    const collecting = !body.action || body.action === "collect_multiple" || body.action === "collect_multi_month" || body.action === "collect_family";
    let pdcDate: string | null = null;
    let bankName: string | null = null;
    if (collecting) {
      const m = String(body.method || "").toUpperCase();
      if (!(PAY_METHODS as readonly string[]).includes(m)) {
        return jsonError("Choose a payment mode: Cash, UPI, Bank transfer, Card, Online, Cheque or DD.", 400);
      }
      body.method = m;
      body.reference = normalizeRef(body.reference);
      const isCheque = m === "CHEQUE" || m === "DD";
      if (isCheque) {
        const chq = String(body.chequeNo || "").trim();
        if (chq.length < 3) {
          return jsonError("Cheque / DD number (min 3 chars) is mandatory for Cheque/DD payments.", 400);
        }
        body.chequeNo = chq;
        if (body.pdcDate !== undefined && body.pdcDate !== null && String(body.pdcDate).trim() !== "") {
          const d = String(body.pdcDate).trim();
          if (!isISODate(d)) return jsonError("Post-dated cheque (PDC) maturity date must be YYYY-MM-DD.", 400);
          pdcDate = d;
        }
        if (body.bankName) {
          bankName = String(body.bankName).trim().slice(0, 80) || null;
        }
      } else if (m !== "CASH" && (!body.reference || body.reference.length < 4)) {
        return jsonError("Enter the UPI / bank / card transaction reference (needed to stop the same payment being counted twice).", 400);
      }
      if (body.amount !== undefined) {
        const a = parseMoney(body.amount);
        if (a === null) return jsonError("Amount must be a positive number (at least ₹0.01, up to ₹1,00,00,000).", 400);
        body.amount = a;
      }
    }
    if (body.action === "apply_advance_credit" && body.amount !== undefined && body.amount !== null && body.amount !== "") {
      const a = parseMoney(body.amount);
      if (a === null) return jsonError("Amount must be a positive number.", 400);
      body.amount = a;
    }

    // Reverse a receipt (wrong entry). The receipt is KEPT and marked REVERSED, so receipt numbers have no gaps.
    // Monthly fees are paid in order (Dec before Jan before Feb)
    if (!body.action || body.action === "collect_multiple" || body.action === "apply_advance_credit") {
      const ids = body.action === "collect_multiple" ? (Array.isArray(body.invoiceIds) ? body.invoiceIds.map(String) : []) : body.invoiceId ? [String(body.invoiceId)] : [];
      const orderErr = await monthOrderError(ids);
      if (orderErr) return jsonError(orderErr, 400);
    }

    if (body.action === "reverse_payment") {
      const paymentId = String(body.paymentId || "");
      const reason = String(body.reason || "").trim();
      if (reason.length < 5) return jsonError("Give a reason for reversing this receipt (min 5 characters).", 400);
      const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
      if (!payment) return jsonError("Payment receipt not found.", 404);
      if (payment.status === "REVERSED") return jsonError("This receipt is already reversed.", 400);
      if (session.role === "ACCOUNTANT") {
        const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
        const limit = cfg?.accountantExpenseLimit ?? 5000;
        const receiptTotal = r2(payment.amount + payment.advanceCredited);
        if (receiptTotal > limit) {
          await recordAudit(session, "PERMISSION_LIMIT_DENIED", "Payment", paymentId, `Blocked ACCOUNTANT receipt reversal (${payment.receiptNo}, Rs.${receiptTotal}) exceeding limit Rs.${limit}.`, { operation: "AUTH", riskLevel: "HIGH" });
          return jsonError(`Accountant limit: reversing receipts above ₹${limit} requires Owner / Admin approval.`, 403);
        }
      }
      if (payment.chequeStatus === "BOUNCED") {
        return jsonError("This payment was already reversed as a bounced cheque.", 400);
      }
      if (payment.depositId) {
        return jsonError("This receipt is already on a bank deposit slip. Remove it from the deposit first.", 400);
      }
      const creditNote = await prisma.refund.findFirst({
        where: { invoiceId: payment.invoiceId, kind: "CREDIT_NOTE" },
        select: { refundNo: true },
      });
      if (creditNote) {
        return jsonError(
          `Credit note ${creditNote.refundNo} has already adjusted this invoice's paid amount. Reverse the credit note first before reversing this receipt.`,
          409
        );
      }

      await prisma.$transaction(async (tx) => {
        const inv = await tx.invoice.findUniqueOrThrow({ where: { id: payment.invoiceId } });
        await changeInvoicePaid(tx, inv, -payment.amount);
        if (payment.method === "ADVANCE_CREDIT") {
          // money came from the wallet: put it back
          await tx.studentProfile.update({ where: { id: inv.studentId }, data: { advanceCredit: { increment: payment.amount } } });
        }
        if (payment.advanceCredited > 0) {
          // the extra paid into the wallet must still be there to take back
          const dec = await tx.studentProfile.updateMany({
            where: { id: inv.studentId, advanceCredit: { gte: payment.advanceCredited } },
            data: { advanceCredit: { decrement: payment.advanceCredited } },
          });
          if (dec.count !== 1) throw new Error("WALLET_USED");
        }
        const flip = await tx.payment.updateMany({
          where: { id: paymentId, status: "ACTIVE" },
          data: { status: "REVERSED", reversedAt: new Date(), reversedById: session.id, reverseReason: reason },
        });
        if (flip.count !== 1) throw new Error("ALREADY_REVERSED");
      });

      await recordAudit(
        session,
        "PAYMENT_REVERSED",
        "Payment",
        paymentId,
        `Reversed receipt ${payment.receiptNo} (Rs.${r2(payment.amount + payment.advanceCredited)}): ${reason}`,
        {
          operation: "DELETE",
          before: { receiptNo: payment.receiptNo, status: payment.status, amount: payment.amount, method: payment.method },
          after: { receiptNo: payment.receiptNo, status: "REVERSED", reverseReason: reason },
        }
      );
      return jsonOk({ ok: true });
    }

    // Cheque status: only PENDING -> CLEARED or PENDING -> BOUNCED
    if (body.action === "clear_cheque" || body.action === "bounce_cheque") {
      const paymentId = String(body.paymentId || "");
      const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
      if (!payment) return jsonError("Payment not found.", 404);
      if (payment.method !== "CHEQUE" && payment.method !== "DD") return jsonError("This receipt is not a cheque payment.", 400);
      if (payment.status === "REVERSED") return jsonError("This receipt has been reversed.", 400);
      if (payment.chequeStatus !== "PENDING") {
        return jsonError(`Cheque is already ${String(payment.chequeStatus).toLowerCase()}; its status can't change again.`, 400);
      }
      if (body.action === "clear_cheque") {
        await prisma.payment.update({ where: { id: paymentId }, data: { chequeStatus: "CLEARED" } });
        await recordAudit(
          session,
          "CHEQUE_CLEARED",
          "Payment",
          paymentId,
          `Marked cheque ${payment.chequeNo || payment.receiptNo} as CLEARED.`,
          {
            operation: "UPDATE",
            before: { receiptNo: payment.receiptNo, chequeNo: payment.chequeNo, chequeStatus: "PENDING" },
            after: { receiptNo: payment.receiptNo, chequeNo: payment.chequeNo, chequeStatus: "CLEARED" },
          }
        );
        return jsonOk({ ok: true });
      }
      await prisma.$transaction(async (tx) => {
        const inv = await tx.invoice.findUniqueOrThrow({ where: { id: payment.invoiceId } });
        await changeInvoicePaid(tx, inv, -payment.amount);
        if (payment.advanceCredited > 0) {
          await tx.studentProfile.update({
            where: { id: inv.studentId },
            data: { advanceCredit: { decrement: payment.advanceCredited } },
          });
        }
        await tx.payment.update({ where: { id: paymentId }, data: { chequeStatus: "BOUNCED" } });
      });
      await recordAudit(
        session,
        "CHEQUE_BOUNCED",
        "Payment",
        paymentId,
        `Cheque ${payment.chequeNo || ""} on ${payment.receiptNo} bounced: Rs.${payment.amount} reversed (no extra charge).`,
        {
          operation: "DELETE",
          before: { receiptNo: payment.receiptNo, chequeNo: payment.chequeNo, chequeStatus: "PENDING", amount: payment.amount },
          after: { receiptNo: payment.receiptNo, chequeNo: payment.chequeNo, chequeStatus: "BOUNCED", amount: 0 },
        }
      );
      return jsonOk({ ok: true });
    }

    // Apply student's advance wallet credit to an invoice
    if (body.action === "apply_advance_credit") {
      const invoiceId = String(body.invoiceId || "");
      const invoice = await prisma.invoice.findUnique({
        where: { id: invoiceId },
        include: { student: true },
      });
      if (!invoice) return jsonError("Invoice not found.", 404);
      if (invoice.status === "VOID" || invoice.status === "WAIVED") {
        return jsonError("Cannot apply credit to a void/waived invoice.", 400);
      }
      const net = invoiceNetPayable(invoice);
      const remaining = Math.max(0, net - invoice.paidAmount);
      const usable = r2(Math.min(remaining, invoice.student.advanceCredit));
      if (usable <= 0) {
        return jsonError("No advance credit available or invoice already settled.", 400);
      }

      const result = await prisma.$transaction(async (tx) => {
        const payCount = (await lastReceiptSeq(tx)) + 1;
        const sigCfg = await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantSignature: true } });
        const payment = await tx.payment.create({
          data: {
            receiptNo: `RCPT-${docYear()}-${payCount}`,
            invoiceId,
            amount: usable,
            method: "ADVANCE_CREDIT",
            reference: `WALLET-${invoice.invoiceNo}`,
            recordedById: session.id,
            accountantSignatureSnapshot: sigCfg?.accountantSignature || "",
          },
        });
        await changeInvoicePaid(tx, invoice, usable);
        const dec = await tx.studentProfile.updateMany({
          where: { id: invoice.studentId, advanceCredit: { gte: usable } },
          data: { advanceCredit: { decrement: usable } },
        });
        if (dec.count !== 1) throw new StaleInvoiceError(invoice.invoiceNo);
        const updatedInvoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
        return { payment, invoice: updatedInvoice };
      });
      await recordAudit(
        session,
        "ADVANCE_CREDIT_APPLIED",
        "Payment",
        result.payment.id,
        `Used Rs.${usable} from advance wallet on ${invoice.invoiceNo} (${result.payment.receiptNo}).`,
        {
          operation: "CREATE",
          after: { receiptNo: result.payment.receiptNo, invoiceNo: invoice.invoiceNo, amount: usable, method: "ADVANCE_CREDIT" },
        }
      );
      return jsonOk(result, 201);
    }

    // Quick Fee Counter: Collect Multiple Academic Months (Tuition + Bus) in ONE Receipt
    if (body.action === "collect_multi_month") {
      const studentId = String(body.studentId || "");
      const rawInput: string[] = Array.isArray(body.months)
        ? (body.months as unknown[]).map((m) => String(m || "").trim())
        : [];
      if (rawInput.length === 0 || rawInput.some((m) => !isYearMonth(m))) {
        return jsonError("All billing months must be valid YYYY-MM values (01–12).", 400);
      }
      const months: string[] = Array.from(new Set(rawInput)).sort();
      const method = String(body.method || "UPI");
      const reference = body.reference ? String(body.reference).trim() : null;
      const chequeNo = body.chequeNo ? String(body.chequeNo).trim() : null;
      const includeTransport = body.includeTransport !== false;
      let customTuition: number | null = null;
      if (body.monthlyTuition !== undefined && body.monthlyTuition !== null && body.monthlyTuition !== "") {
        customTuition = parseMoney(body.monthlyTuition);
        if (customTuition === null) {
          return jsonError("Custom monthly tuition must be a positive amount up to ₹1,00,00,000.", 400);
        }
      }

      if (!studentId || months.length === 0) {
        return jsonError("Student and at least one billing month (YYYY-MM) are required.", 400);
      }
      if ((method === "CHEQUE" || method === "DD") && !chequeNo) {
        return jsonError("Cheque / DD number is mandatory for Cheque/DD payments.", 400);
      }
      if (reference) {
        const dupRef = await prisma.payment.findFirst({
          where: {
            AND: [
              { OR: [{ reference }, { reference: { startsWith: `${reference}-` } }] },
              { OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }] },
              { status: "ACTIVE" },
            ],
          },
        });
        if (dupRef) {
          return jsonError(
            `Duplicate transaction reference "${reference}" already recorded on receipt ${dupRef.receiptNo}.`,
            409
          );
        }
      }

      const [student, structures, existingInvoices] = await Promise.all([
        prisma.studentProfile.findUnique({
          where: { id: studentId },
          include: {
            user: { select: { name: true } },
            classroom: true,
            transportRoute: true,
          },
        }),
        prisma.feeStructure.findMany({ where: { frequency: "MONTHLY" } }),
        prisma.invoice.findMany({
          where: {
            studentId,
            billingMonth: { in: months },
            category: "TUITION",
            status: { not: "VOID" },
          },
          include: { items: true },
        }),
      ]);

      if (!student) return jsonError("Student not found.", 404);
      if (student.enrollmentStatus !== "ACTIVE") {
        return jsonError(`This student is ${student.enrollmentStatus.toLowerCase()}; new fee billing or collection is disabled.`, 400);
      }

      const grade = student.classroom?.gradeLevel || "Class X";
      const defaultTuitionByGrade = (g: string) => {
        if (g === "Nursery" || g === "LKG") return 950;
        if (g === "UKG") return 1000;
        if (g === "Class I" || g === "Class II") return 1150;
        if (g === "Class III" || g === "Class IV") return 1200;
        if (g === "Class V") return 1250;
        if (g === "Class VI" || g === "Class VII") return 1350;
        if (g === "Class VIII") return 1400;
        return 1500;
      };
      const matchedStructs = resolveStructuresForStudent(structures, grade, student.studentType || "EXISTING");
      const structTotal = r2(
        matchedStructs.reduce((s, f) => {
          const gst = (f.gstRate || 0) > 0 ? r2((f.amount * (f.gstRate || 0)) / 100) : 0;
          return s + f.amount + gst;
        }, 0)
      );
      const monthlyTuition =
        customTuition !== null
          ? customTuition
          : structTotal > 0
          ? structTotal
          : defaultTuitionByGrade(grade);

      const existingByMonth = new Map(
        existingInvoices.map((inv) => [inv.billingMonth!, inv])
      );
      const monthLabel = (ym: string) => {
        const [y, m] = ym.split("-");
        const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return `${names[Math.max(0, Number(m) - 1)] || m} ${y}`;
      };

      const result = await prisma.$transaction(async (tx) => {
        let invCount = await lastInvoiceSeq(tx);
        let payCount = await lastReceiptSeq(tx);
        const sigSnapshot = (await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantSignature: true } }))?.accountantSignature || "";
        const settled: Array<{ month: string; invoiceNo: string; receiptNo: string; amount: number }> = [];
        const skipped: string[] = [];
        const combinedItems: Array<{ head: string; amount: number }> = [];
        let totalGross = 0;
        let totalDiscount = 0;
        let totalFine = 0;
        let totalPaid = 0;

        for (let idx = 0; idx < months.length; idx++) {
          const ym = months[idx];
          const existing = existingByMonth.get(ym);

          if (existing) {
            const net = invoiceNetPayable(existing);
            const rem = Math.max(0, Number((net - existing.paidAmount).toFixed(2)));
            if (rem <= 0 || existing.status === "PAID" || existing.status === "WAIVED") {
              skipped.push(ym);
              continue;
            }
            payCount++;
            const rcpt = `RCPT-${docYear()}-${payCount}`;
            await tx.payment.create({
              data: {
                receiptNo: rcpt,
                invoiceId: existing.id,
                amount: rem,
                method,
                reference: reference
                  ? `${reference}${months.length > 1 ? `-${idx + 1}` : ""}`
                  : `${method}-${Date.now().toString().slice(-5)}-${idx + 1}`,
                chequeNo,
                chequeStatus: method === "CHEQUE" || method === "DD" ? "PENDING" : null,
                pdcDate,
                bankName,
                recordedById: session.id,
                accountantSignatureSnapshot: sigSnapshot,
              },
            });
            await changeInvoicePaid(tx, existing, rem);
            totalGross = r2(totalGross + existing.amount);
            totalDiscount = r2(totalDiscount + existing.discount);
            totalFine = r2(totalFine + existing.lateFine);
            totalPaid = r2(totalPaid + rem);
            combinedItems.push({ head: `${monthLabel(ym)} Net Balance (${existing.invoiceNo})`, amount: rem });
            settled.push({ month: ym, invoiceNo: existing.invoiceNo, receiptNo: rcpt, amount: rem });
            continue;
          }

          // Not billed yet -> create itemized monthly invoice & mark PAID
          const transportAmt =
            includeTransport && student.transportRoute ? student.transportRoute.monthlyFee : 0;
          const gross = r2(monthlyTuition + transportAmt);
          const disc = student.rteQuota
            ? gross
            : student.siblingDiscount > 0
            ? r2((monthlyTuition * student.siblingDiscount) / 100)
            : 0;
          const net = r2(Math.max(0, gross - disc));

          const lineItems = [
            {
              head: `${monthLabel(ym)} Tuition (${grade})`,
              category: "TUITION",
              amount: monthlyTuition,
            },
          ];
          if (transportAmt > 0 && student.transportRoute) {
            lineItems.push({
              head: `${monthLabel(ym)} Transport — ${student.transportRoute.routeCode}`,
              category: "TRANSPORT",
              amount: transportAmt,
            });
          }

          invCount++;
          const invoiceNo = `INV-${docYear()}-${invCount}`;
          const createdInv = await tx.invoice.create({
            data: {
              invoiceNo,
              studentId,
              title: `${monthLabel(ym)} Tuition${
                transportAmt > 0 && student.transportRoute
                  ? ` + Bus (${student.transportRoute.routeCode})`
                  : ""
              }`,
              category: "TUITION",
              billingMonth: ym,
              amount: gross,
              discount: disc,
              paidAmount: net,
              dueDate: `${ym}-10`,
              status: net === 0 ? "WAIVED" : "PAID",
              items: { create: lineItems },
            },
          });

          let rcpt = `WAIVED-${invoiceNo}`;
          if (net > 0) {
            payCount++;
            rcpt = `RCPT-${docYear()}-${payCount}`;
            await tx.payment.create({
              data: {
                receiptNo: rcpt,
                invoiceId: createdInv.id,
                amount: net,
                method,
                reference: reference
                  ? `${reference}${months.length > 1 ? `-${idx + 1}` : ""}`
                  : `${method}-${Date.now().toString().slice(-5)}-${idx + 1}`,
                chequeNo,
                chequeStatus: method === "CHEQUE" || method === "DD" ? "PENDING" : null,
                pdcDate,
                bankName,
                recordedById: session.id,
                accountantSignatureSnapshot: sigSnapshot,
              },
            });
          }

          totalGross = r2(totalGross + gross);
          totalDiscount = r2(totalDiscount + disc);
          totalPaid = r2(totalPaid + net);
          combinedItems.push({ head: createdInv.title, amount: gross });
          settled.push({ month: ym, invoiceNo, receiptNo: rcpt, amount: net });
        }

        return { settled, skipped, combinedItems, totalGross, totalDiscount, totalFine, totalPaid };
      });

      if (result.settled.length === 0) {
        return jsonError(
          `All selected month(s) (${months.join(", ")}) are already paid/waived for ${student.user.name}.`,
          409
        );
      }

      await recordAudit(
        session,
        "MULTI_MONTH_FEE_COLLECTED",
        "Payment",
        studentId,
        `Collected Rs.${result.totalPaid} for ${result.settled.length} month(s) [${result.settled
          .map((s) => s.month)
          .join(", ")}] for ${student.user.name}.`,
        {
          operation: "CREATE",
          after: { studentName: student.user.name, receiptNo: result.settled[0].receiptNo, totalPaid: result.totalPaid, months: result.settled.map((s) => s.month) },
        }
      );

      return jsonOk(
        {
          ok: true,
          studentName: student.user.name,
          fatherName: student.fatherName,
          admissionNo: student.admissionNo,
          className: student.classroom?.name || "—",
          masterReceiptNo: result.settled[0].receiptNo,
          invoiceSummary: result.settled.map((s) => s.invoiceNo).join(", "),
          ...result,
        },
        201
      );
    }

    // Family / Multi-Sibling Consolidated Checkout: ONE combined transaction across household siblings
    if (body.action === "collect_family") {
      const primaryStudentId = String(body.studentId || "");
      const invoiceIds = Array.isArray(body.invoiceIds) ? Array.from(new Set(body.invoiceIds.map(String))).filter(Boolean) : [];
      const method = String(body.method || "UPI");
      const reference = body.reference ? String(body.reference).trim() : null;
      const chequeNo = body.chequeNo ? String(body.chequeNo).trim() : null;
      const amount = Number(body.amount);
      const creditExcessToAdvance = Boolean(body.creditExcessToAdvance);

      if (!primaryStudentId || invoiceIds.length === 0 || !Number.isFinite(amount) || amount <= 0) {
        return jsonError("Primary student, selected sibling invoices, and positive payment amount are required.", 400);
      }
      if (reference) {
        const dupRef = await prisma.payment.findFirst({
          where: {
            AND: [
              { OR: [{ reference }, { reference: { startsWith: `${reference}-` } }] },
              { OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }] },
              { status: "ACTIVE" },
            ],
          },
        });
        if (dupRef) {
          return jsonError(`Duplicate transaction reference "${reference}" already recorded on receipt ${dupRef.receiptNo}.`, 409);
        }
      }

      const primary = await prisma.studentProfile.findUnique({
        where: { id: primaryStudentId },
        include: { user: { select: { name: true } } },
      });
      if (!primary) return jsonError("Primary student not found.", 404);

      const sibOr: Array<Record<string, unknown>> = [{ id: primaryStudentId }];
      if (primary.familyGroupId) sibOr.push({ familyGroupId: primary.familyGroupId });
      if (primary.guardianPhone && primary.fatherName) {
        sibOr.push({ AND: [{ guardianPhone: primary.guardianPhone }, { fatherName: primary.fatherName }] });
      }
      const allowedStudents = await prisma.studentProfile.findMany({
        where: { OR: sibOr },
        select: { id: true },
      });
      const allowedIds = new Set(allowedStudents.map((s) => s.id));

      const invoices = await prisma.invoice.findMany({
        where: {
          id: { in: invoiceIds },
          studentId: { in: Array.from(allowedIds) },
          status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] },
        },
        include: { student: { include: { user: { select: { name: true } }, classroom: { select: { name: true } } } } },
        orderBy: { dueDate: "asc" },
      });
      if (invoices.length === 0) {
        return jsonError("No eligible unpaid sibling invoices found for this family.", 400);
      }

      if (primary.enrollmentStatus === "TC_ISSUED" || invoices.some(i => i.student.enrollmentStatus === "TC_ISSUED")) {
        return jsonError("Use Invoices & Receipts to settle individual TC bills.", 400);
      }
      const totalRemaining = r2(invoices.reduce((s, inv) => s + Math.max(0, invoiceNetPayable(inv) - inv.paidAmount), 0));
      if (!creditExcessToAdvance && amount > totalRemaining + 0.01) {
        return jsonError(`Amount Rs.${amount} exceeds selected family balance Rs.${totalRemaining}.`, 400);
      }

      const batchPrefix = `FAM-${docYear()}-`;
      const res = await prisma.$transaction(async (tx) => {
        const existingBatches = await tx.payment.findMany({
          where: { familyBatchNo: { startsWith: batchPrefix } },
          select: { familyBatchNo: true },
        });
        const familyBatchNo = nextSeriesNo(existingBatches.map((b) => b.familyBatchNo || "").filter(Boolean), batchPrefix);
        let budget = amount;
        let payCount = await lastReceiptSeq(tx);
        const sigSnapshot = (await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantSignature: true } }))?.accountantSignature || "";
        const createdPayments = [];
        const lineBreakdown: Array<{ studentName: string; admissionNo: string; className: string; invoiceNo: string; title: string; applied: number; receiptNo: string }> = [];

        for (let i = 0; i < invoices.length; i++) {
          if (budget <= 0) break;
          const meta = invoices[i];
          const inv = await tx.invoice.findUniqueOrThrow({ where: { id: meta.id } });
          const rem = Math.max(0, invoiceNetPayable(inv) - inv.paidAmount);
          if (rem <= 0) continue;
          const applyAmt = r2(Math.min(budget, rem));
          budget = r2(budget - applyAmt);
          payCount++;
          const receiptNo = `RCPT-${docYear()}-${payCount}`;
          const p = await tx.payment.create({
            data: {
              receiptNo,
              invoiceId: inv.id,
              amount: applyAmt,
              method,
              reference: reference
                ? `${reference}${invoices.length > 1 ? `-${i + 1}` : ""}`
                : `${method}-${Date.now().toString().slice(-6)}-${i + 1}`,
              chequeNo,
              chequeStatus: method === "CHEQUE" || method === "DD" ? "PENDING" : null,
              pdcDate,
              bankName,
              familyBatchNo,
              recordedById: session.id,
              accountantSignatureSnapshot: sigSnapshot,
            },
          });
          await changeInvoicePaid(tx, inv, applyAmt);
          createdPayments.push(p);
          lineBreakdown.push({
            studentName: meta.student.user.name,
            admissionNo: meta.student.admissionNo,
            className: meta.student.classroom?.name || "—",
            invoiceNo: meta.invoiceNo,
            title: meta.title,
            applied: applyAmt,
            receiptNo,
          });
        }

        if (budget > 0 && creditExcessToAdvance) {
          await tx.studentProfile.update({
            where: { id: primaryStudentId },
            data: { advanceCredit: { increment: budget } },
          });
          const last = createdPayments[createdPayments.length - 1];
          if (last) {
            await tx.payment.update({ where: { id: last.id }, data: { advanceCredited: budget } });
          }
        }
        return { familyBatchNo, createdPayments, lineBreakdown, excessCredited: budget };
      });

      await recordAudit(
        session,
        "FAMILY_PAYMENT_COLLECTED",
        "Payment",
        primaryStudentId,
        `Family checkout ${res.familyBatchNo} for ${primary.user.name}'s household: Rs.${amount} across ${res.createdPayments.length} invoice(s) via ${method}.`,
        {
          operation: "CREATE",
          after: { familyBatchNo: res.familyBatchNo, amount, method, receiptsCount: res.createdPayments.length, excessCredited: res.excessCredited },
        }
      );
      return jsonOk(res, 201);
    }

    // Quick Fee Counter: Collect ONE payment across MULTIPLE selected invoices for a student
    if (body.action === "collect_multiple") {
      const studentId = String(body.studentId || "");
      const invoiceIds = Array.isArray(body.invoiceIds)
        ? body.invoiceIds.map(String)
        : [];
      const method = String(body.method || "UPI");
      const reference = body.reference ? String(body.reference).trim() : null;
      const chequeNo = body.chequeNo ? String(body.chequeNo).trim() : null;
      const amount = Number(body.amount);
      const creditExcessToAdvance = Boolean(body.creditExcessToAdvance);

      if (!studentId || invoiceIds.length === 0 || !Number.isFinite(amount) || amount <= 0) {
        return jsonError("Student, selected invoices, and positive amount are required.", 400);
      }
      if ((method === "CHEQUE" || method === "DD") && !chequeNo) {
        return jsonError("Cheque / DD number is mandatory for Cheque/DD payments.", 400);
      }
      if (reference) {
        const dupRef = await prisma.payment.findFirst({
          where: {
            AND: [
              { OR: [{ reference }, { reference: { startsWith: `${reference}-` } }] },
              { OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }] },
              { status: "ACTIVE" },
            ],
          },
        });
        if (dupRef) {
          return jsonError(
            `Duplicate transaction reference "${reference}" already recorded on receipt ${dupRef.receiptNo}.`,
            409
          );
        }
      }

      const invoices = await prisma.invoice.findMany({
        where: {
          id: { in: invoiceIds },
          studentId,
          status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] },
        },
        include: { student: { select: { enrollmentStatus: true } } },
        orderBy: { dueDate: "asc" },
      });

      if (invoices.some(i => i.student.enrollmentStatus === "TC_ISSUED")) return jsonError("Settle TC bills individually in Invoices & Receipts.", 400);
      if (invoices.length === 0) {
        return jsonError("No payable invoices found in selection.", 400);
      }

      const totalRemaining = invoices.reduce(
        (s, inv) => s + Math.max(0, invoiceNetPayable(inv) - inv.paidAmount),
        0
      );
      if (!creditExcessToAdvance && amount > totalRemaining + 0.01) {
        return jsonError(
          `Payment amount (Rs.${amount}) exceeds total selected balance (Rs.${totalRemaining}). Enable Advance Credit carry-forward or adjust amount.`,
          400
        );
      }

      const receipts = await prisma.$transaction(async (tx) => {
        let budget = amount;
        let payCount = await lastReceiptSeq(tx);
        const sigSnapshot = (await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantSignature: true } }))?.accountantSignature || "";
        const createdPayments = [];

        for (let i = 0; i < invoices.length; i++) {
          if (budget <= 0) break;
          // re-read inside the transaction so the balance is current
          const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoices[i].id } });
          const net = invoiceNetPayable(inv);
          const rem = Math.max(0, net - inv.paidAmount);
          if (rem <= 0) continue;

          const applyAmt = Number(Math.min(budget, rem).toFixed(2));
          budget = Number((budget - applyAmt).toFixed(2));
          payCount++;

          const receiptNo = `RCPT-${docYear()}-${payCount}`;
          const p = await tx.payment.create({
            data: {
              receiptNo,
              invoiceId: inv.id,
              amount: applyAmt,
              method,
              reference: reference
                ? `${reference}${invoices.length > 1 ? `-${i + 1}` : ""}`
                : `${method}-${Date.now().toString().slice(-6)}-${i + 1}`,
              chequeNo,
              chequeStatus: method === "CHEQUE" || method === "DD" ? "PENDING" : null,
              pdcDate,
              bankName,
              recordedById: session.id,
              accountantSignatureSnapshot: sigSnapshot,
            },
          });

          await changeInvoicePaid(tx, inv, applyAmt);

          createdPayments.push(p);
        }

        if (budget > 0 && creditExcessToAdvance) {
          await tx.studentProfile.update({
            where: { id: studentId },
            data: { advanceCredit: { increment: budget } },
          });
          // Receipt the extra on the last receipt, so the money received always equals the receipts
          const last = createdPayments[createdPayments.length - 1];
          if (last) {
            await tx.payment.update({ where: { id: last.id }, data: { advanceCredited: budget } });
          }
        }

        return { createdPayments, excessCredited: budget };
      });

      await recordAudit(
        session,
        "MULTI_INVOICE_PAYMENT",
        "Payment",
        studentId,
        `Collected Rs.${amount} via ${method} across ${receipts.createdPayments.length} invoice(s).`,
        {
          operation: "CREATE",
          after: { amount, method, receiptsCount: receipts.createdPayments.length, excessCredited: receipts.excessCredited },
        }
      );
      return jsonOk(receipts, 201);
    }

    // Single invoice payment with strict checks
    const invoiceId = String(body.invoiceId || "");
    const amount = Number(body.amount);
    const method = String(body.method || "UPI");
    const reference = body.reference ? String(body.reference).trim() : null;
    const chequeNo = body.chequeNo ? String(body.chequeNo).trim() : null;
    const creditExcessToAdvance = Boolean(body.creditExcessToAdvance);

    if (!invoiceId || !Number.isFinite(amount) || amount <= 0) {
      return jsonError(
        "Valid invoice ID and positive payment amount are required.",
        400
      );
    }
    if ((method === "CHEQUE" || method === "DD") && !chequeNo) {
      return jsonError("Cheque / DD number is mandatory for Cheque/DD payments.", 400);
    }
    if (reference) {
      const dupRef = await prisma.payment.findFirst({
        where: {
          AND: [
            { OR: [{ reference }, { reference: { startsWith: `${reference}-` } }] },
            { OR: [{ chequeStatus: null }, { chequeStatus: { not: "BOUNCED" } }] },
            { status: "ACTIVE" },
          ],
        },
      });
      if (dupRef) {
        return jsonError(
          `Duplicate transaction reference "${reference}" already recorded on receipt ${dupRef.receiptNo}.`,
          409
        );
      }
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { student: true },
    });
    if (!invoice) {
      return jsonError("Invoice not found.", 404);
    }
    if (invoice.status === "VOID" || invoice.status === "WAIVED") {
      return jsonError(`Cannot collect payment on a ${invoice.status} invoice.`, 400);
    }

    const netTotal = invoiceNetPayable(invoice);
    const remaining = r2(Math.max(0, netTotal - invoice.paidAmount));
    if (invoice.student.enrollmentStatus === "TC_ISSUED") {
      if (creditExcessToAdvance || amount > remaining) return jsonError("Collect only the outstanding TC balance. Advance is disabled.", 400);
      if (body.expectedBalance !== undefined && body.expectedBalance !== remaining) return jsonError("Balance changed. Reopen this bill before collecting.", 409);
    }
    if (remaining <= 0) {
      return jsonError("This invoice is already paid in full.", 400);
    }
    if (!creditExcessToAdvance && amount > remaining + 0.01) {
      return jsonError(
        `Payment amount (Rs.${amount}) exceeds invoice balance (Rs.${remaining}). Enable Advance Credit or lower the amount.`,
        400
      );
    }

    const appliedAmount = Math.min(amount, remaining);
    const excessAmount =
      creditExcessToAdvance && amount > remaining
        ? Number((amount - remaining).toFixed(2))
        : 0;

    const result = await prisma.$transaction(async (tx) => {
      const paymentCount = (await lastReceiptSeq(tx)) + 1;
      const sigSnapshot = (await tx.schoolConfig.findUnique({ where: { id: "default" }, select: { accountantSignature: true } }))?.accountantSignature || "";
      const receiptNo = `RCPT-${docYear()}-${paymentCount}`;

      const payment = await tx.payment.create({
        data: {
          receiptNo,
          invoiceId,
          amount: appliedAmount,
          advanceCredited: excessAmount, // the receipt covers everything the parent handed over
          method,
          reference: reference || `${method}-${Date.now().toString().slice(-6)}`,
          chequeNo,
          chequeStatus: method === "CHEQUE" || method === "DD" ? "PENDING" : null,
          pdcDate,
          bankName,
          recordedById: session.id,
          accountantSignatureSnapshot: sigSnapshot,
        },
      });

      await changeInvoicePaid(tx, invoice, appliedAmount);
      const updatedInvoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });

      if (excessAmount > 0) {
        await tx.studentProfile.update({
          where: { id: invoice.studentId },
          data: { advanceCredit: { increment: excessAmount } },
        });
      }

      return { payment, invoice: updatedInvoice, excessCredited: excessAmount };
    });

    await recordAudit(
      session,
      "PAYMENT_RECORDED",
      "Payment",
      result.payment.id,
      `Recorded Rs.${appliedAmount} via ${method} (${result.payment.receiptNo}) for ${invoice.invoiceNo}${
        excessAmount > 0 ? ` (+Rs.${excessAmount} advance credit)` : ""
      }.`,
      {
        operation: "CREATE",
        before: { invoiceNo: invoice.invoiceNo, paidAmount: invoice.paidAmount, status: invoice.status },
        after: { receiptNo: result.payment.receiptNo, paidAmount: result.invoice.paidAmount, status: result.invoice.status, amount: appliedAmount, excessAmount, method },
      }
    );

    return jsonOk(result, 201);
  } catch (err) {
    if (err instanceof SyntaxError) return jsonError("The request was not valid. Refresh the page and try again.", 400);
    if (err instanceof StaleInvoiceError) return jsonError(err.message, 409);
    if (err instanceof Error && err.message === "ALREADY_REVERSED") {
      return jsonError("This receipt is already reversed.", 409);
    }
    if (err instanceof Error && err.message === "WALLET_USED") {
      return jsonError("The extra amount from this receipt has already been used from the advance wallet. Reverse that use first.", 409);
    }
    console.error("POST /api/payments error:", err);
    return jsonError("Failed to record payment.", 500);
  }
}

export const POST = (request: NextRequest) => withLock(() => POST_(request));
