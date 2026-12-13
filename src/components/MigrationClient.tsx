"use client";
import { registerError } from "@/lib/register-check";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  History,
  Image as ImageIcon,
  Plus,
  RotateCw,
  ScanText,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { downloadCSV, downloadPdfTable } from "@/lib/download";
import { formatDateTime } from "@/lib/format";
import { trackClientActivity } from "@/lib/client-audit";
import {
  REGISTER_MIGRATION_PLAN,
  parseRegisterOcrText,
  preprocessRegisterImage,
  type AnyMigrationRow,
  type RegisterType,
} from "@/lib/register-ocr";
import type { SessionUser } from "@/lib/auth";

/* eslint-disable @typescript-eslint/no-explicit-any */
function emptyRow(type: RegisterType): AnyMigrationRow {
  const today = new Date().toISOString().slice(0, 10);
  if (type === "STUDENTS") {
    return {
      admissionNo: "",
      name: "",
      fatherName: "",
      className: "",
      gender: "Male",
      phone: "",
      category: "GENERAL",
      busRouteCode: "",
      openingDue: "0",
    };
  }
  if (type === "OPENING_DUES") {
    return {
      admissionNo: "",
      studentName: "",
      title: "Opening Paper Register Arrears",
      amount: "0",
      paidAmount: "0",
      dueDate: today,
    };
  }
  if (type === "FEE_MEMOS") {
    return {
      admissionNo: "",
      studentName: "",
      memoNo: "",
      title: "Paper Fee Memo",
      billingMonth: today.slice(0, 7),
      amount: "0",
      paidAmount: "0",
      method: "CASH",
      date: today,
    };
  }
  return {
    accessionNo: "",
    title: "",
    author: "",
    category: "General",
    shelf: "A-1",
    totalCopies: "1",
  };
}

const COLUMNS_BY_TYPE: Record<RegisterType, Array<{ key: string; label: string; w?: string }>> = {
  STUDENTS: [
    { key: "admissionNo", label: "Adm No (opt)", w: "w-28" },
    { key: "name", label: "Student Name *", w: "w-36" },
    { key: "fatherName", label: "Father Name", w: "w-36" },
    { key: "className", label: "Class *", w: "w-28" },
    { key: "gender", label: "Gender", w: "w-20" },
    { key: "phone", label: "Mobile (10d)", w: "w-28" },
    { key: "category", label: "Category", w: "w-24" },
    { key: "busRouteCode", label: "Bus Code", w: "w-24" },
    { key: "openingDue", label: "Opening Due ₹", w: "w-24" },
  ],
  OPENING_DUES: [
    { key: "admissionNo", label: "Adm No", w: "w-28" },
    { key: "studentName", label: "Student Name", w: "w-36" },
    { key: "title", label: "Register Head / Particulars", w: "w-48" },
    { key: "amount", label: "Billed ₹ *", w: "w-24" },
    { key: "paidAmount", label: "Paid ₹", w: "w-24" },
    { key: "dueDate", label: "Due Date", w: "w-28" },
  ],
  FEE_MEMOS: [
    { key: "admissionNo", label: "Adm No", w: "w-28" },
    { key: "studentName", label: "Student Name", w: "w-32" },
    { key: "memoNo", label: "Paper Memo #", w: "w-28" },
    { key: "title", label: "Description", w: "w-40" },
    { key: "billingMonth", label: "Month (YYYY-MM)", w: "w-28" },
    { key: "amount", label: "Amount ₹", w: "w-24" },
    { key: "paidAmount", label: "Paid ₹", w: "w-24" },
    { key: "method", label: "Mode", w: "w-24" },
    { key: "date", label: "Memo Date", w: "w-28" },
  ],
  LIBRARY_BOOKS: [
    { key: "accessionNo", label: "Accession No (opt)", w: "w-32" },
    { key: "title", label: "Book Title *", w: "w-52" },
    { key: "author", label: "Author *", w: "w-40" },
    { key: "category", label: "Category", w: "w-28" },
    { key: "shelf", label: "Shelf", w: "w-20" },
    { key: "totalCopies", label: "Copies", w: "w-20" },
  ],
};

export function MigrationClient({ user }: { user: SessionUser }) {
  const allowedTypes: RegisterType[] =
    user.role === "ACCOUNTANT"
      ? ["OPENING_DUES", "FEE_MEMOS"]
      : user.role === "PRINCIPAL"
      ? ["STUDENTS", "LIBRARY_BOOKS"]
      : ["STUDENTS", "OPENING_DUES", "FEE_MEMOS", "LIBRARY_BOOKS"];

  const [tab, setTab] = useState<"scanner" | "plan" | "history">("scanner");
  const [registerType, setRegisterType] = useState<RegisterType>(allowedTypes[0]);
  const [title, setTitle] = useState("Register Page Scan");
  const [notes, setNotes] = useState("");

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [ocrDataUrl, setOcrDataUrl] = useState("");
  const [rotateDeg, setRotateDeg] = useState(0);
  const [contrast, setContrast] = useState(1.25);
  const [grayscale, setGrayscale] = useState(true);

  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [rawText, setRawText] = useState("");
  const [rows, setRows] = useState<AnyMigrationRow[]>([emptyRow(allowedTypes[0])]);
  const [importing, setImporting] = useState(false);
  const [banner, setBanner] = useState<{ text: string; error?: boolean } | null>(null);

  const [batches, setBatches] = useState<any[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const [stats, setStats] = useState({ activeStudents: 0, libraryBooks: 0, openInvoices: 0, heldCautionDeposits: 0 });
  const [viewImageBatch, setViewImageBatch] = useState<any | null>(null);

  const loadWorkspace = useCallback(async () => {
    const res = await fetch("/api/migration");
    if (res.ok) {
      const d = await res.json();
      setBatches(d.batches || []);
      if (d.stats) setStats(d.stats);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const rebuildImage = useCallback(async (file: File, deg: number, ct: number, gray: boolean) => {
    try {
      const out = await preprocessRegisterImage(file, { rotateDeg: deg, contrast: ct, grayscale: gray });
      setPreviewUrl(out.previewDataUrl);
      setOcrDataUrl(out.ocrDataUrl);
    } catch {
      setBanner({ text: "Could not decode image file. Use a clear JPG, PNG, or WebP photo.", error: true });
    }
  }, []);

  async function onPickImage(file: File | undefined) {
    if (!file) return;
    setSourceFile(file);
    setRotateDeg(0);
    setTitle(`${registerType.replace("_", " ")} — ${file.name.replace(/\.[^.]+$/, "")}`);
    await rebuildImage(file, 0, contrast, grayscale);
  }

  async function runLocalOcr() {
    if (!ocrDataUrl && !previewUrl) {
      setBanner({ text: "Upload a register or fee memo photo first.", error: true });
      return;
    }
    setOcrRunning(true);
    setOcrProgress(5);
    setBanner(null);
    try {
      const Tesseract = await import("tesseract.js");
      const res = await Tesseract.recognize(ocrDataUrl || previewUrl, "eng", {
        logger: (m: { status?: string; progress?: number }) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            setOcrProgress(Math.max(10, Math.round(m.progress * 100)));
          }
        },
      });
      const text = res.data?.text || "";
      setRawText(text);
      const parsed = parseRegisterOcrText(text, registerType);
      trackClientActivity({
        action: "OCR_SCANNED",
        entity: "RegisterScanBatch",
        entityId: registerType,
        details: `Ran local browser OCR on ${registerType} image (${sourceFile?.name || "scan"}): detected ${parsed.length} row(s).`,
      });
      if (parsed.length > 0) {
        setRows(parsed);
        setBanner({
          text: `Local OCR extracted ${parsed.length} row(s). Verify highlighted values side-by-side against your photo before importing.`,
        });
      } else {
        setBanner({
          text: "OCR finished, but no clean rows were detected. Edit the raw OCR text on the left or type rows directly in the grid.",
          error: true,
        });
      }
    } catch {
      setBanner({
        text: "Local OCR engine could not initialize in this browser. You can still inspect the uploaded photo side-by-side and paste CSV/rows.",
        error: true,
      });
    } finally {
      setOcrRunning(false);
      setOcrProgress(100);
    }
  }

  function switchRegisterType(next: RegisterType) {
    setRegisterType(next);
    setRows(rawText.trim() ? parseRegisterOcrText(rawText, next) : [emptyRow(next)]);
  }

  function updateCell(idx: number, key: string, val: string) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)));
  }

  function downloadCsvTemplate() {
    const cols = COLUMNS_BY_TYPE[registerType];
    downloadCSV(
      `DCA_${registerType}_Template.csv`,
      cols.map((c) => c.key),
      [cols.map((c) => (emptyRow(registerType) as any)[c.key] || "")]
    );
  }

  async function importBatch() {
    if (rows.length === 0) {
      setBanner({ text: "Add at least one verified row to import.", error: true });
      return;
    }
    if (importing) return;
    for (const [index, row] of rows.entries()) {
      const problem = registerError(registerType, { ...row });
      if (problem) {
        setBanner({ text: "Row " + (index + 1) + " — " + problem, error: true });
        document.getElementById("register-message")?.scrollIntoView({block:"center"});
        return;
      }
    }
    if (!window.confirm("Import " + rows.length + " checked rows from " + registerType + "? Review admission numbers, exact class and section, dates and amounts. A server backup is saved first.")) return;
    setImporting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/migration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registerType,
          title,
          notes,
          extractedText: rawText,
          sourceImageDataUrl: previewUrl,
          rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ text: data.error || "Import failed.", error: true });
      } else {
        const skipped = new Set<number>(data.skipped.map((item: {row: number}) => item.row));
        setRows(rows.filter((_, index) => skipped.has(index + 1)));
        const skipNote =
          data.skippedCount > 0 && Array.isArray(data.skipped)
            ? ` | Only skipped rows remain. Original row numbers: ${data.skipped
                    .map((s: any) => `Row ${s.row} (${s.reason})`)
                .join("; ")}`
            : "";
        setBanner({
          text: `Batch ${data.batch?.batchNo} saved: ${data.importedCount} record(s) imported into live ERP${skipNote}`,
        });
        await loadWorkspace();
      }
    } catch {
      setBanner({ text: "Connection interrupted. Check Previous imports before retrying. The server may already have saved this batch.", error: true });
    } finally {
      setImporting(false);
    }
  }

  const cols = COLUMNS_BY_TYPE[registerType];

  return (
    <AppShell
      user={user}
      title="Import paper registers"
      subtitle="Prepare a small batch, check every entry against your paper register, then import."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadCsvTemplate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Blank CSV Template
          </button>
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "Paper_Register_to_ERP_Migration_Plan.pdf",
                title: "PAPER REGISTER TO ERP MIGRATION PLAN",
                meta: ["Zero Third-Party Integration · On-Device OCR + Image Archival Cutover"],
                columns: ["Phase", "Window", "Title", "Owner", "Checklist Summary"],
                rows: REGISTER_MIGRATION_PLAN.map((p) => [
                  p.phase,
                  p.dayWindow,
                  p.title,
                  p.owner,
                  `ENTER NOW: ${p.enterNow.join(" • ")} | SKIP FOR LATER: ${p.skipForLater.join(" • ")} | WORKS IMMEDIATELY: ${p.worksImmediately}`,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#571227]"
          >
            <Download className="h-3.5 w-3.5" />
            Migration Plan PDF
          </button>
        </div>
      }
    >
      {/* Live Cutover Readiness Strip */}
      <section className="mb-6 rounded-2xl border border-indigo-100 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">Bring your register into the school system</h2>
        <ol className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <li><strong className="block text-indigo-700">1. Prepare</strong>Choose a register and download its template. Start with a small batch.</li>
          <li><strong className="block text-indigo-700">2. Verify</strong>Check names, admission numbers, exact class and section, dates and amounts. Compare scanned text with the original page.</li>
          <li><strong className="block text-indigo-700">3. Import and reconcile</strong>A server backup is saved first. Read the result and skipped rows before preparing the next batch.</li>
        </ol>
      </section>
      <details className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">Current records and import totals</summary>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Active Students in ERP</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.activeStudents}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Library Accession Books</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.libraryBooks}</p>
        </div>
        {user.role !== "PRINCIPAL" && (
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Open Arrear / Fee Invoices</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{stats.openInvoices}</p>
          </div>
        )}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Archived Scan Batches</p>
          <p className="mt-1 text-2xl font-bold text-[#6d1832]">{batches.length}</p>
        </div>
      </div>

      </details>

      {/* Tabs */}
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          ["scanner", "Import register", ScanText],
          ["plan", "Step-by-step guide", CheckCircle2],
          ["history", `Previous imports (${batches.length})`, History],
        ].map(([id, label, Icon]: any) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === id
                ? "bg-[#6d1832] text-white shadow-xs"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      <div id="register-message" role="status" />
      {banner && (
        <div
          className={`mb-4 flex items-center justify-between rounded-xl px-4 py-2.5 text-xs font-medium ${
            banner.error ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {tab === "scanner" && (
        <fieldset disabled={importing} className="min-w-0 space-y-4">
          {/* Controls bar */}
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Register type
              </label>
              <select
                value={registerType}
                onChange={(e) => switchRegisterType(e.target.value as RegisterType)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                {allowedTypes.includes("STUDENTS") && <option value="STUDENTS">Student Admission / Class Register</option>}
                {allowedTypes.includes("OPENING_DUES") && <option value="OPENING_DUES">Fee Register (Opening Dues / Arrears)</option>}
                {allowedTypes.includes("FEE_MEMOS") && <option value="FEE_MEMOS">Historical Cash Fee Memos / Receipts</option>}
                {allowedTypes.includes("LIBRARY_BOOKS") && <option value="LIBRARY_BOOKS">Library Accession Register (Books)</option>}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Register name / page
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Class VI Register Pg 14"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Notes (optional)
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Verified against Red Ledger Book #3"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800"
              />
            </div>
          </div>

          {/* Side-by-side Photo/OCR pane + Editable Table */}
          <div className="space-y-4">
            {/* LEFT: Photo upload, enhancement & local OCR */}
            <details className="rounded-xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-indigo-800">Add from a photo, CSV or pasted text (optional)</summary>
              <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Camera className="h-4 w-4 text-[#6d1832]" />
                  Register / Memo Photo & Local OCR
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Image
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => void onPickImage(e.target.files?.[0])}
                  />
                </label>
              </div>

              {previewUrl ? (
                <>
                  <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={previewUrl} alt="Register page preview" className="w-full rounded object-contain" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!sourceFile) return;
                        const next = (rotateDeg + 90) % 360;
                        setRotateDeg(next);
                        await rebuildImage(sourceFile, next, contrast, grayscale);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCw className="h-3 w-3" /> Rotate 90°
                    </button>
                    <label className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={grayscale}
                        onChange={async (e) => {
                          setGrayscale(e.target.checked);
                          if (sourceFile) await rebuildImage(sourceFile, rotateDeg, contrast, e.target.checked);
                        }}
                      />
                      Ink Contrast
                    </label>
                    <label className="inline-flex items-center gap-1 font-medium text-slate-700">
                      Sharpen:
                      <input
                        type="range"
                        min={1}
                        max={2}
                        step={0.15}
                        value={contrast}
                        onChange={async (e) => {
                          const c = Number(e.target.value);
                          setContrast(c);
                          if (sourceFile) await rebuildImage(sourceFile, rotateDeg, c, grayscale);
                        }}
                        className="w-16"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={ocrRunning}
                      onClick={() => void runLocalOcr()}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#571227] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {ocrRunning ? `Scanning ${ocrProgress}%…` : "Run Local OCR"}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
                  <ImageIcon className="mb-2 h-8 w-8 text-slate-300" />
                  <p className="text-xs font-semibold text-slate-700">Upload or snap a register page / fee memo</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Runs 100% locally in your browser (zero cloud APIs). Your photo is also saved safely inside the ERP batch archive for future audit.
                  </p>
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-600">
                    Raw OCR / Pasted Text (comma, pipe `|` or tab-separated)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseRegisterOcrText(rawText, registerType);
                      if (parsed.length > 0) {
                        setRows(parsed);
                        setBanner({ text: `Parsed ${parsed.length} row(s) into the verification grid.` });
                      } else {
                        setBanner({ text: "Nothing parseable found in text box yet.", error: true });
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6d1832] hover:underline"
                  >
                    <ClipboardPaste className="h-3 w-3" /> Parse Text → Grid
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={
                    registerType === "STUDENTS"
                      ? "Paste or scan lines e.g:\nDCA-2026-901 | Aarav Kumar | Rajesh Kumar | Class V - A | Male | 9876543210 | OBC | BUS-R1 | 1500"
                      : registerType === "OPENING_DUES"
                      ? "Paste or scan lines e.g:\nDCA-2026-001 | Aarav Kumar | Old Q3 Dues | 3200 | 0 | 2026-12-15"
                      : registerType === "FEE_MEMOS"
                      ? "Paste or scan lines e.g:\nDCA-2026-001 | Aarav Kumar | MEMO-1842 | Dec Fee Memo | 2026-12 | 1200 | 1200 | CASH | 2026-12-10"
                      : "Paste or scan lines e.g:\nLIB-JH-2001 | NCERT Mathematics X | R.D. Sharma | Mathematics | B-2 | 5"
                  }
                  className="w-full rounded-lg border border-slate-200 p-2 font-mono text-xs text-slate-700"
                />
              </div>
            </div>

            </details>

            {/* RIGHT: Editable verification grid */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">Check register entries ({rows.length} row{rows.length === 1 ? "" : "s"})</h3>
                  <p className="text-xs text-slate-500">Add entries below or open the photo / CSV options above. Check every row against the paper register before importing.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setRows((p) => [...p, emptyRow(registerType)])}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Row
                  </button>
                  <button
                    type="button"
                    disabled={importing || rows.length === 0}
                    onClick={() => void importBatch()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {importing ? "Importing…" : `Import ${rows.length} Verified Row(s)`}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-2 py-2">#</th>
                      {cols.map((c) => (
                        <th key={c.key} className="px-2 py-2">{c.label}</th>
                      ))}
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r: any, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        <td className="px-2 py-1.5 text-xs font-semibold text-slate-400">{idx + 1}</td>
                        {cols.map((c) => (
                          <td key={c.key} className="px-1.5 py-1">
                            <input
                              value={r[c.key] ?? ""}
                              onChange={(e) => updateCell(idx, c.key, e.target.value)}
                              className={`${c.w || "w-28"} rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-[#6d1832] focus:outline-none`}
                            />
                          </td>
                        ))}
                        <td className="px-2 py-1">
                          <button
                            type="button"
                            onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Remove row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={cols.length + 2} className="py-8 text-center text-xs text-slate-400">
                          Upload a photo and run Local OCR, paste rows, or click &quot;Add Row&quot;.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </fieldset>
      )}

      {tab === "plan" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
            <strong className="text-sm font-bold">Zero-Hiccup Go-Live Rule (Next-Day Usable):</strong>{" "}
            You do <strong>not</strong> need to fill every module or old paper receipt on Day 1. Complete <strong>Steps 0 to 4</strong> in order and your Fee Counter, Receipts, WhatsApp Reminders, and Student Search work cleanly from the next morning. Attendance, HR Payroll, Exams, and Library can be switched on in Week 2 or Month 1 without blocking anything.
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {REGISTER_MIGRATION_PLAN.map((phase) => (
              <div key={phase.phase} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="amber">{phase.phase} · {phase.dayWindow}</Badge>
                    <span className="text-xs font-semibold text-slate-500">{phase.owner}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{phase.title}</h3>
                  <p className="mt-1 text-xs text-slate-600">{phase.goal}</p>
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-2.5 text-xs">
                    <div>
                      <div className="mb-1 text-xs font-bold uppercase tracking-wider text-emerald-800">Enter Now (Required)</div>
                      <ul className="space-y-1 text-slate-700">
                        {phase.enterNow.map((item, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <div className="mb-0.5 text-xs font-bold uppercase tracking-wider text-slate-500">Safely Skip For Later</div>
                      <ul className="space-y-0.5 text-xs text-slate-600">
                        {phase.skipForLater.map((item, i) => (
                          <li key={i}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <span className="text-xs font-semibold text-indigo-700">✓ Works Immediately: {phase.worksImmediately}</span>
                  <Link href={phase.href} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100">
                    {phase.actionLabel} →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "history" && (
        <div className="space-y-3">
          <ListSearch
            value={historySearch}
            onChange={setHistorySearch}
            placeholder="Search import batches by batch no, register type, title or importer..."
            count={batches.filter((b) => matchesSearch(b, historySearch)).length}
            total={batches.length}
          />
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Batch No</th>
                  <th className="px-3 py-2.5">Register Type</th>
                  <th className="px-3 py-2.5">Title & Notes</th>
                  <th className="px-3 py-2.5">Result</th>
                  <th className="px-3 py-2.5">Imported By</th>
                  <th className="px-3 py-2.5">Scan Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.filter((b) => matchesSearch(b, historySearch)).map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-800">{b.batchNo}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant={statusVariant(b.status)}>{b.registerType}</Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{b.title}</div>
                      {b.notes && <div className="text-xs text-slate-500">{b.notes}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold text-emerald-700">{b.importedCount} imported</span>
                      {b.skippedCount > 0 && <span className="ml-1.5 text-amber-700">({b.skippedCount} skipped)</span>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      <div>{b.importedByName}</div>
                      <div className="text-xs text-slate-400">{formatDateTime(b.createdAt)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      {b.sourceImageDataUrl ? (
                        <button
                          type="button"
                          onClick={() => setViewImageBatch(b)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#6d1832] hover:bg-rose-50"
                        >
                          <ImageIcon className="h-3 w-3" /> View Photo
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Text/CSV only</span>
                      )}
                    </td>
                  </tr>
                ))}
                {batches.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                      No register migration batches imported yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {viewImageBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{viewImageBatch.batchNo} — {viewImageBatch.title}</h3>
                <p className="text-xs text-slate-500">Imported by {viewImageBatch.importedByName} on {formatDateTime(viewImageBatch.createdAt)}</p>
              </div>
              <button type="button" onClick={() => setViewImageBatch(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewImageBatch.sourceImageDataUrl} alt={viewImageBatch.title} className="w-full rounded-lg border border-slate-200" />
            {viewImageBatch.extractedText && (
              <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-700">
                {viewImageBatch.extractedText}
              </pre>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
