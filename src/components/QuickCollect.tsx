"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Search, Printer, Download, Send, CheckCircle2, RotateCcw, Banknote, Smartphone, Landmark, Receipt,
  FileCheck2, RefreshCw, AlertTriangle, Wallet, CalendarCheck, ClipboardList, UserPlus, ChevronDown, Info,
} from "lucide-react";
import { formatCurrency, formatDate, formatDateTime, todayISO } from "@/lib/format";
import { getSessionMonthOptions } from "@/lib/money";
import { downloadFeeReceiptPdf, downloadThermalFeeReceiptPdf, printThermalFeeReceipt, type FeeReceiptPdfOptions } from "@/lib/download";

// ---------- types (mirror of /api/fees/counter "card") ----------
type MonthState = "PAID" | "PAPER" | "WAIVED" | "PARTIAL" | "OVERDUE" | "DUE" | "UPCOMING" | "NO_FEE" | "NOT_JOINED";
type CardMonth = {
  ym: string; label: string; longLabel: string; state: MonthState; invoiceId: string | null; invoiceNo: string | null;
  amount: number; paid: number; balance: number; fine: number; discount: number; gross?: number; dueDate: string | null; receipts: string[];
  heads: { head: string; amount: number }[];
};
type CardDue = {
  id: string; invoiceNo: string; title: string; category: string; dueDate: string; amount: number; discount: number;
  fine: number; paid: number; balance: number; overdue: boolean; addedToday?: boolean; heads: { head: string; amount: number }[];
};
type Card = {
  student: {
    id: string; name: string; admissionNo: string; rollNumber: string | null; className: string; gradeLevel: string | null;
    fatherName: string | null; phone: string | null; bus: { code: string; fee: number } | null; wallet: number;
    studentType: string; rte: boolean; siblingDiscount: number; status: string; feeStartMonth: string; feeSetupStatus: string | null;
  };
  session: string; today: string; months: CardMonth[]; otherDues: CardDue[];
  otherPaid: { id: string; invoiceNo: string; title: string; amount: number; paper: boolean }[];
  recentReceipts: { receiptNo: string; amount: number; advanceCredited: number; method: string; paidAt: string; accountantSignatureSnapshot?: string | null; invoice: { title: string } }[];
  summary: {
    dueNow: number; dueNowMonths: string[]; dueNowOther: string[]; billedOutstanding: number; unbilledPastMonths: string[];
    unbilledPastAmount: number; paidMonths: number; sessionNet: number; sessionPaid: number; paidUpTo: string | null; noFeeSet: boolean;
  };
  setup: "NONE" | "PAPER_REGISTER" | "NEW_ADMISSION";
  startupFees: { id: string; title: string; category: string; frequency: string; amount: number; alreadyBilled: boolean }[];
  chargeOptions: {
    catalog: { id: string; name: string; category: string; stock: number; price: number }[];
    fees: { id: string; title: string; category: string; frequency: string; applicableTo: string; amount: number }[];
    cautionHeld: number;
  };
  version: string;
};
type Sibling = { id: string; name: string; className: string; totalDue: number };
type Result = {
  id: string;
  name: string;
  admissionNo: string;
  className: string;
  fatherName: string | null;
  status: string;
  studentType?: string;
  wallet?: number;
  pendingDue?: number;
  overdueDue?: number;
  paidTillLabel?: string | null;
  feeSetupNeeded?: boolean;
  feeStatusCode?: "INACTIVE" | "SETUP_NEEDED" | "OVERDUE" | "DUE" | "CLEAR";
  feeStatusSummary?: string;
};
type SavedReceipt = { id: string; receiptNo: string; invoiceId: string; invoiceNo: string; title: string; amount: number; advanceCredited: number; method: string; accountantSignatureSnapshot?: string | null };
type Done = { receipts: SavedReceipt[]; total: number; discountReduced?: number; cash: number; walletUse: number; extra: number; method: string; reference: string | null; at: string; balanceAfter: number; cancelled?: boolean };
type Head = { head: string; amount: number; category?: string };
type Line = { key: string; title: string; sub: string; amount: number; dueDate: string; invoiceId: string | null; gross: number; discount: number; fine: number; paid: number; heads: Head[] };
type Adjust = { invoiceId: string; title: string; gross: number; discount: number; fine: number; mode: "DISCOUNT" | "WAIVE_FINE" };

const MODES = [
  { id: "CASH", label: "Cash", icon: Banknote },
  { id: "UPI", label: "UPI / QR", icon: Smartphone },
  { id: "BANK_TRANSFER", label: "Bank", icon: Landmark },
  { id: "CHEQUE", label: "Cheque", icon: FileCheck2 },
];
const r2 = (n: number) => Math.round(n * 100) / 100;
const SELECTABLE: MonthState[] = ["DUE", "OVERDUE", "PARTIAL", "UPCOMING"];
const DONE_STATES: MonthState[] = ["PAID", "PAPER", "WAIVED"];

const TILE: Record<MonthState, { box: string; tag: string; text: string }> = {
  PAID: { box: "border-emerald-200 bg-emerald-50", tag: "text-emerald-700", text: "Paid" },
  PAPER: { box: "border-emerald-200 bg-emerald-50/60", tag: "text-emerald-700", text: "Paid (paper)" },
  WAIVED: { box: "border-sky-200 bg-sky-50", tag: "text-sky-700", text: "Waived" },
  PARTIAL: { box: "border-amber-300 bg-amber-50", tag: "text-amber-800", text: "Part paid" },
  OVERDUE: { box: "border-rose-300 bg-rose-50", tag: "text-rose-700", text: "Overdue" },
  DUE: { box: "border-amber-300 bg-amber-50", tag: "text-amber-800", text: "Due" },
  UPCOMING: { box: "border-slate-200 bg-white", tag: "text-slate-500", text: "Not billed" },
  NO_FEE: { box: "border-dashed border-slate-200 bg-slate-50", tag: "text-slate-400", text: "No fee set" },
  NOT_JOINED: { box: "border-dashed border-slate-200 bg-slate-50", tag: "text-slate-400", text: "Before joining" },
};

const keyOfMonth = (m: CardMonth) => (m.invoiceId ? `inv:${m.invoiceId}` : `m:${m.ym}`);

/** Default ticks: everything already due today, plus months up to this month that were never billed. */
function defaultPicks(card: Card): Set<string> {
  const s = new Set<string>();
  const thisMonth = card.today.slice(0, 7);
  for (const m of card.months) {
    if (["DUE", "OVERDUE", "PARTIAL"].includes(m.state) && (m.dueDate || "") <= card.today) s.add(keyOfMonth(m));
    if (m.state === "UPCOMING" && m.ym <= thisMonth) s.add(keyOfMonth(m));
  }
  for (const d of card.otherDues) if (d.dueDate <= card.today) s.add(`inv:${d.id}`);
  return s;
}

export function QuickCollect({
  school,
  onCollected,
  onTcDues,
  initialStudentId,
  role = "ACCOUNTANT",
}: {
  school: { schoolName: string; udiseCode?: string; upiId: string; upiPayeeName: string };
  onTcDues: (admissionNo: string) => void;
  onCollected?: () => void;
  initialStudentId?: string | null;
  role?: string;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [searching, setSearching] = useState(false);
  const [card, setCard] = useState<Card | null>(null);
  const [siblings, setSiblings] = useState<Sibling[]>([]);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [useWallet, setUseWallet] = useState(false);
  const [amount, setAmount] = useState("");
  const [amountTouched, setAmountTouched] = useState(false);
  const [keepExtra, setKeepExtra] = useState(true);
  const [mode, setMode] = useState("CASH");
  const [reference, setReference] = useState("");
  const [chequeNo, setChequeNo] = useState("");
  const [bankName, setBankName] = useState("");
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [review, setReview] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [showPaper, setShowPaper] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [adjust, setAdjust] = useState<Adjust | null>(null);
  const [showConcession, setShowConcession] = useState(false);
  const [discMode, setDiscMode] = useState<"NONE" | "FLAT" | "PERCENT">("NONE");
  const [discVal, setDiscVal] = useState("");
  const [discTarget, setDiscTarget] = useState("OVERALL");
  const [discReason, setDiscReason] = useState("");
  const [posWidth, setPosWidth] = useState<58 | 80>(() =>
    typeof window !== "undefined" && window.localStorage.getItem("dca_pos_width_mm") === "80" ? 80 : 58
  );
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => searchRef.current?.focus(), []);

  // ---------- live data ----------
  const applyCard = useCallback((c: Card, keepSelection: boolean) => {
    setCard(c);
    setLoadedAt(new Date());
    setPicked((prev) => {
      if (!keepSelection) return defaultPicks(c);
      // keep only ticks that are still payable on the fresh card
      const valid = new Set<string>([
        ...c.months.filter((m) => SELECTABLE.includes(m.state)).map(keyOfMonth),
        ...c.otherDues.map((d) => `inv:${d.id}`),
      ]);
      return new Set([...prev].filter((k) => valid.has(k)));
    });
    if (!keepSelection) {
      setUseWallet(c.student.wallet > 0); // advance is used first by default
      setAmountTouched(false);
    }
  }, []);

  const loadStudent = useCallback(
    async (id: string, keepSelection = false): Promise<Card | null> => {
      setLoading(true);
      setError("");
      const res = await fetch(`/api/fees/counter?studentId=${encodeURIComponent(id)}`, { cache: "no-store" });
      const d = await res.json().catch(() => ({}));
      setLoading(false);
      if (!res.ok || !d.card) {
        setError(d.error || "Could not load this student. Check the connection and try again.");
        return null;
      }
      applyCard(d.card, keepSelection);
      setSiblings((d.siblings || []).map((s: Sibling & { totalDue: number }) => ({ id: s.id, name: s.name, className: s.className, totalDue: s.totalDue })));
      setResults([]);
      return d.card;
    },
    [applyCard]
  );

  useEffect(() => {
    if (initialStudentId) void loadStudent(initialStudentId);
  }, [initialStudentId, loadStudent]);

  // refresh when the cashier comes back to this tab, so nothing is collected on old numbers
  useEffect(() => {
    const onFocus = () => {
      if (card && !review && !done && !busy) void loadStudent(card.student.id, true);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [card, review, done, busy, loadStudent]);

  // search
  useEffect(() => {
    if (card || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      const res = await fetch(`/api/fees/counter?q=${encodeURIComponent(q.trim())}`, { cache: "no-store" });
      const d = await res.json().catch(() => ({ results: [] }));
      setResults(d.results || []);
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q, card]);

  // ---------- what is ticked ----------
  const lines: Line[] = useMemo(() => {
    if (!card) return [];
    const out: Line[] = [];
    for (const m of card.months) {
      const k = keyOfMonth(m);
      if (!picked.has(k)) continue;
      out.push({
        key: k,
        title: `${m.longLabel} monthly fee`,
        sub: m.state === "UPCOMING" ? "will be billed now" : m.state === "PARTIAL" ? `balance (₹${m.paid} paid)` : m.state === "OVERDUE" ? `overdue${m.fine ? ` · incl. fine ₹${m.fine}` : ""}` : `due ${m.dueDate ? formatDate(m.dueDate) : ""}`,
        amount: m.balance,
        dueDate: m.dueDate || `${m.ym}-28`,
        invoiceId: m.invoiceId,
        gross: m.gross ?? m.amount,
        discount: m.discount,
        fine: m.fine,
        paid: m.paid,
        heads: m.heads,
      });
    }
    for (const d of card.otherDues) {
      const k = `inv:${d.id}`;
      if (picked.has(k)) out.push({ key: k, title: d.title, sub: d.overdue ? `overdue since ${formatDate(d.dueDate)}` : `due ${formatDate(d.dueDate)}`, amount: d.balance, dueDate: d.dueDate, invoiceId: d.id, gross: d.amount, discount: d.discount, fine: d.fine, paid: d.paid, heads: d.heads });
    }
    return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [card, picked]);

  const grossSelectedTotal = r2(lines.reduce((t, l) => t + l.amount, 0));
  const discEligibleSum = useMemo(() => {
    if (discTarget === "OVERALL") return grossSelectedTotal;
    const one = lines.find((l) => l.key === discTarget);
    return one ? one.amount : grossSelectedTotal;
  }, [lines, discTarget, grossSelectedTotal]);
  const discAmount = useMemo(() => {
    if (discMode === "NONE") return 0;
    const raw = Number(discVal) || 0;
    if (raw <= 0) return 0;
    const computed = discMode === "PERCENT" ? r2((discEligibleSum * Math.min(100, raw)) / 100) : r2(raw);
    return r2(Math.min(discEligibleSum, computed));
  }, [discMode, discVal, discEligibleSum]);
  const total = r2(Math.max(0, grossSelectedTotal - discAmount));
  const walletAvail = card?.student.wallet || 0;
  const walletUse = useWallet ? r2(Math.min(walletAvail, total)) : 0;
  const toReceive = r2(Math.max(0, total - walletUse));
  const amt = amount === "" ? 0 : Number(amount) || 0;
  const extra = r2(Math.max(0, amt + walletUse - total));
  const short = r2(Math.max(0, total - walletUse - amt));

  // the amount box follows the selection until the cashier types a different amount
  useEffect(() => {
    if (!amountTouched) setAmount(toReceive > 0 ? String(toReceive) : "");
  }, [toReceive, amountTouched]);

  useEffect(() => {
    if (mode !== "UPI" || amt <= 0 || !school.upiId) return setQr("");
    const uri = `upi://pay?pa=${encodeURIComponent(school.upiId)}&pn=${encodeURIComponent(school.upiPayeeName)}&am=${amt.toFixed(2)}&tn=${encodeURIComponent(card?.student.admissionNo || "FEES")}&cu=INR`;
    QRCode.toDataURL(uri, { width: 180, margin: 1 }).then(setQr).catch(() => setQr(""));
  }, [mode, amt, school.upiId, school.upiPayeeName, card]);

  function toggle(k: string) {
    setError("");
    setAmountTouched(false);
    const month = card?.months.find((m) => keyOfMonth(m) === k);
    if (!card || !month) {
      setPicked((prev) => {
        const n = new Set(prev);
        if (n.has(k)) n.delete(k);
        else n.add(k);
        return n;
      });
      return;
    }
    // Months are paid in order: ticking a month adds every earlier open month,
    // unticking one removes every later month.
    const open = card.months.filter((m) => SELECTABLE.includes(m.state));
    const has = picked.has(k);
    const next = new Set(picked);
    if (has) {
      const removed = open.filter((m) => m.ym > month.ym && picked.has(keyOfMonth(m)));
      for (const m of open) if (m.ym >= month.ym) next.delete(keyOfMonth(m));
      setNotice(removed.length ? `Removed ${removed.map((m) => m.label).join(", ")} too — months are paid in order.` : "");
    } else {
      const added = open.filter((m) => m.ym < month.ym && !picked.has(keyOfMonth(m)));
      for (const m of open) if (m.ym <= month.ym) next.add(keyOfMonth(m));
      setNotice(added.length ? `${added.map((m) => m.longLabel).join(", ")} ${added.length > 1 ? "are" : "is"} still open, so ${added.length > 1 ? "they were" : "it was"} added first — months are paid in order.` : "");
    }
    setPicked(next);
  }

  function pickMonthsUntil(ym: string | null) {
    if (!card) return;
    setPicked((prev) => {
      const n = new Set([...prev].filter((k) => !k.startsWith("m:") && !card.months.some((m) => m.invoiceId && k === `inv:${m.invoiceId}`)));
      for (const m of card.months) if (SELECTABLE.includes(m.state) && (ym === null || m.ym <= ym)) n.add(keyOfMonth(m));
      return n;
    });
    setAmountTouched(false);
  }

  function reset() {
    setAdjust(null);
    setShowConcession(false);
    setDiscMode("NONE");
    setDiscVal("");
    setDiscTarget("OVERALL");
    setDiscReason("");
    setCard(null);
    setSiblings([]);
    setPicked(new Set());
    setUseWallet(false);
    setAmount("");
    setAmountTouched(false);
    setReference("");
    setChequeNo("");
    setBankName("");
    setMode("CASH");
    setDone(null);
    setReview(false);
    setError("");
    setNotice("");
    setShowPaper(false);
    setQ("");
    setTimeout(() => searchRef.current?.focus(), 50);
  }

  const refOk = mode === "CASH" || amt <= 0 || (mode === "CHEQUE" ? chequeNo.trim().length >= 3 : reference.trim().length >= 4);
  const canReview = !!card && lines.length > 0 && (amt > 0 || walletUse > 0) && refOk && (extra <= 0 || keepExtra) && !busy;

  async function removeCharge(invoiceId: string, title: string) {
    if (!card) return;
    if (!window.confirm(`Remove "${title}"? It is not paid yet. Store items go back to stock. (Kept in records as cancelled.)`)) return;
    const res = await fetch("/api/fees/counter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "remove_charge", studentId: card.student.id, invoiceId }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setError(d.error || "Could not remove.");
    applyCard(d.card, true);
    setNotice(`Removed "${title}".`);
  }

  // Step 1: re-read the live card, then show the check screen
  async function startReview() {
    if (!card) return;
    setError("");
    setNotice("");
    const before = card.version;
    const fresh = await loadStudent(card.student.id, true);
    if (!fresh) return;
    if (fresh.version !== before) {
      setNotice("This student's fees changed a moment ago (another payment or change). The card is updated — please check the ticks and amount again.");
      return;
    }
    setReview(true);
  }

  // Step 2: save — the server checks the card version and total again
  async function confirm() {
    if (!card) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/fees/counter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "collect",
        studentId: card.student.id,
        version: card.version,
        expectedTotal: total,
        invoiceIds: lines.filter((l) => l.key.startsWith("inv:")).map((l) => l.key.slice(4)),
        months: lines.filter((l) => l.key.startsWith("m:")).map((l) => l.key.slice(2)),
        walletUse,
        amount: amt,
        keepExtra,
        ...(discMode !== "NONE" && discAmount > 0
          ? {
              discountMode: discMode,
              discountValue: Number(discVal) || 0,
              discountTarget: discTarget,
              discountReason: discReason.trim(),
            }
          : {}),
        method: mode,
        reference: mode !== "CASH" && mode !== "CHEQUE" ? reference.trim() : undefined,
        chequeNo: mode === "CHEQUE" ? chequeNo.trim() : undefined,
        bankName: mode === "CHEQUE" ? bankName.trim() || undefined : undefined,
      }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setReview(false);
      if (d.card) applyCard(d.card, true);
      if (d.stale) setNotice(d.error);
      else setError(d.error || "Could not save. Nothing was changed.");
      return;
    }
    setReview(false);
    setDiscMode("NONE");
    setDiscVal("");
    setDiscReason("");
    applyCard(d.card, false);
    setDone({
      receipts: d.receipts, total: d.total, discountReduced: d.discountReduced || 0, cash: d.cash, walletUse: d.walletUse, extra: d.extra, method: d.method,
      reference: d.reference, at: new Date().toISOString(), balanceAfter: d.card.summary.billedOutstanding,
    });
    onCollected?.();
  }

  async function cancelReceipts() {
    if (!done || !card) return;
    const reason = window.prompt(
      `Cancel ${done.receipts.map((r) => r.receiptNo).join(", ")}?\nThe receipts stay in the records marked CANCELLED, the dues open again and any advance used goes back.\n\nReason (required):`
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
        await loadStudent(card.student.id);
        return;
      }
    }
    setBusy(false);
    setDone({ ...done, cancelled: true });
    await loadStudent(card.student.id);
    onCollected?.();
  }

  function receiptPayload(): FeeReceiptPdfOptions | null {
    if (!done || !card) return null;
    const cashApplied = r2(done.receipts.filter((r) => r.method !== "ADVANCE_CREDIT").reduce((t, r) => t + r.amount, 0));
    return {
      schoolName: school.schoolName,
      udiseCode: school.udiseCode,
      invoiceNo: Array.from(new Set(done.receipts.map((r) => r.invoiceNo))).join(", "),
      receiptNo: done.receipts.filter((r) => r.method !== "ADVANCE_CREDIT").map((r) => r.receiptNo).join(" / ") || done.receipts.map((r) => r.receiptNo).join(" / "),
      studentName: card.student.name,
      fatherName: card.student.fatherName,
      admissionNo: card.student.admissionNo,
      className: card.student.className,
      title: done.receipts.length === 1 ? done.receipts[0].title : `Fee collection (${done.receipts.length} items)`,
      items: done.receipts.map((r) => ({ head: `${r.title}${r.method === "ADVANCE_CREDIT" ? " — from advance" : ""}`, amount: r.amount })),
      grossAmount: r2(done.total + (done.discountReduced || 0)),
      discount: done.discountReduced || 0,
      lateFine: 0,
      paidAmount: cashApplied,
      totalPaidOnInvoice: done.total,
      balance: done.balanceAfter,
      method: done.method,
      reference: done.reference,
      paidAt: done.at,
      advanceCredited: done.extra,
      status: done.cancelled ? "REVERSED" : undefined,
      accountantSignatureSnapshot: done.receipts.find((r) => r.method !== "ADVANCE_CREDIT")?.accountantSignatureSnapshot ?? done.receipts[0]?.accountantSignatureSnapshot,
    };
  }

  function whatsappLink(): string | null {
    if (!done || !card) return null;
    const ten = String(card.student.phone || "").replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(ten)) return null;
    const msg = [
      `${school.schoolName} — Fee receipt`,
      `Student: ${card.student.name} (${card.student.admissionNo}), ${card.student.className}`,
      `Paid for: ${done.receipts.map((r) => r.title).join(", ")}`,
      `Received: Rs.${done.cash}${done.walletUse ? ` + Rs.${done.walletUse} from advance` : ""} on ${formatDateTime(done.at)}`,
      `Receipt no: ${done.receipts.map((r) => r.receiptNo).join(", ")}`,
      ...(done.extra > 0 ? [`Rs.${done.extra} kept as advance for future fees.`] : []),
      done.balanceAfter > 0 ? `Still due: Rs.${done.balanceAfter}` : "No dues pending. Thank you.",
    ];
    return `https://wa.me/91${ten}?text=${encodeURIComponent(msg.join("\n"))}`;
  }

  // =====================================================================
  // DONE
  // =====================================================================
  if (done && card) {
    if (done.cancelled) {
      return (
        <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-lg font-bold text-rose-700">Receipt cancelled</h2>
          <p className="mt-1 text-sm text-slate-600">{done.receipts.map((r) => r.receiptNo).join(" · ")} kept in records as cancelled. The dues are open again.</p>
          <div className="mt-5 flex justify-center gap-2">
            <button type="button" onClick={() => { setDone(null); }} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Back to {card.student.name}</button>
            <button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"><RotateCcw className="h-4 w-4" /> Next student</button>
          </div>
        </div>
      );
    }
    const wa = whatsappLink();
    const payload = receiptPayload();
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h2 className="mt-2 text-xl font-bold text-slate-900">{formatCurrency(done.cash)} received</h2>
          <p className="text-sm text-slate-600">{card.student.name} · {card.student.className} · {MODES.find((m) => m.id === done.method)?.label || done.method} · {formatDateTime(done.at)}</p>
        </div>
        <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
          {done.receipts.map((r) => (
            <div key={r.id} className="flex items-center justify-between px-3 py-2">
              <div>
                <div className="font-medium text-slate-900">{r.title}</div>
                <div className="font-mono text-[11px] text-slate-500">{r.receiptNo}{r.method === "ADVANCE_CREDIT" ? " · from advance" : ""}</div>
              </div>
              <div className="font-semibold">{formatCurrency(r.amount)}</div>
            </div>
          ))}
          {done.extra > 0 && (
            <div className="flex items-center justify-between bg-emerald-50 px-3 py-2 text-emerald-800"><span>Kept as advance</span><strong>{formatCurrency(done.extra)}</strong></div>
          )}
        </div>
        <p className={`mt-3 rounded-lg px-3 py-2 text-center text-sm font-medium ${done.balanceAfter > 0 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
          {done.balanceAfter > 0 ? `Still due after this: ${formatCurrency(done.balanceAfter)}` : "No dues pending for this student."}
          {card.student.wallet > 0 ? ` · Advance balance ${formatCurrency(card.student.wallet)}` : ""}
        </p>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => payload && void printThermalFeeReceipt({ ...payload, paperWidthMm: posWidth })} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800">
            <Printer className="h-4 w-4" /> Print receipt ({posWidth}mm)
          </button>
          <button type="button" onClick={() => payload && void downloadFeeReceiptPdf(payload)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700">
            <Download className="h-4 w-4" /> A4 receipt (2 copies)
          </button>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"><Send className="h-3.5 w-3.5" /> WhatsApp parent</a>
          ) : (
            <span className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-3 py-2.5 text-xs text-slate-400">No mobile on file</span>
          )}
          <button type="button" onClick={() => payload && void downloadThermalFeeReceiptPdf({ ...payload, paperWidthMm: posWidth })} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Receipt className="h-3.5 w-3.5" /> Roll PDF</button>
          <button type="button" onClick={reset} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><RotateCcw className="h-3.5 w-3.5" /> Next student</button>
        </div>
        <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          Printer roll:
          {[58, 80].map((w) => (
            <button key={w} type="button" onClick={() => { setPosWidth(w as 58 | 80); window.localStorage.setItem("dca_pos_width_mm", String(w)); }} className={`rounded px-2 py-0.5 font-semibold ${posWidth === w ? "bg-slate-900 text-white" : "border border-slate-200"}`}>{w}mm</button>
          ))}
        </div>
        {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
        <div className="mt-4 flex justify-center gap-4 text-xs">
          <button type="button" onClick={() => setDone(null)} className="font-semibold text-indigo-700 hover:underline">Collect more for {card.student.name}</button>
          <button type="button" disabled={busy} onClick={() => void cancelReceipts()} className="font-semibold text-rose-600 hover:underline disabled:opacity-50">{busy ? "Cancelling…" : "Made a mistake? Cancel"}</button>
        </div>
      </div>
    );
  }

  // =====================================================================
  // REVIEW
  // =====================================================================
  if (review && card) {
    let cashLeft = amt;
    let walletLeft = walletUse;
    const plan = lines.map((l) => {
      const w = r2(Math.min(walletLeft, l.amount));
      walletLeft = r2(walletLeft - w);
      const c = r2(Math.min(cashLeft, l.amount - w));
      cashLeft = r2(cashLeft - c);
      return { ...l, w, c, left: r2(l.amount - w - c) };
    });
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold text-slate-900">Check before saving</h2>
        <p className="text-sm text-slate-600">{card.student.name} · {card.student.className} · {card.student.admissionNo}</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[460px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase text-slate-500">
                <th className="py-1.5">For</th>
                <th className="py-1.5 text-right">Amount</th>
                {walletUse > 0 && <th className="py-1.5 text-right">From advance</th>}
                <th className="py-1.5 text-right">Paid now</th>
                <th className="py-1.5 text-right">Still due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plan.map((p) => (
                <tr key={p.key}>
                  <td className="py-2">{p.title}<div className="text-[11px] text-slate-400">{p.sub}</div></td>
                  <td className="py-2 text-right">{formatCurrency(p.amount)}</td>
                  {walletUse > 0 && <td className="py-2 text-right text-emerald-700">{p.w ? formatCurrency(p.w) : "—"}</td>}
                  <td className="py-2 text-right font-semibold">{p.c ? formatCurrency(p.c) : "—"}</td>
                  <td className={`py-2 text-right ${p.left > 0 ? "font-semibold text-amber-700" : "text-slate-400"}`}>{formatCurrency(p.left)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
          {discAmount > 0 && (
            <>
              <Row label="Selected fees gross" value={formatCurrency(grossSelectedTotal)} />
              <Row label={`Fee reduction (${discMode === "PERCENT" ? `${discVal}%` : `₹${discVal}`}${discTarget !== "OVERALL" ? " on 1 item" : " overall"}${discReason ? ` · ${discReason}` : ""})`} value={`− ${formatCurrency(discAmount)}`} tone="text-indigo-700" />
            </>
          )}
          <Row label="Total of ticked fees" value={formatCurrency(total)} />
          {walletUse > 0 && <Row label="Paid from advance" value={`− ${formatCurrency(walletUse)}`} tone="text-emerald-700" />}
          <Row label={`Received now (${MODES.find((m) => m.id === mode)?.label}${reference ? ` · ${reference}` : chequeNo ? ` · ${chequeNo}` : ""})`} value={formatCurrency(amt)} strong />
          {extra > 0 && <Row label="Extra kept as advance" value={formatCurrency(extra)} tone="text-emerald-700" />}
          {short > 0 && <Row label="Will remain due" value={formatCurrency(short)} tone="text-amber-700" />}
        </div>
        {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          <button type="button" disabled={busy} onClick={() => void confirm()} className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">{busy ? "Saving…" : "Confirm & save"}</button>
          <button type="button" disabled={busy} onClick={() => setReview(false)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Back to edit</button>
          <button type="button" disabled={busy} onClick={reset} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100">Discard</button>
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-400">Nothing is saved until you press Confirm. The figures are checked again on the server when you do.</p>
      </div>
    );
  }

  // =====================================================================
  // MAIN
  // =====================================================================
  return (
    <div className="space-y-4">
      {/* Search */}
      <div data-tour="fees-qc-search" className="relative rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
          <input
            ref={searchRef}
            value={card ? `${card.student.name} · ${card.student.admissionNo}` : q}
            onChange={(e) => {
              if (card) reset();
              setQ(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) void loadStudent(results[0].id);
            }}
            placeholder="Find student — name, admission no, roll no, father's name or phone"
            className="w-full rounded-xl border border-slate-300 py-2.5 pl-11 pr-28 text-base focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          {card && (
            <button type="button" onClick={reset} className="absolute right-2 top-2 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">Change</button>
          )}
        </div>
        {!card && results.length > 0 && (
          <div className="absolute inset-x-3 z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
            {results.map((r) => (
              <button key={r.id} type="button" onClick={() => void loadStudent(r.id)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-indigo-50">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-slate-900">{r.name}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${r.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                      {r.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">{r.admissionNo} · {r.className}{r.fatherName ? ` · F: ${r.fatherName}` : ""}</div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  {r.feeStatusSummary && (
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      r.feeStatusCode === "OVERDUE"
                        ? "bg-rose-100 text-rose-700"
                        : r.feeStatusCode === "DUE"
                        ? "bg-amber-100 text-amber-800"
                        : r.feeStatusCode === "SETUP_NEEDED"
                        ? "bg-indigo-100 text-indigo-800"
                        : r.feeStatusCode === "INACTIVE"
                        ? "bg-slate-200 text-slate-700"
                        : "bg-emerald-100 text-emerald-800"
                    }`}>
                      {r.feeStatusSummary}
                    </span>
                  )}
                  {(r.wallet || 0) > 0 && (
                    <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                      Advance {formatCurrency(r.wallet || 0)}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
        {!card && q.trim().length >= 2 && !searching && results.length === 0 && <p className="mt-2 px-1 text-xs text-slate-500">No student found. Try the admission number or father&apos;s name.</p>}
        {!card && q.trim().length < 2 && !loading && (
          <p className="mt-2 px-1 text-xs text-slate-500">Pick a student to see their full fee card: which months are paid, what is due, and any advance.</p>
        )}
        {loading && !card && <p className="mt-2 px-1 text-xs text-slate-500">Loading…</p>}
      </div>

      {error && !card && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}

      {card && (
        <>
          <StudentStrip card={card} siblings={siblings} onOpen={(id) => void loadStudent(id)} loadedAt={loadedAt} loading={loading} onRefresh={() => void loadStudent(card.student.id, true)} onConcession={() => setShowConcession(true)} onOpenPaper={() => setShowPaper(true)} />
          {adjust && (
            <AdjustBox adjust={adjust} onClose={() => setAdjust(null)} onDone={async (msg) => { setAdjust(null); setNotice(msg); await loadStudent(card.student.id, true); }} />
          )}
          {showConcession && (
            <ConcessionBox card={card} role={role} onClose={() => setShowConcession(false)} onDone={async (msg) => { setShowConcession(false); setNotice(msg); await loadStudent(card.student.id, true); }} />
          )}

          {card.student.status === "TC_ISSUED" ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <strong>TC issued</strong> · Collect existing bills in part or in full. Enrolment stays closed.
              <button type="button" className="mt-3 block rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white" onClick={() => onTcDues(card.student.admissionNo)}>View &amp; collect TC dues</button>
            </div>
          ) : card.student.status !== "ACTIVE" ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              This student is <strong>{card.student.status.replace("_", " ").toLowerCase()}</strong>. New fees can&apos;t be collected. Old receipts are under Invoices &amp; Receipts.
            </div>
          ) : card.setup === "PAPER_REGISTER" || showPaper ? (
            <PaperRegister card={card} onSaved={(c) => { applyCard(c, false); setShowPaper(false); setNotice("Paper record saved. The card below now shows what is really due."); }} onClose={showPaper ? () => setShowPaper(false) : undefined} />
          ) : card.setup === "NEW_ADMISSION" ? (
            <NewAdmission card={card} onSaved={(c) => { applyCard(c, false); setNotice("Fees set up. Admission fees and the first month are ticked below — collect them now or later."); }} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-5">
              {/* LEFT: status + card */}
              <div className="space-y-4 lg:col-span-3">
                <StatusLine card={card} />
                {card.student.feeSetupStatus === "SKIPPED" && card.summary.paidMonths === 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <span><strong>First-time check:</strong> Paid-till month was skipped earlier. Set paid-till month from old registers before collecting if paid earlier.</span>
                    <button type="button" onClick={() => setShowPaper(true)} className="rounded-lg bg-amber-700 px-2.5 py-1 font-semibold text-white hover:bg-amber-800">
                      Set Paid-Till Month
                    </button>
                  </div>
                )}
                {notice && <div className="flex gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-900"><Info className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

                <section data-tour="fees-qc-card" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Monthly fees {card.session}</h3>
                      <p className="text-[11px] text-slate-500">Tap a month to add it. Months are paid in order — earlier open months are added automatically. Future months can be paid in advance.</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <QuickBtn onClick={() => pickMonthsUntil(card.today.slice(0, 7))}>Till this month</QuickBtn>
                      <QuickBtn onClick={() => {
                        const firstOpen = card.months.find((m) => SELECTABLE.includes(m.state) && m.ym > card.today.slice(0, 7));
                        const ups = card.months.filter((m) => SELECTABLE.includes(m.state) && m.ym > card.today.slice(0, 7));
                        const target = ups[2] || ups[ups.length - 1] || firstOpen;
                        if (target) pickMonthsUntil(target.ym);
                      }}>+3 months advance</QuickBtn>
                      <QuickBtn onClick={() => pickMonthsUntil(null)}>Full session</QuickBtn>
                      <QuickBtn onClick={() => { setPicked((p) => new Set([...p].filter((k) => !card.months.some((m) => keyOfMonth(m) === k)))); setAmountTouched(false); }}>Clear months</QuickBtn>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                    {card.months.map((m) => {
                      const sel = picked.has(keyOfMonth(m));
                      const can = SELECTABLE.includes(m.state);
                      const st = TILE[m.state];
                      const isNow = m.ym === card.today.slice(0, 7);
                      return (
                        <button
                          key={m.ym}
                          type="button"
                          disabled={!can}
                          onClick={() => toggle(keyOfMonth(m))}
                          title={m.heads.map((h) => `${h.head}: ₹${h.amount}`).join("\n") + (m.receipts.length ? `\nReceipts: ${m.receipts.join(", ")}` : "")}
                          className={`relative rounded-xl border px-2 py-2 text-left transition ${sel ? "border-indigo-600 bg-indigo-600 text-white shadow" : `${st.box} ${can ? "hover:border-indigo-400" : "cursor-default"}`} ${isNow && !sel ? "ring-2 ring-indigo-200" : ""}`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold">{m.label}</span>
                            {DONE_STATES.includes(m.state) && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                            {sel && <CheckCircle2 className="h-3.5 w-3.5" />}
                          </div>
                          <div className={`text-[11px] font-semibold ${sel ? "text-indigo-100" : st.tag}`}>{sel ? "Paying now" : st.text}</div>
                          <div className={`mt-0.5 text-xs ${sel ? "text-white" : "text-slate-700"}`}>
                            {m.state === "NOT_JOINED" || m.state === "NO_FEE" ? "—" : DONE_STATES.includes(m.state) ? formatCurrency(m.amount) : formatCurrency(m.balance)}
                          </div>
                          {isNow && <span className={`absolute -top-2 right-1.5 rounded px-1 text-[9px] font-bold ${sel ? "bg-white text-indigo-700" : "bg-indigo-600 text-white"}`}>NOW</span>}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                    <Legend c="bg-emerald-200" t="Paid" /> <Legend c="bg-amber-200" t="Due / part paid" /> <Legend c="bg-rose-200" t="Overdue" />
                    <Legend c="bg-white border border-slate-300" t="Not billed yet (pay now or in advance)" /> <Legend c="bg-indigo-600" t="In this payment" />
                  </div>
                  {card.summary.noFeeSet && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">No monthly fee is set for {card.student.className}. Set it in <strong>Easy 4-Step Setup</strong> so unbilled months can be collected.</p>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <h3 className="text-sm font-bold text-slate-900">Other fees due</h3>
                  {card.otherDues.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">Nothing else is due (annual, exam, bus and other fees are all clear).</p>
                  ) : (
                    <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {card.otherDues.map((d) => {
                        const k = `inv:${d.id}`;
                        return (
                          <label key={d.id} className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${picked.has(k) ? "bg-indigo-50" : ""}`}>
                            <input type="checkbox" checked={picked.has(k)} onChange={() => toggle(k)} className="h-4 w-4 accent-indigo-600" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium text-slate-900">{d.title}</div>
                              <div className="text-[11px] text-slate-500">
                                {d.invoiceNo} · {d.overdue ? <span className="font-semibold text-rose-600">overdue since {formatDate(d.dueDate)}</span> : `due ${formatDate(d.dueDate)}`}
                                {d.paid > 0 && ` · ₹${d.paid} already paid`}{d.fine > 0 && ` · incl. fine ₹${d.fine}`}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-sm font-semibold text-slate-900">{formatCurrency(d.balance)}</div>
                              {d.paid === 0 && d.addedToday && (
                                <button type="button" onClick={(e) => { e.preventDefault(); void removeCharge(d.id, d.title); }} className="text-[11px] font-semibold text-rose-600 hover:underline">Remove</button>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </section>

                <AddCharge card={card} onAdded={(c, invoiceId) => { applyCard(c, true); if (invoiceId) setPicked((p) => new Set([...p, `inv:${invoiceId}`])); setAmountTouched(false); }} onNotice={setNotice} />

                <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <button type="button" onClick={() => setShowHistory((v) => !v)} className="flex w-full items-center justify-between px-4 py-3 text-left">
                    <span className="text-sm font-bold text-slate-900">Paid this session <span className="font-normal text-slate-500">· {card.summary.paidMonths} month(s){card.otherPaid.length ? `, ${card.otherPaid.length} other fee(s)` : ""}</span></span>
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition ${showHistory ? "rotate-180" : ""}`} />
                  </button>
                  {showHistory && (
                    <div className="space-y-3 border-t border-slate-100 px-4 pb-4 pt-3 text-xs">
                      {card.otherPaid.length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold text-slate-600">Other fees paid</div>
                          {card.otherPaid.map((o) => (
                            <div key={o.id} className="flex justify-between py-0.5"><span>{o.title}{o.paper ? " (paper)" : ""}</span><span>{formatCurrency(o.amount)}</span></div>
                          ))}
                        </div>
                      )}
                      <div>
                        <div className="mb-1 font-semibold text-slate-600">Last receipts</div>
                        {card.recentReceipts.length === 0 ? <p className="text-slate-500">No receipts yet.</p> : card.recentReceipts.map((r) => (
                          <div key={r.receiptNo} className="flex justify-between py-0.5">
                            <span><span className="font-mono">{r.receiptNo}</span> · {formatDateTime(r.paidAt)} · {r.invoice.title} · {r.method === "ADVANCE_CREDIT" ? "advance" : r.method === "PAPER_RECORD" ? "paper" : r.method}</span>
                            <span>{formatCurrency(r.amount + (r.advanceCredited || 0))}</span>
                          </div>
                        ))}
                      </div>
                      <button type="button" onClick={() => setShowPaper(true)} className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline">
                        <ClipboardList className="h-3.5 w-3.5" /> Copy more months from the paper register
                      </button>
                    </div>
                  )}
                </section>
              </div>

              {/* RIGHT: payment */}
              <div className="lg:col-span-2">
                <div data-tour="fees-qc-payment" className="sticky top-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <h3 className="text-sm font-bold text-slate-900">This payment</h3>
                  {lines.length === 0 ? (
                    <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-500">Nothing ticked yet. Tap months on the card or tick other fees.</p>
                  ) : (
                    <div className="mt-2 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                      {lines.map((l) => (
                        <div key={l.key} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                          <div className="min-w-0">
                            <div className="truncate font-medium text-slate-900">{l.title}</div>
                            <div className="text-[11px] text-slate-500">
                              {l.sub}{l.discount > 0 ? ` · concession ₹${l.discount}` : ""}
                            </div>
                            <LineBreakup l={l} />
                            {l.invoiceId ? (
                              <div className="mt-0.5 flex gap-2 text-[11px] font-semibold">
                                <button type="button" onClick={() => setAdjust({ invoiceId: l.invoiceId!, title: l.title, gross: l.gross, discount: l.discount, fine: l.fine, mode: "DISCOUNT" })} className="text-indigo-700 hover:underline">Concession</button>
                                {l.fine > 0 && <button type="button" onClick={() => setAdjust({ invoiceId: l.invoiceId!, title: l.title, gross: l.gross, discount: l.discount, fine: l.fine, mode: "WAIVE_FINE" })} className="text-amber-700 hover:underline">Waive fine ₹{l.fine}</button>}
                              </div>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold">{formatCurrency(l.amount)}</span>
                            <button type="button" onClick={() => toggle(l.key)} className="text-slate-300 hover:text-rose-500" aria-label={`Remove ${l.title}`}>✕</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {lines.length > 0 && <BreakupTotals lines={lines} />}
                  {lines.length > 0 && (
                    <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
                        <span>Reduce fee (₹ or %)</span>
                        <div className="flex gap-1">
                          {(["NONE", "FLAT", "PERCENT"] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                setDiscMode(m);
                                if (m === "NONE") {
                                  setDiscVal("");
                                  setDiscReason("");
                                }
                                setAmountTouched(false);
                              }}
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                discMode === m ? "bg-indigo-600 text-white" : "border border-slate-300 bg-white text-slate-600"
                              }`}
                            >
                              {m === "NONE" ? "No" : m === "FLAT" ? "₹ Off" : "% Off"}
                            </button>
                          ))}
                        </div>
                      </div>
                      {discMode !== "NONE" && (
                        <div className="mt-2 space-y-1.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label="Fee reduction scope"
                              value={discTarget}
                              onChange={(e) => {
                                setDiscTarget(e.target.value);
                                setAmountTouched(false);
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="OVERALL">Overall ({lines.length} items)</option>
                              {lines.map((l) => (
                                <option key={l.key} value={l.key}>Only: {l.title.slice(0, 26)}</option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={0}
                              max={discMode === "PERCENT" ? 100 : discEligibleSum}
                              step="0.01"
                              value={discVal}
                              onChange={(e) => {
                                setDiscVal(e.target.value);
                                setAmountTouched(false);
                              }}
                              placeholder={discMode === "PERCENT" ? "% (e.g. 10)" : "₹ (e.g. 200)"}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                          </div>
                          <input
                            value={discReason}
                            onChange={(e) => setDiscReason(e.target.value)}
                            placeholder="Reason for reduction (required, e.g. Merit / Approval)"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                          {discAmount > 0 && (
                            <div className="flex justify-between text-[11px] font-semibold text-indigo-700">
                              <span>Reduction applied</span>
                              <span>− {formatCurrency(discAmount)}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="mt-3 space-y-1 text-sm">
                    {discAmount > 0 && <Row label="Fee reduction" value={`− ${formatCurrency(discAmount)}`} tone="text-indigo-700" />}
                    <Row label="Total" value={formatCurrency(total)} strong />
                    {walletAvail > 0 && (
                      <label className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 ${useWallet ? "border-emerald-300 bg-emerald-50" : "border-slate-200"}`}>
                        <span className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={useWallet} disabled={total <= 0} onChange={(e) => { setUseWallet(e.target.checked); setAmountTouched(false); }} className="h-4 w-4 accent-emerald-600" />
                          <Wallet className="h-4 w-4 text-emerald-700" /> Use advance first <span className="text-xs text-slate-500">({formatCurrency(walletAvail)} available)</span>
                        </span>
                        {useWallet && <strong className="text-emerald-700">− {formatCurrency(walletUse)}</strong>}
                      </label>
                    )}
                    <Row label="To receive" value={formatCurrency(toReceive)} strong big />
                  </div>

                  <label className="mt-3 block text-xs font-semibold text-slate-600">Amount received (₹)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={amount}
                    onChange={(e) => { setAmount(e.target.value); setAmountTouched(true); }}
                    disabled={lines.length === 0}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xl font-bold text-slate-900 disabled:bg-slate-100"
                  />
                  {amountTouched && amt !== toReceive && (
                    <button type="button" onClick={() => setAmountTouched(false)} className="mt-1 text-[11px] font-semibold text-indigo-700 hover:underline">Reset to {formatCurrency(toReceive)}</button>
                  )}
                  {short > 0 && amt > 0 && <p className="mt-1 text-[11px] text-amber-700">Part payment: {formatCurrency(short)} will stay due. Oldest fees are paid first.</p>}
                  {extra > 0 && (
                    <label className="mt-1 flex items-center gap-2 text-[11px] text-emerald-700">
                      <input type="checkbox" checked={keepExtra} onChange={(e) => setKeepExtra(e.target.checked)} /> Keep the extra {formatCurrency(extra)} as advance for future fees
                    </label>
                  )}

                  {amt > 0 && (
                    <>
                      <div className="mt-3 grid grid-cols-4 gap-1.5">
                        {MODES.map((m) => {
                          const Icon = m.icon;
                          return (
                            <button key={m.id} type="button" onClick={() => setMode(m.id)} className={`flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2 text-[11px] font-semibold ${mode === m.id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                              <Icon className="h-4 w-4" /> {m.label}
                            </button>
                          );
                        })}
                      </div>
                      {mode === "UPI" && qr && (
                        <div className="mt-3 flex flex-col items-center rounded-xl border border-slate-200 p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={qr} alt="UPI QR code" className="h-36 w-36" />
                          <div className="text-[11px] text-slate-500">Parent scans and pays {formatCurrency(amt)}</div>
                        </div>
                      )}
                      {(mode === "UPI" || mode === "BANK_TRANSFER") && (
                        <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={mode === "UPI" ? "UPI transaction ID / UTR (required)" : "Bank reference (required)"} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                      )}
                      {mode === "CHEQUE" && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <input value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} placeholder="Cheque no. (required)" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                          <input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                        </div>
                      )}
                    </>
                  )}

                  {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
                  <button type="button" onClick={() => void startReview()} disabled={!canReview} className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-bold text-white hover:bg-emerald-700 disabled:opacity-40">
                    {lines.length === 0 ? "Tick fees to collect" : !refOk ? "Enter the reference" : amt > 0 ? `Review & collect ${formatCurrency(amt)}` : walletUse > 0 ? `Review — pay ${formatCurrency(walletUse)} from advance` : "Enter amount"}
                  </button>
                  <p className="mt-2 text-center text-[11px] text-slate-400">You&apos;ll see a check screen before anything is saved.</p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
function Row({ label, value, strong, big, tone }: { label: string; value: string; strong?: boolean; big?: boolean; tone?: string }) {
  return (
    <div className={`flex items-center justify-between ${tone || "text-slate-700"}`}>
      <span className={big ? "font-semibold" : ""}>{label}</span>
      <span className={`${strong ? "font-bold text-slate-900" : ""} ${big ? "text-xl" : ""} ${tone || ""}`}>{value}</span>
    </div>
  );
}
function Legend({ c, t }: { c: string; t: string }) {
  return <span className="inline-flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm ${c}`} />{t}</span>;
}
function QuickBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50">{children}</button>;
}

function StudentStrip({ card, siblings, onOpen, loadedAt, loading, onRefresh, onConcession, onOpenPaper }: { card: Card; siblings: Sibling[]; onOpen: (id: string) => void; loadedAt: Date | null; loading: boolean; onRefresh: () => void; onConcession: () => void; onOpenPaper: () => void }) {
  const s = card.student;
  const owed = r2(card.summary.dueNow + card.summary.unbilledPastAmount);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold text-slate-900">{s.name}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
              {s.status.replace(/_/g, " ")}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${owed > 0 ? "bg-rose-100 text-rose-700" : card.summary.paidUpTo ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
              {card.summary.paidUpTo ? `Paid till ${card.summary.paidUpTo}` : "No month paid yet"}
              {owed > 0 ? ` · ${formatCurrency(owed)} due` : ""}
            </span>
          </div>
          <div className="text-xs text-slate-500">
            {s.className}{s.rollNumber ? ` · Roll ${s.rollNumber}` : ""} · {s.admissionNo}{s.fatherName ? ` · Father: ${s.fatherName}` : ""}{s.phone ? ` · ${s.phone}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {s.bus && <span className="rounded-lg bg-slate-100 px-2 py-1 font-semibold text-slate-700">Bus {s.bus.code} · {formatCurrency(s.bus.fee)}/mo</span>}
          {s.rte && <span className="rounded-lg bg-sky-100 px-2 py-1 font-semibold text-sky-800">RTE — fees waived</span>}
          {s.siblingDiscount > 0 && <span className="rounded-lg bg-violet-100 px-2 py-1 font-semibold text-violet-800">Sibling {s.siblingDiscount}% off tuition</span>}
          {s.wallet > 0 && <span className="rounded-lg bg-emerald-100 px-2 py-1 font-semibold text-emerald-800">Advance {formatCurrency(s.wallet)}</span>}
          <button type="button" onClick={onOpenPaper} className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 font-semibold text-indigo-800 hover:bg-indigo-100">
            {card.summary.paidMonths === 0 ? "Set Paid Till" : "Paper Register"}
          </button>
          <button type="button" data-tour="fees-qc-concession" onClick={onConcession} className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 font-semibold text-violet-800 hover:bg-violet-100">Concession</button>
          <button type="button" onClick={onRefresh} title="Reload live figures" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-slate-500 hover:bg-slate-50">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {loadedAt ? loadedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : ""}
          </button>
        </div>
      </div>
      {siblings.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
          Siblings:
          {siblings.map((sb) => (
            <button key={sb.id} type="button" onClick={() => onOpen(sb.id)} className="rounded-lg border border-slate-200 px-2 py-0.5 hover:border-indigo-300 hover:bg-indigo-50">
              {sb.name} ({sb.className}) · {sb.totalDue > 0 ? <span className="font-semibold text-amber-700">{formatCurrency(sb.totalDue)} due</span> : <span className="text-emerald-700">clear</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** One sentence that tells the cashier where this student stands and what to do next. */
function StatusLine({ card }: { card: Card }) {
  const s = card.summary;
  const thisMonth = card.today.slice(0, 7);
  const next = card.months.find((m) => m.ym > thisMonth && SELECTABLE.includes(m.state));
  const unbilled = card.months.filter((m) => s.unbilledPastMonths.includes(m.ym));
  const owed = r2(s.dueNow + s.unbilledPastAmount);
  if (owed > 0) {
    const owedMonths = new Set([...s.dueNowMonths, ...unbilled.map((m) => m.longLabel)]);
    const what = card.months.filter((m) => owedMonths.has(m.longLabel)).map((m) => m.longLabel); // in month order
    const monthsTxt = what.length ? `${what.length} month${what.length > 1 ? "s" : ""} (${shortRange(what)})` : "";
    const otherTxt = s.dueNowOther.length ? `${s.dueNowOther.length} other fee${s.dueNowOther.length > 1 ? "s" : ""}` : "";
    return (
      <div className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
        <div>
          <div className="text-base font-bold text-rose-900">{formatCurrency(owed)} due now</div>
          <div className="text-sm text-rose-800">For {[monthsTxt, otherTxt].filter(Boolean).join(" and ")}. {s.paidUpTo ? `Paid up to ${s.paidUpTo}.` : "No month paid yet this session."}</div>
          <div className="mt-1 text-xs font-semibold text-rose-700">Next: these are ticked for you — check the amount on the right and collect.</div>
        </div>
      </div>
    );
  }
  if (s.billedOutstanding > 0) {
    return (
      <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <CalendarCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <div className="text-base font-bold text-amber-900">Nothing overdue · {formatCurrency(s.billedOutstanding)} billed, due later</div>
          <div className="text-sm text-amber-800">{s.paidUpTo ? `Paid up to ${s.paidUpTo}.` : ""} Tick a fee if the parent wants to pay early.</div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
      <div>
        <div className="text-base font-bold text-emerald-900">All clear{s.paidUpTo ? ` — paid up to ${s.paidUpTo}` : ""}</div>
        <div className="text-sm text-emerald-800">{next ? `Next month: ${next.longLabel} ${formatCurrency(next.balance)}. Tap it (or "+3 months advance") to collect in advance.` : "The whole session is paid."}{card.student.wallet > 0 ? ` Advance of ${formatCurrency(card.student.wallet)} is waiting to be used.` : ""}</div>
      </div>
    </div>
  );
}
function shortRange(labels: string[]) {
  if (labels.length <= 3) return labels.join(", ");
  return `${labels[0]} – ${labels[labels.length - 1]}`;
}

// ---------------------------------------------------------------------
// First time in the digital system: copy the paper register
// ---------------------------------------------------------------------
function PaperRegister({ card, onSaved, onClose }: { card: Card; onSaved: (c: Card) => void; onClose?: () => void }) {
  const thisMonth = card.today.slice(0, 7);
  const allMonths = card.months;
  const [start, setStart] = useState(card.student.feeStartMonth || allMonths[0].ym);
  const [paid, setPaid] = useState<Set<string>>(new Set());
  const [otherIds, setOtherIds] = useState<Set<string>>(new Set());
  const [prevDues, setPrevDues] = useState("");
  const [advance, setAdvance] = useState("");
  const [paperRef, setPaperRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const markable = allMonths.filter((m) => m.ym >= start && m.ym <= thisMonth && !DONE_STATES.includes(m.state));
  const paidTotal = r2(markable.filter((m) => paid.has(m.ym)).reduce((t, m) => t + (m.balance || m.amount), 0));
  const firstUnpaid = markable.find((m) => !paid.has(m.ym));
  const fees = card.startupFees.filter((f) => !f.alreadyBilled);

  function paidTill(ym: string) {
    setPaid(new Set(markable.filter((m) => m.ym <= ym).map((m) => m.ym)));
  }

  async function save(skip = false) {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/fees/counter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        skip
          ? { action: "skip_setup", studentId: card.student.id, version: card.version }
          : {
              action: "paper_register", studentId: card.student.id, version: card.version, startMonth: start,
              paidMonths: [...paid].filter((ym) => markable.some((m) => m.ym === ym)),
              otherPaid: fees.filter((f) => otherIds.has(f.id)).map((f) => ({ title: f.title, amount: f.amount })),
              previousDues: prevDues || undefined, advance: advance || undefined, paperRef: paperRef || undefined,
            }
      ),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      if (d.card) onSaved(d.card);
      return setErr(d.error || "Could not save.");
    }
    onSaved(d.card);
  }

  return (
    <div className="rounded-2xl border-2 border-indigo-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <ClipboardList className="mt-0.5 h-6 w-6 shrink-0 text-indigo-600" />
        <div>
          <h3 className="text-base font-bold text-slate-900">{onClose ? "Copy months from the paper register" : `First time for ${card.student.name} in the digital system`}</h3>
          <p className="text-sm text-slate-600">Copy what the paper register says, so the card shows only what is really due. This takes a few seconds and is not counted as today&apos;s cash.</p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
        <label className="block text-xs font-bold text-indigo-950">Quick Select: Till which month is fee already paid?</label>
        <select
          value={[...paid].sort().pop() || ""}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) setPaid(new Set());
            else paidTill(v);
          }}
          className="mt-1.5 w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-medium text-slate-800"
        >
          <option value="">Not paid yet — collect from {allMonths.find((m) => m.ym === start)?.longLabel || "start"}</option>
          {markable.map((m) => (
            <option key={m.ym} value={m.ym}>
              Already paid till {m.longLabel} ({allMonths.find((x) => x.ym === start)?.label}–{m.label})
            </option>
          ))}
        </select>
        <p className="mt-1 text-[11px] text-indigo-800">Choosing a month here automatically ticks all months up to that month as paid in old paper registers.</p>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <label className="text-xs font-semibold text-slate-700">1. Fees start from</label>
          <select value={start} onChange={(e) => { setStart(e.target.value); setPaid(new Set()); }} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
            {allMonths.map((m) => <option key={m.ym} value={m.ym}>{m.longLabel}{m.ym === allMonths[0].ym ? " (start of session)" : ""}</option>)}
          </select>
          <p className="mt-1 text-[11px] text-slate-500">Change only if the student joined later in the session.</p>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700">Paper receipt / register page (optional)</label>
          <input value={paperRef} onChange={(e) => setPaperRef(e.target.value)} placeholder="e.g. Register 3, page 41" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-700">2. Months already paid on paper</label>
          <div className="flex gap-1.5 text-[11px]">
            {markable.length > 0 && <QuickBtn onClick={() => paidTill(markable[markable.length - 1].ym)}>All till {markable[markable.length - 1].label}</QuickBtn>}
            {markable.length > 1 && <QuickBtn onClick={() => paidTill(markable[markable.length - 2].ym)}>All till {markable[markable.length - 2].label}</QuickBtn>}
            <QuickBtn onClick={() => setPaid(new Set())}>None</QuickBtn>
          </div>
        </div>
        {markable.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No months to mark (nothing billed yet up to this month, or all already paid).</p>
        ) : (
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {markable.map((m) => {
              const on = paid.has(m.ym);
              return (
                <button key={m.ym} type="button" onClick={() => setPaid((p) => { const n = new Set(p); if (n.has(m.ym)) n.delete(m.ym); else n.add(m.ym); return n; })}
                  className={`rounded-xl border px-2 py-2 text-left ${on ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-200 bg-white hover:border-emerald-400"}`}>
                  <div className="text-sm font-bold">{m.label}</div>
                  <div className={`text-[11px] ${on ? "text-emerald-50" : "text-slate-500"}`}>{on ? "Paid" : m.state === "NO_FEE" ? "No fee set" : formatCurrency(m.balance || m.amount)}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {(fees.length > 0) && (
        <div className="mt-4">
          <label className="text-xs font-semibold text-slate-700">3. Other fees already paid on paper</label>
          <div className="mt-1 flex flex-wrap gap-2">
            {fees.map((f) => (
              <label key={f.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-sm ${otherIds.has(f.id) ? "border-emerald-400 bg-emerald-50" : "border-slate-200"}`}>
                <input type="checkbox" checked={otherIds.has(f.id)} onChange={() => setOtherIds((p) => { const n = new Set(p); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })} className="accent-emerald-600" />
                {f.title} · {formatCurrency(f.amount)}
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <label className="text-xs font-semibold text-slate-700">Old dues from last year (₹, optional)</label>
          <input type="number" min={0} value={prevDues} onChange={(e) => setPrevDues(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700">Advance already with the school (₹, optional)</label>
          <input type="number" min={0} value={advance} onChange={(e) => setAdvance(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
        {paid.size > 0 ? <>Marking <strong>{paid.size} month(s)</strong> paid ({formatCurrency(paidTotal)}). </> : <>No months marked paid. </>}
        {firstUnpaid ? <>The card will show <strong>{firstUnpaid.longLabel}</strong> onwards as due.</> : markable.length ? <>All months up to now will show as paid.</> : null}
        {Number(prevDues) > 0 && <> Old dues {formatCurrency(Number(prevDues))} will be added as due.</>}
        {Number(advance) > 0 && <> {formatCurrency(Number(advance))} goes to advance.</>}
      </div>
      {err && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? "Saving…" : paid.size || otherIds.size || prevDues || advance ? "Save to fee card" : "Nothing paid yet — continue"}</button>
        {onClose ? (
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Close</button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void save(true)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Skip for now</button>
        )}
      </div>
      {!onClose && <p className="mt-2 text-[11px] text-slate-400">Skipped? You can copy paper months later from &quot;Paid this session&quot;.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------
// New admission: choose first fee month and one-time fees
// ---------------------------------------------------------------------
function NewAdmission({ card, onSaved }: { card: Card; onSaved: (c: Card) => void }) {
  const thisMonth = card.today.slice(0, 7);
  const months = card.months;
  const [start, setStart] = useState(months.some((m) => m.ym === thisMonth) ? thisMonth : months[0].ym);
  const [paidTillAtJoin, setPaidTillAtJoin] = useState("");
  const fees = card.startupFees.filter((f) => !f.alreadyBilled);
  const [ids, setIds] = useState<Set<string>>(new Set(fees.map((f) => f.id)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const oneTimeTotal = r2(fees.filter((f) => ids.has(f.id)).reduce((t, f) => t + f.amount, 0));
  const firstMonth = months.find((m) => m.ym === start);
  const selectablePaidTill = months.filter((m) => m.ym >= start && m.ym <= thisMonth);
  const _sessionMonthOpts = useMemo(() => getSessionMonthOptions(card.session), [card.session]);
  void _sessionMonthOpts;

  async function save(skip = false) {
    setBusy(true);
    setErr("");
    if (skip) {
      const res = await fetch("/api/fees/counter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "skip_setup", studentId: card.student.id, version: card.version }),
      });
      const d = await res.json().catch(() => ({}));
      setBusy(false);
      if (!res.ok) {
        if (d.card) onSaved(d.card);
        return setErr(d.error || "Could not save.");
      }
      onSaved(d.card);
      return;
    }
    const res = await fetch("/api/fees/counter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "new_admission", studentId: card.student.id, version: card.version, startMonth: start, feeIds: [...ids] }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      if (d.card) onSaved(d.card);
      return setErr(d.error || "Could not save.");
    }
    if (paidTillAtJoin && d.card) {
      const r2Res = await fetch("/api/fees/counter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_fee_baseline",
          studentId: card.student.id,
          version: d.card.version,
          feeStartMonth: start,
          feePaidTillMonth: paidTillAtJoin,
        }),
      });
      const d2 = await r2Res.json().catch(() => ({}));
      setBusy(false);
      if (r2Res.ok && d2.card) return onSaved(d2.card);
    }
    setBusy(false);
    onSaved(d.card);
  }

  return (
    <div className="rounded-2xl border-2 border-emerald-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <UserPlus className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
        <div>
          <h3 className="text-base font-bold text-slate-900">New admission — set up {card.student.name}&apos;s fees</h3>
          <p className="text-sm text-slate-600">Two quick choices: joining month / fee paid till, and one-time admission fees.</p>
        </div>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-slate-700">1. First month of fees (joining month)</label>
            <select value={start} onChange={(e) => { setStart(e.target.value); setPaidTillAtJoin(""); }} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
              {months.map((m) => <option key={m.ym} value={m.ym}>{m.longLabel}{m.ym === thisMonth ? " (this month)" : ""}</option>)}
            </select>
            {card.summary.noFeeSet && <p className="mt-1 text-[11px] text-amber-700">No monthly fee is set for {card.student.className} yet.</p>}
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Already paid fee till which month? (if paid earlier)</label>
            <select value={paidTillAtJoin} onChange={(e) => setPaidTillAtJoin(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
              <option value="">Not paid yet — collect from {firstMonth?.longLabel}</option>
              {selectablePaidTill.map((m) => (
                <option key={m.ym} value={m.ym}>Already paid till {m.longLabel}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700">2. One-time fees to charge now</label>
          {fees.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">No admission / annual fees are set for {card.student.className}. You can add them in Easy 4-Step Setup.</p>
          ) : (
            <div className="mt-1 space-y-1">
              {fees.map((f) => (
                <label key={f.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-sm">
                  <span className="flex items-center gap-2"><input type="checkbox" checked={ids.has(f.id)} onChange={() => setIds((p) => { const n = new Set(p); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })} className="accent-emerald-600" />{f.title} <span className="text-[11px] text-slate-400">{f.frequency === "ANNUAL" ? "yearly" : "one-time"}</span></span>
                  <strong>{formatCurrency(f.amount)}</strong>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
        {oneTimeTotal > 0 ? <>Bill <strong>{formatCurrency(oneTimeTotal)}</strong> admission fees now. </> : <>No one-time fees. </>}
        Monthly fees start <strong>{firstMonth?.longLabel}</strong>{firstMonth && firstMonth.amount > 0 ? ` (${formatCurrency(firstMonth.amount)}/month${card.student.bus ? " incl. bus" : ""})` : ""}.
        {card.student.rte && " RTE student: fees are waived."}
      </div>
      {err && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">{busy ? "Saving…" : "Set up fees"}</button>
        <button type="button" disabled={busy} onClick={() => void save(true)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Skip for now</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Concession on one bill / waive its late fine (accountant above the limit -> Principal approval)
// ---------------------------------------------------------------------
function AdjustBox({ adjust, onClose, onDone }: { adjust: Adjust; onClose: () => void; onDone: (msg: string) => void }) {
  const [amount, setAmount] = useState(adjust.mode === "DISCOUNT" ? String(adjust.discount || "") : String(adjust.fine));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const isFine = adjust.mode === "WAIVE_FINE";
  const amt = Number(amount) || 0;
  async function save() {
    setErr("");
    if (!isFine && (amt < 0 || amt > adjust.gross)) return setErr(`Concession must be between ₹0 and ₹${adjust.gross}.`);
    if (reason.trim().length < 3) return setErr("Write a short reason (it is saved in the log).");
    setBusy(true);
    const res = await fetch("/api/fees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(isFine ? { action: "waive_fine", invoiceId: adjust.invoiceId, reason: reason.trim() } : { action: "apply_discount", invoiceId: adjust.invoiceId, discount: amt, reason: reason.trim() }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(d.error || "Could not save.");
    if (res.status === 202) return onDone(d.message || "Sent to the Principal for approval.");
    onDone(isFine ? `Late fine waived on ${adjust.title}.` : `Concession on ${adjust.title} is now ₹${amt}.`);
  }
  return (
    <div className="rounded-2xl border-2 border-violet-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{isFine ? "Waive late fine" : "Concession on this bill"} — {adjust.title}</h3>
          <p className="text-xs text-slate-500">{isFine ? `Removes the ₹${adjust.fine} fine. It will not come back on later fine runs.` : `Bill ₹${adjust.gross}${adjust.discount ? `, current concession ₹${adjust.discount}` : ""}. Enter the total concession for this bill.`}</p>
        </div>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close">✕</button>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {!isFine && (
          <input type="number" min={0} max={adjust.gross} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Concession ₹" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        )}
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" className={`rounded-xl border border-slate-300 px-3 py-2 text-sm ${isFine ? "sm:col-span-2" : ""}`} />
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-violet-600 px-3 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">{busy ? "Saving…" : isFine ? "Waive fine" : "Save concession"}</button>
      </div>
      {!isFine && amt > 0 && <p className="mt-2 text-xs text-slate-600">Bill becomes ₹{Math.max(0, adjust.gross - amt + adjust.fine)} {adjust.fine ? `(incl. fine ₹${adjust.fine})` : ""}.</p>}
      {err && <div className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
      <p className="mt-2 text-[11px] text-slate-400">Accountant concessions above the school&apos;s limit go to the Principal for approval.</p>
    </div>
  );
}

// ---------------------------------------------------------------------
// Standing concession for the student (RTE / sibling / staff ward %): applies to bills made from now on
// ---------------------------------------------------------------------
function ConcessionBox({ card, role, onClose, onDone }: { card: Card; role: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [rte, setRte] = useState(card.student.rte);
  const [pct, setPct] = useState(String(card.student.siblingDiscount || 0));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const admin = role === "ADMIN";
  const next = card.months.find((m) => m.state === "UPCOMING");
  async function save() {
    setErr("");
    const p = Number(pct);
    if (!rte && (!Number.isFinite(p) || p < 0 || p > 100)) return setErr("Percentage must be 0–100.");
    if (reason.trim().length < 3) return setErr("Write a short reason (it is saved in the log).");
    setBusy(true);
    const res = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_student_concession", studentId: card.student.id, rteQuota: rte, siblingDiscount: rte ? 0 : p, reason: reason.trim() }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(d.error || "Could not save.");
    onDone(rte ? "RTE set: new monthly bills will be fully waived." : `Concession set to ${p}% of tuition for bills made from now on.`);
  }
  return (
    <div className="rounded-2xl border-2 border-violet-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Student concession — {card.student.name}</h3>
          <p className="text-xs text-slate-500">Applies to monthly bills made from now on (not to bills already made — use &quot;Concession&quot; on a bill for those).</p>
        </div>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close">✕</button>
      </div>
      {!admin ? (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Only the Principal / Admin can change a student&apos;s standing concession. You can still give a concession on a single bill from &quot;This payment&quot;.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <label className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 ${rte ? "border-sky-400 bg-sky-50" : "border-slate-200"}`}>
              <input type="checkbox" checked={rte} onChange={(e) => setRte(e.target.checked)} className="accent-sky-600" /> RTE quota (100% waiver)
            </label>
            {!rte && (
              <>
                <span className="text-slate-500">or</span>
                <input type="number" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} className="w-20 rounded-xl border border-slate-300 px-2 py-1.5" />
                <span className="text-slate-600">% off tuition</span>
                {[0, 10, 25, 50].map((v) => (
                  <button key={v} type="button" onClick={() => setPct(String(v))} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold hover:bg-slate-50">{v}%</button>
                ))}
              </>
            )}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (e.g. second child, staff ward)" className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
            <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-violet-600 px-3 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">{busy ? "Saving…" : "Save concession"}</button>
          </div>
          {next && <p className="mt-2 text-xs text-slate-600">Next unbilled month ({next.longLabel}) is now ₹{next.amount}; it will update after saving.</p>}
        </>
      )}
      {err && <div className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------
// Add books / uniform / other fee / custom charge (billed now, paid with the rest) or a caution deposit
// ---------------------------------------------------------------------
function AddCharge({ card, onAdded, onNotice }: { card: Card; onAdded: (c: Card, invoiceId: string | null) => void; onNotice: (m: string) => void }) {
  const [tab, setTab] = useState<"" | "catalog" | "fee" | "custom" | "caution">("");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [feeId, setFeeId] = useState("");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("OTHER");
  const [mode, setMode] = useState("CASH");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const opts = card.chargeOptions;
  const pickedItems = opts.catalog.filter((c) => (qty[c.id] || 0) > 0);
  const catalogTotal = r2(pickedItems.reduce((t, c) => t + c.price * (qty[c.id] || 0), 0));
  const fee = opts.fees.find((f) => f.id === feeId);

  async function send(payload: Record<string, unknown>, msg: string) {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/fees/counter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentId: card.student.id, ...payload }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(d.error || "Could not add.");
    onAdded(d.card, d.invoiceId || null);
    onNotice(msg);
    setTab("");
    setQty({});
    setFeeId("");
    setTitle("");
    setAmount("");
    setRef("");
  }

  const tabs: Array<[typeof tab, string]> = [["catalog", "Books & uniform"], ["fee", "Other fee"], ["custom", "Custom charge"], ["caution", "Caution deposit"]];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Add to this payment</h3>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setTab(tab === k ? "" : k); setErr(""); }} className={`rounded-lg px-2.5 py-1 font-semibold ${tab === k ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{l}</button>
          ))}
        </div>
      </div>
      {!tab && <p className="mt-1 text-xs text-slate-500">Books, uniform, exam / annual fees or any other charge — added here and paid together with the months.{opts.cautionHeld > 0 ? ` Caution deposit held: ${formatCurrency(opts.cautionHeld)}.` : ""}</p>}

      {tab === "catalog" && (
        <div className="mt-3">
          {opts.catalog.length === 0 ? (
            <p className="text-xs text-slate-500">No store items yet. Add books / uniform items under Caution · Store · PDC · Family.</p>
          ) : (
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {opts.catalog.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-900">{c.name}</div>
                    <div className="text-[11px] text-slate-500">{c.category.toLowerCase()} · {formatCurrency(c.price)} · {c.stock > 0 ? `${c.stock} in stock` : <span className="text-rose-600">out of stock</span>}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={!qty[c.id]} onClick={() => setQty((q) => ({ ...q, [c.id]: Math.max(0, (q[c.id] || 0) - 1) }))} className="h-7 w-7 rounded-lg border border-slate-200 font-bold disabled:opacity-30">−</button>
                    <span className="w-6 text-center font-semibold">{qty[c.id] || 0}</span>
                    <button type="button" disabled={(qty[c.id] || 0) >= c.stock} onClick={() => setQty((q) => ({ ...q, [c.id]: (q[c.id] || 0) + 1 }))} className="h-7 w-7 rounded-lg border border-slate-200 font-bold disabled:opacity-30">+</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {pickedItems.length > 0 && (
            <button type="button" disabled={busy} onClick={() => void send({ action: "add_charge", kind: "catalog", items: pickedItems.map((c) => ({ catalogItemId: c.id, qty: qty[c.id] })) }, `Added ${pickedItems.length} store item(s), ${formatCurrency(catalogTotal)}. It is ticked in this payment.`)} className="mt-2 w-full rounded-xl bg-indigo-600 px-3 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy ? "Adding…" : `Add ${pickedItems.reduce((t, c) => t + (qty[c.id] || 0), 0)} item(s) · ${formatCurrency(catalogTotal)}`}
            </button>
          )}
        </div>
      )}

      {tab === "fee" && (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <select value={feeId} onChange={(e) => setFeeId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2">
            <option value="">Choose a fee from Fee Setup…</option>
            {opts.fees.map((f) => <option key={f.id} value={f.id}>{f.title} · {formatCurrency(f.amount)} · {f.frequency.toLowerCase().replace("_", "-")}{f.applicableTo && f.applicableTo !== "ALL" ? ` · ${f.applicableTo.toLowerCase().replace("_", " ")}` : ""}</option>)}
          </select>
          <button type="button" disabled={busy || !fee} onClick={() => fee && void send({ action: "add_charge", kind: "fee", feeId: fee.id }, `Added ${fee.title} (${formatCurrency(fee.amount)}). It is ticked in this payment.`)} className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? "Adding…" : fee ? `Add ${formatCurrency(fee.amount)}` : "Add"}</button>
          {opts.fees.length === 0 && <p className="text-xs text-slate-500 sm:col-span-3">No one-off fees are set for {card.student.className}. Use Custom charge, or add them in Fee setup.</p>}
        </div>
      )}

      {tab === "custom" && (
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What for? e.g. Science trip, ID card" className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
          <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₹ amount" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            {["OTHER", "EXAM", "ACTIVITY", "SPORTS", "LAB", "LIBRARY", "BOOKS", "UNIFORM", "TRANSPORT"].map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}
          </select>
          <button type="button" disabled={busy || title.trim().length < 3 || !(Number(amount) > 0)} onClick={() => void send({ action: "add_charge", kind: "custom", title: title.trim(), amount, category }, `Added "${title.trim()}" (${formatCurrency(Number(amount))}). It is ticked in this payment.`)} className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50 sm:col-span-4">{busy ? "Adding…" : "Add charge"}</button>
        </div>
      )}

      {tab === "caution" && (
        <div className="mt-3">
          <p className="text-xs text-slate-500">A refundable deposit, kept separately from fees with its own CD- receipt. Settled or refunded at TC under Caution · Store · PDC · Family.{opts.cautionHeld > 0 ? ` Already held: ${formatCurrency(opts.cautionHeld)}.` : ""}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-4">
            <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₹ deposit" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
              <option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank</option><option value="CHEQUE">Cheque</option>
            </select>
            {mode !== "CASH" ? <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Reference (required)" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" /> : <span />}
            <button type="button" disabled={busy || !(Number(amount) > 0) || (mode !== "CASH" && ref.trim().length < 4)} onClick={() => { if (window.confirm(`Record a refundable caution deposit of ${formatCurrency(Number(amount))} (${mode}) for ${card.student.name}?`)) void send({ action: "caution_deposit", amount, method: mode, reference: ref }, `Caution deposit of ${formatCurrency(Number(amount))} recorded (separate CD- receipt).`); }} className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">{busy ? "Saving…" : "Record deposit"}</button>
          </div>
        </div>
      )}
      {err && <div className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
    </section>
  );
}

// ---------------------------------------------------------------------
// Fee breakup: what each line is made of, and category totals for the payment
// ---------------------------------------------------------------------
const CAT_LABEL: Record<string, string> = {
  TUITION: "Tuition", TRANSPORT: "Bus / transport", BOOKS: "Books", UNIFORM: "Uniform", EXAM: "Exam", ANNUAL: "Annual",
  ADMISSION: "Admission", LAB: "Lab", LIBRARY: "Library", SPORTS: "Sports", ACTIVITY: "Activity", COMPUTER: "Computer", OTHER: "Other",
};
function headLabel(h: Head) {
  // "Dec 2026 Tuition Fee (Class X)" -> "Tuition Fee (Class X)"
  return h.head.replace(/^[A-Z][a-z]{2} \d{4} /, "");
}
function LineBreakup({ l }: { l: Line }) {
  if (!l.heads.length && !l.discount && !l.fine && !l.paid) return null;
  const parts: string[] = l.heads.map((h) => `${headLabel(h)} ₹${h.amount}`);
  if (l.discount > 0) parts.push(`concession −₹${l.discount}`);
  if (l.fine > 0) parts.push(`late fine +₹${l.fine}`);
  if (l.paid > 0) parts.push(`already paid −₹${l.paid}`);
  return <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{parts.join(" · ")}</div>;
}
function BreakupTotals({ lines }: { lines: Line[] }) {
  // Exact: each fee head at its own amount, then concession, late fine and part already paid as separate rows.
  const byCat = new Map<string, number>();
  let concession = 0, fine = 0, paid = 0;
  for (const l of lines) {
    const heads = l.heads.length ? l.heads : [{ head: l.title, amount: l.gross, category: "OTHER" }];
    for (const h of heads) {
      const cat = (h.category || "OTHER").toUpperCase();
      byCat.set(cat, r2((byCat.get(cat) || 0) + h.amount));
    }
    concession = r2(concession + l.discount);
    fine = r2(fine + l.fine);
    paid = r2(paid + l.paid);
  }
  const rows = [...byCat.entries()].filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]);
  if (rows.length <= 1 && !concession && !fine && !paid) return null;
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
      <div className="mb-1 font-semibold text-slate-600">Fee breakup</div>
      {rows.map(([cat, v]) => (
        <div key={cat} className="flex justify-between text-slate-700"><span>{CAT_LABEL[cat] || cat.toLowerCase()}</span><span>{formatCurrency(v)}</span></div>
      ))}
      {concession > 0 && <div className="flex justify-between text-emerald-700"><span>Concession</span><span>− {formatCurrency(concession)}</span></div>}
      {fine > 0 && <div className="flex justify-between text-amber-700"><span>Late fine</span><span>+ {formatCurrency(fine)}</span></div>}
      {paid > 0 && <div className="flex justify-between text-slate-500"><span>Already paid earlier</span><span>− {formatCurrency(paid)}</span></div>}
    </div>
  );
}
