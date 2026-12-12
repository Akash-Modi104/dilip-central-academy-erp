"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { Search, Printer, Download, Send, CheckCircle2, RotateCcw, Banknote, Smartphone, Landmark, Receipt, Users, FileCheck2 } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  downloadFamilyReceiptPdf,
  downloadFeeReceiptPdf,
  downloadThermalFeeReceiptPdf,
  printThermalFeeReceipt,
  type FeeReceiptPdfOptions,
} from "@/lib/download";

type Result = { id: string; name: string; admissionNo: string; className: string; fatherName: string | null; status: string };
type Due = {
  id: string; invoiceNo: string; title: string; dueDate: string; status: string;
  amount: number; discount: number; lateFine: number; paid: number; balance: number;
  studentId?: string; studentName?: string; className?: string; admissionNo?: string;
  items: { head: string; amount: number }[];
};
type SiblingInfo = {
  id: string; name: string; admissionNo: string; className: string; wallet: number; totalDue: number; dues: Due[];
};
type StudentInfo = {
  id: string; name: string; admissionNo: string; rollNumber: string | null; className: string;
  fatherName: string | null; phone: string | null; bus: string | null; wallet: number; status: string;
  familyGroupId?: string | null; studentType?: string; cautionHeldTotal?: number;
};
type Done = {
  receipts: { id: string; receiptNo: string; invoiceId: string; amount: number }[];
  total: number; method: string; extra: number; at: string; cancelled?: boolean;
  familyBatchNo?: string;
  familyLines?: Array<{ studentName: string; admissionNo: string; className: string; invoiceNo: string; title: string; applied: number; receiptNo: string }>;
};

const MODES = [
  { id: "CASH", label: "Cash", icon: Banknote },
  { id: "UPI", label: "UPI / QR", icon: Smartphone },
  { id: "BANK_TRANSFER", label: "Bank transfer", icon: Landmark },
  { id: "CHEQUE", label: "Cheque / PDC", icon: FileCheck2 },
];
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

/** Simple fee counter: find student -> dues pre-ticked -> pick mode -> collect & print. */
export function QuickCollect({
  school,
  onCollected,
}: {
  school: { schoolName: string; udiseCode?: string; upiId: string; upiPayeeName: string };
  onCollected?: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [searching, setSearching] = useState(false);
  const [student, setStudent] = useState<StudentInfo | null>(null);
  const [dues, setDues] = useState<Due[]>([]);
  const [siblings, setSiblings] = useState<SiblingInfo[]>([]);
  const [includeSiblings, setIncludeSiblings] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [amount, setAmount] = useState<string>("");
  const [mode, setMode] = useState("CASH");
  const [reference, setReference] = useState("");
  const [chequeNo, setChequeNo] = useState("");
  const [bankName, setBankName] = useState("");
  const [pdcDate, setPdcDate] = useState("");
  const [quickMonths, setQuickMonths] = useState<string[]>([today().slice(0, 7)]);
  const [keepExtra, setKeepExtra] = useState(true);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [review, setReview] = useState(false); // confirm screen before anything is saved
  const [posWidth, setPosWidth] = useState<58 | 80>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("dca_pos_width_mm") === "80" ? 80 : 58;
    }
    return 58;
  });
  const searchRef = useRef<HTMLInputElement>(null);

  function selectPosWidth(w: 58 | 80) {
    setPosWidth(w);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("dca_pos_width_mm", String(w));
    }
  }

  useEffect(() => searchRef.current?.focus(), []);

  // live search
  useEffect(() => {
    if (student || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      const res = await fetch(`/api/fees/counter?q=${encodeURIComponent(q.trim())}`);
      const d = await res.json().catch(() => ({ results: [] }));
      setResults(d.results || []);
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q, student]);

  async function openStudent(id: string) {
    setError("");
    const res = await fetch(`/api/fees/counter?studentId=${id}`);
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || "Could not load student.");
      return;
    }
    setStudent(d.student);
    setDues(d.dues);
    setSiblings(d.siblings || []);
    setIncludeSiblings(false);
    setPicked(new Set(d.dues.map((x: Due) => x.id))); // everything due is ticked by default
    setAmount(d.totalDue > 0 ? String(d.totalDue) : "");
    setResults([]);
    setDone(null);
  }

  const activeDues = useMemo(() => {
    if (!includeSiblings || siblings.length === 0) return dues;
    const primaryTagged = dues.map((d) => ({ ...d, studentName: student?.name, className: student?.className, admissionNo: student?.admissionNo }));
    return [...primaryTagged, ...siblings.flatMap((s) => s.dues)];
  }, [dues, siblings, includeSiblings, student]);

  const selectedTotal = useMemo(() => r2(activeDues.filter((d) => picked.has(d.id)).reduce((t, d) => t + d.balance, 0)), [activeDues, picked]);
  const amt = Number(amount) || 0;
  const extra = r2(Math.max(0, amt - selectedTotal));
  const short = r2(Math.max(0, selectedTotal - amt));

  useEffect(() => {
    if (mode !== "UPI" || amt <= 0 || !school.upiId) {
      setQr("");
      return;
    }
    const uri = `upi://pay?pa=${encodeURIComponent(school.upiId)}&pn=${encodeURIComponent(school.upiPayeeName)}&am=${amt.toFixed(2)}&tn=${encodeURIComponent(student?.admissionNo || "FEES")}&cu=INR`;
    QRCode.toDataURL(uri, { width: 180, margin: 1 }).then(setQr).catch(() => setQr(""));
  }, [mode, amt, school.upiId, school.upiPayeeName, student]);

  function toggle(id: string) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
    const total = r2(activeDues.filter((d) => next.has(d.id)).reduce((t, d) => t + d.balance, 0));
    setAmount(total > 0 ? String(total) : "");
  }

  function toggleFamilyMode(nextOn: boolean) {
    setIncludeSiblings(nextOn);
    const pool = nextOn
      ? [...dues, ...siblings.flatMap((s) => s.dues)]
      : dues;
    const allIds = new Set(pool.map((d) => d.id));
    setPicked(allIds);
    const total = r2(pool.reduce((t, d) => t + d.balance, 0));
    setAmount(total > 0 ? String(total) : "");
  }

  function reset() {
    setStudent(null);
    setDues([]);
    setSiblings([]);
    setIncludeSiblings(false);
    setPicked(new Set());
    setAmount("");
    setReference("");
    setChequeNo("");
    setBankName("");
    setPdcDate("");
    setMode("CASH");
    setDone(null);
    setReview(false);
    setError("");
    setQ("");
    setTimeout(() => searchRef.current?.focus(), 50);
  }

  async function collectDirectMonths() {
    if (!student || quickMonths.length === 0) return;
    if (mode !== "CASH" && mode !== "CHEQUE" && reference.trim().length < 4) {
      return setError("Enter UPI / bank transaction reference first.");
    }
    if (mode === "CHEQUE" && chequeNo.trim().length < 3) {
      return setError("Enter Cheque / DD number first.");
    }
    setBusy(true);
    setError("");
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "collect_multi_month",
        studentId: student.id,
        months: quickMonths,
        method: mode,
        reference: reference.trim() || undefined,
        chequeNo: mode === "CHEQUE" ? chequeNo.trim() : undefined,
        bankName: mode === "CHEQUE" ? bankName.trim() || undefined : undefined,
        pdcDate: mode === "CHEQUE" && pdcDate ? pdcDate : undefined,
        includeTransport: true,
      }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || "Could not cut monthly fee receipt.");
    await openStudent(student.id);
    setDone({
      receipts: (d.settled || []).map((s: any, i: number) => ({
        id: s.paymentId || `m-${i}`,
        receiptNo: s.receiptNo,
        invoiceId: s.invoiceId || "",
        amount: s.amount,
      })),
      total: d.totalPaid || 0,
      method: mode,
      extra: 0,
      at: new Date().toISOString(),
    });
    onCollected?.();
  }

  // Step 1: check and show the review screen (nothing saved yet)
  function startReview() {
    if (!student) return;
    setError("");
    if (picked.size === 0) return setError("Tick at least one due to collect.");
    if (amt <= 0) return setError("Enter the amount received.");
    if (extra > 0 && !keepExtra) return setError(`Amount is ₹${extra} more than the dues ticked. Lower it, or keep the extra as advance.`);
    if (mode === "CHEQUE" && chequeNo.trim().length < 3) return setError("Enter Cheque / DD number (min 3 characters).");
    setReview(true);
  }

  // How the amount will be applied: oldest ticked dues first
  const allocation = useMemo(() => {
    let left = amt;
    return activeDues
      .filter((d) => picked.has(d.id))
      .map((d) => {
        const pay = r2(Math.max(0, Math.min(left, d.balance)));
        left = r2(left - pay);
        return { ...d, pay, remaining: r2(d.balance - pay) };
      });
  }, [activeDues, picked, amt]);

  // Step 2: save after the cashier confirms
  async function collect() {
    if (!student) return;
    setError("");
    setBusy(true);
    const isFamily = includeSiblings && siblings.length > 0;
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: isFamily ? "collect_family" : "collect_multiple",
        studentId: student.id,
        invoiceIds: activeDues.filter((d) => picked.has(d.id)).map((d) => d.id),
        amount: amt,
        method: mode,
        reference: reference.trim() || undefined,
        chequeNo: mode === "CHEQUE" ? chequeNo.trim() : undefined,
        bankName: mode === "CHEQUE" ? bankName.trim() || undefined : undefined,
        pdcDate: mode === "CHEQUE" && pdcDate ? pdcDate : undefined,
        creditExcessToAdvance: keepExtra,
      }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) {
      setReview(false);
      return setError(d.error || "Could not collect the payment.");
    }
    setReview(false);
    setDone({
      receipts: (d.createdPayments || []).map((p: { id: string; receiptNo: string; invoiceId: string; amount: number }) => ({ id: p.id, receiptNo: p.receiptNo, invoiceId: p.invoiceId, amount: p.amount })),
      total: amt,
      method: mode,
      extra: d.excessCredited || 0,
      at: new Date().toISOString(),
      familyBatchNo: d.familyBatchNo,
      familyLines: d.lineBreakdown,
    });
    onCollected?.();
  }

  // Mistake after saving: reverse every receipt of this collection (kept in records as REVERSED, logged)
  async function cancelReceipts() {
    if (!done) return;
    const reason = window.prompt(
      `Cancel receipt ${done.receipts.map((r) => r.receiptNo).join(", ")}?\nThe receipt stays in the records marked CANCELLED, and the dues come back.\n\nReason (required):`
    );
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) setError("Please give a reason of at least 5 characters.");
      return;
    }
    setBusy(true);
    for (const r of [...done.receipts].reverse()) {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reverse_payment", paymentId: r.id, reason: `Cancelled at counter: ${reason.trim()}` }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setBusy(false);
        setError(d.error || `Could not cancel ${r.receiptNo}.`);
        return;
      }
    }
    setBusy(false);
    setDone({ ...done, cancelled: true });
    onCollected?.();
  }

  function buildConsolidatedReceipt(): FeeReceiptPdfOptions | null {
    if (!done || !student) return null;
    const matched = done.receipts
      .map((r) => ({ r, inv: activeDues.find((x) => x.id === r.invoiceId) }))
      .filter((x): x is { r: Done["receipts"][number]; inv: Due } => Boolean(x.inv));
    if (matched.length === 0) return null;

    if (matched.length === 1) {
      const { r, inv } = matched[0];
      return {
        schoolName: school.schoolName,
        udiseCode: school.udiseCode,
        invoiceNo: inv.invoiceNo,
        receiptNo: r.receiptNo,
        studentName: student.name,
        fatherName: student.fatherName,
        admissionNo: student.admissionNo,
        className: student.className,
        title: inv.title,
        items: inv.items,
        grossAmount: inv.amount,
        discount: inv.discount,
        lateFine: inv.lateFine,
        paidAmount: r.amount,
        totalPaidOnInvoice: r2(inv.paid + r.amount),
        balance: r2(Math.max(0, inv.balance - r.amount)),
        method: done.method,
        reference: reference || null,
        paidAt: done.at,
        advanceCredited: done.extra,
        status: done.cancelled ? "REVERSED" : undefined,
      };
    }

    const totalApplied = r2(matched.reduce((s, x) => s + x.r.amount, 0));
    const totalRemaining = r2(
      matched.reduce((s, x) => s + Math.max(0, x.inv.balance - x.r.amount), 0)
    );
    return {
      schoolName: school.schoolName,
      udiseCode: school.udiseCode,
      invoiceNo: matched.map((x) => x.inv.invoiceNo).join(", "),
      receiptNo: matched.map((x) => x.r.receiptNo).join(" / "),
      studentName: student.name,
      fatherName: student.fatherName,
      admissionNo: student.admissionNo,
      className: student.className,
      title: `Fee Collection (${matched.length} Invoices)`,
      items: matched.map((x) => ({
        head: `${x.inv.title} (${x.inv.invoiceNo})`,
        amount: x.r.amount,
      })),
      grossAmount: totalApplied,
      discount: r2(matched.reduce((s, x) => s + x.inv.discount, 0)),
      lateFine: r2(matched.reduce((s, x) => s + x.inv.lateFine, 0)),
      paidAmount: totalApplied,
      totalPaidOnInvoice: totalApplied,
      balance: totalRemaining,
      method: done.method,
      reference: reference || null,
      paidAt: done.at,
      advanceCredited: done.extra,
      status: done.cancelled ? "REVERSED" : undefined,
    };
  }

  async function printReceipts() {
    const payload = buildConsolidatedReceipt();
    if (!payload) return;
    await downloadFeeReceiptPdf(payload);
  }

  async function printPosRoll() {
    const payload = buildConsolidatedReceipt();
    if (!payload) return;
    await printThermalFeeReceipt({ ...payload, paperWidthMm: posWidth });
  }

  async function downloadPosPdf() {
    const payload = buildConsolidatedReceipt();
    if (!payload) return;
    await downloadThermalFeeReceiptPdf({ ...payload, paperWidthMm: posWidth });
  }

  function whatsappReceipt(): string | null {
    if (!done || !student) return null;
    const digits = String(student.phone || "").replace(/\D/g, "");
    const ten = digits.length >= 10 ? digits.slice(-10) : "";
    if (!/^[6-9]\d{9}$/.test(ten)) return null;
    const lines = [
      `${school.schoolName} — Fee receipt`,
      `Student: ${student.name} (${student.admissionNo}), ${student.className}`,
      `Received: Rs.${done.total} by ${MODES.find((m) => m.id === done.method)?.label || done.method} on ${formatDate(done.at)}`,
      `Receipt no: ${done.receipts.map((r) => r.receiptNo).join(", ")}`,
      ...(done.extra > 0 ? [`Rs.${done.extra} kept as advance for future fees.`] : []),
      "Thank you.",
    ];
    return `https://wa.me/91${ten}?text=${encodeURIComponent(lines.join("\n"))}`;
  }

  // ---------- after collection ----------
  if (done && student && done.cancelled) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
        <h2 className="text-lg font-bold text-rose-700">Receipt cancelled</h2>
        <p className="mt-1 text-sm text-slate-600">{done.receipts.map((r) => r.receiptNo).join(" · ")} — kept in records as cancelled. The dues are open again.</p>
        <button type="button" onClick={reset} className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <RotateCcw className="h-4 w-4" /> Next student
        </button>
      </div>
    );
  }

  if (done && student) {
    const wa = whatsappReceipt();
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">{formatCurrency(done.total)} received</h2>
        <p className="mt-1 text-sm text-slate-600">
          {student.name} · {student.className} · {MODES.find((m) => m.id === done.method)?.label}
        </p>
        <p className="mt-1 font-mono text-xs text-indigo-700">
          {done.familyBatchNo ? `Family Batch ${done.familyBatchNo} · ` : ""}
          {done.receipts.map((r) => r.receiptNo).join(" · ")}
        </p>
        {done.familyBatchNo && done.familyLines && done.familyLines.length > 0 && (
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() =>
                void downloadFamilyReceiptPdf({
                  schoolName: school.schoolName,
                  udiseCode: school.udiseCode,
                  familyBatchNo: done.familyBatchNo!,
                  fatherName: student.fatherName,
                  primaryStudent: student.name,
                  method: done.method,
                  reference: reference || chequeNo || null,
                  paidAt: done.at,
                  totalAmount: done.total,
                  advanceCredited: done.extra,
                  lines: done.familyLines!,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
            >
              <Users className="h-4 w-4" /> Download Consolidated Family Receipt PDF
            </button>
          </div>
        )}
        {done.extra > 0 && <p className="mt-2 text-xs text-emerald-700">{formatCurrency(done.extra)} kept as advance for future fees.</p>}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <span className="font-medium text-slate-600">POS Roller Size:</span>
          <button
            type="button"
            onClick={() => selectPosWidth(58)}
            className={`rounded-lg px-2.5 py-1 font-semibold transition ${
              posWidth === 58 ? "bg-rose-900 text-white" : "bg-white text-slate-700 border border-slate-200"
            }`}
          >
            58mm (2 inch)
          </button>
          <button
            type="button"
            onClick={() => selectPosWidth(80)}
            className={`rounded-lg px-2.5 py-1 font-semibold transition ${
              posWidth === 80 ? "bg-rose-900 text-white" : "bg-white text-slate-700 border border-slate-200"
            }`}
          >
            80mm (3 inch)
          </button>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void printPosRoll()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-900 px-4 py-3 text-sm font-semibold text-white hover:bg-rose-950"
          >
            <Printer className="h-4 w-4" /> Print {posWidth}mm POS Roll
          </button>
          <button
            type="button"
            onClick={() => void printReceipts()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Download className="h-4 w-4" /> A4 2-Copy PDF
          </button>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => void downloadPosPdf()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Receipt className="h-3.5 w-3.5" /> {posWidth}mm POS PDF
          </button>
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700">
              <Send className="h-3.5 w-3.5" /> WhatsApp
            </a>
          ) : (
            <span className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-3 py-2.5 text-xs text-slate-400">No mobile on file</span>
          )}
          <button type="button" onClick={reset} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <RotateCcw className="h-3.5 w-3.5" /> Next student
          </button>
        </div>
        <p className="mt-2.5 text-[11px] text-slate-400">
          Direct print works with any cheap 58mm / 80mm USB or Bluetooth thermal receipt printer.
        </p>
        {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
        <button type="button" disabled={busy} onClick={() => void cancelReceipts()} className="mt-4 text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50">
          {busy ? "Cancelling…" : "Made a mistake? Cancel this receipt"}
        </button>
      </div>
    );
  }

  // ---------- review before saving ----------
  if (review && student) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold text-slate-900">Check before saving</h2>
        <p className="text-sm text-slate-600">
          {student.name} · {student.className} · {student.admissionNo}
        </p>
        <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase text-slate-500">
              <th className="py-1.5">Due</th>
              <th className="py-1.5 text-right">Balance</th>
              <th className="py-1.5 text-right">Paying now</th>
              <th className="py-1.5 text-right">Still due</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {allocation.map((a) => (
              <tr key={a.id}>
                <td className="py-2">{a.title}<div className="text-[11px] text-slate-400">{a.invoiceNo} · due {formatDate(a.dueDate)}</div></td>
                <td className="py-2 text-right">{formatCurrency(a.balance)}</td>
                <td className="py-2 text-right font-semibold text-emerald-700">{formatCurrency(a.pay)}</td>
                <td className={`py-2 text-right ${a.remaining > 0 ? "text-amber-700" : "text-slate-400"}`}>{formatCurrency(a.remaining)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <div className="mt-4 grid gap-1 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex justify-between"><span>Amount received</span><strong className="text-lg">{formatCurrency(amt)}</strong></div>
          <div className="flex justify-between"><span>Mode</span><strong>{MODES.find((m) => m.id === mode)?.label}{reference ? ` · ${reference}` : ""}</strong></div>
          {extra > 0 && <div className="flex justify-between text-emerald-700"><span>Kept as advance</span><strong>{formatCurrency(extra)}</strong></div>}
        </div>
        {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          <button type="button" disabled={busy} onClick={() => void collect()} className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
            {busy ? "Saving…" : "Confirm & save receipt"}
          </button>
          <button type="button" disabled={busy} onClick={() => setReview(false)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Back to edit
          </button>
          <button type="button" disabled={busy} onClick={reset} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100">
            Delete — don&apos;t save
          </button>
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-400">Nothing is saved until you press Confirm.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      {/* Left: find student + dues */}
      <div className="space-y-4 lg:col-span-3">
        <div data-tour="fees-qc-search" className="relative rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <label className="text-xs font-semibold text-slate-700">1. Find student</label>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
            <input
              ref={searchRef}
              value={student ? `${student.name} · ${student.admissionNo}` : q}
              onChange={(e) => {
                if (student) reset();
                setQ(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && results[0]) void openStudent(results[0].id);
              }}
              placeholder="Type name, admission no, roll no, father's name or phone…"
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-11 pr-24 text-base focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {student && (
              <button type="button" onClick={reset} className="absolute right-2 top-2 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600">
                Change
              </button>
            )}
          </div>
          {!student && results.length > 0 && (
            <div className="absolute inset-x-4 z-10 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
              {results.map((r) => (
                <button key={r.id} type="button" onClick={() => void openStudent(r.id)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-indigo-50">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{r.name}</div>
                    <div className="text-xs text-slate-500">{r.admissionNo} · {r.className}{r.fatherName ? ` · F: ${r.fatherName}` : ""}</div>
                  </div>
                  {r.status !== "ACTIVE" && <span className="rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">{r.status}</span>}
                </button>
              ))}
            </div>
          )}
          {!student && q.trim().length >= 2 && !searching && results.length === 0 && (
            <p className="mt-2 text-xs text-slate-500">No student found.</p>
          )}
        </div>

        {student && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="text-base font-bold text-slate-900">{student.name}</div>
                <div className="text-xs text-slate-500">
                  {student.className}{student.rollNumber ? ` · Roll ${student.rollNumber}` : ""} · {student.admissionNo}
                  {student.fatherName ? ` · F: ${student.fatherName}` : ""}{student.bus ? ` · Bus ${student.bus}` : ""}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {student.wallet > 0 && (
                  <span className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">Advance: {formatCurrency(student.wallet)}</span>
                )}
                {(student.cautionHeldTotal || 0) > 0 && (
                  <span className="rounded-lg bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700">Caution Held: {formatCurrency(student.cautionHeldTotal || 0)}</span>
                )}
                {student.studentType && student.studentType !== "EXISTING" && (
                  <span className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">{student.studentType.replace("_", " ")}</span>
                )}
              </div>
            </div>

            {siblings.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 text-amber-900">
                  <Users className="h-4 w-4 text-amber-700" />
                  <span>
                    <strong>{siblings.length} sibling{siblings.length > 1 ? "s" : ""} found:</strong>{" "}
                    {siblings.map((s) => `${s.name} (${s.className}, Due ${formatCurrency(s.totalDue)})`).join(" · ")}
                  </span>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-amber-900">
                  <input type="checkbox" checked={includeSiblings} onChange={(e) => toggleFamilyMode(e.target.checked)} className="h-4 w-4" />
                  Pay Whole Family Together
                </label>
              </div>
            )}

            <label className="mt-3 block text-xs font-semibold text-slate-700">2. Dues to collect</label>
            {activeDues.length === 0 ? (
              <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">No pending dues yet — you can cut any monthly fee directly below.</div>
            ) : (
              <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {activeDues.map((d) => (
                  <label key={d.id} className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${picked.has(d.id) ? "bg-indigo-50/50" : ""}`}>
                    <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} className="h-4 w-4" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-900">
                        {d.studentName ? <span className="mr-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">{d.studentName}</span> : null}
                        {d.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Due {formatDate(d.dueDate)}
                        {d.status === "OVERDUE" && <span className="ml-1 font-semibold text-rose-600">· overdue</span>}
                        {d.lateFine > 0 && <span> · incl. fine {formatCurrency(d.lateFine)}</span>}
                        {d.paid > 0 && <span> · {formatCurrency(d.paid)} already paid</span>}
                      </div>
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{formatCurrency(d.balance)}</div>
                  </label>
                ))}
              </div>
            )}

            {/* Quick Cut Monthly Fee Shortcut (works even before monthly invoices are raised) */}
            <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-indigo-950">Or Cut Monthly Fee Directly (Auto Tuition + Bus)</span>
                <button
                  type="button"
                  disabled={busy || quickMonths.length === 0}
                  onClick={() => void collectDirectMonths()}
                  className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  Cut {quickMonths.length} Month{quickMonths.length === 1 ? "" : "s"} Receipt Now
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["2026-04","2026-05","2026-06","2026-07","2026-08","2026-09","2026-10","2026-11","2026-12","2027-01","2027-02","2027-03"].map((ym) => {
                  const sel = quickMonths.includes(ym);
                  const lbl = new Date(`${ym}-01T00:00:00Z`).toLocaleString("en-IN", { month: "short", timeZone: "UTC" });
                  return (
                    <button
                      key={ym}
                      type="button"
                      onClick={() =>
                        setQuickMonths((prev) =>
                          prev.includes(ym) ? prev.filter((x) => x !== ym) : [...prev, ym].sort()
                        )
                      }
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                        sel ? "bg-indigo-600 text-white" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right: payment */}
      <div className="lg:col-span-2">
        <div data-tour="fees-qc-payment" className="sticky top-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <label className="text-xs font-semibold text-slate-700">3. Payment</label>
          <div className="mt-2 rounded-xl bg-slate-50 p-3">
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Total of ticked dues</span>
              <span className="text-lg font-bold text-slate-900">{formatCurrency(selectedTotal)}</span>
            </div>
          </div>

          <label className="mt-3 block text-xs text-slate-600">Amount received (₹)</label>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={!student || activeDues.length === 0}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xl font-bold text-slate-900 disabled:bg-slate-100"
          />
          {short > 0 && amt > 0 && <p className="mt-1 text-[11px] text-amber-700">Part payment: {formatCurrency(short)} will stay due (oldest dues are paid first).</p>}
          {extra > 0 && (
            <label className="mt-1 flex items-center gap-2 text-[11px] text-emerald-700">
              <input type="checkbox" checked={keepExtra} onChange={(e) => setKeepExtra(e.target.checked)} />
              Keep the extra {formatCurrency(extra)} as advance for future fees
            </label>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            {MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${mode === m.id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  <Icon className="h-4 w-4" /> {m.label}
                </button>
              );
            })}
          </div>

          {mode === "UPI" && qr && (
            <div className="mt-3 flex flex-col items-center rounded-xl border border-slate-200 p-3">
              <img src={qr} alt="UPI QR code" className="h-40 w-40" />
              <div className="mt-1 text-[11px] text-slate-500">Parent scans and pays {formatCurrency(amt)} to {school.upiId}</div>
            </div>
          )}
          {mode !== "CASH" && mode !== "CHEQUE" && (
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={mode === "UPI" ? "UPI transaction ID / UTR (required)" : "Transaction reference (required)"}
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          )}
          {mode === "CHEQUE" && (
            <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <input
                value={chequeNo}
                onChange={(e) => setChequeNo(e.target.value)}
                placeholder="Cheque / DD No. (required, min 3 chars)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Issuing Bank (e.g. SBI)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="date"
                  value={pdcDate}
                  onChange={(e) => setPdcDate(e.target.value)}
                  title="Optional Post-Dated Cheque (PDC) maturity date"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <p className="text-[10px] text-slate-500">Leave date blank for regular current cheque, or pick a future date for a Post-Dated Cheque (PDC).</p>
            </div>
          )}

          {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}

          <button
            type="button"
            onClick={startReview}
            disabled={
              !student ||
              busy ||
              activeDues.length === 0 ||
              amt <= 0 ||
              (mode === "CHEQUE" ? chequeNo.trim().length < 3 : mode !== "CASH" && reference.trim().length < 4)
            }
            className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {amt > 0 ? `Review & collect ${formatCurrency(amt)}` : "Collect"}
          </button>
          <p className="mt-2 text-center text-[11px] text-slate-400">You can check everything before it is saved. Today: {formatDate(today())}</p>
        </div>
      </div>
    </div>
  );
}
