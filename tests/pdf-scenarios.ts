import { jsPDF } from "jspdf";
import {
  downloadAdmitCardPdf,
  downloadBatchAdmitCardsPdf,
  downloadBatchReportCardsPdf,
  downloadCertificatePdf,
  downloadFamilyReceiptPdf,
  downloadFeeDemandSlipsPdf,
  downloadFeeReceiptPdf,
  downloadNoticePdf,
  downloadPayslipPdf,
  downloadPdfTable,
  downloadReportCardPdf,
  downloadStudentFeeStatementPdf,
  downloadStudentIdCardsPdf,
  downloadTabulationRegisterPdf,
  downloadThermalFeeReceiptPdf,
} from "../src/lib/download";

type CapturedPdf = {
  filename: string;
  pageCount: number;
  byteLength: number;
  header: string;
  rawText: string;
};

const captured: CapturedPdf[] = [];

// Intercept jsPDF instance save via initialized event hook so we capture real PDF bytes & pages in Node
(jsPDF.API as unknown as { events: Array<[string, (this: jsPDF) => void]> }).events.push([
  "initialized",
  function (this: jsPDF) {
    (this as unknown as { save: (filename?: string) => void }).save = (filename = "output.pdf") => {
      const buf = this.output("arraybuffer");
      const bytes = new Uint8Array(buf);
      const header = Buffer.from(bytes.slice(0, 8)).toString("latin1");
      const pages = (this.internal as unknown as { pages: Array<string[] | undefined> }).pages || [];
      const rawText = pages
        .filter(Boolean)
        .map((p) => (Array.isArray(p) ? p.join("\n") : String(p)))
        .join("\n");

      captured.push({
        filename,
        pageCount: this.getNumberOfPages(),
        byteLength: bytes.byteLength,
        header,
        rawText,
      });
    };
  },
]);

const results: Array<{ name: string; pass: boolean; detail?: string }> = [];
function check(name: string, pass: boolean, detail?: string) {
  results.push({ name, pass, detail });
}

function assertLastPdf(label: string, minPages = 1, mustContain: string[] = [], mustNotContain: string[] = []) {
  const last = captured[captured.length - 1];
  if (!last) {
    check(label, false, "no PDF saved");
    return;
  }
  const validHeader = last.header.startsWith("%PDF-1.");
  const validSize = last.byteLength > 800;
  const validPages = last.pageCount >= minPages;
  const badTokens = ["NaN", "undefined", "[object Object]"].filter((t) => last.rawText.includes(t));
  const missing = mustContain.filter((t) => !last.rawText.includes(t));
  const forbidden = mustNotContain.filter((t) => last.rawText.includes(t));
  const pass = validHeader && validSize && validPages && badTokens.length === 0 && missing.length === 0 && forbidden.length === 0;
  check(
    label,
    pass,
    pass
      ? `${last.filename} (${last.pageCount}p, ${last.byteLength}B)`
      : `hdr=${last.header} size=${last.byteLength} pages=${last.pageCount} bad=${badTokens.join(",")} missing=${missing.join(",")} forbidden=${forbidden.join(",")}`
  );
}

async function main() {
  // 1. Multi-page downloadPdfTable (55 rows -> >=2 pages)
  await downloadPdfTable({
    filename: "Students_Register.pdf",
    schoolName: "Dilip Central Academy",
    schoolSubtitle: "Mandu, Ramgarh, Jharkhand",
    title: "STUDENT DIRECTORY",
    meta: ["Session: 2026-27", "Total: 55"],
    columns: ["Adm No", "Name", "Class", "Due"],
    rows: Array.from({ length: 55 }, (_, i) => [`DCA-2026-${i + 1}`, `Student ${i + 1}`, "Class V - A", "Rs. 1,600.00"]),
  });
  assertLastPdf("downloadPdfTable (55 rows multi-page)", 2, ["STUDENT DIRECTORY", "DCA-2026-55"]);

  // 2. A4 Fee Receipt (Normal + Advance Credit)
  await downloadFeeReceiptPdf({
    schoolName: "Dilip Central Academy",
    address: "Mandu, Ramgarh",
    udiseCode: "20241204507",
    invoiceNo: "INV-2026-0001",
    receiptNo: "RCP-2026-0001",
    studentName: "Aarav Kumar",
    fatherName: "Rajesh Kumar",
    admissionNo: "DCA-2026-001",
    className: "Class V - A",
    title: "Monthly Tuition May 2026",
    items: [{ head: "Tuition Fee", amount: 1600 }, { head: "Bus Fee", amount: 1100 }],
    grossAmount: 2700,
    discount: 0,
    lateFine: 50,
    paidAmount: 2750,
    balance: 0,
    method: "UPI",
    reference: "UTR-998877",
    paidAt: "2026-05-10",
    advanceCredited: 250,
  });
  assertLastPdf("downloadFeeReceiptPdf (normal + advance)", 1, ["RCP-2026-0001", "Aarav Kumar", "PARENT / STUDENT COPY"]);

  // 3. A4 Fee Receipt (REVERSED -> CANCELLED watermark)
  await downloadFeeReceiptPdf({
    schoolName: "Dilip Central Academy",
    invoiceNo: "INV-2026-0002",
    receiptNo: "RCP-2026-0002",
    studentName: "Riya Kumari",
    admissionNo: "DCA-2026-002",
    className: "Class IV - A",
    title: "Monthly Tuition",
    grossAmount: 1500,
    discount: 0,
    lateFine: 0,
    paidAmount: 1500,
    balance: 1500,
    method: "CHEQUE",
    paidAt: "2026-05-10",
    status: "REVERSED",
    reverseReason: "Cheque bounced",
  });
  assertLastPdf("downloadFeeReceiptPdf (REVERSED -> CANCELLED)", 1, ["CANCELLED", "Cheque bounced"]);

  // 4. POS Thermal Receipt (58mm & 80mm)
  await downloadThermalFeeReceiptPdf({
    paperWidthMm: 58,
    schoolName: "Dilip Central Academy",
    invoiceNo: "INV-1",
    receiptNo: "RCP-POS-58",
    studentName: "Rohan Oraon",
    admissionNo: "DCA-003",
    className: "Class III - A",
    title: "Tuition",
    grossAmount: 1200,
    discount: 0,
    lateFine: 0,
    paidAmount: 1200,
    balance: 0,
    method: "CASH",
    paidAt: "2026-05-10",
  });
  assertLastPdf("downloadThermalFeeReceiptPdf (58mm)", 1, ["RCP-POS-58", "Rohan Oraon"]);

  await downloadThermalFeeReceiptPdf({
    paperWidthMm: 80,
    schoolName: "Dilip Central Academy",
    invoiceNo: "INV-2",
    receiptNo: "RCP-POS-80",
    studentName: "Ananya Kumari",
    admissionNo: "DCA-004",
    className: "Class III - B",
    title: "Tuition",
    grossAmount: 1200,
    discount: 0,
    lateFine: 0,
    paidAmount: 1200,
    balance: 0,
    method: "UPI",
    paidAt: "2026-05-10",
  });
  assertLastPdf("downloadThermalFeeReceiptPdf (80mm)", 1, ["RCP-POS-80", "Ananya Kumari"]);

  // 5. Student Fee Statement
  await downloadStudentFeeStatementPdf({
    schoolName: "Dilip Central Academy",
    session: "2026-27",
    studentName: "Aarav Kumar",
    admissionNo: "DCA-2026-001",
    className: "Class V - A",
    transportRoute: "Route 1",
    advanceCredit: 500,
    invoices: [
      { invoiceNo: "INV-1", title: "Apr 2026", dueDate: "2026-04-10", netAmount: 1600, paidAmount: 1600, balance: 0, status: "PAID" },
      { invoiceNo: "INV-2", title: "May 2026", dueDate: "2026-05-10", netAmount: 1600, paidAmount: 0, balance: 1600, status: "UNPAID" },
    ],
  });
  assertLastPdf("downloadStudentFeeStatementPdf", 1, ["Aarav Kumar", "INV-2"]);

  // 6. Report Card (with affiliationNo vs blank affiliationNo)
  const sampleReport = {
    schoolName: "Dilip Central Academy",
    tagline: "Mandu, Ramgarh",
    udiseCode: "20241204507",
    affiliationNo: "3430999",
    session: "2026-27",
    principalName: "Dr. R. K. Verma",
    studentName: "Priya Mahto",
    fatherName: "Suresh Mahto",
    admissionNo: "DCA-2026-010",
    className: "Class V - A",
    totalObtained: 175,
    totalMax: 200,
    aggregatePct: 87.5,
    division: "First Division",
    overallStatus: "PASS",
    rows: [
      { subject: "Mathematics", exam: "Half-Yearly", maxMarks: 100, passingMarks: 33, obtainedDisplay: "90", totalMarksDisplay: "90", grade: "A1", division: "First", remarks: "Excellent" },
      { subject: "Science", exam: "Half-Yearly", maxMarks: 100, passingMarks: 33, obtainedDisplay: "85", totalMarksDisplay: "85", grade: "A2", division: "First", remarks: "Very Good" },
    ],
  };
  await downloadReportCardPdf(sampleReport);
  assertLastPdf("downloadReportCardPdf (with affiliationNo)", 1, ["Priya Mahto", "3430999"]);

  await downloadReportCardPdf({ ...sampleReport, affiliationNo: "" });
  assertLastPdf("downloadReportCardPdf (blank affiliationNo hidden)", 1, ["Priya Mahto"], ["3430999", "Affiliation"]);

  // 7. Batch Report Cards (2 students -> 2 pages)
  await downloadBatchReportCardsPdf([sampleReport, { ...sampleReport, studentName: "Kiran Kumari" }], "Batch_RC.pdf");
  assertLastPdf("downloadBatchReportCardsPdf (2 students)", 2, ["Priya Mahto", "Kiran Kumari"]);

  // 8. Admit Card & Batch Admit Cards
  const sampleAdmit = {
    schoolName: "Dilip Central Academy",
    session: "2026-27",
    studentName: "Priya Mahto",
    className: "Class V - A",
    rollNumber: "12",
    exams: [{ subject: "Mathematics", title: "Annual", date: "2027-02-15", maxMarks: 100, timing: "10:00 AM" }],
  };
  await downloadAdmitCardPdf(sampleAdmit);
  assertLastPdf("downloadAdmitCardPdf", 1, ["Priya Mahto", "Mathematics"]);

  await downloadBatchAdmitCardsPdf([sampleAdmit, { ...sampleAdmit, studentName: "Kiran Kumari" }], "Batch_Admit.pdf");
  assertLastPdf("downloadBatchAdmitCardsPdf (2 students)", 2, ["Priya Mahto", "Kiran Kumari"]);

  // 9. Certificate (TC with includeFeeStatus=false & blank affiliationNo)
  await downloadCertificatePdf({
    schoolName: "Dilip Central Academy",
    address: "Mandu, Ramgarh",
    udiseCode: "20241204507",
    affiliationNo: "",
    certificateNo: "TC/2026/001",
    type: "TC",
    studentName: "Vikash Yadav",
    fatherName: "Mahesh Yadav",
    motherName: "Sita Devi",
    admissionNo: "DCA-2026-021",
    udisePen: "PEN-998877",
    className: "Class V - A",
    dob: "2015-04-12",
    conduct: "Good",
    reason: "Parent transfer",
    feeCleared: true,
    includeFeeStatus: false,
    issuedAt: "2026-05-15",
    issuedByName: "Principal",
  });
  assertLastPdf("downloadCertificatePdf (TC, no affiliation, no fee status)", 1, ["Vikash Yadav", "TC/2026/001"], ["Affiliation"]);

  // 10. Payslip
  await downloadPayslipPdf({
    schoolName: "Dilip Central Academy",
    employeeId: "EMP-JH-101",
    staffName: "Prof. Rajeshwar Mahto",
    designation: "PGT Math",
    department: "Mathematics",
    month: "2026-12",
    basic: 42000,
    da: 7140,
    hra: 6300,
    epf: 5040,
    pt: 200,
    tds: 1200,
    lop: 1500,
    netPay: 47500,
    status: "PAID",
  });
  assertLastPdf("downloadPayslipPdf", 1, ["EMP-JH-101", "Rajeshwar Mahto"]);

  // 11. Fee Demand Slips (8 slips -> 2 pages)
  await downloadFeeDemandSlipsPdf({
    school: { schoolName: "Dilip Central Academy", address: "Mandu, Ramgarh", phone: "9876543210", email: "info@dca.in" },
    asOfDate: "2026-12-12",
    slips: Array.from({ length: 8 }, (_, i) => ({
      name: `Defaulter ${i + 1}`,
      admissionNo: `DCA-DEF-${i + 1}`,
      className: "Class V - A",
      oldestDue: "2026-05-10",
      total: 3200,
    })),
  });
  assertLastPdf("downloadFeeDemandSlipsPdf (8 slips)", 2, ["Defaulter 8"]);

  // 12. Student ID Cards (10 students -> 2 pages)
  await downloadStudentIdCardsPdf({
    schoolName: "Dilip Central Academy",
    session: "2026-27",
    students: Array.from({ length: 10 }, (_, i) => ({
      name: `Card Student ${i + 1}`,
      admissionNo: `DCA-ID-${i + 1}`,
      className: "Class V - A",
      rollNumber: `${i + 1}`,
    })),
  });
  assertLastPdf("downloadStudentIdCardsPdf (10 students)", 2, ["Card Student 10"]);

  // 13. Tabulation Register (Landscape)
  await downloadTabulationRegisterPdf({
    schoolName: "Dilip Central Academy",
    session: "2026-27",
    className: "Class V - A",
    subjects: ["Math", "Sci", "Eng"],
    rows: [
      { roll: "1", admissionNo: "DCA-1", name: "Aarav", subjectScores: ["90", "85", "88"], total: "263", pct: "87.7%", rank: "1", division: "First" },
    ],
  });
  assertLastPdf("downloadTabulationRegisterPdf (landscape)", 1, ["Class V - A", "Aarav"]);

  // 14. Notice / Circular
  await downloadNoticePdf({
    schoolName: "Dilip Central Academy",
    title: "Winter Vacation Notice",
    body: "School remains closed from 25 Dec to 01 Jan.",
    audience: "ALL",
    priority: "IMPORTANT",
    authorName: "Principal",
    publishedAt: "2026-12-12",
  });
  assertLastPdf("downloadNoticePdf", 1, ["Winter Vacation Notice"]);

  // 15. Family Combined Receipt
  await downloadFamilyReceiptPdf({
    schoolName: "Dilip Central Academy",
    familyBatchNo: "FAM-2026-001",
    fatherName: "Suresh Prasad",
    primaryStudent: "Aarav Prasad",
    method: "UPI",
    reference: "UTR-112233",
    paidAt: "2026-12-12",
    totalAmount: 3200,
    lines: [
      { studentName: "Aarav Prasad", admissionNo: "DCA-1", className: "Class V - A", invoiceNo: "INV-1", title: "May Tuition", applied: 1600, receiptNo: "RCP-1" },
      { studentName: "Ananya Prasad", admissionNo: "DCA-2", className: "Class III - A", invoiceNo: "INV-2", title: "May Tuition", applied: 1600, receiptNo: "RCP-2" },
    ],
  });
  assertLastPdf("downloadFamilyReceiptPdf", 1, ["FAM-2026-001", "Ananya Prasad"]);

  for (const r of results) {
    console.log(`${r.pass ? "PASS" : "FAIL"} | PDF | ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
  }
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} PDF generation & content checks passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error("PDF TEST ERROR", e);
  process.exit(1);
});
