import { jsPDF } from "jspdf";
import { formatDate, formatDateTime, numberToIndianWords } from "./format";
import { trackClientActivity } from "./client-audit";

export function inrPdf(amount: number): string {
  return (
    "Rs. " +
    new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  );
}

// Dilip Central Academy Official Brand Palette (matches dilipcentralacademy.tech)
type Rgb = readonly [number, number, number];
const MAROON: Rgb = [109, 24, 50]; // #6d1832
const MAROON_DARK: Rgb = [76, 15, 34]; // #4c0f22
const GOLD: Rgb = [217, 119, 6]; // #d97706
const GOLD_BRIGHT: Rgb = [245, 158, 11]; // #f59e0b
const GOLD_TEXT: Rgb = [254, 243, 199]; // #fef3c7
const CREAM: Rgb = [255, 250, 243]; // #fffaf3
const ROSE_TINT: Rgb = [253, 242, 244]; // #fdf2f4
const BORDER_ROSE: Rgb = [226, 206, 212];
const SLATE_INK: Rgb = [15, 23, 42];
const SLATE_MUTED: Rgb = [71, 85, 105];

type CrestAsset = { dataUrl: string; format: "PNG" | "JPEG" };
let cachedCrest: CrestAsset | null = null;

async function getCrestAsset(): Promise<CrestAsset | null> {
  if (cachedCrest) return cachedCrest;
  if (typeof window === "undefined") return null;
  for (const [path, fmt] of [
    ["/images/school-crest.png", "PNG"],
    ["/images/school-crest.jpg", "JPEG"],
  ] as const) {
    try {
      const res = await fetch(path);
      if (!res.ok) continue;
      const blob = await res.blob();
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () =>
          resolve(typeof reader.result === "string" ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        const format: "PNG" | "JPEG" = dataUrl.startsWith("data:image/png")
          ? "PNG"
          : fmt;
        cachedCrest = { dataUrl, format };
        return cachedCrest;
      }
    } catch {
      // try fallback
    }
  }
  return null;
}

function drawCrestBadge(
  doc: jsPDF,
  crest: CrestAsset | null,
  cx: number,
  cy: number,
  size: number,
  rounded = true
) {
  if (!crest) return;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...GOLD_BRIGHT);
  doc.setLineWidth(0.45);
  if (rounded) {
    const r = size / 2;
    doc.circle(cx + r, cy + r, r + 0.6, "FD");
    doc.addImage(crest.dataUrl, crest.format, cx + 0.5, cy + 0.5, size - 1, size - 1);
  } else {
    doc.roundedRect(cx, cy, size, size, 2, 2, "FD");
    doc.addImage(crest.dataUrl, crest.format, cx + 0.6, cy + 0.6, size - 1.2, size - 1.2);
  }
}

type SignaturePair = {
  principalSignature: string;
  accountantSignature: string;
};
let cachedSignatures: SignaturePair | null = null;

export function clearSignatureCache() {
  cachedSignatures = null;
}

async function getSignatures(): Promise<SignaturePair> {
  if (cachedSignatures) return cachedSignatures;
  if (typeof window === "undefined") {
    return { principalSignature: "", accountantSignature: "" };
  }
  try {
    const res = await fetch("/api/settings");
    if (!res.ok) return { principalSignature: "", accountantSignature: "" };
    const d = await res.json();
    cachedSignatures = {
      principalSignature: String(d?.schoolConfig?.principalSignature || ""),
      accountantSignature: String(d?.schoolConfig?.accountantSignature || ""),
    };
    return cachedSignatures;
  } catch {
    return { principalSignature: "", accountantSignature: "" };
  }
}

function imageFormatFromDataUrl(dataUrl: string): "PNG" | "JPEG" {
  if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) {
    return "JPEG";
  }
  return "PNG";
}

function drawSignatureAboveLine(
  doc: jsPDF,
  dataUrl: string | null | undefined,
  centerX: number,
  lineY: number,
  maxW = 36,
  maxH = 11
) {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return;
  try {
    doc.addImage(
      dataUrl,
      imageFormatFromDataUrl(dataUrl),
      centerX - maxW / 2,
      lineY - maxH - 0.8,
      maxW,
      maxH
    );
  } catch {
    // ignore malformed image gracefully
  }
}

function drawPhotoInBox(
  doc: jsPDF,
  dataUrl: string | null | undefined,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return false;
  try {
    doc.addImage(dataUrl, imageFormatFromDataUrl(dataUrl), x, y, w, h);
    return true;
  } catch {
    return false;
  }
}

function drawDoubleFrame(
  doc: jsPDF,
  marginOuter = 8,
  gap = 2.5
) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...MAROON);
  doc.setLineWidth(0.95);
  doc.rect(marginOuter, marginOuter, pageW - marginOuter * 2, pageH - marginOuter * 2);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.35);
  const inner = marginOuter + gap;
  doc.rect(inner, inner, pageW - inner * 2, pageH - inner * 2);
}

function drawFooterPages(doc: jsPDF, leftNote: string) {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const stamp = formatDateTime(new Date());
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER_ROSE);
    doc.setLineWidth(0.25);
    doc.line(12, pageH - 12, pageW - 12, pageH - 12);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`${leftNote} · Light of Knowledge · Generated ${stamp}`, 12, pageH - 7);
    doc.text(`Page ${i} of ${totalPages}`, pageW - 12, pageH - 7, {
      align: "right",
    });
  }
}

export function downloadCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
) {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? "" : String(val);
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv =
    "\uFEFF" +
    [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join(
      "\n"
    );
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  trackClientActivity({
    action: "CSV_DOWNLOADED",
    entity: "ExportFile",
    entityId: filename,
    details: `Downloaded CSV "${filename.endsWith(".csv") ? filename : `${filename}.csv`}" (${rows.length} row(s))`,
  });
}

export async function downloadPdfTable(opts: {
  filename: string;
  schoolName?: string;
  schoolSubtitle?: string;
  title: string;
  meta?: string[];
  columns: string[];
  rows: Array<Array<string | number>>;
  colWeights?: number[];
  footerLines?: string[];
}) {
  const crest = await getCrestAsset();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  // Official Dilip Central Academy Maroon Header Band + Heritage Gold Trim
  doc.setFillColor(...MAROON);
  doc.rect(0, 0, pageW, 33, "F");
  doc.setFillColor(...MAROON_DARK);
  doc.rect(0, 0, pageW, 3.2, "F");
  doc.setFillColor(...GOLD_BRIGHT);
  doc.rect(0, 33, pageW, 1.4, "F");

  drawCrestBadge(doc, crest, 12, 6, 21, true);

  const textX = crest ? 38 : 14;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14.5);
  doc.text((opts.schoolName || "Dilip Central Academy").toUpperCase(), textX, 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(253, 232, 238);
  doc.text(
    opts.schoolSubtitle ||
      "Mandu, District - Ramgarh, Jharkhand - 825316 · UDISE: 20241204507 · Light of Knowledge",
    textX,
    18.8
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(opts.title, textX, 27);

  let y = 41;
  doc.setTextColor(...SLATE_INK);
  if (opts.meta && opts.meta.length > 0) {
    const metaH = opts.meta.length * 5.2 + 4.5;
    doc.setFillColor(...CREAM);
    doc.setDrawColor(...BORDER_ROSE);
    doc.setLineWidth(0.3);
    doc.roundedRect(12, y - 4, pageW - 24, metaH, 1.5, 1.5, "FD");
    doc.setFillColor(...MAROON);
    doc.rect(12, y - 4, 2.2, metaH, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    for (const line of opts.meta) {
      doc.text(line, 16.5, y + 0.6);
      y += 5.2;
    }
    y += 4.5;
  }

  const usableW = pageW - 24;
  const weights =
    opts.colWeights && opts.colWeights.length === opts.columns.length
      ? opts.colWeights
      : opts.columns.map(() => 1);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const colWidths = weights.map((w) => (w / weightSum) * usableW);
  const colStarts: number[] = [];
  let accX = 12;
  for (const w of colWidths) {
    colStarts.push(accX);
    accX += w;
  }

  const drawHeader = (startY: number) => {
    doc.setFillColor(...ROSE_TINT);
    doc.setDrawColor(...MAROON);
    doc.setLineWidth(0.35);
    doc.rect(12, startY, usableW, 8.2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...MAROON_DARK);
    opts.columns.forEach((col, i) => {
      doc.text(String(col), colStarts[i] + 2, startY + 5.4, {
        maxWidth: colWidths[i] - 3.5,
      });
    });
    return startY + 8.2;
  };

  y = drawHeader(y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_INK);

  opts.rows.forEach((row, rIdx) => {
    const wrappedCells = row.map((cell, cIdx) =>
      doc.splitTextToSize(String(cell ?? "—"), Math.max(8, colWidths[cIdx] - 4))
    );
    const maxLines = Math.max(1, ...wrappedCells.map((lines) => lines.length));
    const rowH = Math.max(7.2, maxLines * 3.8 + 3.4);

    if (y + rowH > 276) {
      doc.addPage();
      y = drawHeader(14);
    }

    if (rIdx % 2 === 1) {
      doc.setFillColor(...CREAM);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.setDrawColor(235, 224, 228);
    doc.setLineWidth(0.2);
    doc.rect(12, y, usableW, rowH, "FD");

    wrappedCells.forEach((lines, cIdx) => {
      doc.setTextColor(...SLATE_INK);
      doc.text(lines, colStarts[cIdx] + 2, y + 4.5);
    });
    y += rowH;
  });

  if (opts.footerLines && opts.footerLines.length > 0) {
    y += 5;
    if (y + opts.footerLines.length * 5.8 > 276) {
      doc.addPage();
      y = 18;
    }
    const boxH = opts.footerLines.length * 5.6 + 4.5;
    doc.setFillColor(...ROSE_TINT);
    doc.setDrawColor(...MAROON);
    doc.setLineWidth(0.35);
    doc.roundedRect(12, y - 3, usableW, boxH, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...MAROON_DARK);
    opts.footerLines.forEach((f) => {
      doc.text(f, 15, y + 1.6);
      y += 5.6;
    });
  }

  drawFooterPages(doc, opts.schoolName || "Dilip Central Academy");
  const outName = opts.filename.endsWith(".pdf") ? opts.filename : `${opts.filename}.pdf`;
  doc.save(outName);
  trackClientActivity({
    action: "PDF_DOWNLOADED",
    entity: "Document",
    entityId: outName,
    details: `Downloaded PDF "${opts.title}" (${outName}, ${opts.rows.length} row(s))`,
  });
}

export interface FeeReceiptPdfOptions {
  schoolName: string;
  address?: string;
  udiseCode?: string;
  phone?: string;
  invoiceNo: string;
  receiptNo: string;
  studentName: string;
  fatherName?: string | null;
  admissionNo: string;
  className: string;
  title: string;
  items?: Array<{ head: string; amount: number }>;
  grossAmount: number;
  discount: number;
  lateFine: number;
  paidAmount: number;
  totalPaidOnInvoice?: number;
  balance: number;
  method: string;
  reference?: string | null;
  paidAt: string;
  /** extra money from this receipt that went to the student's advance wallet */
  advanceCredited?: number;
  /** "REVERSED" prints the receipt marked CANCELLED */
  status?: string;
  reverseReason?: string | null;
  accountantSignatureSnapshot?: string | null;
}

export async function downloadFeeReceiptPdf(opts: FeeReceiptPdfOptions) {
  const extra = Math.round((opts.advanceCredited || 0) * 100) / 100;
  const received = Math.round((opts.paidAmount + extra) * 100) / 100;
  const [crest, sigs] = await Promise.all([
    getCrestAsset(),
    opts.accountantSignatureSnapshot !== undefined && opts.accountantSignatureSnapshot !== null
      ? Promise.resolve({ principalSignature: "", accountantSignature: opts.accountantSignatureSnapshot })
      : getSignatures(),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const copies = ["PARENT / STUDENT COPY", "SCHOOL OFFICE / ACCOUNTS COPY"];

  copies.forEach((copyLabel, idx) => {
    const top = idx === 0 ? 7.5 : 151.5;

    // Outer Royal Maroon + Gold Voucher Frame
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...MAROON);
    doc.setLineWidth(0.55);
    doc.rect(10, top, 190, 134.5, "FD");
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.2);
    doc.rect(11.3, top + 1.3, 187.4, 131.9);

    // Header Band
    doc.setFillColor(...MAROON);
    doc.rect(10, top, 190, 21.5, "F");
    doc.setFillColor(...GOLD_BRIGHT);
    doc.rect(10, top + 21.5, 190, 1, "F");

    drawCrestBadge(doc, crest, 13.5, top + 2.5, 16.5, true);

    const headX = crest ? 33.5 : 14;
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(opts.schoolName.toUpperCase(), headX, top + 7.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(253, 232, 238);
    doc.text(
      opts.address || "Mandu, District - Ramgarh, Jharkhand - 825316 · Light of Knowledge",
      headX,
      top + 12.5
    );
    doc.text(
      `UDISE: ${opts.udiseCode || "20241204507"} · Tel: ${opts.phone || "+91-7352164288"} · dilipcentralacademy.tech`,
      headX,
      top + 17.5
    );

    // Copy Ribbon Badge
    doc.setFillColor(...MAROON_DARK);
    doc.setDrawColor(...GOLD_BRIGHT);
    doc.setLineWidth(0.3);
    doc.roundedRect(146, top + 4.5, 50, 11.5, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...GOLD_TEXT);
    doc.text("OFFICIAL FEE RECEIPT", 171, top + 9, { align: "center" });
    doc.setFontSize(6.8);
    doc.setTextColor(255, 255, 255);
    doc.text(copyLabel, 171, top + 13.5, { align: "center" });

    // Metadata Info Box
    let y = top + 24.5;
    doc.setFillColor(...CREAM);
    doc.setDrawColor(...BORDER_ROSE);
    doc.setLineWidth(0.25);
    doc.roundedRect(13.5, y, 183, 17.5, 1.2, 1.2, "FD");

    doc.setTextColor(...SLATE_INK);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text(`Receipt No: ${opts.receiptNo}`, 16.5, y + 5);
    doc.text(`Invoice No: ${opts.invoiceNo}`, 88, y + 5);
    doc.text(`Date: ${formatDateTime(opts.paidAt)}`, 193.5, y + 5, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.text(
      `Student: ${opts.studentName}${opts.fatherName ? ` (S/D/o ${opts.fatherName})` : ""}`,
      16.5,
      y + 10.2
    );
    doc.setFont("helvetica", "bold");
    doc.text(`Adm: ${opts.admissionNo} | ${opts.className}`, 193.5, y + 10.2, {
      align: "right",
    });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`Payment Mode: ${opts.method}`, 16.5, y + 15);
    doc.text(`Ref / UTR / Cheque: ${opts.reference || "School Fee Counter"}`, 88, y + 15);

    // Fee Particulars Table
    y += 20;
    doc.setFillColor(...ROSE_TINT);
    doc.setDrawColor(...MAROON);
    doc.setLineWidth(0.3);
    doc.rect(13.5, y, 183, 6.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(...MAROON_DARK);
    doc.text("Fee Particulars / Component Breakdown", 16.5, y + 4.4);
    doc.text("Amount (INR)", 193.5, y + 4.4, { align: "right" });

    y += 9.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_INK);
    const lines =
      opts.items && opts.items.length > 0
        ? opts.items
        : [{ head: opts.title, amount: opts.grossAmount }];

    const maxVisible = 6;
    const displayLines = lines.slice(0, maxVisible);
    displayLines.forEach((line, lIdx) => {
      if (lIdx % 2 === 1) {
        doc.setFillColor(...CREAM);
        doc.rect(13.5, y - 3.3, 183, 4.6, "F");
      }
      doc.setTextColor(...SLATE_INK);
      doc.text(line.head.slice(0, 74), 16.5, y);
      doc.text(inrPdf(line.amount), 193.5, y, { align: "right" });
      y += 4.6;
    });
    if (lines.length > maxVisible) {
      const rest = lines.slice(maxVisible).reduce((s, x) => s + x.amount, 0);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(`+ ${lines.length - maxVisible} additional fee head(s)`, 16.5, y);
      doc.text(inrPdf(rest), 193.5, y, { align: "right" });
      y += 4.6;
    }

    if (opts.discount > 0) {
      doc.setTextColor(5, 150, 105);
      doc.text("Concession / Sibling / RTE Waiver", 16.5, y);
      doc.text(`- ${inrPdf(opts.discount)}`, 193.5, y, { align: "right" });
      y += 4.6;
    }
    if (opts.lateFine > 0) {
      doc.setTextColor(180, 83, 9);
      doc.text("Late Payment Fine", 16.5, y);
      doc.text(`+ ${inrPdf(opts.lateFine)}`, 193.5, y, { align: "right" });
      y += 4.6;
    }

    // Highlighted Received Box (Full Width)
    const sumY = Math.max(y + 1.5, top + 90.5);
    doc.setFillColor(...CREAM);
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.35);
    doc.roundedRect(13.5, sumY, 183, 24.5, 1.5, 1.5, "FD");

    doc.setTextColor(...MAROON_DARK);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text("Amount Received Now:", 16.5, sumY + 5.8);
    doc.setTextColor(6, 95, 70);
    doc.setFontSize(10.5);
    doc.text(inrPdf(received), 60, sumY + 5.8);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(...SLATE_INK);
    if (extra > 0) {
      doc.text(
        `(${inrPdf(opts.paidAmount)} applied + ${inrPdf(extra)} credited to Advance Wallet)`,
        96,
        sumY + 5.6,
        { maxWidth: 96 }
      );
    }

    doc.text(
      `Balance Due: ${inrPdf(opts.balance)}${
        typeof opts.totalPaidOnInvoice === "number"
          ? `   |   Cumulative Paid: ${inrPdf(opts.totalPaidOnInvoice)}`
          : ""
      }`,
      16.5,
      sumY + 12
    );

    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `In Words: ${numberToIndianWords(received)}`,
      16.5,
      sumY + 17.5,
      { maxWidth: 176 }
    );

    // Signature Strip
    drawSignatureAboveLine(doc, sigs.accountantSignature, 38, top + 123.5, 36, 10);
    doc.setDrawColor(...BORDER_ROSE);
    doc.line(14, top + 123.5, 62, top + 123.5);
    doc.line(130, top + 123.5, 174, top + 123.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_INK);
    doc.text("Cashier / Accountant Signature", 14, top + 128);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text("Computer-verified receipt", 95, top + 128, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_INK);
    doc.text("Authorized School Seal", 174, top + 128, { align: "right" });

    if (opts.status === "REVERSED") {
      doc.setTextColor(220, 38, 38);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(34);
      doc.text("CANCELLED", 105, top + 76, { align: "center", angle: 18 });
      doc.setFontSize(8);
      doc.text(`Reason: ${(opts.reverseReason || "").slice(0, 80)}`, 105, top + 85, {
        align: "center",
      });
      doc.setTextColor(...SLATE_INK);
    }

    if (idx === 0) {
      doc.setDrawColor(...SLATE_MUTED);
      doc.setLineDashPattern([2, 2], 0);
      doc.line(10, 146.5, 200, 146.5);
      doc.setLineDashPattern([], 0);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(...SLATE_MUTED);
      doc.text("--- DETACH HERE ---", 105, 145.6, { align: "center" });
    }
  });

  doc.save(`Fee_Receipt_${opts.receiptNo}.pdf`);
  trackClientActivity({
    action: "FEE_RECEIPT_DOWNLOADED",
    entity: "Payment",
    entityId: opts.receiptNo,
    details: `Downloaded A4 Fee Receipt PDF ${opts.receiptNo} for ${opts.studentName} (${opts.admissionNo}) — ${inrPdf(received)}`,
  });
}

/**
 * Generates a continuous-roll Thermal POS PDF (58mm or 80mm wide) tuned for cheap
 * ESC/POS Bluetooth & USB thermal roller printers (pure #000 ink, crisp lines, zero roll waste).
 */
export async function downloadThermalFeeReceiptPdf(
  opts: FeeReceiptPdfOptions & { paperWidthMm?: 58 | 80 }
) {
  const widthMm = opts.paperWidthMm === 80 ? 80 : 58;
  const pad = widthMm === 80 ? 4 : 3;
  const usableW = widthMm - pad * 2;
  const cx = widthMm / 2;
  const extra = Math.round((opts.advanceCredited || 0) * 100) / 100;
  const received = Math.round((opts.paidAmount + extra) * 100) / 100;

  const crest = await getCrestAsset();

  const rawItems =
    opts.items && opts.items.length > 0
      ? opts.items
      : [{ head: opts.title, amount: opts.grossAmount }];

  const estLinesHeight =
    rawItems.length * 6.5 +
    (opts.discount > 0 ? 5 : 0) +
    (opts.lateFine > 0 ? 5 : 0) +
    (extra > 0 ? 7 : 0);
  const words = `In Words: ${numberToIndianWords(received)}`;
  const estHeightMm = Math.max(105, Math.ceil(106 + estLinesHeight));

  const doc = new jsPDF({
    unit: "mm",
    format: [widthMm, estHeightMm],
  });

  let y = 4;
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);

  if (crest) {
    const logoSize = widthMm === 80 ? 14 : 11;
    doc.addImage(crest.dataUrl, crest.format, cx - logoSize / 2, y, logoSize, logoSize);
    y += logoSize + 2;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(widthMm === 80 ? 10 : 8.5);
  doc.text(opts.schoolName.toUpperCase(), cx, y, { align: "center", maxWidth: usableW });
  y += 4;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(widthMm === 80 ? 7 : 6.2);
  doc.text("Mandu, Ramgarh (JH) - 825316", cx, y, { align: "center" });
  y += 3.3;
  doc.text(
    `UDISE: ${opts.udiseCode || "20241204507"} | ${opts.phone || "+91-7352164288"}`,
    cx,
    y,
    { align: "center", maxWidth: usableW }
  );
  y += 3.5;

  doc.setLineDashPattern([1, 1], 0);
  doc.line(pad, y, widthMm - pad, y);
  doc.setLineDashPattern([], 0);
  y += 4;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(widthMm === 80 ? 9 : 7.8);
  doc.text(opts.status === "REVERSED" ? "FEE RECEIPT [CANCELLED]" : "FEE RECEIPT", cx, y, {
    align: "center",
  });
  y += 4.2;

  doc.setFont("courier", "bold");
  doc.setFontSize(widthMm === 80 ? 7.5 : 6.5);
  doc.text(`Rcpt: ${opts.receiptNo}`, pad, y);
  y += 3.6;
  doc.setFont("courier", "normal");
  doc.text(`Inv : ${opts.invoiceNo}`, pad, y);
  y += 3.6;
  doc.text(`Date: ${formatDateTime(opts.paidAt)}`, pad, y);
  y += 4;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(widthMm === 80 ? 8 : 7);
  const stuLines = doc.splitTextToSize(`Student: ${opts.studentName}`, usableW);
  doc.text(stuLines, pad, y);
  y += stuLines.length * 3.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(widthMm === 80 ? 7.2 : 6.4);
  if (opts.fatherName) {
    doc.text(`S/D/o: ${opts.fatherName}`, pad, y, { maxWidth: usableW });
    y += 3.4;
  }
  doc.text(`Adm: ${opts.admissionNo} | ${opts.className}`, pad, y, { maxWidth: usableW });
  y += 3.4;
  doc.text(
    `Mode: ${opts.method}${opts.reference ? ` (${opts.reference})` : ""}`,
    pad,
    y,
    { maxWidth: usableW }
  );
  y += 3.5;

  doc.setLineDashPattern([1, 1], 0);
  doc.line(pad, y, widthMm - pad, y);
  doc.setLineDashPattern([], 0);
  y += 3.8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(widthMm === 80 ? 7.5 : 6.6);
  doc.text("PARTICULARS", pad, y);
  doc.text("AMT", widthMm - pad, y, { align: "right" });
  y += 1.5;
  doc.setLineWidth(0.25);
  doc.line(pad, y, widthMm - pad, y);
  y += 3.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(widthMm === 80 ? 7.4 : 6.4);
  const itemMaxW = usableW - (widthMm === 80 ? 22 : 16);
  rawItems.forEach((line) => {
    const wrapped = doc.splitTextToSize(line.head, itemMaxW);
    doc.text(wrapped, pad, y);
    doc.text(inrPdf(line.amount), widthMm - pad, y, { align: "right" });
    y += Math.max(3.6, wrapped.length * 3.2 + 0.6);
  });

  if (opts.discount > 0) {
    doc.text("Waiver / Concession", pad, y);
    doc.text(`-${inrPdf(opts.discount)}`, widthMm - pad, y, { align: "right" });
    y += 3.8;
  }
  if (opts.lateFine > 0) {
    doc.text("Late Fine", pad, y);
    doc.text(`+${inrPdf(opts.lateFine)}`, widthMm - pad, y, { align: "right" });
    y += 3.8;
  }

  doc.setLineDashPattern([1, 1], 0);
  doc.line(pad, y, widthMm - pad, y);
  doc.setLineDashPattern([], 0);
  y += 4.5;

  doc.setLineWidth(0.4);
  doc.rect(pad, y - 3.3, usableW, 6.2, "D");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(widthMm === 80 ? 9 : 7.8);
  doc.text("PAID:", pad + 1.5, y + 1);
  doc.text(inrPdf(received), widthMm - pad - 1.5, y + 1, { align: "right" });
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(widthMm === 80 ? 7 : 6.2);
  if (extra > 0) {
    const advLines = doc.splitTextToSize(
      `Includes ${inrPdf(extra)} advance wallet credit`,
      usableW
    );
    doc.text(advLines, pad, y);
    y += advLines.length * 3.2;
  }
  doc.text(`Balance Due: ${inrPdf(opts.balance)}`, pad, y);
  y += 3.6;

  doc.setFont("helvetica", "italic");
  doc.setFontSize(widthMm === 80 ? 6.8 : 5.9);
  const wLines = doc.splitTextToSize(words, usableW);
  doc.text(wLines, pad, y);
  y += wLines.length * 3 + 3;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(widthMm === 80 ? 7 : 6);
  doc.text("Thank You! · Computer Verified Receipt", cx, y, { align: "center" });

  doc.save(`POS_${widthMm}mm_Receipt_${opts.receiptNo}.pdf`);
  trackClientActivity({
    action: "FEE_RECEIPT_DOWNLOADED",
    entity: "Payment",
    entityId: opts.receiptNo,
    details: `Downloaded ${widthMm}mm POS Fee Receipt PDF ${opts.receiptNo} for ${opts.studentName} (${opts.admissionNo}) — ${inrPdf(received)}`,
  });
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Direct 1-click browser print formatted for 58mm or 80mm thermal POS rollers.
 * Sends clean high-contrast monochrome HTML inside an isolated hidden iframe so
 * cheap thermal printers cut right at the bottom with zero wasted paper roll.
 */
export async function printThermalFeeReceipt(
  opts: FeeReceiptPdfOptions & { paperWidthMm?: 58 | 80 }
) {
  if (typeof window === "undefined") return;
  const widthMm = opts.paperWidthMm === 80 ? 80 : 58;
  const printW = widthMm === 80 ? "74mm" : "53mm";
  const extra = Math.round((opts.advanceCredited || 0) * 100) / 100;
  const received = Math.round((opts.paidAmount + extra) * 100) / 100;
  const crest = await getCrestAsset();

  const rawItems =
    opts.items && opts.items.length > 0
      ? opts.items
      : [{ head: opts.title, amount: opts.grossAmount }];

  const rowsHtml = rawItems
    .map(
      (it) =>
        `<tr><td>${escHtml(it.head)}</td><td class="r">${escHtml(inrPdf(it.amount))}</td></tr>`
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>POS Receipt ${escHtml(opts.receiptNo)}</title>
<style>
  @page { size: ${widthMm}mm auto; margin: 2mm 1.5mm; }
  * { box-sizing: border-box; color: #000 !important; }
  body {
    width: ${printW};
    margin: 0 auto;
    font-family: "Courier New", Courier, monospace, sans-serif;
    font-size: ${widthMm === 80 ? "11px" : "9.5px"};
    line-height: 1.32;
    color: #000;
    background: #fff;
  }
  .c { text-align: center; }
  .b { font-weight: 700; }
  .logo { display: block; margin: 0 auto 4px; width: ${widthMm === 80 ? "44px" : "36px"}; height: auto; filter: grayscale(100%) contrast(150%); }
  .dash { border-top: 1px dashed #000; margin: 5px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 2px 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; font-weight: 600; padding-left: 4px; }
  .paid-box { border: 1.5px solid #000; padding: 4px 5px; margin: 5px 0; display: flex; justify-content: space-between; font-size: ${widthMm === 80 ? "13px" : "11px"}; font-weight: 800; }
  .cancelled { border: 2px solid #000; padding: 3px; text-align: center; font-weight: 800; margin: 4px 0; }
</style>
</head>
<body>
  ${crest ? `<img class="logo" src="${crest.dataUrl}" alt="Crest" />` : ""}
  <div class="c b" style="font-size:${widthMm === 80 ? "13px" : "11px"}">${escHtml(opts.schoolName.toUpperCase())}</div>
  <div class="c" style="font-size:9px">Mandu, Ramgarh, Jharkhand - 825316<br/>UDISE: ${escHtml(opts.udiseCode || "20241204507")} · ${escHtml(opts.phone || "+91-7352164288")}</div>
  <div class="dash"></div>
  <div class="c b">OFFICIAL FEE RECEIPT (${widthMm}mm POS)</div>
  ${opts.status === "REVERSED" ? `<div class="cancelled">CANCELLED / REVERSED</div>` : ""}
  <div><span class="b">Rcpt:</span> ${escHtml(opts.receiptNo)}</div>
  <div><span class="b">Inv :</span> ${escHtml(opts.invoiceNo)}</div>
  <div><span class="b">Date:</span> ${escHtml(formatDateTime(opts.paidAt))}</div>
  <div class="dash"></div>
  <div><span class="b">Student:</span> ${escHtml(opts.studentName)}</div>
  ${opts.fatherName ? `<div><span class="b">Parent :</span> ${escHtml(opts.fatherName)}</div>` : ""}
  <div><span class="b">Adm/Cls:</span> ${escHtml(opts.admissionNo)} · ${escHtml(opts.className)}</div>
  <div><span class="b">Mode   :</span> ${escHtml(opts.method)}${opts.reference ? ` (${escHtml(opts.reference)})` : ""}</div>
  <div class="dash"></div>
  <table>
    <thead><tr><td class="b">Particulars</td><td class="r b">Amount</td></tr></thead>
    <tbody>
      ${rowsHtml}
      ${opts.discount > 0 ? `<tr><td>Concession / Waiver</td><td class="r">-${escHtml(inrPdf(opts.discount))}</td></tr>` : ""}
      ${opts.lateFine > 0 ? `<tr><td>Late Fine</td><td class="r">+${escHtml(inrPdf(opts.lateFine))}</td></tr>` : ""}
    </tbody>
  </table>
  <div class="paid-box"><span>PAID NOW</span><span>${escHtml(inrPdf(received))}</span></div>
  ${extra > 0 ? `<div style="font-size:8.5px">Includes ${escHtml(inrPdf(extra))} to Advance Wallet</div>` : ""}
  <div><span class="b">Balance Due:</span> ${escHtml(inrPdf(opts.balance))}</div>
  <div style="font-size:8.5px;margin-top:2px">In Words: ${escHtml(numberToIndianWords(received))}</div>
  <div class="dash"></div>
  <div class="c" style="font-size:8.5px;margin-top:2px">Thank You · Verified School Counter Receipt</div>
  <div style="height:6mm"></div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  document.body.appendChild(iframe);

  const iDoc = iframe.contentWindow?.document;
  if (!iDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    await downloadThermalFeeReceiptPdf(opts);
    return;
  }

  iDoc.open();
  iDoc.write(html);
  iDoc.close();

  await new Promise<void>((resolve) => {
    const imgs = Array.from(iDoc.images);
    if (imgs.length === 0) return resolve();
    let left = imgs.length;
    const done = () => {
      left -= 1;
      if (left <= 0) resolve();
    };
    imgs.forEach((img) => {
      if (img.complete) done();
      else {
        img.onload = done;
        img.onerror = done;
      }
    });
    setTimeout(resolve, 1200);
  });

  iframe.contentWindow.focus();
  iframe.contentWindow.print();
  trackClientActivity({
    action: "POS_RECEIPT_PRINTED",
    entity: "Payment",
    entityId: opts.receiptNo,
    details: `Printed ${widthMm}mm Thermal POS Receipt ${opts.receiptNo} for ${opts.studentName} (${opts.admissionNo}) — ${inrPdf(received)}`,
  });
  setTimeout(() => {
    if (iframe.parentNode) document.body.removeChild(iframe);
  }, 4000);
}

export async function downloadStudentFeeStatementPdf(opts: {
  schoolName: string;
  session: string;
  studentName: string;
  admissionNo: string;
  className: string;
  transportRoute: string;
  advanceCredit: number;
  invoices: Array<{
    invoiceNo: string;
    title: string;
    dueDate: string;
    netAmount: number;
    paidAmount: number;
    balance: number;
    status: string;
  }>;
}) {
  const totalNet = opts.invoices.reduce((s, i) => s + i.netAmount, 0);
  const totalPaid = opts.invoices.reduce((s, i) => s + i.paidAmount, 0);
  const totalBal = opts.invoices.reduce((s, i) => s + i.balance, 0);

  await downloadPdfTable({
    filename: `Fee_Statement_${opts.admissionNo}.pdf`,
    schoolName: opts.schoolName,
    schoolSubtitle: `CONSOLIDATED ANNUAL FEE STATEMENT · SESSION ${opts.session} · UDISE: 20241204507`,
    title: `STUDENT FEE LEDGER — ${opts.studentName}`,
    meta: [
      `Admission No: ${opts.admissionNo}  |  Class: ${opts.className}  |  Bus Route: ${opts.transportRoute}`,
      `Advance Wallet Credit: ${inrPdf(opts.advanceCredit)}`,
    ],
    columns: ["Invoice No", "Particulars", "Due Date", "Net Payable", "Paid", "Balance", "Status"],
    colWeights: [1.4, 2.5, 1.2, 1.2, 1.2, 1.2, 1],
    rows: opts.invoices.map((i) => [
      i.invoiceNo,
      i.title,
      formatDate(i.dueDate),
      inrPdf(i.netAmount),
      inrPdf(i.paidAmount),
      inrPdf(i.balance),
      i.status,
    ]),
    footerLines: [
      `Total Net Billed: ${inrPdf(totalNet)}   |   Total Paid: ${inrPdf(totalPaid)}   |   Net Balance Due: ${inrPdf(totalBal)}`,
    ],
  });
}

export interface ReportCardPdfOptions {
  schoolName: string;
  tagline: string;
  address?: string;
  udiseCode: string;
  affiliationNo?: string;
  session: string;
  principalName: string;
  studentName: string;
  fatherName?: string | null;
  motherName?: string | null;
  admissionNo?: string;
  rollNumber?: string | null;
  dob?: string | null;
  udisePen?: string | null;
  className: string;
  totalObtained: number;
  totalMax: number;
  aggregatePct: number;
  division: string;
  overallStatus?: string;
  rows: Array<{
    subject: string;
    subjectCode?: string;
    exam: string;
    pattern?: string;
    maxMarks: number;
    passingMarks: number;
    obtainedDisplay: string;
    graceMarks?: number;
    totalMarksDisplay: string;
    grade: string;
    division: string;
    remarks: string;
  }>;
}

function renderReportCardOnDoc(
  doc: jsPDF,
  crest: CrestAsset | null,
  principalSignature: string,
  opts: ReportCardPdfOptions
) {
  const pageW = doc.internal.pageSize.getWidth();

  drawDoubleFrame(doc, 8, 2.4);

  // Header Banner
  doc.setFillColor(...MAROON);
  doc.rect(10.4, 10.4, 189.2, 33, "F");
  doc.setFillColor(...GOLD_BRIGHT);
  doc.rect(10.4, 43.4, 189.2, 1.3, "F");

  drawCrestBadge(doc, crest, 14.5, 14.2, 24, true);

  const centerX = crest ? 114 : 105;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16.5);
  doc.text(opts.schoolName.toUpperCase(), centerX, 20.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(253, 232, 238);
  doc.text(
    opts.address || "Mandu, District - Ramgarh, Jharkhand - 825316",
    centerX,
    26.2,
    { align: "center" }
  );
  doc.text(
    opts.affiliationNo?.trim()
      ? `${opts.tagline} · UDISE: ${opts.udiseCode} · Affiliation: ${opts.affiliationNo.trim()}`
      : `${opts.tagline} · UDISE: ${opts.udiseCode}`,
    centerX,
    31.5,
    { align: "center" }
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(
    `OFFICIAL PROGRESS REPORT CARD · ACADEMIC SESSION ${opts.session}`,
    centerX,
    39.2,
    { align: "center" }
  );

  // Student Details Box
  let y = 49;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER_ROSE);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, 182, 29, 1.5, 1.5, "FD");
  doc.setTextColor(...SLATE_INK);
  doc.setFontSize(8.5);

  doc.setFont("helvetica", "bold");
  doc.text("Student Name:", 17, y + 6);
  doc.text("Admission No:", 112, y + 6);
  doc.setFont("helvetica", "normal");
  doc.text(opts.studentName, 44, y + 6);
  doc.text(opts.admissionNo || "—", 140, y + 6);

  doc.setFont("helvetica", "bold");
  doc.text("Father's Name:", 17, y + 12.5);
  doc.text("Class & Section:", 112, y + 12.5);
  doc.setFont("helvetica", "normal");
  doc.text(opts.fatherName || "—", 44, y + 12.5);
  doc.text(
    `${opts.className}${opts.rollNumber ? ` (Roll: ${opts.rollNumber})` : ""}`,
    140,
    y + 12.5
  );

  doc.setFont("helvetica", "bold");
  doc.text("Mother's Name:", 17, y + 19);
  doc.text("Date of Birth:", 112, y + 19);
  doc.setFont("helvetica", "normal");
  doc.text(opts.motherName || "—", 44, y + 19);
  doc.text(opts.dob ? formatDate(opts.dob) : "As per register", 140, y + 19);

  doc.setFont("helvetica", "bold");
  doc.text("UDISE+ PEN:", 17, y + 25.5);
  doc.text("Result Status:", 112, y + 25.5);
  doc.setFont("helvetica", "normal");
  doc.text(opts.udisePen || "—", 44, y + 25.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(
    opts.division === "Fail" ? 185 : 5,
    opts.division === "Fail" ? 28 : 150,
    opts.division === "Fail" ? 28 : 105
  );
  doc.text(
    opts.overallStatus ||
      (opts.division === "Fail" ? "NEEDS IMPROVEMENT" : `PASSED (${opts.division})`),
    140,
    y + 25.5
  );

  // Marks Table
  y += 34;
  const cols = [
    { label: "Subject", w: 40 },
    { label: "Examination", w: 34 },
    { label: "Max", w: 13 },
    { label: "Pass", w: 13 },
    { label: "Marks", w: 18 },
    { label: "Total", w: 16 },
    { label: "Grade", w: 14 },
    { label: "Division", w: 18 },
    { label: "Remarks", w: 16 },
  ];
  const starts: number[] = [];
  let cx = 14;
  cols.forEach((c) => {
    starts.push(cx);
    cx += c.w;
  });

  const drawMarksHeader = (hy: number) => {
    doc.setFillColor(...ROSE_TINT);
    doc.setDrawColor(...MAROON);
    doc.setLineWidth(0.35);
    doc.rect(14, hy, 182, 8.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...MAROON_DARK);
    cols.forEach((c, idx) => {
      doc.text(c.label, starts[idx] + 1.5, hy + 5.5);
    });
    return hy + 8.5;
  };

  y = drawMarksHeader(y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);

  opts.rows.forEach((r, rIdx) => {
    const subjLabel = r.subjectCode ? `${r.subject} (${r.subjectCode})` : r.subject;
    const examLabel = r.pattern ? `${r.exam} [${r.pattern}]` : r.exam;
    const cells = [
      subjLabel,
      examLabel,
      String(r.maxMarks),
      String(r.passingMarks),
      r.obtainedDisplay,
      r.totalMarksDisplay,
      r.grade,
      r.division,
      r.remarks,
    ];
    const wrapped = cells.map((txt, cIdx) =>
      doc.splitTextToSize(txt, cols[cIdx].w - 2.5)
    );
    const linesCount = Math.max(1, ...wrapped.map((w) => w.length));
    const rh = Math.max(7.5, linesCount * 3.8 + 3);
    if (y + rh > 235) {
      doc.addPage();
      drawDoubleFrame(doc, 8, 2.4);
      y = drawMarksHeader(16);
    }
    if (rIdx % 2 === 1) {
      doc.setFillColor(...CREAM);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.setDrawColor(...BORDER_ROSE);
    doc.setLineWidth(0.2);
    doc.rect(14, y, 182, rh, "FD");
    wrapped.forEach((wLines, cIdx) => {
      doc.setTextColor(...SLATE_INK);
      doc.text(wLines, starts[cIdx] + 1.5, y + 4.5);
    });
    y += rh;
  });

  // Grand Total Summary Bar
  doc.setFillColor(...MAROON);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.4);
  doc.rect(14, y, 182, 10, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(`GRAND TOTAL: ${opts.totalObtained} / ${opts.totalMax}`, 17, y + 6.5);
  doc.text(`AGGREGATE: ${opts.aggregatePct}%`, 105, y + 6.5, { align: "center" });
  doc.text(`DIVISION: ${opts.division}`, 193, y + 6.5, { align: "right" });

  // Grading Scale Box (Full Width)
  y += 15;
  if (y > 225) {
    doc.addPage();
    drawDoubleFrame(doc, 8, 2.4);
    y = 20;
  }
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER_ROSE);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, 182, 28, 1.5, 1.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...MAROON_DARK);
  doc.text("JAC & CBSE ASSESSMENT SCALE", 17, y + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    "CBSE 8-Point Scale: A1 (91-100) · A2 (81-90) · B1 (71-80) · B2 (61-70) · C1 (51-60) · C2 (41-50) · D (33-40) · E (<33 Needs Improvement)",
    17,
    y + 12.5,
    { maxWidth: 174 }
  );
  doc.text(
    "JAC Division Criteria: 1st Division >= 60%  |  2nd Division 45%-59%  |  3rd Division 33%-44%  |  AB = Absent",
    17,
    y + 21.5,
    { maxWidth: 174 }
  );

  // Official Signature Blocks
  const sigY = 266;
  drawSignatureAboveLine(doc, principalSignature, 171, sigY - 5, 38, 12);
  doc.setDrawColor(...BORDER_ROSE);
  doc.line(16, sigY - 5, 58, sigY - 5);
  doc.line(82, sigY - 5, 128, sigY - 5);
  doc.line(148, sigY - 5, 194, sigY - 5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_INK);
  doc.text("Class Teacher", 37, sigY, { align: "center" });
  doc.text("Controller of Examinations", 105, sigY, { align: "center" });
  doc.text(`Principal (${opts.principalName})`, 171, sigY, { align: "center" });

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    `Generated from ${opts.schoolName} ERP on ${formatDateTime(new Date())}`,
    pageW / 2,
    279,
    { align: "center" }
  );
}

export async function downloadReportCardPdf(opts: ReportCardPdfOptions) {
  const [crest, sigs] = await Promise.all([getCrestAsset(), getSignatures()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  renderReportCardOnDoc(doc, crest, sigs.principalSignature, opts);
  doc.save(`Report_Card_${opts.studentName.replace(/\s+/g, "_")}.pdf`);
  trackClientActivity({
    action: "REPORT_CARD_PDF_DOWNLOADED",
    entity: "Grade",
    entityId: opts.admissionNo,
    details: `Downloaded Report Card PDF for ${opts.studentName} (${opts.admissionNo}, ${opts.className})`,
  });
}

export async function downloadBatchReportCardsPdf(
  items: ReportCardPdfOptions[],
  filename = "Class_Report_Cards.pdf"
) {
  if (items.length === 0) return;
  const [crest, sigs] = await Promise.all([getCrestAsset(), getSignatures()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  items.forEach((item, idx) => {
    if (idx > 0) doc.addPage();
    renderReportCardOnDoc(doc, crest, sigs.principalSignature, item);
  });
  const outName = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  doc.save(outName);
  trackClientActivity({
    action: "REPORT_CARD_PDF_DOWNLOADED",
    entity: "Grade",
    entityId: outName,
    details: `Downloaded Batch Report Cards PDF "${outName}" (${items.length} student(s))`,
  });
}

export interface AdmitCardPdfOptions {
  schoolName: string;
  address?: string;
  udiseCode?: string;
  principalName?: string;
  session: string;
  studentName: string;
  fatherName?: string | null;
  motherName?: string | null;
  admissionNo?: string;
  className: string;
  rollNumber: string;
  photoDataUrl?: string | null;
  exams: Array<{
    subject: string;
    title: string;
    date: string;
    maxMarks: number;
    timing?: string;
  }>;
}

function renderAdmitCardOnDoc(
  doc: jsPDF,
  crest: CrestAsset | null,
  principalSignature: string,
  opts: AdmitCardPdfOptions
) {
  const pageW = doc.internal.pageSize.getWidth();

  drawDoubleFrame(doc, 8, 2.4);

  // Header
  doc.setFillColor(...MAROON);
  doc.rect(10.4, 10.4, 189.2, 29, "F");
  doc.setFillColor(...GOLD_BRIGHT);
  doc.rect(10.4, 39.4, 189.2, 1.3, "F");

  drawCrestBadge(doc, crest, 14, 13.5, 22, true);

  const centerX = crest ? 112 : 105;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15.5);
  doc.text(opts.schoolName.toUpperCase(), centerX, 19.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(253, 232, 238);
  doc.text(
    `${opts.address || "Mandu, District - Ramgarh, Jharkhand - 825316"} · UDISE: ${opts.udiseCode || "20241204507"}`,
    centerX,
    25.2,
    { align: "center" }
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(
    `EXAMINATION ADMIT CARD / HALL TICKET · SESSION ${opts.session}`,
    centerX,
    33.5,
    { align: "center" }
  );

  // Candidate Details + Passport Photo Box
  let y = 45;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER_ROSE);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, 144, 42, 1.5, 1.5, "FD");
  doc.setDrawColor(...MAROON);
  doc.setLineDashPattern([1.5, 1.5], 0);
  doc.roundedRect(162, y, 34, 42, 1.5, 1.5, "D");
  doc.setLineDashPattern([], 0);

  if (!drawPhotoInBox(doc, opts.photoDataUrl, 163.5, y + 1.5, 31, 39)) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...MAROON_DARK);
    doc.text("AFFIX PASSPORT", 179, y + 18.5, { align: "center" });
    doc.text("SIZE PHOTO", 179, y + 23, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_MUTED);
    doc.text("(Principal Attested)", 179, y + 28, { align: "center" });
  }

  doc.setTextColor(...SLATE_INK);
  doc.setFontSize(8.5);
  const rowsInfo = [
    ["Candidate Name:", opts.studentName],
    [
      "Father's / Mother's:",
      `${opts.fatherName || "—"}${opts.motherName ? ` / ${opts.motherName}` : ""}`,
    ],
    ["Admission No / Roll:", `${opts.admissionNo || "—"}   |   Roll No: ${opts.rollNumber}`],
    ["Class / Section:", opts.className],
    ["Examination Centre:", `${opts.schoolName}, Mandu, Ramgarh`],
  ];
  rowsInfo.forEach(([k, v], i) => {
    doc.setFont("helvetica", "bold");
    doc.text(k, 17, y + 7 + i * 7.2);
    doc.setFont("helvetica", "normal");
    doc.text(v, 54, y + 7 + i * 7.2, { maxWidth: 100 });
  });

  // Exam Timetable
  y += 49;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...MAROON_DARK);
  doc.text("EXAMINATION SCHEDULE & INVIGILATION SHEET", 14, y);
  y += 3;

  const acCols = [
    { label: "S.No", w: 12 },
    { label: "Date", w: 28 },
    { label: "Subject", w: 42 },
    { label: "Examination / Term", w: 42 },
    { label: "Time Slot", w: 26 },
    { label: "Max", w: 12 },
    { label: "Invigilator Sign", w: 20 },
  ];
  const acStarts: number[] = [];
  let ax = 14;
  acCols.forEach((c) => {
    acStarts.push(ax);
    ax += c.w;
  });

  doc.setFillColor(...ROSE_TINT);
  doc.setDrawColor(...MAROON);
  doc.setLineWidth(0.3);
  doc.rect(14, y, 182, 8, "FD");
  doc.setFontSize(7.5);
  doc.setTextColor(...MAROON_DARK);
  acCols.forEach((c, idx) => {
    doc.text(c.label, acStarts[idx] + 1.5, y + 5.2);
  });
  y += 8;

  doc.setFont("helvetica", "normal");
  opts.exams.forEach((ex, i) => {
    const rh = 9;
    doc.setFillColor(i % 2 === 1 ? CREAM[0] : 255, i % 2 === 1 ? CREAM[1] : 255, i % 2 === 1 ? CREAM[2] : 255);
    doc.setDrawColor(...BORDER_ROSE);
    doc.rect(14, y, 182, rh, "FD");
    doc.setTextColor(...SLATE_INK);
    const vals = [
      String(i + 1),
      formatDate(ex.date),
      ex.subject,
      ex.title,
      ex.timing || "09:30-12:30",
      String(ex.maxMarks),
      "_________",
    ];
    vals.forEach((v, ci) => {
      doc.text(v, acStarts[ci] + 1.5, y + 5.8, { maxWidth: acCols[ci].w - 3 });
    });
    y += rh;
  });

  // Instructions Box (Full Width)
  y += 8;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER_ROSE);
  doc.roundedRect(14, y, 182, 35, 1.5, 1.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...MAROON_DARK);
  doc.text("IMPORTANT INSTRUCTIONS TO CANDIDATES", 17, y + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_MUTED);
  const rules = [
    "1. Report to the Examination Hall at least 15 minutes prior to the scheduled time.",
    "2. Carry your School ID Card and valid Admit Card daily; entry without Admit Card is prohibited.",
    "3. Electronic gadgets, calculators, smartwatches, and textual material are strictly forbidden.",
    "4. Maintain strict discipline; unfair means will result in cancellation of the paper.",
  ];
  rules.forEach((line, idx) => {
    doc.text(line, 17, y + 12.5 + idx * 5.5, { maxWidth: 174 });
  });

  const sigY = 264;
  drawSignatureAboveLine(doc, principalSignature, 171, sigY - 5, 38, 12);
  doc.setDrawColor(...BORDER_ROSE);
  doc.line(16, sigY - 5, 62, sigY - 5);
  doc.line(80, sigY - 5, 130, sigY - 5);
  doc.line(148, sigY - 5, 194, sigY - 5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_INK);
  doc.text("Signature of Candidate", 39, sigY, { align: "center" });
  doc.text("Controller of Examinations", 105, sigY, { align: "center" });
  doc.text(`Principal (${opts.principalName || "Seal"})`, 171, sigY, { align: "center" });

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    `Issued electronically by ${opts.schoolName} · Light of Knowledge`,
    pageW / 2,
    279,
    { align: "center" }
  );
}

export async function downloadAdmitCardPdf(opts: AdmitCardPdfOptions) {
  const [crest, sigs] = await Promise.all([getCrestAsset(), getSignatures()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  renderAdmitCardOnDoc(doc, crest, sigs.principalSignature, opts);
  doc.save(`Admit_Card_${opts.studentName.replace(/\s+/g, "_")}.pdf`);
  trackClientActivity({
    action: "ADMIT_CARD_PDF_DOWNLOADED",
    entity: "Exam",
    entityId: opts.admissionNo || opts.studentName,
    details: `Downloaded Admit Card PDF for ${opts.studentName} (${opts.admissionNo || opts.className}, ${opts.session})`,
  });
}

export async function downloadBatchAdmitCardsPdf(
  items: AdmitCardPdfOptions[],
  filename = "Class_Admit_Cards.pdf"
) {
  if (items.length === 0) return;
  const [crest, sigs] = await Promise.all([getCrestAsset(), getSignatures()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  items.forEach((item, idx) => {
    if (idx > 0) doc.addPage();
    renderAdmitCardOnDoc(doc, crest, sigs.principalSignature, item);
  });
  const outName = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  doc.save(outName);
  trackClientActivity({
    action: "ADMIT_CARD_PDF_DOWNLOADED",
    entity: "Exam",
    entityId: outName,
    details: `Downloaded Batch Admit Cards PDF "${outName}" (${items.length} student(s))`,
  });
}

export async function downloadCertificatePdf(opts: {
  schoolName: string;
  address: string;
  udiseCode: string;
  affiliationNo: string;
  certificateNo: string;
  type: string;
  studentName: string;
  fatherName: string;
  motherName: string;
  admissionNo: string;
  udisePen: string;
  className: string;
  category?: string;
  dob: string;
  conduct: string;
  reason: string;
  feeCleared: boolean;
  includeFeeStatus?: boolean;
  issuedAt: string;
  issuedByName: string;
  principalSignatureSnapshot?: string | null;
}) {
  const [crest, sigs] = await Promise.all([
    getCrestAsset(),
    opts.principalSignatureSnapshot !== undefined && opts.principalSignatureSnapshot !== null
      ? Promise.resolve({ principalSignature: opts.principalSignatureSnapshot, accountantSignature: "" })
      : getSignatures(),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  drawDoubleFrame(doc, 9.5, 2.8);

  // Subtle Top Cream Header Parchment Strip
  doc.setFillColor(...CREAM);
  doc.rect(12.3, 12.3, 185.4, 52, "F");

  drawCrestBadge(doc, crest, 92.5, 15.5, 25, true);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17.5);
  doc.setTextColor(...MAROON);
  doc.text(opts.schoolName.toUpperCase(), 105, crest ? 48.5 : 28, {
    align: "center",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.2);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(opts.address, 105, crest ? 54.5 : 35, { align: "center" });
  doc.text(
    opts.affiliationNo?.trim()
      ? `UDISE Code: ${opts.udiseCode}   |   Affiliation No: ${opts.affiliationNo.trim()}   |   Light of Knowledge`
      : `UDISE Code: ${opts.udiseCode}   |   Light of Knowledge`,
    105,
    crest ? 60.2 : 41,
    { align: "center" }
  );

  const badgeY = crest ? 67.5 : 49;
  doc.setFillColor(...MAROON);
  doc.setDrawColor(...GOLD_BRIGHT);
  doc.setLineWidth(0.5);
  doc.roundedRect(44, badgeY, 122, 11, 2, 2, "FD");
  doc.setTextColor(...GOLD_TEXT);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  const heading =
    opts.type === "TRANSFER"
      ? "TRANSFER CERTIFICATE (T.C.)"
      : opts.type === "BONAFIDE"
      ? "BONAFIDE STUDENT CERTIFICATE"
      : opts.type === "CHARACTER"
      ? "CHARACTER & CONDUCT CERTIFICATE"
      : "FEE CLEARANCE CERTIFICATE";
  doc.text(heading, 105, badgeY + 7.2, { align: "center" });

  doc.setTextColor(...SLATE_INK);
  doc.setFontSize(9.8);
  const refY = badgeY + 19.5;
  doc.text(`Certificate No: ${opts.certificateNo}`, 20, refY);
  doc.text(`Issue Date: ${formatDateTime(opts.issuedAt)}`, 190, refY, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.3);
  const bodyY = refY + 11;
  const lines = doc.splitTextToSize(
    `This is to certify that ${opts.studentName}, Son/Daughter of Shri ${opts.fatherName} and Smt. ${opts.motherName}, bearing Admission No. ${opts.admissionNo} (UDISE+ PEN: ${opts.udisePen}), is/was a bonafide student of ${opts.className} at ${opts.schoolName}.`,
    170
  );
  doc.text(lines, 20, bodyY);

  let y = bodyY + lines.length * 6.2 + 7;
  const rows: Array<[string, string]> = [
    ["Name of the Pupil", opts.studentName],
    ["Father's / Mother's Name", `${opts.fatherName} / ${opts.motherName}`],
    ["Admission No & UDISE+ PEN", `${opts.admissionNo} · PEN: ${opts.udisePen}`],
    ["Nationality & Category", `Indian · ${opts.category || "GENERAL"}`],
    ["Date of Birth (Register)", opts.dob],
    ["Class Last / Currently Studied", opts.className],
    ["General Character & Conduct", opts.conduct],
    ...(opts.includeFeeStatus || opts.type === "FEE_PAID"
      ? ([
          [
            "School Fee Dues Status",
            opts.feeCleared
              ? "Cleared in Full (No Dues)"
              : "Pending (issued under Owner/Admin override)",
          ],
        ] as Array<[string, string]>)
      : []),
    ["Purpose / Reason", opts.reason],
  ];
  const particulars = rows.map((r, i): [string, string] => [`${i + 1}. ${r[0]}`, r[1]]);

  particulars.forEach(([k, v], idx) => {
    doc.setFillColor(
      idx % 2 === 1 ? CREAM[0] : 255,
      idx % 2 === 1 ? CREAM[1] : 255,
      idx % 2 === 1 ? CREAM[2] : 255
    );
    doc.setDrawColor(...BORDER_ROSE);
    doc.setLineWidth(0.25);
    doc.rect(20, y, 170, 8.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...MAROON_DARK);
    doc.text(k, 23, y + 5.7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...SLATE_INK);
    doc.text(v, 90, y + 5.7, { maxWidth: 97 });
    y += 8.5;
  });

  drawSignatureAboveLine(doc, sigs.principalSignature, 168, 261, 40, 13);
  doc.setDrawColor(...BORDER_ROSE);
  doc.line(20, 261, 64, 261);
  doc.line(83, 261, 127, 261);
  doc.line(146, 261, 190, 261);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.2);
  doc.setTextColor(...SLATE_INK);
  doc.text("Prepared By (Office)", 42, 266, { align: "center" });
  doc.text("School Seal", 105, 266, { align: "center" });
  doc.text(`Principal (${opts.issuedByName})`, 168, 266, { align: "center" });

  doc.save(`${opts.type}_${opts.certificateNo.replace(/\//g, "-")}.pdf`);
  trackClientActivity({
    action: "CERTIFICATE_PDF_DOWNLOADED",
    entity: "Certificate",
    entityId: opts.certificateNo,
    details: `Downloaded ${opts.type} Certificate PDF ${opts.certificateNo} for ${opts.studentName} (${opts.admissionNo})`,
  });
}

export async function downloadPayslipPdf(opts: {
  schoolName: string;
  address?: string;
  udiseCode?: string;
  employeeId: string;
  staffName: string;
  designation?: string;
  department?: string;
  bankAccount?: string | null;
  ifscCode?: string | null;
  panNumber?: string | null;
  clBalance?: number;
  slBalance?: number;
  month: string;
  basic: number;
  da: number;
  hra: number;
  epf: number;
  pt: number;
  tds: number;
  lop?: number;
  netPay: number;
  status: string;
}) {
  const [crest, sigs] = await Promise.all([getCrestAsset(), getSignatures()]);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setDrawColor(...MAROON);
  doc.setLineWidth(0.75);
  doc.rect(12, 12, 186, 178);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.25);
  doc.rect(13.5, 13.5, 183, 175);

  doc.setFillColor(...MAROON);
  doc.rect(12, 12, 186, 27, "F");
  doc.setFillColor(...GOLD_BRIGHT);
  doc.rect(12, 39, 186, 1.2, "F");

  drawCrestBadge(doc, crest, 16, 15, 21, true);

  const headX = crest ? 42 : 17;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.8);
  doc.text(opts.schoolName.toUpperCase(), headX, 21.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(253, 232, 238);
  doc.text(
    opts.address ||
      `Mandu, District - Ramgarh, Jharkhand - 825316 · UDISE: ${opts.udiseCode || "20241204507"}`,
    headX,
    27.2
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(
    `STATUTORY SALARY PAYSLIP · MONTH: ${opts.month} (${opts.status})`,
    headX,
    34.2
  );

  // Employee Details
  let y = 45.5;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER_ROSE);
  doc.setLineWidth(0.3);
  doc.rect(16, y, 178, 24, "FD");
  doc.setTextColor(...SLATE_INK);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text("Employee:", 19, y + 6.5);
  doc.text("Employee ID:", 112, y + 6.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${opts.staffName} (${opts.designation || "Faculty"})`, 42, y + 6.5);
  doc.text(opts.employeeId, 138, y + 6.5);

  doc.setFont("helvetica", "bold");
  doc.text("Department:", 19, y + 13.5);
  doc.text("Bank / IFSC:", 112, y + 13.5);
  doc.setFont("helvetica", "normal");
  doc.text(opts.department || "Academics", 42, y + 13.5);
  doc.text(`${opts.bankAccount || "Registered"} / ${opts.ifscCode || "—"}`, 138, y + 13.5);

  doc.setFont("helvetica", "bold");
  doc.text("PAN Number:", 19, y + 20.5);
  doc.text("Leave Balance:", 112, y + 20.5);
  doc.setFont("helvetica", "normal");
  doc.text(opts.panNumber || "—", 42, y + 20.5);
  doc.text(`CL: ${opts.clBalance ?? "—"} · SL: ${opts.slBalance ?? "—"}`, 138, y + 20.5);

  // Side-by-side Earnings & Deductions Table
  y += 30;
  doc.setFillColor(...ROSE_TINT);
  doc.setDrawColor(...MAROON);
  doc.setLineWidth(0.3);
  doc.rect(16, y, 89, 8, "FD");
  doc.rect(105, y, 89, 8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...MAROON_DARK);
  doc.text("EARNINGS", 19, y + 5.5);
  doc.text("AMOUNT", 102, y + 5.5, { align: "right" });
  doc.text("DEDUCTIONS", 108, y + 5.5);
  doc.text("AMOUNT", 191, y + 5.5, { align: "right" });

  y += 8;
  const earnRows = [
    ["Basic Pay", inrPdf(opts.basic)],
    ["Dearness Allowance (DA)", inrPdf(opts.da)],
    ["House Rent Allowance (HRA)", inrPdf(opts.hra)],
    ...(opts.lop && opts.lop > 0 ? [["", ""]] : []),
  ];
  const dedRows = [
    ["Employee PF (EPF 12%)", inrPdf(opts.epf)],
    ["Jharkhand Prof. Tax (PT)", inrPdf(opts.pt)],
    ["Income Tax (TDS)", inrPdf(opts.tds)],
    ...(opts.lop && opts.lop > 0 ? [["Loss of Pay (LOP)", inrPdf(opts.lop)]] : []),
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  for (let i = 0; i < earnRows.length; i++) {
    doc.setDrawColor(...BORDER_ROSE);
    doc.rect(16, y, 89, 8, "D");
    doc.rect(105, y, 89, 8, "D");
    doc.setTextColor(...SLATE_INK);
    doc.text(earnRows[i][0], 19, y + 5.5);
    doc.text(earnRows[i][1], 102, y + 5.5, { align: "right" });
    doc.text(dedRows[i][0], 108, y + 5.5);
    doc.text(dedRows[i][1], 191, y + 5.5, { align: "right" });
    y += 8;
  }

  const gross = opts.basic + opts.da + opts.hra;
  const totalDed = opts.epf + opts.pt + opts.tds + (opts.lop || 0);
  doc.setFillColor(...CREAM);
  doc.rect(16, y, 89, 8.5, "FD");
  doc.rect(105, y, 89, 8.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...MAROON_DARK);
  doc.text("Gross Earnings", 19, y + 5.8);
  doc.text(inrPdf(gross), 102, y + 5.8, { align: "right" });
  doc.text("Total Deductions", 108, y + 5.8);
  doc.text(inrPdf(totalDed), 191, y + 5.8, { align: "right" });

  y += 14;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(16, y, 178, 20, 1.5, 1.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(6, 95, 70);
  doc.text(`NET PAYABLE: ${inrPdf(opts.netPay)}`, 20, y + 8);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.text(`In Words: ${numberToIndianWords(opts.netPay)}`, 20, y + 15, {
    maxWidth: 168,
  });

  drawSignatureAboveLine(doc, sigs.accountantSignature, 165, 174, 42, 12);
  doc.setDrawColor(...BORDER_ROSE);
  doc.line(20, 174, 65, 174);
  doc.line(130, 174, 190, 174);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_INK);
  doc.text("Employee Signature", 20, 180);
  doc.text("Owner / Admin / Accountant Seal", 190, 180, { align: "right" });

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    `Computer-generated statutory payslip · ${opts.schoolName} · Light of Knowledge`,
    pageW / 2,
    198,
    { align: "center" }
  );

  doc.save(`Payslip_${opts.employeeId}_${opts.month}.pdf`);
  trackClientActivity({
    action: "PAYSLIP_PDF_DOWNLOADED",
    entity: "PayrollRecord",
    entityId: `${opts.employeeId}_${opts.month}`,
    details: `Downloaded Payslip PDF for ${opts.staffName} (${opts.employeeId}, ${opts.month})`,
  });
}

/**
 * Generates 6 cut-out Fee Demand Slips per A4 page (for stapling into student diaries).
 */
export async function downloadFeeDemandSlipsPdf(opts: {
  school: { schoolName: string; address: string; phone: string; email: string } | null;
  asOfDate: string;
  slips: Array<{
    name: string;
    admissionNo: string;
    className: string;
    oldestDue: string;
    total: number;
  }>;
}) {
  if (opts.slips.length === 0) return;
  const { accountantSignature } = await getSignatures();
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const cardW = 91;
  const cardH = 87;
  const textW = cardW - 8;
  const schoolName = opts.school?.schoolName.trim() || "School";
  const address = opts.school?.address.trim();
  const phone = opts.school?.phone.trim();
  const email = opts.school?.email.trim();

  opts.slips.forEach((s, idx) => {
    const pos = idx % 6;
    if (idx > 0 && pos === 0) doc.addPage();
    const col = pos % 2;
    const row = Math.floor(pos / 2);
    const x = 11 + col * 97;
    const y = 10 + row * 93;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...MAROON);
    doc.setLineWidth(0.45);
    doc.rect(x, y, cardW, cardH, "FD");
    doc.setDrawColor(...SLATE_MUTED);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.rect(x - 1.5, y - 1.5, cardW + 3, cardH + 3, "D");
    doc.setLineDashPattern([], 0);

    doc.setFillColor(...MAROON);
    doc.rect(x, y, cardW, 14, "F");
    doc.setFillColor(...GOLD_BRIGHT);
    doc.rect(x, y + 14, cardW, 0.9, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(doc.splitTextToSize(schoolName.toUpperCase(), textW).slice(0, 2), x + 4, y + 5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(...GOLD_TEXT);
    doc.text("DIARY FEE DEMAND SLIP", x + 4, y + 12);

    doc.setTextColor(...SLATE_INK);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    doc.text(doc.splitTextToSize(s.name, textW).slice(0, 2), x + 4, y + 19.5);
    doc.setFont("helvetica", "normal");
    doc.text(doc.splitTextToSize(`Adm: ${s.admissionNo}  |  Class: ${s.className}`, textW).slice(0, 2), x + 4, y + 26.5);
    doc.text(`As of: ${formatDate(opts.asOfDate)}  |  Oldest Due: ${formatDate(s.oldestDue)}`, x + 4, y + 33);

    doc.setFillColor(...ROSE_TINT);
    doc.setDrawColor(...BORDER_ROSE);
    doc.roundedRect(x + 4, y + 36, textW, 12, 1.2, 1.2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...MAROON_DARK);
    doc.text(`Total Pending: ${inrPdf(s.total)}`, x + cardW / 2, y + 43.5, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      "Please pay the pending fee at the school fee counter.",
      x + 4,
      y + 54,
      { maxWidth: textW }
    );
    doc.setFontSize(6.5);
    const contactLines: string[] = address ? doc.splitTextToSize(address, textW).slice(0, 2) : [];
    if (phone) contactLines.push(`Phone: ${phone}`);
    if (email) contactLines.push(`Email: ${email}`);
    contactLines.forEach((line, index) => {
      doc.setFontSize(6.5);
      const width = doc.getTextWidth(line);
      if (width > textW) doc.setFontSize(6.5 * textW / width);
      doc.text(line, x + 4, y + 59.5 + index * 2.8);
    });
    drawSignatureAboveLine(doc, accountantSignature, x + cardW - 18, y + 77.5, 24, 7.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...MAROON_DARK);
    doc.text("Accounts Office", x + cardW - 4, y + 81.5, { align: "right" });
  });

  doc.save(`Fee_Demand_Slips_${opts.asOfDate}.pdf`);
  trackClientActivity({
    action: "PDF_DOWNLOADED",
    entity: "Invoice",
    entityId: `demand-slips-${opts.asOfDate}`,
    details: `Downloaded 6-Up Fee Demand Slips PDF (${opts.slips.length} slip(s) as of ${opts.asOfDate})`,
  });
}

/**
 * Generates 8 CR80-proportioned Student ID Cards per A4 page.
 */
export async function downloadStudentIdCardsPdf(opts: {
  schoolName: string;
  address?: string;
  phone?: string;
  session: string;
  students: Array<{
    name: string;
    admissionNo: string;
    className: string;
    rollNumber?: string | null;
    fatherName?: string | null;
    phone?: string | null;
    bloodGroup?: string | null;
    busRoute?: string | null;
    dob?: string | null;
    photoDataUrl?: string | null;
  }>;
}) {
  if (opts.students.length === 0) return;
  const [crest, sigs] = await Promise.all([getCrestAsset(), getSignatures()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const cardW = 88;
  const cardH = 56;

  opts.students.forEach((s, idx) => {
    const pos = idx % 8;
    if (idx > 0 && pos === 0) doc.addPage();
    const col = pos % 2;
    const row = Math.floor(pos / 2);
    const x = 14 + col * 94;
    const y = 12 + row * 66;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...MAROON);
    doc.setLineWidth(0.5);
    doc.roundedRect(x, y, cardW, cardH, 2.2, 2.2, "FD");

    doc.setFillColor(...MAROON);
    doc.rect(x, y, cardW, 13.5, "F");
    doc.setFillColor(...GOLD_BRIGHT);
    doc.rect(x, y + 13.5, cardW, 0.9, "F");

    drawCrestBadge(doc, crest, x + 2.5, y + 1.8, 10, true);
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(opts.schoolName.toUpperCase(), x + 15, y + 5.8, { maxWidth: cardW - 17 });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(...GOLD_TEXT);
    doc.text(
      `STUDENT IDENTITY CARD · SESSION ${opts.session}`,
      x + 15,
      y + 10.6
    );

    // Photo Placeholder Box
    doc.setFillColor(...CREAM);
    doc.setDrawColor(...BORDER_ROSE);
    doc.setLineWidth(0.3);
    doc.roundedRect(x + 3.5, y + 17, 20, 24, 1.2, 1.2, "FD");
    if (!drawPhotoInBox(doc, s.photoDataUrl, x + 4, y + 17.5, 19, 23)) {
      doc.setFontSize(5.8);
      doc.setTextColor(...SLATE_MUTED);
      doc.text("PHOTO", x + 13.5, y + 29.5, { align: "center" });
    }

    // Student Profile
    const tx = x + 26;
    doc.setTextColor(...MAROON_DARK);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(s.name, tx, y + 20, { maxWidth: 59 });

    doc.setTextColor(...SLATE_INK);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.text(`Class: ${s.className}${s.rollNumber ? ` (Roll ${s.rollNumber})` : ""}`, tx, y + 25);
    doc.text(`Adm No: ${s.admissionNo}`, tx, y + 29.2);
    doc.text(`S/D/o: ${(s.fatherName || "—").slice(0, 26)}`, tx, y + 33.4);
    doc.text(
      `Tel: ${s.phone || "—"}${s.bloodGroup ? ` | BG: ${s.bloodGroup}` : ""}`,
      tx,
      y + 37.6
    );
    if (s.busRoute) {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...MAROON);
      doc.text(`Bus: ${s.busRoute}`, tx, y + 41.8);
    }

    doc.setFillColor(...CREAM);
    doc.rect(x + 0.5, y + 46.5, cardW - 1, 9, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      opts.address || "Mandu, Ramgarh, JH - 825316",
      x + 3.5,
      y + 52
    );
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...MAROON_DARK);
    drawSignatureAboveLine(doc, sigs.principalSignature, x + cardW - 14, y + 48.5, 22, 6);
    doc.text("Principal Sign", x + cardW - 3.5, y + 52, { align: "right" });
  });

  doc.save(`Student_ID_Cards_${opts.session}.pdf`);
  trackClientActivity({
    action: "ID_CARDS_PDF_DOWNLOADED",
    entity: "StudentProfile",
    entityId: opts.session,
    details: `Downloaded Student ID Cards PDF (${opts.students.length} student(s), session ${opts.session})`,
  });
}

/**
 * Generates a Landscape Class Tabulation Register (TR Sheet PDF) for exam comparison & rank sign-off.
 */
export async function downloadTabulationRegisterPdf(opts: {
  schoolName: string;
  session: string;
  className: string;
  subjects: string[];
  rows: Array<{
    roll: string;
    admissionNo: string;
    name: string;
    subjectScores: string[];
    total: string;
    pct: string;
    rank: string;
    division: string;
  }>;
}) {
  const crest = await getCrestAsset();
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(...MAROON);
  doc.rect(0, 0, pageW, 27, "F");
  doc.setFillColor(...GOLD_BRIGHT);
  doc.rect(0, 27, pageW, 1.2, "F");
  drawCrestBadge(doc, crest, 10, 4, 18, true);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.text(`${opts.schoolName.toUpperCase()} — TABULATION REGISTER (TR SHEET)`, 32, 11.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(`Class: ${opts.className}  ·  Session: ${opts.session}  ·  Total Students: ${opts.rows.length}`, 32, 19);

  const cols = [
    "Roll",
    "Adm No",
    "Student Name",
    ...opts.subjects,
    "Total",
    "%",
    "Rank",
    "Division",
  ];
  const fixedW = 14 + 26 + 44 + 20 + 14 + 13 + 22;
  const availSubjW = Math.max(40, pageW - 20 - fixedW);
  const subjW = opts.subjects.length > 0 ? availSubjW / opts.subjects.length : 20;
  const colWidths = [14, 26, 44, ...opts.subjects.map(() => subjW), 20, 14, 13, 22];
  const starts: number[] = [];
  let cx = 10;
  for (const w of colWidths) {
    starts.push(cx);
    cx += w;
  }

  const drawHdr = (hy: number) => {
    doc.setFillColor(...ROSE_TINT);
    doc.setDrawColor(...MAROON);
    doc.rect(10, hy, pageW - 20, 8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(...MAROON_DARK);
    cols.forEach((c, i) => {
      doc.text(c, starts[i] + 1.5, hy + 5.3, { maxWidth: colWidths[i] - 2 });
    });
    return hy + 8;
  };

  let y = drawHdr(33);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);

  opts.rows.forEach((r, idx) => {
    if (y + 7.5 > 192) {
      doc.addPage();
      y = drawHdr(14);
    }
    if (idx % 2 === 1) doc.setFillColor(...CREAM);
    else doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_ROSE);
    doc.rect(10, y, pageW - 20, 7.5, "FD");
    const cells = [r.roll, r.admissionNo, r.name, ...r.subjectScores, r.total, r.pct, r.rank, r.division];
    doc.setTextColor(...SLATE_INK);
    cells.forEach((v, i) => {
      doc.text(String(v), starts[i] + 1.5, y + 5, { maxWidth: colWidths[i] - 2.5 });
    });
    y += 7.5;
  });

  drawFooterPages(doc, `${opts.schoolName} · Tabulation Register`);
  doc.save(`TR_Sheet_${opts.className.replace(/\s+/g, "_")}.pdf`);
  trackClientActivity({
    action: "TABULATION_PDF_DOWNLOADED",
    entity: "Exam",
    entityId: opts.className,
    details: `Downloaded Tabulation Register (TR) PDF for ${opts.className} (${opts.session})`,
  });
}

/**
 * Official Maroon & Gold Printable Notice / Circular PDF.
 */
export async function downloadNoticePdf(opts: {
  schoolName: string;
  address?: string;
  title: string;
  body: string;
  audience: string;
  priority: string;
  authorName: string;
  publishedAt: string;
  principalSignatureSnapshot?: string | null;
}) {
  const [crest, sigs] = await Promise.all([
    getCrestAsset(),
    opts.principalSignatureSnapshot !== undefined && opts.principalSignatureSnapshot !== null
      ? Promise.resolve({ principalSignature: opts.principalSignatureSnapshot, accountantSignature: "" })
      : getSignatures(),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  drawDoubleFrame(doc, 10, 2.5);

  doc.setFillColor(...CREAM);
  doc.rect(12.5, 12.5, 185, 44, "F");
  drawCrestBadge(doc, crest, 93, 15, 24, true);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16.5);
  doc.setTextColor(...MAROON);
  doc.text(opts.schoolName.toUpperCase(), 105, 45.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    opts.address || "Mandu, District - Ramgarh, Jharkhand - 825316 · Light of Knowledge",
    105,
    51.5,
    { align: "center" }
  );

  doc.setFillColor(...MAROON);
  doc.setDrawColor(...GOLD_BRIGHT);
  doc.roundedRect(52, 61, 106, 10, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(`OFFICIAL SCHOOL CIRCULAR (${opts.priority})`, 105, 67.5, { align: "center" });

  doc.setTextColor(...SLATE_INK);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.text(`Audience: ${opts.audience}`, 20, 83);
  doc.text(`Date: ${formatDateTime(opts.publishedAt)}`, 190, 83, { align: "right" });

  doc.setFillColor(...ROSE_TINT);
  doc.setDrawColor(...MAROON);
  doc.roundedRect(20, 91, 170, 12, 1.5, 1.5, "FD");
  doc.setFontSize(11.5);
  doc.setTextColor(...MAROON_DARK);
  doc.text(opts.title, 25, 98.5, { maxWidth: 160 });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(...SLATE_INK);
  const bodyLines = doc.splitTextToSize(opts.body, 170);
  doc.text(bodyLines, 20, 114);

  drawSignatureAboveLine(doc, sigs.principalSignature, 164, 254, 40, 13);
  doc.setDrawColor(...BORDER_ROSE);
  doc.line(20, 254, 72, 254);
  doc.line(138, 254, 190, 254);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(`Issued By: ${opts.authorName}`, 20, 260);
  doc.text("Principal / School Seal", 190, 260, { align: "right" });

  doc.save(`Circular_${opts.title.slice(0, 28).replace(/[^A-Za-z0-9]+/g, "_")}.pdf`);
  trackClientActivity({
    action: "PDF_DOWNLOADED",
    entity: "Announcement",
    entityId: opts.title.slice(0, 60),
    details: `Downloaded Notice Circular PDF "${opts.title}"`,
  });
}

export async function downloadFamilyReceiptPdf(opts: {
  schoolName: string;
  udiseCode?: string;
  familyBatchNo: string;
  fatherName?: string | null;
  primaryStudent: string;
  method: string;
  reference?: string | null;
  paidAt: string;
  totalAmount: number;
  advanceCredited?: number;
  lines: Array<{
    studentName: string;
    admissionNo: string;
    className: string;
    invoiceNo: string;
    title: string;
    applied: number;
    receiptNo: string;
  }>;
}) {
  const [crest, sigs] = await Promise.all([getCrestAsset(), getSignatures()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(...MAROON);
  doc.rect(0, 0, pageW, 33, "F");
  doc.setFillColor(...GOLD_BRIGHT);
  doc.rect(0, 33, pageW, 1.4, "F");
  drawCrestBadge(doc, crest, 12, 6, 21, true);

  const textX = crest ? 38 : 14;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14.5);
  doc.text(opts.schoolName.toUpperCase(), textX, 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(253, 232, 238);
  doc.text(`UDISE: ${opts.udiseCode || "20241204507"} · Official Consolidated Family Fee Receipt`, textX, 19);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(`CONSOLIDATED FAMILY RECEIPT · ${opts.familyBatchNo}`, textX, 27);

  let y = 42;
  doc.setTextColor(...SLATE_INK);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.text(`Guardian / Father: ${opts.fatherName || opts.primaryStudent}`, 14, y);
  doc.text(`Date: ${formatDateTime(opts.paidAt)}`, pageW - 14, y, { align: "right" });
  y += 5.5;
  doc.setFont("helvetica", "normal");
  doc.text(`Payment Mode: ${opts.method}${opts.reference ? ` · Ref: ${opts.reference}` : ""}`, 14, y);
  doc.text(`Total Collected: Rs. ${opts.totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, pageW - 14, y, { align: "right" });
  y += 8;

  // Table header
  doc.setFillColor(...CREAM);
  doc.rect(14, y, pageW - 28, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...MAROON_DARK);
  doc.text("Student & Class", 16, y + 5.2);
  doc.text("Invoice & Particulars", 72, y + 5.2);
  doc.text("Receipt No", 138, y + 5.2);
  doc.text("Paid (Rs.)", pageW - 16, y + 5.2, { align: "right" });
  y += 11;

  doc.setFont("helvetica", "normal");
  doc.setTextColor(...SLATE_INK);
  for (const l of opts.lines) {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    doc.text(`${l.studentName} (${l.className})`, 16, y, { maxWidth: 53 });
    doc.text(`${l.invoiceNo} — ${l.title}`, 72, y, { maxWidth: 63 });
    doc.text(l.receiptNo, 138, y);
    doc.text(l.applied.toLocaleString("en-IN", { minimumFractionDigits: 2 }), pageW - 16, y, { align: "right" });
    doc.setDrawColor(235, 225, 228);
    doc.line(14, y + 3, pageW - 14, y + 3);
    y += 7.5;
  }

  if (opts.advanceCredited && opts.advanceCredited > 0) {
    y += 2;
    doc.setFont("helvetica", "italic");
    doc.text(`Excess Carried to Advance Wallet: Rs. ${opts.advanceCredited.toFixed(2)}`, 16, y);
    y += 6;
  }

  y += 4;
  doc.setFillColor(...MAROON);
  doc.rect(14, y, pageW - 28, 9, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text("TOTAL HOUSEHOLD AMOUNT RECEIVED", 18, y + 6);
  doc.text(`Rs. ${opts.totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, pageW - 18, y + 6, { align: "right" });

  drawSignatureAboveLine(doc, sigs.accountantSignature, pageW - 58, y + 34, 38, 12);
  doc.setDrawColor(...BORDER_ROSE);
  doc.line(pageW - 64, y + 34, pageW - 14, y + 34);
  doc.setTextColor(...SLATE_MUTED);
  doc.setFontSize(8.5);
  doc.text("Authorised Cashier / Accountant", pageW - 14, y + 39, { align: "right" });

  doc.save(`Family_Receipt_${opts.familyBatchNo}.pdf`);
  trackClientActivity({
    action: "FAMILY_RECEIPT_DOWNLOADED",
    entity: "Payment",
    entityId: opts.familyBatchNo,
    details: `Downloaded Consolidated Family Receipt PDF ${opts.familyBatchNo} (${opts.primaryStudent}, ${inrPdf(opts.totalAmount)})`,
  });
}
