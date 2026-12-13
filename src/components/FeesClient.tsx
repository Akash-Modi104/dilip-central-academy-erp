"use client";
import { parseMoney } from "@/lib/money";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Plus,
  CreditCard,
  Receipt,
  Layers,
  BellRing,
  Check,
  Copy,
  Download,
  ExternalLink,
  Printer,
  Bus,
  Search,
  AlertTriangle,
  Wallet,
  Ban,
  Percent,
  Trash2,
  Calendar,
  QrCode,
  RotateCcw,
  Edit3,
  BarChart3,
  Compass,
  X,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { QuickCollect } from "./QuickCollect";
import { QuickSetupWizard } from "./QuickSetupWizard";
import { EnterpriseFeeSuite } from "./EnterpriseFeeSuite";
import { StudentPicker } from "./StudentPicker";
import { Badge, statusVariant } from "./Badge";
import { KpiBreakdown } from "./KpiBreakdown";
import { ListSearch, matchesSearch } from "./ListSearch";
import { Pagination, paginateSlice } from "./Pagination";
import { SearchableSelect } from "./SearchableSelect";
import {
  formatCurrency,
  formatDate, formatDateTime,
  invoiceNetPayable,
  numberToIndianWords,
  todayISO,
} from "@/lib/format";
import {
  downloadFeeReceiptPdf,
  downloadPdfTable,
  downloadStudentFeeStatementPdf,
  downloadThermalFeeReceiptPdf,
  inrPdf,
  printThermalFeeReceipt,
  type FeeReceiptPdfOptions,
} from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Payment {
  id: string;
  receiptNo: string;
  amount: number;
  method: string;
  reference: string | null;
  chequeNo: string | null;
  chequeStatus: string | null;
  status?: string; // ACTIVE | REVERSED
  reverseReason?: string | null;
  advanceCredited?: number;
  paidAt: string;
  accountantSignatureSnapshot?: string | null;
}

interface InvoiceItem {
  id: string;
  head: string;
  category: string;
  amount: number;
}

interface Invoice {
  id: string;
  invoiceNo: string;
  studentId: string;
  title: string;
  category: string;
  billingMonth: string | null;
  amount: number;
  discount: number;
  lateFine: number;
  paidAmount: number;
  dueDate: string;
  createdAt?: string;
  status: string;
  voidReason: string | null;
  student: {
    id: string;
    enrollmentStatus: string;
    admissionNo: string;
    fatherName?: string | null;
    advanceCredit: number;
    guardianPhone: string | null;
    user: { name: string };
    classroom: { id: string; name: string } | null;
    transportRoute: {
      routeCode: string;
      routeName: string;
      monthlyFee: number;
    } | null;
  };
  items: InvoiceItem[];
  payments: Payment[];
  reminders?: Array<{ sentAt: string }>;
}

interface FeeStructure {
  id: string;
  title: string;
  gradeLevel: string;
  category: string;
  amount: number;
  frequency: string;
  includeTransport: boolean;
  dueDay: number;
  applicableTo?: string;
  gstRate?: number;
}

interface StudentOption {
  id: string;
  admissionNo: string;
  advanceCredit: number;
  siblingDiscount: number;
  rteQuota: boolean;
  user: { name: string };
  classroom: { id: string; name: string } | null;
  transportRoute: {
    routeCode: string;
    routeName: string;
    monthlyFee: number;
  } | null;
}

interface FeeReminder {
  id: string;
  recipient: string;
  phone: string | null;
  deliveryStatus: string;
  language: string;
  templateType: string;
  message: string;
  sentAt: string;
  invoice: { invoiceNo: string; title: string };
  student: { user: { name: string } };
}

interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  paidTo: string;
  method: string;
  expenseDate: string;
  createdAt?: string;
}

interface DailyCollection {
  date: string;
  total: number;
  count: number;
  byMethod: Record<string, number>;
  cashInToday?: number;
  digitalInToday?: number;
  totalExpensesToday?: number;
  expensesTodayCount?: number;
  cashExpensesToday?: number;
  totalRefundsToday?: number;
  cashRefundsToday?: number;
  cashDepositedToday?: number;
  netCashInDrawerToday?: number;
  reversedTodayCount?: number;
  reversedTodayAmount?: number;
  payments: Array<{
    id: string;
    receiptNo: string;
    amount: number;
    method: string;
    paidAt: string;
    invoice: { invoiceNo: string; student: { user: { name: string } } };
  }>;
}

interface Analytics {
  headWise: Array<{ category: string; billed: number; count: number }>;
  classWise: Array<{
    className: string;
    billed: number;
    collected: number;
    pending: number;
    invoiceCount: number;
  }>;
}

const ACADEMIC_MONTHS = [
  { ym: "2026-04", label: "Apr 26" },
  { ym: "2026-05", label: "May 26" },
  { ym: "2026-06", label: "Jun 26" },
  { ym: "2026-07", label: "Jul 26" },
  { ym: "2026-08", label: "Aug 26" },
  { ym: "2026-09", label: "Sep 26" },
  { ym: "2026-10", label: "Oct 26" },
  { ym: "2026-11", label: "Nov 26" },
  { ym: "2026-12", label: "Dec 26" },
  { ym: "2027-01", label: "Jan 27" },
  { ym: "2027-02", label: "Feb 27" },
  { ym: "2027-03", label: "Mar 27" },
];

type TabKey =
  | "quick"
  | "setup"
  | "counter"
  | "invoices"
  | "monthly_card"
  | "structures"
  | "enterprise"
  | "cashier"
  | "reminders";

export function FeesClient({ user }: { user: SessionUser }) {
  const staff = user.role === "ADMIN" || user.role === "ACCOUNTANT";
  const allowedTabs: TabKey[] = staff
    ? ["quick", "invoices", "reminders", "enterprise", "setup", "structures", "monthly_card", "cashier"]
    : ["invoices", "monthly_card"];
  const [tab, setTabState] = useState<TabKey>(staff ? "quick" : "invoices");
  // tab lives in the URL: refresh keeps it, Back/Forward move between tabs
  const setTab = useCallback(
    (next: TabKey, push = false) => {
      if (!allowedTabs.includes(next)) return;
      setTabState(next);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        if (url.searchParams.get("tab") !== next) {
          url.searchParams.set("tab", next);
          window.history[push ? "pushState" : "replaceState"]({ tab: next }, "", url);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staff]
  );
  const goTab = (next: TabKey) => setTab(next, true);
  useEffect(() => {
    const fromUrl = () => {
      let t = new URL(window.location.href).searchParams.get("tab") as TabKey | null;
      if (t === "counter") t = "quick"; // Concessions & advance is now part of Collect fees
      if (t && allowedTabs.includes(t)) setTabState(t);
    };
    fromUrl();
    window.addEventListener("popstate", fromUrl);
    return () => window.removeEventListener("popstate", fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff]);
  const [schoolConfig, setSchoolConfig] = useState<{
    schoolName: string;
    udiseCode: string;
    academicSession: string;
    upiId: string;
    upiPayeeName: string;
    lateFinePerDay: number;
  }>({
    schoolName: "Dilip Central Academy",
    udiseCode: "20241204507",
    academicSession: "2026-27",
    upiId: "dilipcentral@sbi",
    upiPayeeName: "Dilip Central Academy",
    lateFinePerDay: 20,
  });

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [reminders, setReminders] = useState<FeeReminder[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [classrooms, setClassrooms] = useState<Array<{ id: string; name: string }>>([]);
  const [dailyCollection, setDailyCollection] = useState<DailyCollection | null>(null);
  const [analytics, setAnalytics] = useState<Analytics>({
    headWise: [],
    classWise: [],
  });
  const [summary, setSummary] = useState({
    grossBilled: 0,
    totalConcessions: 0,
    totalLateFines: 0,
    activeInvoiceCount: 0,
    totalBilled: 0,
    totalCollected: 0,
    paperRecorded: 0,
    outstanding: 0,
    totalExpenses: 0,
    expenseCount: 0,
    dueCount: 0,
  });
  const [showKpiDetails, setShowKpiDetails] = useState(false);

  // Quick Fee Counter state
  const [counterStudentId, setCounterStudentId] = useState("");
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [counterMethod, setCounterMethod] = useState("UPI");
  const [counterAmount, setCounterAmount] = useState(0);
  const [counterRef, setCounterRef] = useState("");
  const [counterChequeNo, setCounterChequeNo] = useState("");
  const [counterCreditExcess, setCounterCreditExcess] = useState(true);
  const [counterQrUrl, setCounterQrUrl] = useState("");
  const [concessionPct, setConcessionPct] = useState<number | string>(0);
  const [concessionRte, setConcessionRte] = useState(false);

  // Invoice list filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [classFilter, setClassFilter] = useState("");
  const [invPage, setInvPage] = useState(1);
  const INV_PER_PAGE = 25;
  const [structPage, setStructPage] = useState(1);
  const [structSearch, setStructSearch] = useState("");
  const [expPage, setExpPage] = useState(1);
  const [expSearch, setExpSearch] = useState("");
  const [remPage, setRemPage] = useState(1);
  const [remSearch, setRemSearch] = useState("");
  const [selectedCardStudentId, setSelectedCardStudentId] = useState("");

  // Modals
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [detailTarget, setDetailTarget] = useState<Invoice | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<{
    inv: Invoice;
    payment?: Payment;
  } | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<Invoice | null>(null);
  const [adjustDiscount, setAdjustDiscount] = useState<number | string>(0);
  const [adjustFine, setAdjustFine] = useState<number | string>(100);
  const [adjustReason, setAdjustReason] = useState("Late fee / office adjustment");
  const [voidReason, setVoidReason] = useState("");

  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState("UPI");
  const [payRef, setPayRef] = useState("");
  const [chequeNo, setChequeNo] = useState("");
  const [creditExcess, setCreditExcess] = useState(true);
  const [upiQrUrl, setUpiQrUrl] = useState("");

  const [showCreateInvoice, setShowCreateInvoice] = useState(false);
  const [showAnnualModal, setShowAnnualModal] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);

  // Multi-month collection state (FY Apr 2026 - Mar 2027)
  const [quickStudentId, setQuickStudentId] = useState<string | null>(null);
  // Review box shown before any counter payment is saved
  const [confirmBox, setConfirmBox] = useState<{ title: string; lines: Array<[string, string]>; note?: string; onConfirm: () => void } | null>(null);

  const [annualForm, setAnnualForm] = useState({
    targetScope: "CLASSROOM" as "STUDENT" | "CLASSROOM" | "ALL_SCHOOL",
    classroomId: "",
    studentId: "",
    academicSession: "2026-27",
    dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    applySiblingDiscount: false,
    heads: [
      { enabled: true, head: "Composite Annual Development & Session Fee", category: "ANNUAL", amount: 3500 },
      { enabled: true, head: "Annual Examination & Progress Card Fee", category: "EXAM", amount: 800 },
      { enabled: true, head: "Smart Class & Computer/Science Lab Fee", category: "LAB", amount: 600 },
      { enabled: true, head: "School ID Card, Almanac & Diary Charges", category: "OTHER", amount: 250 },
      { enabled: false, head: "Annual Sports & Cultural Activity Fund", category: "OTHER", amount: 400 },
    ],
  });
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showStructureModal, setShowStructureModal] = useState(false);
  const [editingStructureId, setEditingStructureId] = useState<string | null>(null);

  const [reminderLang, setReminderLang] = useState<"EN" | "HI">("EN");
  const [reminderTemplate, setReminderTemplate] = useState("POLITE_DUE");
  const [showReminderBox, setShowReminderBox] = useState(false);
  const [reminderScope, setReminderScope] = useState<"ALL" | "OVERDUE">("OVERDUE");
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    text: string;
    waUrl?: string | null;
    isError?: boolean;
    receipt?: FeeReceiptPdfOptions | null;
  } | null>(null);
  const [posWidth, setPosWidth] = useState<58 | 80>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("dca_pos_width_mm") === "80" ? 80 : 58;
    }
    return 58;
  });
  const [receiptPreviewMode, setReceiptPreviewMode] = useState<"A4" | "POS">("A4");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function selectPosWidth(w: 58 | 80) {
    setPosWidth(w);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("dca_pos_width_mm", String(w));
    }
  }

  const [invoiceForm, setInvoiceForm] = useState({
    studentId: "",
    classroomId: "",
    title: "Jan 2027 Monthly Tuition + Bus Fee",
    category: "TUITION",
    billingMonth: "2027-01",
    dueDate: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    includeTaggedTransport: true,
    transportMonths: 1,
    discount: 0,
    applyAdvanceCredit: true,
    payerType: "PARENT" as "PARENT" | "SPONSOR",
    sponsorName: "",
    items: [{ head: "Monthly Tuition Fee", category: "TUITION", amount: 1500 }],
  });

  const [structureForm, setStructureForm] = useState({
    title: "",
    gradeLevel: "Class X",
    category: "TUITION",
    amount: 1500,
    frequency: "MONTHLY",
    includeTransport: true,
    dueDay: 10,
    applicableTo: "ALL",
    gstRate: 0,
  });

  const [expenseForm, setExpenseForm] = useState({
    title: "",
    category: "UTILITIES",
    amount: 1500,
    paidTo: "",
    method: "UPI",
    expenseDate: todayISO(),
  });

  async function load(focusStructureId?: string) {
    const res = await fetch("/api/fees");
    const data = await res.json();
    if (data.schoolConfig) setSchoolConfig(data.schoolConfig);
    const nextStructures: FeeStructure[] = data.feeStructures || [];
    setFeeStructures(nextStructures);
    if (focusStructureId) {
      const idx = nextStructures.findIndex((f) => f.id === focusStructureId);
      if (idx >= 0) setStructPage(Math.floor(idx / 9) + 1);
    }
    setReminders(data.reminders || []);
    setExpenses(data.expenses || []);
    setClassrooms(data.classrooms || []);
    setDailyCollection(data.dailyCollection || null);
    if (data.analytics) setAnalytics(data.analytics);
    if (data.summary) setSummary(data.summary);

    if (!invoiceForm.classroomId && data.classrooms?.[0]) {
      setInvoiceForm((p) => ({ ...p, classroomId: p.classroomId || data.classrooms[0].id }));
    }
    if (!annualForm.classroomId && data.classrooms?.[0]) {
      setAnnualForm((p) => ({ ...p, classroomId: p.classroomId || data.classrooms[0].id }));
    }
    // refresh the students currently open in the counters / fee card, and the invoice list page
    const open = [counterStudentId, selectedCardStudentId, invoiceForm.studentId].filter(Boolean);
    for (const id of Array.from(new Set(open))) void loadStudent(id);
    setInvRefresh((n) => n + 1);
  }

  useEffect(() => {
    const onSwitchTab = (ev: Event) => {
      const next = (ev as CustomEvent<{ tab?: TabKey }>).detail?.tab;
      if (next) setTab(next);
    };
    window.addEventListener("dca:fees-switch-tab", onSwitchTab);
    return () => window.removeEventListener("dca:fees-switch-tab", onSwitchTab);
  }, []);

  // Load ONE student's profile + invoices (instead of every invoice in the school)
  async function loadStudent(id: string) {
    if (!id) return;
    const res = await fetch(`/api/fees/invoices?studentId=${encodeURIComponent(id)}`);
    if (!res.ok) return;
    const d = await res.json();
    setStudents((prev) => [...prev.filter((s) => s.id !== id), d.student]);
    setInvoices((prev) => [...prev.filter((i) => i.studentId !== id), ...(d.invoices || [])]);
  }

  // Invoices tab: searched and paged on the server
  const [invRefresh, setInvRefresh] = useState(0);
  const [invList, setInvList] = useState<{ invoices: Invoice[]; total: number; pages: number }>({ invoices: [], total: 0, pages: 1 });
  const [invLoading, setInvLoading] = useState(false);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (counterStudentId) void loadStudent(counterStudentId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counterStudentId]);
  useEffect(() => {
    if (selectedCardStudentId) void loadStudent(selectedCardStudentId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCardStudentId]);
  useEffect(() => {
    if (invoiceForm.studentId) void loadStudent(invoiceForm.studentId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceForm.studentId]);

  // Counter student & pending invoices
  const counterStudent = useMemo(
    () => students.find((s) => s.id === counterStudentId) || null,
    [students, counterStudentId]
  );

  const counterPendingInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          i.studentId === counterStudentId &&
          i.status !== "VOID" &&
          i.status !== "PAID" &&
          i.status !== "WAIVED" &&
          invoiceNetPayable(i) - i.paidAmount > 0
      ),
    [invoices, counterStudentId]
  );

  useEffect(() => {
    if (counterStudent) {
      setConcessionPct(counterStudent.siblingDiscount);
      setConcessionRte(counterStudent.rteQuota);
    }
    const ids = counterPendingInvoices.map((i) => i.id);
    setSelectedInvoiceIds(ids);
    const totalDue = counterPendingInvoices.reduce(
      (s, i) => s + Math.max(0, invoiceNetPayable(i) - i.paidAmount),
      0
    );
    setCounterAmount(totalDue);
  }, [counterStudent, counterPendingInvoices]);

  const selectedCounterTotal = useMemo(() => {
    return counterPendingInvoices
      .filter((i) => selectedInvoiceIds.includes(i.id))
      .reduce((s, i) => s + Math.max(0, invoiceNetPayable(i) - i.paidAmount), 0);
  }, [counterPendingInvoices, selectedInvoiceIds]);

  // Counter UPI QR
  useEffect(() => {
    if (tab !== "counter" || counterMethod !== "UPI" || counterAmount <= 0) {
      setCounterQrUrl("");
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(schoolConfig.upiId)}&pn=${encodeURIComponent(schoolConfig.upiPayeeName)}&am=${counterAmount.toFixed(2)}&tn=${encodeURIComponent(counterStudent?.admissionNo || "FEES")}&cu=INR`;
    QRCode.toDataURL(upiUri, { width: 150, margin: 1 })
      .then(setCounterQrUrl)
      .catch(() => setCounterQrUrl(""));
  }, [tab, counterMethod, counterAmount, counterStudent, schoolConfig.upiId, schoolConfig.upiPayeeName]);

  // Modal Pay UPI QR
  useEffect(() => {
    if (!payTarget || payMethod !== "UPI" || payAmount <= 0) {
      setUpiQrUrl("");
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(schoolConfig.upiId)}&pn=${encodeURIComponent(schoolConfig.upiPayeeName)}&am=${payAmount.toFixed(2)}&tn=${encodeURIComponent(payTarget.invoiceNo)}&cu=INR`;
    QRCode.toDataURL(upiUri, { width: 170, margin: 1 })
      .then(setUpiQrUrl)
      .catch(() => setUpiQrUrl(""));
  }, [payTarget, payMethod, payAmount, schoolConfig.upiId, schoolConfig.upiPayeeName]);

  // go back to page 1 whenever the search or filters change
  useEffect(() => {
    setInvPage(1);
  }, [search, statusFilter, classFilter]);

  useEffect(() => {
    if (tab !== "invoices") return;
    let current = true;
    setInvLoading(true);
    setInvList({ invoices: [], total: 0, pages: 1 });
    const t = setTimeout(async () => {
      const params = new URLSearchParams({
        page: String(invPage),
        pageSize: String(INV_PER_PAGE),
        status: statusFilter,
        ...(classFilter ? { classroomId: classFilter } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
      });
      const res = await fetch(`/api/fees/invoices?${params}`);
      const d = await res.json().catch(() => null);
      if (!current) return;
      setInvLoading(false);
      if (res.ok && d) setInvList({ invoices: d.invoices, total: d.total, pages: d.pages });
    }, 300);
    return () => { current = false; clearTimeout(t); };
  }, [tab, search, statusFilter, classFilter, invPage, invRefresh]);

  const filteredInvoices = invList.invoices;

  const selectedStudentInvoices = useMemo(
    () =>
      invoices.filter(
        (i) => i.studentId === selectedCardStudentId && i.status !== "VOID"
      ),
    [invoices, selectedCardStudentId]
  );

  const selectedStudentObj = useMemo(
    () => students.find((s) => s.id === selectedCardStudentId) || null,
    [students, selectedCardStudentId]
  );

  const selectedSingleStudent = useMemo(
    () => students.find((s) => s.id === invoiceForm.studentId) || null,
    [students, invoiceForm.studentId]
  );

  function reviewMultiInvoices(e: React.FormEvent) {
    e.preventDefault();
    if (!counterStudent) return;
    const picked = counterPendingInvoices.filter((i) => selectedInvoiceIds.includes(i.id));
    setConfirmBox({
      title: "Check before saving",
      lines: [
        ["Student", `${counterStudent.user.name} · ${counterStudent.admissionNo} · ${counterStudent.classroom?.name || "—"}`],
        ...picked.map((i) => [i.title, formatCurrency(Math.max(0, invoiceNetPayable(i) - i.paidAmount))] as [string, string]),
        ["Amount received", formatCurrency(counterAmount)],
        ["Mode", `${counterMethod}${counterRef.trim() ? ` · ${counterRef.trim()}` : ""}`],
      ],
      note: "Oldest dues are paid first. Nothing is saved until you press Confirm.",
      onConfirm: () => void collectMultiInvoices(e),
    });
  }

  async function collectMultiInvoices(e: React.FormEvent) {
    e.preventDefault();
    if (!counterStudent || selectedInvoiceIds.length === 0) return;
    setBanner(null);
    const isChq = counterMethod === "CHEQUE" || counterMethod === "DD";
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "collect_multiple",
        studentId: counterStudent.id,
        invoiceIds: selectedInvoiceIds,
        amount: counterAmount,
        method: counterMethod,
        reference: !isChq && counterRef.trim() ? counterRef.trim() : undefined,
        chequeNo: isChq && counterChequeNo.trim() ? counterChequeNo.trim() : undefined,
        creditExcessToAdvance: counterCreditExcess,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setCounterRef("");
      setCounterChequeNo("");
      setBanner({
        text: `Collected ${formatCurrency(counterAmount)} across ${
          data.createdPayments.length
        } invoice(s) for ${counterStudent.user.name}.${
          data.excessCredited > 0
            ? ` Credited ${formatCurrency(data.excessCredited)} to Advance Wallet.`
            : ""
        }`,
      });
      void load();
    } else {
      setBanner({ text: data.error || "Collection failed.", isError: true });
    }
  }

  async function saveStudentConcession() {
    if (!counterStudent) return;
    const res = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_student_concession",
        studentId: counterStudent.id,
        siblingDiscount: concessionPct,
        rteQuota: concessionRte,
      }),
    });
    if (res.ok) {
      setBanner({
        text: `Updated concession for ${counterStudent.user.name}: RTE=${
          concessionRte ? "YES" : "NO"
        }, Discount=${concessionPct}%.`,
      });
      void load();
    }
  }

  async function sendOneClickReminder(invoiceId?: string) {
    setSendingReminderId(invoiceId || "BULK");
    setBanner(null);
    try {
      const res = await fetch("/api/fees/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId,
          language: reminderLang,
          // one invoice: type chosen from its status; bulk: the type picked in the reminder box
          templateType: invoiceId ? undefined : reminderTemplate,
          scope: invoiceId ? undefined : reminderScope,
          channel: "PORTAL_WHATSAPP",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setBanner({
          text: invoiceId
            ? `Reminder ready — click "Open WhatsApp" to send it: "${data.latestMessage}"`
            : `${data.count} reminder(s) prepared. Send them one by one from Accounts & Reports → Reminders (one click each on WhatsApp).`,
          waUrl: data.whatsappUrl,
        });
        void load();
      } else {
        setBanner({ text: data.error || "Failed to send reminder.", isError: true });
      }
    } finally {
      setSendingReminderId(null);
    }
  }

  async function syncLateFines() {
    const res = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "auto_apply_late_fines" }),
    });
    const data = await res.json();
    if (res.ok) {
      setBanner({
        text: `Synced overdue late fines at Rs.${schoolConfig.lateFinePerDay}/day (${data.updatedCount} updated).`,
      });
      void load();
    }
  }

  async function handleInvoicePatch(
    invoiceId: string,
    action: string,
    extra?: Record<string, unknown>
  ) {
    const res = await fetch("/api/fees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId, action, ...extra }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || "Update failed.", isError: true });
      return;
    }
    setAdjustTarget(null);
    setVoidReason("");
    setBanner({
      text: data.pendingApproval
        ? data.message
        : `Invoice updated (${action.replace(/_/g, " ")}).`,
    });
    void load();
  }

  async function handlePaymentAction(
    action:
      | "clear_cheque"
      | "bounce_cheque"
      | "apply_advance_credit"
      | "reverse_payment",
    payload: Record<string, unknown>
  ) {
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || "Payment action failed.", isError: true });
      return;
    }
    setBanner({
      text:
        action === "clear_cheque"
          ? "Cheque marked CLEARED."
          : action === "bounce_cheque"
          ? "Cheque marked BOUNCED: payment reversed (no extra charge)."
          : action === "reverse_payment"
          ? "Payment receipt reversed and invoice balance restored."
          : "Applied student advance wallet credit.",
    });
    setDetailTarget(null);
    void load();
  }

  // Pay button in Invoices & Receipts: review first, save only on Confirm
  function reviewPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    const balance = Math.max(0, invoiceNetPayable(payTarget) - payTarget.paidAmount);
    setConfirmBox({
      title: "Check before saving",
      lines: [
        ["Student", `${payTarget.student.user.name} · ${payTarget.student.admissionNo}`],
        ["Invoice", `${payTarget.invoiceNo} · ${payTarget.title}`],
        ["Balance due", formatCurrency(balance)],
        ["Amount received", formatCurrency(payAmount)],
        ["Mode", `${payMethod}${payRef.trim() ? ` · ${payRef.trim()}` : ""}`],
      ],
      note: payAmount < balance ? `Part payment: ${formatCurrency(balance - payAmount)} will stay due.` : "Nothing is saved until you press Confirm.",
      onConfirm: () => void handlePayment(e),
    });
  }

  async function handlePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    const isChq = payMethod === "CHEQUE" || payMethod === "DD";
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId: payTarget.id,
        amount: payAmount,
        method: payMethod,
        reference: !isChq && payRef.trim() ? payRef.trim() : undefined,
        chequeNo: isChq && chequeNo.trim() ? chequeNo.trim() : undefined,
        creditExcessToAdvance: creditExcess,
        expectedBalance: Number((invoiceNetPayable(payTarget) - payTarget.paidAmount).toFixed(2)),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      const net = invoiceNetPayable(payTarget);
      const rcpt: FeeReceiptPdfOptions = {
        schoolName: schoolConfig.schoolName,
        udiseCode: schoolConfig.udiseCode,
        invoiceNo: payTarget.invoiceNo,
        receiptNo: data.payment.receiptNo,
        studentName: payTarget.student.user.name,
        fatherName: payTarget.student.fatherName,
        admissionNo: payTarget.student.admissionNo,
        className: payTarget.student.classroom?.name || "—",
        title: payTarget.title,
        items: payTarget.items.map((it) => ({ head: it.head, amount: it.amount })),
        grossAmount: payTarget.amount,
        discount: payTarget.discount,
        lateFine: payTarget.lateFine,
        paidAmount: Number(data.payment.amount || payAmount),
        totalPaidOnInvoice: payTarget.paidAmount + Number(data.payment.amount || payAmount),
        balance: Math.max(0, net - (payTarget.paidAmount + Number(data.payment.amount || payAmount))),
        method: payMethod,
        reference: chequeNo.trim() || payRef.trim() || null,
        paidAt: data.payment.paidAt || new Date().toISOString(),
        advanceCredited: data.excessCredited || 0,
        accountantSignatureSnapshot: data.payment.accountantSignatureSnapshot,
      };
      setPayTarget(null);
      setChequeNo("");
      setPayRef("");
      setBanner({
        text: `Payment recorded (${data.payment.receiptNo})${
          data.excessCredited > 0
            ? ` · ${formatCurrency(data.excessCredited)} added to Advance Wallet.`
            : "."
        }`,
        receipt: rcpt,
      });
      void load();
    } else {
      setBanner({ text: data.error || "Payment failed.", isError: true });
    }
  }

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: bulkMode ? "generate_class_invoices" : "create_invoice",
        ...invoiceForm,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setShowCreateInvoice(false);
      setBanner({
        text: bulkMode
          ? `Generated ${data.count} itemized invoices (${data.transportAddedCount} with tagged bus fee${
              data.skippedCount ? `, ${data.skippedCount} skipped duplicate` : ""
            }).`
          : `Created itemized invoice ${data.invoice.invoiceNo}.`,
      });
      void load();
    } else {
      setBanner({ text: data.error || "Failed to create invoice.", isError: true });
    }
  }

  async function handleSaveStructure(e: React.FormEvent) {
    e.preventDefault();
    const prev = editingStructureId ? feeStructures.find((f) => f.id === editingStructureId) : null;
    const summary = prev
      ? `Confirm Fee Structure Update:\n${structureForm.title} (${structureForm.gradeLevel}, ${structureForm.frequency})\nAmount: ₹${prev.amount} -> ₹${structureForm.amount}\n\nNote: Existing issued invoices & receipts remain unchanged; future billing will use the new rate and this change is logged in Audit.`
      : `Confirm New Fee Structure:\n${structureForm.title} (${structureForm.gradeLevel}, ${structureForm.frequency})\nAmount: ₹${structureForm.amount} · Applies to: ${structureForm.applicableTo}\n\nThis will be logged in Audit.`;
    if (!window.confirm(summary)) return;

    const res = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: editingStructureId ? "update_structure" : "create_structure",
        id: editingStructureId,
        ...structureForm,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setShowStructureModal(false);
      setEditingStructureId(null);
      setStructureForm({ ...structureForm, title: "" });
      setBanner({ text: prev ? "Fee structure updated and audited." : "Fee structure created and audited." });
      void load(d.feeStructure?.id);
    } else {
      setBanner({ text: d.error || "Failed to save fee structure.", isError: true });
    }
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_expense", ...expenseForm }),
    });
    if (res.ok) {
      setShowExpenseModal(false);
      setExpenseForm({ ...expenseForm, title: "", paidTo: "" });
      void load();
    }
  }

  function openStructureInBilling(fs: FeeStructure) {
    setBulkMode(true);
    setInvoiceForm((prev) => ({
      ...prev,
      title: fs.title,
      category: fs.category,
      includeTaggedTransport: fs.includeTransport,
      transportMonths: fs.frequency === "QUARTERLY" ? 3 : 1,
      items: [{ head: fs.title, category: fs.category, amount: fs.amount }],
    }));
    setShowCreateInvoice(true);
  }

  async function copyMessage(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }


  async function handleGenerateAnnualFees(e: React.FormEvent) {
    e.preventDefault();
    const activeHeads = annualForm.heads
      .filter((h) => h.enabled && h.head.trim() && h.amount > 0)
      .map((h) => ({ head: h.head, category: h.category, amount: h.amount }));
    if (activeHeads.length === 0) {
      setBanner({ text: "Select at least one Annual Fee head.", isError: true });
      return;
    }
    const res = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate_annual_fees",
        targetScope: annualForm.targetScope,
        classroomId: annualForm.classroomId,
        studentId: annualForm.studentId,
        academicSession: annualForm.academicSession,
        dueDate: annualForm.dueDate,
        applySiblingDiscount: annualForm.applySiblingDiscount,
        heads: activeHeads,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || "Annual fee generation failed.", isError: true });
      return;
    }
    setShowAnnualModal(false);
    setBanner({
      text: `Generated ${data.count} Annual / Session Fee invoice(s) (${formatCurrency(
        data.grossPerStudent
      )}/student)${data.skippedCount > 0 ? ` · ${data.skippedCount} already billed skipped` : ""}.`,
    });
    void load();
  }

  function buildReceiptOptions(inv: Invoice, payment?: Payment): FeeReceiptPdfOptions {
    const net = invoiceNetPayable(inv);
    const bal = Math.max(0, net - inv.paidAmount);
    const targetPay = payment || inv.payments.find((p) => p.status !== "REVERSED") || inv.payments[0];
    return {
      schoolName: schoolConfig.schoolName,
      udiseCode: schoolConfig.udiseCode,
      invoiceNo: inv.invoiceNo,
      receiptNo: targetPay?.receiptNo || inv.invoiceNo,
      studentName: inv.student.user.name,
      fatherName: inv.student.fatherName,
      admissionNo: inv.student.admissionNo,
      className: inv.student.classroom?.name || "—",
      title: inv.title,
      items: inv.items.map((it) => ({ head: it.head, amount: it.amount })),
      grossAmount: inv.amount,
      discount: inv.discount,
      lateFine: inv.lateFine,
      paidAmount: targetPay ? targetPay.amount : inv.paidAmount,
      totalPaidOnInvoice: inv.paidAmount,
      balance: bal,
      method: targetPay?.method || "—",
      reference: targetPay?.chequeNo || targetPay?.reference,
      paidAt: targetPay?.paidAt || new Date().toISOString(),
      advanceCredited: targetPay?.advanceCredited || 0,
      status: targetPay?.status,
      reverseReason: targetPay?.reverseReason,
      accountantSignatureSnapshot: targetPay?.accountantSignatureSnapshot,
    };
  }

  function triggerReceiptDownload(inv: Invoice, payment?: Payment) {
    void downloadFeeReceiptPdf(buildReceiptOptions(inv, payment));
  }

  function triggerPosPrint(inv: Invoice, payment?: Payment) {
    void printThermalFeeReceipt({ ...buildReceiptOptions(inv, payment), paperWidthMm: posWidth });
  }

  function triggerPosPdf(inv: Invoice, payment?: Payment) {
    void downloadThermalFeeReceiptPdf({ ...buildReceiptOptions(inv, payment), paperWidthMm: posWidth });
  }

  return (
    <AppShell
      user={user}
      title="Fees"
      subtitle="Collect fees, invoices, fee structures and reminders"
      actions={
        <div data-tour="fees-actions" className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => goTab("setup")}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Easy 4-Step Setup
          </button>
          <button
            type="button"
            data-tour="fees-btn-tour"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("dca:start-tour", { detail: { mode: "fees_deep" } })
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Compass className="h-3.5 w-3.5" />
            Fees Full Tour
          </button>
          <button
            type="button"
            data-tour="fees-btn-reminders"
            onClick={() => setShowReminderBox(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            <BellRing className="h-3.5 w-3.5" />
            Fee reminders
          </button>
          <button
            type="button"
            data-tour="fees-btn-annual"
            onClick={() => setShowAnnualModal(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <Calendar className="h-3.5 w-3.5" />
            Annual Fees
          </button>
          <button
            type="button"
            data-tour="fees-btn-billclass"
            onClick={() => {
              setBulkMode(true);
              setShowCreateInvoice(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Layers className="h-3.5 w-3.5" />
            Bill Class (+Bus)
          </button>
          <button
            type="button"
            data-tour="fees-btn-newinvoice"
            onClick={() => {
              setBulkMode(false);
              setShowCreateInvoice(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            New Invoice
          </button>
        </div>
      }
    >
      {banner && (
        <div
          className={`no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.isError
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {banner.receipt && (
              <>
                <button
                  type="button"
                  onClick={() => void printThermalFeeReceipt({ ...banner.receipt!, paperWidthMm: posWidth })}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-950"
                >
                  <Printer className="h-3 w-3" /> Print {posWidth}mm POS
                </button>
                <button
                  type="button"
                  onClick={() => void downloadThermalFeeReceiptPdf({ ...banner.receipt!, paperWidthMm: posWidth })}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Receipt className="h-3 w-3" /> POS PDF
                </button>
                <button
                  type="button"
                  onClick={() => void downloadFeeReceiptPdf(banner.receipt!)}
                  className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-3 w-3" /> A4 PDF
                </button>
              </>
            )}
            {banner.waUrl && (
              <a
                href={banner.waUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
              >
                Open WhatsApp <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button onClick={() => setBanner(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Row — Role-Scoped: Accountant sees ONLY Daily Money KPIs; Admin sees Complete KPIs */}
      <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {user.role === "ACCOUNTANT"
            ? "Daily Counter Money KPIs (Today Only)"
            : "Complete Fee & Revenue KPIs"}
        </span>
        <button
          type="button"
          onClick={() => setShowKpiDetails((v) => !v)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
        >
          {showKpiDetails ? "Hide data behind all KPIs" : "Show data behind all KPIs"}
        </button>
      </div>
      <div data-tour="fees-kpi-row" className="no-print mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {user.role === "ACCOUNTANT" ? (
          <>
            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">
                Today Counter Total ({dailyCollection?.count || 0} txns)
              </div>
              <div className="mt-1 text-xl font-bold text-indigo-600">
                {formatCurrency(dailyCollection?.total || 0)}
              </div>
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Sum(Active receipts paid today excluding Paper Register & Wallet credit)"
                rows={[
                  { label: "Cash In Today", value: formatCurrency(dailyCollection?.cashInToday ?? dailyCollection?.byMethod?.CASH ?? 0) },
                  { label: "UPI Today", value: formatCurrency(dailyCollection?.byMethod?.UPI ?? 0) },
                  { label: "Bank / Cheque / Card", value: formatCurrency((dailyCollection?.byMethod?.BANK_TRANSFER ?? 0) + (dailyCollection?.byMethod?.CHEQUE ?? 0) + (dailyCollection?.byMethod?.DD ?? 0) + (dailyCollection?.byMethod?.CARD ?? 0)) },
                ]}
              />
            </div>

            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">
                Today Net Cash in Drawer
              </div>
              <div className="mt-1 text-xl font-bold text-emerald-700">
                {formatCurrency(dailyCollection?.netCashInDrawerToday ?? dailyCollection?.cashInToday ?? dailyCollection?.byMethod?.CASH ?? 0)}
              </div>
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Today Cash Receipts − Today Cash Expenses − Today Cash Refunds − Cash Deposited Today"
                rows={[
                  { label: "Cash Receipts (+)", value: formatCurrency(dailyCollection?.cashInToday ?? dailyCollection?.byMethod?.CASH ?? 0) },
                  { label: "Cash Expenses (−)", value: formatCurrency(dailyCollection?.cashExpensesToday ?? 0) },
                  { label: "Cash Refunds (−)", value: formatCurrency(dailyCollection?.cashRefundsToday ?? 0) },
                  { label: "Bank Deposits (−)", value: formatCurrency(dailyCollection?.cashDepositedToday ?? 0) },
                ]}
              />
            </div>

            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">
                Today Digital &amp; Cheque
              </div>
              <div className="mt-1 text-xl font-bold text-sky-700">
                {formatCurrency(dailyCollection?.digitalInToday ?? 0)}
              </div>
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Today UPI + Bank Transfer + Cheque/DD + Card receipts"
                rows={[
                  { label: "UPI", value: formatCurrency(dailyCollection?.byMethod?.UPI ?? 0) },
                  { label: "Bank Transfer", value: formatCurrency(dailyCollection?.byMethod?.BANK_TRANSFER ?? 0) },
                  { label: "Cheque / DD", value: formatCurrency((dailyCollection?.byMethod?.CHEQUE ?? 0) + (dailyCollection?.byMethod?.DD ?? 0)) },
                  { label: "Card", value: formatCurrency(dailyCollection?.byMethod?.CARD ?? 0) },
                ]}
              />
            </div>

            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">
                Today Outflows &amp; Reversals
              </div>
              <div className="mt-1 text-xl font-bold text-amber-700">
                {formatCurrency((dailyCollection?.totalExpensesToday ?? 0) + (dailyCollection?.totalRefundsToday ?? 0))}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {dailyCollection?.expensesTodayCount ?? 0} expenses · {dailyCollection?.reversedTodayCount ?? 0} reversals today
              </div>
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Today Expenses + Today Wallet Refunds (Reversals shown separately)"
                rows={[
                  { label: `Expenses Today (${dailyCollection?.expensesTodayCount ?? 0})`, value: formatCurrency(dailyCollection?.totalExpensesToday ?? 0) },
                  { label: "Wallet Refunds Today", value: formatCurrency(dailyCollection?.totalRefundsToday ?? 0) },
                  { label: `Reversed Receipts (${dailyCollection?.reversedTodayCount ?? 0})`, value: formatCurrency(dailyCollection?.reversedTodayAmount ?? 0) },
                ]}
              />
            </div>
          </>
        ) : (
          <>
            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">Net Billed</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {formatCurrency(summary.totalBilled)}
              </div>
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Sum(Gross Invoice Amount − Concessions + Late Fines) across active invoices"
                rows={[
                  { label: `Gross Fee Billed (${summary.activeInvoiceCount ?? 0} invs)`, value: formatCurrency(summary.grossBilled ?? summary.totalBilled) },
                  { label: "Concessions / Waivers (−)", value: formatCurrency(summary.totalConcessions ?? 0) },
                  { label: "Late Fines (+)", value: formatCurrency(summary.totalLateFines ?? 0) },
                ]}
              />
            </div>
            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">Collected in system</div>
              <div className="mt-1 text-xl font-bold text-emerald-600">
                {formatCurrency(summary.totalCollected)}
              </div>
              {(summary.paperRecorded ?? 0) > 0 && (
                <div className="mt-1 text-[11px] text-slate-500" title="Fees marked paid from the paper register when students were moved into the system. Not counted in Collected.">
                  Separately: {formatCurrency(summary.paperRecorded ?? 0)} paid earlier on paper register
                </div>
              )}
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Sum(Invoice paidAmount) − Earlier Paper Register entries"
                rows={[
                  { label: "Collected via System", value: formatCurrency(summary.totalCollected) },
                  { label: "Paper Register (Sep.)", value: formatCurrency(summary.paperRecorded ?? 0) },
                  { label: "Total Expenses Recorded", value: formatCurrency(summary.totalExpenses ?? 0) },
                ]}
              />
            </div>
            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">
                Outstanding ({summary.dueCount ?? 0} invoices due)
              </div>
              <div className="mt-1 text-xl font-bold text-amber-600">
                {formatCurrency(summary.outstanding)}
              </div>
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Max(0, Net Billed − System Collected − Paper Register Settled)"
                rows={[
                  { label: "Net Billed", value: formatCurrency(summary.totalBilled) },
                  { label: "Total Settled", value: formatCurrency((summary.totalCollected ?? 0) + (summary.paperRecorded ?? 0)) },
                  { label: "Open Due Invoices", value: summary.dueCount ?? 0 },
                ]}
              />
            </div>
            <div className="card-hover rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase text-slate-500">
                Today Counter ({dailyCollection?.count || 0} txns)
              </div>
              <div className="mt-1 text-xl font-bold text-indigo-600">
                {formatCurrency(dailyCollection?.total || 0)}
              </div>
              <KpiBreakdown
                forceOpen={showKpiDetails}
                formula="Sum(Active receipts paid today excluding Paper Register & Wallet credit)"
                rows={[
                  { label: "Cash Today", value: formatCurrency(dailyCollection?.cashInToday ?? dailyCollection?.byMethod?.CASH ?? 0) },
                  { label: "Digital / Cheque Today", value: formatCurrency(dailyCollection?.digitalInToday ?? 0) },
                  { label: "Net Cash in Drawer Today", value: formatCurrency(dailyCollection?.netCashInDrawerToday ?? 0) },
                  { label: `Expenses Today (${dailyCollection?.expensesTodayCount ?? 0})`, value: formatCurrency(dailyCollection?.totalExpensesToday ?? 0) },
                ]}
              />
            </div>
          </>
        )}
      </div>

      {/* Tabs — grouped by job, remembered in the URL (?tab=) so refresh and Back keep your place */}
      <nav data-tour="fees-tabs-strip" aria-label="Fees sections" className="no-print mb-5 flex flex-wrap gap-x-5 gap-y-3 border-b border-slate-200 pb-3">
        {(staff
          ? [
              { group: "Daily work", tabs: [
                { id: "quick" as TabKey, label: "Collect fees" },
                { id: "invoices" as TabKey, label: "Invoices & receipts" },
                { id: "reminders" as TabKey, label: `Reminders${reminders.length ? ` (${reminders.length})` : ""}` },
              ] },
              { group: "Adjustments", tabs: [
                { id: "enterprise" as TabKey, label: "Caution · Store · PDC · Family" },
              ] },
              { group: "Setup & reports", tabs: [
                { id: "setup" as TabKey, label: "Fee setup" },
                { id: "structures" as TabKey, label: `Fee structures (${feeStructures.length})` },
                { id: "monthly_card" as TabKey, label: "Student statement" },
                { id: "cashier" as TabKey, label: "Cash & analytics" },
              ] },
            ]
          : [
              { group: "", tabs: [
                { id: "invoices" as TabKey, label: "Fees & receipts" },
                { id: "monthly_card" as TabKey, label: "Fee card (Apr–Mar)" },
              ] },
            ]
        ).map((g) => (
          <div key={g.group || "all"} className="min-w-0">
            {g.group && <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{g.group}</div>}
            <div className="flex flex-wrap gap-1.5">
              {g.tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-current={tab === t.id ? "page" : undefined}
                  onClick={() => goTab(t.id)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    tab === t.id ? "bg-indigo-600 text-white shadow-xs" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {tab === "quick" && (
        <QuickCollect
          school={{
            schoolName: schoolConfig.schoolName,
            udiseCode: schoolConfig.udiseCode,
            upiId: schoolConfig.upiId,
            upiPayeeName: schoolConfig.upiPayeeName,
          }}
          onTcDues={(admissionNo) => {
            setClassFilter("");
            setStatusFilter("TC_DUES");
            setSearch(admissionNo);
            setInvPage(1);
            goTab("invoices");
          }}
          onCollected={() => void load()}
          initialStudentId={quickStudentId}
          role={user.role}
        />
      )}

      {tab === "setup" && (
        <QuickSetupWizard
          userRole={user.role}
          onStartCollecting={() => {
            void load();
            setTab("quick");
          }}
        />
      )}

      {/* TAB 0: QUICK FEE COUNTER (MULTI-INVOICE COLLECTION + CONCESSION) */}
      {tab === "counter" && (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            <div data-tour="fees-tab-counter-student" className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                1. Find student
              </h2>
              <StudentPicker
                value={counterStudentId}
                onChange={(val) => setCounterStudentId(val)}
              />

              {counterStudent && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="indigo">
                      <Wallet className="mr-1 h-3 w-3" />
                      Wallet: {formatCurrency(counterStudent.advanceCredit)}
                    </Badge>
                    <Badge variant="amber">
                      <Bus className="mr-1 h-3 w-3" />
                      {counterStudent.transportRoute
                        ? `${counterStudent.transportRoute.routeCode} (${formatCurrency(
                            counterStudent.transportRoute.monthlyFee
                          )}/mo)`
                        : "No Bus Tagged"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConcessionRte(true);
                        setConcessionPct(0);
                      }}
                      className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
                    >
                      RTE (100% waiver)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConcessionRte(false);
                        setConcessionPct(10);
                      }}
                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                    >
                      Sibling 10%
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConcessionRte(false);
                        setConcessionPct(50);
                      }}
                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                    >
                      Staff Ward 50%
                    </button>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={concessionRte}
                        onChange={(e) => setConcessionRte(e.target.checked)}
                      />
                      RTE quota (full waiver)
                    </label>
                    <label className="flex items-center gap-1 text-slate-700">
                      Disc %
                      <input
                        type="number"
                        min={0}
                        max={100}
                        required step="0.01" value={concessionPct}
                        onChange={(e) => setConcessionPct(e.target.value)}
                        className="w-14 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                        title="Sibling / Merit / Staff Ward Discount %"
                      />
                    </label>
                    <button
                      disabled={parseMoney(concessionPct, { allowZero: true, max: 100 }) === null} type="button"
                      onClick={() => void saveStudentConcession()}
                      className="rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white"
                    >
                      Save Plan
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  2. Pending Invoices ({counterPendingInvoices.length})
                </h2>
                {counterPendingInvoices.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedInvoiceIds(
                        selectedInvoiceIds.length === counterPendingInvoices.length
                          ? []
                          : counterPendingInvoices.map((i) => i.id)
                      )
                    }
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    {selectedInvoiceIds.length === counterPendingInvoices.length
                      ? "Clear Selection"
                      : "Select All Pending"}
                  </button>
                )}
              </div>

              {counterPendingInvoices.length === 0 ? (
                <p className="py-6 text-center text-xs text-emerald-700">
                  All dues cleared for {counterStudent?.user.name || "this student"}!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {counterPendingInvoices.map((inv) => {
                    const bal = Math.max(0, invoiceNetPayable(inv) - inv.paidAmount);
                    const checked = selectedInvoiceIds.includes(inv.id);
                    return (
                      <label
                        key={inv.id}
                        className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 text-xs transition ${
                          checked
                            ? "border-indigo-400 bg-indigo-50/60"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...selectedInvoiceIds, inv.id]
                                : selectedInvoiceIds.filter((x) => x !== inv.id);
                              setSelectedInvoiceIds(next);
                              const sum = counterPendingInvoices
                                .filter((p) => next.includes(p.id))
                                .reduce(
                                  (s, p) => s + Math.max(0, invoiceNetPayable(p) - p.paidAmount),
                                  0
                                );
                              setCounterAmount(sum);
                            }}
                            className="mt-0.5"
                          />
                          <div>
                            <div className="font-semibold text-slate-900">
                              {inv.invoiceNo} · {inv.title}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {inv.createdAt ? `Billed ${formatDateTime(inv.createdAt)} · ` : ""}
                              Due {formatDate(inv.dueDate)}
                              {inv.items.length > 0 &&
                                ` · Heads: ${inv.items.map((x) => x.head).join(", ")}`}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-slate-900">
                            {formatCurrency(bal)}
                          </div>
                          <Badge variant={statusVariant(inv.status)}>{inv.status}</Badge>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2B. Months (regular or advance) are collected on the live fee card, so there is one way to collect */}
            {counterStudent && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                <div className="text-xs text-indigo-950">
                  <div className="text-sm font-semibold">Collect monthly or advance months</div>
                  Open {counterStudent.user.name}&apos;s fee card: it shows every month (paid, due, not billed), works out the amount as you tick months, and can use the advance balance.
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setQuickStudentId(counterStudent.id);
                    setTab("quick");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <CreditCard className="h-3.5 w-3.5" /> Open fee card
                </button>
              </div>
            )}
          </div>

          {/* Right Side: Multi-Invoice Payment Box */}
          <div data-tour="fees-tab-counter-paybox" className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              3. Collect Payment ({selectedInvoiceIds.length} selected)
            </h2>
            <div className="mb-4 rounded-lg bg-slate-50 p-3 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Selected Total Due:</span>
                <strong className="text-slate-900">
                  {formatCurrency(selectedCounterTotal)}
                </strong>
              </div>
            </div>

            <form onSubmit={reviewMultiInvoices} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Amount Received (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  required
                  value={counterAmount}
                  onChange={(e) => setCounterAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700">
                  Payment Mode
                </label>
                <select
                  value={counterMethod}
                  onChange={(e) => setCounterMethod(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="UPI">UPI QR (GPay / PhonePe / Paytm)</option>
                  <option value="CASH">Cash (School Counter)</option>
                  <option value="BANK_TRANSFER">NEFT / IMPS / Bank</option>
                  <option value="CARD">Debit / Credit Card</option>
                  <option value="ONLINE">Online / NetBanking</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="DD">Demand Draft (DD)</option>
                </select>
              </div>

              {counterMethod === "UPI" && counterQrUrl && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-center">
                  <div className="text-xs font-semibold text-indigo-900">
                    Scan School UPI QR ({formatCurrency(counterAmount)})
                  </div>
                  <img
                    src={counterQrUrl}
                    alt="Counter UPI QR"
                    className="mx-auto my-2 h-32 w-32 rounded-lg bg-white p-1"
                  />
                  <div className="font-mono text-[11px] text-indigo-800">
                    {schoolConfig.upiId}
                  </div>
                </div>
              )}

              {counterMethod === "CHEQUE" || counterMethod === "DD" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Cheque / DD Number *
                  </label>
                  <input
                    required
                    minLength={3}
                    placeholder="e.g. CHQ-441820"
                    value={counterChequeNo}
                    onChange={(e) => setCounterChequeNo(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    UTR / Transaction Reference {counterMethod === "CASH" ? "(Optional)" : "*"}
                  </label>
                  <input
                    required={counterMethod !== "CASH"}
                    minLength={counterMethod !== "CASH" ? 4 : undefined}
                    placeholder={counterMethod === "CASH" ? "Optional Cash Receipt Note" : "Required UTR / Ref (min 4 chars)"}
                    value={counterRef}
                    onChange={(e) => setCounterRef(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={counterCreditExcess}
                  onChange={(e) => setCounterCreditExcess(e.target.checked)}
                />
                Carry forward excess to Student Advance Wallet
              </label>

              <button
                type="submit"
                disabled={selectedInvoiceIds.length === 0 || counterAmount <= 0}
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Review &amp; collect {formatCurrency(counterAmount)}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 1: INVOICES */}
      {tab === "invoices" && (
        <div className="space-y-4">
          <div data-tour="fees-monthly-toolbar" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div data-tour="fees-inv-search" className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative w-full sm:w-auto sm:min-w-[200px]">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, father, Adm No, invoice, receipt no or phone…"
                  className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-xs"
                />
              </div>
              <select
                aria-label="Filter invoices by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="TC_DUES">TC dues</option>
                <option value="OVERDUE">OVERDUE</option>
                <option value="UNPAID">UNPAID</option>
                <option value="PARTIAL">PARTIAL</option>
                <option value="PAID">PAID</option>
                <option value="WAIVED">WAIVED</option>
                <option value="VOID">VOID</option>
              </select>
              <select
                aria-label="Filter invoices by classroom"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">All Classes</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div data-tour="fees-inv-exports" className="flex flex-wrap gap-2">
              <button
                type="button"
                data-tour="fees-inv-fines"
                onClick={() => void syncLateFines()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-slate-50"
                title="Optional: apply late fines only if enabled in Fee Rules"
              >
                <AlertTriangle className="h-3 w-3" />
                Late Fines (Optional)
              </button>
              <button
                type="button"
                onClick={async () => {
                  // built on the server from all unpaid invoices (not just the ones on screen)
                  const res = await fetch("/api/fees/accounts?view=ageing");
                  const d = await res.json();
                  if (!res.ok) return setBanner({ text: d.error || "Could not build the report.", isError: true });
                  await downloadPdfTable({
                    filename: "Fee_Defaulters_Report.pdf",
                    schoolName: schoolConfig.schoolName,
                    title: "FEE DEFAULTERS & PENDING DUES REPORT",
                    meta: [`Students with dues: ${d.rows.length} | Total pending: ${inrPdf(d.totals.total)} | Over 90 days: ${inrPdf(d.totals.d90)}`],
                    columns: ["Student", "Adm No", "Class", "Phone", "Oldest due", "Balance"],
                    rows: d.rows.map((r: { name: string; admissionNo: string; className: string; phone: string | null; oldestDue: string; total: number }) => [
                      r.name, r.admissionNo, r.className, r.phone || "—", formatDate(r.oldestDue), inrPdf(r.total),
                    ]),
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <Download className="h-3.5 w-3.5" />
                Defaulters PDF
              </button>
              <a
                href="/api/fees?format=csv"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </a>
              <button
                type="button"
                onClick={async () => {
                  const allRows: Invoice[] = [];
                  let p = 1;
                  let totalPages = 1;
                  do {
                    const params = new URLSearchParams({
                      page: String(p),
                      pageSize: "100",
                      status: statusFilter,
                      ...(classFilter ? { classroomId: classFilter } : {}),
                      ...(search.trim() ? { q: search.trim() } : {}),
                    });
                    const res = await fetch(`/api/fees/invoices?${params}`);
                    const d = await res.json().catch(() => null);
                    if (!res.ok || !d) break;
                    allRows.push(...(d.invoices || []));
                    totalPages = d.pages || 1;
                    p++;
                  } while (p <= totalPages && p <= 20);
                  await downloadPdfTable({
                    filename: "Fee_Collection_Report.pdf",
                    schoolName: schoolConfig.schoolName,
                    title: "FEE COLLECTION & OUTSTANDING REPORT",
                    meta: [
                      `Showing ${allRows.length} matching invoice(s)  |  Net Billed: ${inrPdf(summary.totalBilled)} | Collected: ${inrPdf(
                        summary.totalCollected
                      )} | Outstanding: ${inrPdf(summary.outstanding)}`,
                    ],
                    columns: ["Invoice", "Student", "Particulars", "Net", "Paid", "Status"],
                    rows: allRows.map((i) => [
                      i.invoiceNo,
                      i.student.user.name,
                      i.title,
                      inrPdf(invoiceNetPayable(i)),
                      inrPdf(i.paidAmount),
                      i.status,
                    ]),
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> PDF Report
              </button>
            </div>
          </div>

          <div data-tour="fees-inv-table" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Student / Bus</th>
                    <th className="px-4 py-3">Itemized Fee Heads</th>
                    <th className="px-4 py-3">Net / Paid</th>
                    <th className="px-4 py-3">Due / Reminded</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.map((inv) => {
                    const net = inv.status === "VOID" ? 0 : invoiceNetPayable(inv);
                    const balance = Math.max(0, net - inv.paidAmount);
                    const lastRem = inv.reminders?.[0]?.sentAt;
                    return (
                      <tr
                        key={inv.id}
                        className={inv.status === "VOID" ? "opacity-50" : ""}
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">
                          <div className="font-semibold">{inv.invoiceNo}</div>
                          {inv.billingMonth && (
                            <div className="text-[11px] text-slate-400">
                              {inv.billingMonth}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {inv.student.user.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {inv.student.classroom?.name || "—"}
                            {inv.student.transportRoute && (
                              <span className="ml-1.5 inline-flex items-center gap-0.5 text-amber-700">
                                <Bus className="h-3 w-3" />
                                {inv.student.transportRoute.routeCode}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-slate-900">{inv.title}</div>
                          {inv.items.length > 0 && (
                            <div className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                              {inv.items.map((it) => (
                                <div key={it.id}>
                                  • {it.head}: {formatCurrency(it.amount)}
                                </div>
                              ))}
                            </div>
                          )}
                          {(inv.discount > 0 || inv.lateFine > 0) && (
                            <div className="mt-1 text-[11px] text-indigo-700">
                              {inv.discount > 0 &&
                                `Disc -${formatCurrency(inv.discount)} `}
                              {inv.lateFine > 0 &&
                                `Fine +${formatCurrency(inv.lateFine)}`}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-semibold text-slate-900">
                            {formatCurrency(net)}
                          </div>
                          <div className="text-emerald-700">
                            Paid: {formatCurrency(inv.paidAmount)}
                          </div>
                          {balance > 0 && (
                            <div className="font-semibold text-amber-700">
                              Bal: {formatCurrency(balance)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <div>Due {formatDate(inv.dueDate)}</div>
                          {inv.createdAt && (
                            <div className="text-[11px] text-slate-400">
                              Billed {formatDateTime(inv.createdAt)}
                            </div>
                          )}
                          {lastRem && (
                            <div className="text-[11px] text-amber-700">
                              Reminded {formatDateTime(lastRem)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={statusVariant(inv.status)}>{inv.status}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1">
                            {inv.payments.length > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => triggerPosPrint(inv)}
                                  title={`Print ${posWidth}mm POS thermal receipt`}
                                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-900 hover:bg-rose-100"
                                >
                                  <Printer className="h-3 w-3" /> POS
                                </button>
                                <button
                                  type="button"
                                  onClick={() => triggerReceiptDownload(inv)}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  <Download className="h-3 w-3" /> Receipt
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailTarget(inv)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Receipt className="h-3 w-3" /> History ({inv.payments.length})
                            </button>
                            {inv.status !== "VOID" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustTarget(inv);
                                  setAdjustDiscount(inv.discount);
                                  setAdjustFine(100);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Percent className="h-3 w-3" /> Adjust
                              </button>
                            )}
                            {balance > 0 && inv.status !== "VOID" && (
                              <>
                                <button
                                  type="button"
                                  disabled={sendingReminderId !== null}
                                  onClick={() => void sendOneClickReminder(inv.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                                >
                                  <BellRing className="h-3 w-3" /> Remind
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayTarget(inv);
                                    setCreditExcess(inv.student.enrollmentStatus !== "TC_ISSUED");
                                    setChequeNo("");
                                    setPayRef("");
                                    setPayAmount(Number(balance.toFixed(2)));
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                                >
                                  <CreditCard className="h-3 w-3" /> Pay
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {invList.total === 0 && !invLoading && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                No invoices match. Search works on student name, father&apos;s name, admission no, invoice no, receipt no or phone.
              </div>
            )}
            {invList.total > INV_PER_PAGE && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <span>
                  Showing {(invPage - 1) * INV_PER_PAGE + 1}–
                  {Math.min(invPage * INV_PER_PAGE, invList.total)} of{" "}
                  <strong>{invList.total}</strong> invoices
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={invPage <= 1}
                    onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="font-semibold">
                    Page {invPage} / {invList.pages}
                  </span>
                  <button
                    type="button"
                    disabled={invPage >= invList.pages}
                    onClick={() => setInvPage((p) => p + 1)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: APR-MAR MONTHLY FEE CARD */}
      {tab === "monthly_card" && (
        <div className="space-y-4">
          <div data-tour="fees-monthly-toolbar" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <StudentPicker
                value={selectedCardStudentId}
                onChange={(val) => setSelectedCardStudentId(val)}
              />
              {selectedStudentObj && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="indigo">
                    <Wallet className="mr-1 h-3 w-3" />
                    Advance Wallet: {formatCurrency(selectedStudentObj.advanceCredit)}
                  </Badge>
                  <Badge variant="amber">
                    <Bus className="mr-1 h-3 w-3" />
                    {selectedStudentObj.transportRoute
                      ? `${selectedStudentObj.transportRoute.routeCode} (${formatCurrency(
                          selectedStudentObj.transportRoute.monthlyFee
                        )}/mo)`
                      : "No Bus Tagged"}
                  </Badge>
                </div>
              )}
            </div>

            {selectedStudentObj && (
              <button
                type="button"
                onClick={() =>
                  downloadStudentFeeStatementPdf({
                    schoolName: schoolConfig.schoolName,
                    session: schoolConfig.academicSession,
                    studentName: selectedStudentObj.user.name,
                    admissionNo: selectedStudentObj.admissionNo,
                    className: selectedStudentObj.classroom?.name || "—",
                    transportRoute: selectedStudentObj.transportRoute
                      ? `${selectedStudentObj.transportRoute.routeCode} - ${selectedStudentObj.transportRoute.routeName}`
                      : "None",
                    advanceCredit: selectedStudentObj.advanceCredit,
                    invoices: selectedStudentInvoices.map((i) => ({
                      invoiceNo: i.invoiceNo,
                      title: i.title,
                      dueDate: i.dueDate,
                      netAmount: invoiceNetPayable(i),
                      paidAmount: i.paidAmount,
                      balance: Math.max(0, invoiceNetPayable(i) - i.paidAmount),
                      status: i.status,
                    })),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download Annual Fee Statement (PDF)
              </button>
            )}
          </div>

          <div data-tour="fees-monthly-grid" className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {ACADEMIC_MONTHS.map((m) => {
              const monthInvs = selectedStudentInvoices.filter(
                (i) => i.billingMonth === m.ym
              );
              const totalNet = monthInvs.reduce(
                (s, i) => s + invoiceNetPayable(i),
                0
              );
              const totalPaid = monthInvs.reduce((s, i) => s + i.paidAmount, 0);
              const status =
                monthInvs.length === 0
                  ? "UNBILLED"
                  : monthInvs.every(
                      (i) => i.status === "PAID" || i.status === "WAIVED"
                    )
                  ? "PAID"
                  : monthInvs.some((i) => i.status === "OVERDUE")
                  ? "OVERDUE"
                  : totalPaid > 0
                  ? "PARTIAL"
                  : "UNPAID";

              return (
                <div
                  key={m.ym}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <Calendar className="h-4 w-4 text-indigo-600" />
                      {m.label}
                    </div>
                    <Badge variant={statusVariant(status)}>{status}</Badge>
                  </div>
                  {monthInvs.length > 0 ? (
                    <div className="mt-3 space-y-1 text-xs text-slate-600">
                      <div>Net: {formatCurrency(totalNet)}</div>
                      <div className="text-emerald-700">
                        Paid: {formatCurrency(totalPaid)}
                      </div>
                      {totalNet - totalPaid > 0 && (
                        <div className="font-semibold text-amber-700">
                          Due: {formatCurrency(totalNet - totalPaid)}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-400">Not billed yet</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "enterprise" && (
        <EnterpriseFeeSuite
          schoolName={schoolConfig.schoolName}
          userRole={user.role}
          onChanged={() => void load()}
        />
      )}

      {/* TAB 3: FEE STRUCTURES */}
      {tab === "structures" && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Fee Structure Master &amp; 1-Click Classroom Billing
              </h2>
              <p className="text-xs text-slate-500">
                Structures with &ldquo;Auto-add Tagged Bus Route&rdquo; automatically append each student&apos;s bus route fee.
              </p>
            </div>
            {user.role === "ADMIN" ? (
              <button
                type="button"
                data-tour="fees-struct-add"
                onClick={() => {
                  setEditingStructureId(null);
                  setStructureForm({
                    title: "",
                    gradeLevel: "Class X",
                    category: "TUITION",
                    amount: 1500,
                    frequency: "MONTHLY",
                    includeTransport: true,
                    dueDay: 10,
                    applicableTo: "ALL",
                    gstRate: 0,
                  });
                  setShowStructureModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add Fee Structure
              </button>
            ) : (
              <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
                Read-only: Only Owner / Admin can modify master fee rates
              </span>
            )}
          </div>
          <ListSearch
            value={structSearch}
            onChange={(v) => {
              setStructSearch(v);
              setStructPage(1);
            }}
            placeholder="Search fee structures by title, class/grade, frequency or category..."
            count={feeStructures.filter((fs) => matchesSearch(fs, structSearch)).length}
            total={feeStructures.length}
            className="mb-3"
          />
          <div data-tour="fees-struct-grid" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {paginateSlice(feeStructures.filter((fs) => matchesSearch(fs, structSearch)), structPage, 9).rows.map((fs) => (
              <div
                key={fs.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="indigo">{fs.gradeLevel}</Badge>
                    <div className="flex items-center gap-1.5">
                      <Badge>{fs.frequency}</Badge>
                      {user.role === "ADMIN" && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStructureId(fs.id);
                              setStructureForm({
                                title: fs.title,
                                gradeLevel: fs.gradeLevel,
                                category: fs.category,
                                amount: fs.amount,
                                frequency: fs.frequency,
                                includeTransport: fs.includeTransport,
                                dueDay: fs.dueDay,
                                applicableTo: fs.applicableTo || "ALL",
                                gstRate: fs.gstRate || 0,
                              });
                              setShowStructureModal(true);
                            }}
                            className="text-slate-400 hover:text-indigo-600"
                            title="Edit structure"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm(`Delete fee structure "${fs.title}" (${fs.gradeLevel}, ₹${fs.amount})? Existing issued invoices are not affected.`)) return;
                              const r = await fetch("/api/fees", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  action: "delete_structure",
                                  id: fs.id,
                                }),
                              });
                              const d = await r.json().catch(() => ({}));
                              if (!r.ok) {
                                setBanner({ text: d.error || "Failed to delete fee structure.", isError: true });
                                return;
                              }
                              void load();
                            }}
                            className="text-slate-400 hover:text-rose-600"
                            title="Delete structure"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-slate-900">
                    {fs.title}
                  </h3>
                  <div className="mt-1 text-xl font-bold text-indigo-700">
                    {formatCurrency(fs.amount)}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {fs.applicableTo && fs.applicableTo !== "ALL" && (
                      <Badge variant="amber">{fs.applicableTo.replace(/_/g, " ")}</Badge>
                    )}
                    {(fs.gstRate || 0) > 0 && <Badge>+{fs.gstRate}% GST</Badge>}
                  </div>
                  {fs.includeTransport && (
                    <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                      <Bus className="h-3 w-3" /> Auto-adds tagged student route fee
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openStructureInBilling(fs)}
                  className="mt-4 w-full rounded-lg border border-indigo-200 bg-white py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  Generate Class Invoices →
                </button>
              </div>
            ))}
          </div>
          <Pagination page={structPage} total={feeStructures.filter((fs) => matchesSearch(fs, structSearch)).length} pageSize={9} onChange={setStructPage} label="fee structures" />
        </div>
      )}

      {/* TAB 4: ANALYTICS, DAY-END CASH & EXPENSES */}
      {tab === "cashier" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Class-Wise Collection Breakdown */}
            <div data-tour="fees-cash-class" className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Class-Wise Collection vs Pending
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadPdfTable({
                      filename: "Class_Wise_Fee_Summary.pdf",
                      schoolName: schoolConfig.schoolName,
                      title: "CLASS-WISE FEE COLLECTION SUMMARY",
                      columns: ["Class", "Invoices", "Net Billed", "Collected", "Pending"],
                      rows: analytics.classWise.map((c) => [
                        c.className,
                        c.invoiceCount,
                        inrPdf(c.billed),
                        inrPdf(c.collected),
                        inrPdf(c.pending),
                      ]),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {analytics.classWise.map((c) => (
                  <div key={c.className} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-semibold text-slate-900">{c.className}</div>
                      <div className="text-slate-500">{c.invoiceCount} invoices</div>
                    </div>
                    <div className="text-right">
                      <div className="text-emerald-700">
                        Paid: <strong>{formatCurrency(c.collected)}</strong>
                      </div>
                      <div className="text-amber-700">
                        Due: {formatCurrency(c.pending)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Head-Wise Billing Breakdown */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Fee Head-Wise Billing Breakdown
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    downloadPdfTable({
                      filename: "Head_Wise_Fee_Report.pdf",
                      schoolName: schoolConfig.schoolName,
                      title: "FEE HEAD-WISE BILLING BREAKDOWN",
                      columns: ["Fee Head Category", "Line Items", "Total Billed"],
                      rows: analytics.headWise.map((h) => [
                        h.category,
                        h.count,
                        inrPdf(h.billed),
                      ]),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {analytics.headWise.map((h) => (
                  <div key={h.category} className="flex items-center justify-between py-2.5">
                    <div>
                      <Badge variant="indigo">{h.category}</Badge>
                      <span className="ml-2 text-slate-500">{h.count} items</span>
                    </div>
                    <div className="font-bold text-slate-900">
                      {formatCurrency(h.billed)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div data-tour="fees-cash-register" className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Daily Counter Cash Register (
                    {formatDate(dailyCollection?.date || new Date())} · As of {formatDateTime(new Date())})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Mode-wise tally for evening cash &amp; bank reconciliation
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadPdfTable({
                      filename: `Day_End_Cash_Register_${dailyCollection?.date}.pdf`,
                      schoolName: schoolConfig.schoolName,
                      title: `DAILY COUNTER COLLECTION REPORT (${dailyCollection?.date})`,
                      meta: [
                        `Total Collected Today: ${inrPdf(dailyCollection?.total || 0)} across ${
                          dailyCollection?.count || 0
                        } receipts`,
                        Object.entries(dailyCollection?.byMethod || {})
                          .map(([m, amt]) => `${m}: ${inrPdf(amt)}`)
                          .join("  |  ") || "No collections today",
                      ],
                      columns: ["Receipt", "Invoice", "Student", "Mode", "Amount"],
                      rows: (dailyCollection?.payments || []).map((p) => [
                        p.receiptNo,
                        p.invoice.invoiceNo,
                        p.invoice.student.user.name,
                        p.method,
                        inrPdf(p.amount),
                      ]),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <Download className="h-3.5 w-3.5" /> Day-End PDF
                </button>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(dailyCollection?.byMethod || {}).map(([method, amt]) => (
                  <div
                    key={method}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="text-slate-500">{method}</div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      {formatCurrency(amt)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="divide-y divide-slate-100">
                {(dailyCollection?.payments || []).length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">
                    No payments recorded today yet.
                  </p>
                ) : (
                  dailyCollection?.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-indigo-700">
                          {p.receiptNo}
                        </span>{" "}
                        · {p.invoice.student.user.name}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge>{p.method}</Badge>
                        <span className="font-semibold">{formatCurrency(p.amount)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div data-tour="fees-cash-expenses" className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  School Expense &amp; Vendor Ledger
                </h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadPdfTable({
                        filename: "School_Expenses_Report.pdf",
                        schoolName: schoolConfig.schoolName,
                        title: "SCHOOL EXPENSE & VENDOR REPORT",
                        meta: [`Total Expenses: ${inrPdf(summary.totalExpenses)}`],
                        columns: ["Title", "Category", "Paid To", "Date", "Amount"],
                        rows: expenses.map((e) => [
                          e.title,
                          e.category,
                          e.paidTo,
                          e.createdAt ? formatDateTime(e.createdAt) : formatDate(e.expenseDate),
                          inrPdf(e.amount),
                        ]),
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExpenseModal(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Expense
                  </button>
                </div>
              </div>
              <ListSearch
                value={expSearch}
                onChange={(v) => {
                  setExpSearch(v);
                  setExpPage(1);
                }}
                placeholder="Search expenses by title, payee, category or date..."
                count={expenses.filter((exp) => matchesSearch(exp, expSearch)).length}
                total={expenses.length}
                className="mb-3"
              />
              <div className="divide-y divide-slate-100">
                {paginateSlice(expenses.filter((exp) => matchesSearch(exp, expSearch)), expPage, 10).rows.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex flex-wrap items-center justify-between py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{exp.title}</div>
                      <div className="text-slate-500">
                        {exp.paidTo} · {formatDate(exp.expenseDate)}
                        {exp.createdAt ? ` · Logged ${formatDateTime(exp.createdAt)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge>{exp.category}</Badge>
                      <span className="font-bold text-rose-600">
                        {formatCurrency(exp.amount)}
                      </span>
                      {user.role === "ADMIN" && (
                        <button
                          type="button"
                          title="Delete expense"
                          onClick={async () => {
                            if (!window.confirm(`Delete expense "${exp.title}" (${formatCurrency(exp.amount)})?`)) return;
                            const res = await fetch("/api/fees", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "delete_expense", id: exp.id }),
                            });
                            if (res.ok) {
                              setBanner({ text: `Deleted expense "${exp.title}".` });
                              void load();
                            }
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <Pagination page={expPage} total={expenses.filter((exp) => matchesSearch(exp, expSearch)).length} pageSize={10} onChange={setExpPage} label="expenses" />
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: REMINDERS LOG */}
      {tab === "reminders" && (
        <div data-tour="fees-reminders-log" className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Fee Reminder Messages ({reminders.filter((rem) => matchesSearch(rem, remSearch)).length})
            </h2>
            <ListSearch
              value={remSearch}
              onChange={(v) => {
                setRemSearch(v);
                setRemPage(1);
              }}
              placeholder="Search reminders by student, invoice no or recipient..."
              count={reminders.filter((rem) => matchesSearch(rem, remSearch)).length}
              total={reminders.length}
              className="w-full sm:w-72"
            />
          </div>
          <div className="space-y-2.5">
            {paginateSlice(reminders.filter((rem) => matchesSearch(rem, remSearch)), remPage, 12).rows.map((rem) => (
              <div
                key={rem.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {rem.student.user.name}
                    </span>
                    <span className="font-mono text-slate-500">
                      ({rem.invoice.invoiceNo})
                    </span>
                    <Badge>{rem.language}</Badge>
                    <span className="text-slate-600">To: {rem.recipient}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {rem.message}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {rem.phone && rem.deliveryStatus === "TO_SEND" && (
                    <a
                      href={`https://wa.me/${rem.phone}?text=${encodeURIComponent(
                        rem.message
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      WhatsApp <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void copyMessage(rem.id, rem.message)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                  >
                    {copiedId === rem.id ? (
                      "Copied"
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
          <Pagination page={remPage} total={reminders.filter((rem) => matchesSearch(rem, remSearch)).length} pageSize={12} onChange={setRemPage} label="reminders" />
        </div>
      )}

      {/* INSTALLMENT HISTORY, CHEQUE & PAYMENT REVERSAL MODAL */}
      {detailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  Installment Receipts — {detailTarget.invoiceNo}
                </h3>
                <p className="text-xs text-slate-500">
                  {detailTarget.student.user.name} · Total Paid:{" "}
                  {formatCurrency(detailTarget.paidAmount)}
                </p>
              </div>
              <button onClick={() => setDetailTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {detailTarget.payments.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No payments recorded on this invoice yet.
                </p>
              ) : (
                detailTarget.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-indigo-700">
                        {p.receiptNo} · {formatCurrency(p.amount)}
                      </div>
                      <div className="text-slate-500">
                        {p.method}
                        {p.chequeNo ? ` (#${p.chequeNo})` : ""} ·{" "}
                        {formatDateTime(p.paidAt)}
                      </div>
                      {p.chequeStatus && (
                        <div className="mt-1">
                          <Badge variant={statusVariant(p.chequeStatus)}>
                            Cheque: {p.chequeStatus}
                          </Badge>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => triggerPosPrint(detailTarget, p)}
                        className="inline-flex items-center gap-1 rounded-md bg-rose-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-950"
                      >
                        <Printer className="h-3 w-3" /> {posWidth}mm POS
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerReceiptDownload(detailTarget, p)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <Download className="h-3 w-3" /> A4 PDF
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setReceiptTarget({ inv: detailTarget, payment: p })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        <Receipt className="h-3 w-3" /> Preview
                      </button>
                      {(p.method === "CHEQUE" || p.method === "DD") && p.chequeStatus === "PENDING" && p.status !== "REVERSED" && (
                        <>
                          {p.chequeStatus === "PENDING" && (
                            <button
                              type="button"
                              onClick={() =>
                                void handlePaymentAction("clear_cheque", {
                                  paymentId: p.id,
                                })
                              }
                              className="rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              Clear
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handlePaymentAction("bounce_cheque", {
                                paymentId: p.id,
                              })
                            }
                            className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            Bounced
                          </button>
                        </>
                      )}
                      {p.status === "REVERSED" && (
                        <Badge variant={statusVariant("REJECTED")}>
                          Reversed{p.reverseReason ? `: ${p.reverseReason}` : ""}
                        </Badge>
                      )}
                      {p.chequeStatus !== "BOUNCED" && p.status !== "REVERSED" && (
                        <button
                          type="button"
                          onClick={() => {
                            const reason = window.prompt(
                              `Reverse receipt ${p.receiptNo}? The receipt stays in the records, marked REVERSED.\n\nReason (required):`
                            );
                            if (!reason) return;
                            void handlePaymentAction("reverse_payment", { paymentId: p.id, reason });
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700"
                          title="Reverse / Cancel receipt"
                        >
                          <RotateCcw className="h-3 w-3" /> Reverse
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}

              {detailTarget.student.advanceCredit > 0 &&
                invoiceNetPayable(detailTarget) - detailTarget.paidAmount > 0 && (
                  <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs">
                    <span>
                      Student Advance Wallet:{" "}
                      <strong>
                        {formatCurrency(detailTarget.student.advanceCredit)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handlePaymentAction("apply_advance_credit", {
                          invoiceId: detailTarget.id,
                        })
                      }
                      className="rounded-md bg-indigo-600 px-3 py-1 font-semibold text-white"
                    >
                      Apply Wallet Credit
                    </button>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* ADJUSTMENT MODAL */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold">
                Adjust {adjustTarget.invoiceNo}
              </h3>
              <button onClick={() => setAdjustTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-xs">
              <div className="rounded-lg border border-slate-200 p-3">
                <label className="font-semibold text-slate-700">
                  Reason for Discount / Fine / Waiver *
                </label>
                <input
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Sibling concession / Medical late fee waiver / Late fine"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>

              <div className="rounded-lg border border-slate-200 p-3">
                <label className="font-semibold text-slate-700">
                  Apply Concession / Discount (₹)
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    aria-label="Concession discount amount"
                    type="number"
                    min={0}
                    required step="0.01" value={adjustDiscount}
                    onChange={(e) => setAdjustDiscount(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    disabled={parseMoney(adjustDiscount, { allowZero: true, max: adjustTarget.amount }) === null} type="button"
                    onClick={() =>
                      void handleInvoicePatch(adjustTarget.id, "apply_discount", {
                        discount: adjustDiscount,
                        reason: adjustReason.trim(),
                      })
                    }
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white"
                  >
                    Apply
                  </button>
                </div>
              </div>

              <details open={adjustTarget.lateFine > 0} className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer font-semibold text-slate-600">
                  Optional: Late Fine ({formatCurrency(adjustTarget.lateFine)}) — Click if needed
                </summary>
                <div className="mt-2 flex gap-2">
                  <input
                    aria-label="Late fine amount"
                    type="number"
                    min={1}
                    required step="0.01" value={adjustFine}
                    onChange={(e) => setAdjustFine(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    disabled={parseMoney(adjustFine, { allowZero: false, max: 10000000 }) === null} type="button"
                    onClick={() =>
                      void handleInvoicePatch(adjustTarget.id, "add_fine", {
                        lateFine: adjustFine,
                        reason: adjustReason.trim() || "Late payment penalty",
                      })
                    }
                    className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white"
                  >
                    + Add Fine
                  </button>
                  {adjustTarget.lateFine > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleInvoicePatch(adjustTarget.id, "waive_fine", {
                          reason: adjustReason.trim(),
                        })
                      }
                      className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700"
                    >
                      Waive All
                    </button>
                  )}
                </div>
              </details>

              <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 p-3">
                {adjustTarget.paidAmount === 0 && (
                  <button
                    type="button"
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700"
                    onClick={() => {
                      const net = invoiceNetPayable(adjustTarget);
                      const n = Number(window.prompt(`Split ${formatCurrency(net)} into how many instalments? (2-12)`, "3"));
                      if (!Number.isInteger(n) || n < 2 || n > 12) return;
                      const first = window.prompt("First instalment due date (YYYY-MM-DD). The rest fall due one month apart.", adjustTarget.dueDate);
                      if (!first || !/^\d{4}-\d{2}-\d{2}$/.test(first)) return;
                      const base = Math.floor((net / n) * 100) / 100;
                      const parts = Array.from({ length: n }, (_, i) => {
                        const d = new Date(first + "T00:00:00");
                        d.setMonth(d.getMonth() + i);
                        const amount = i === n - 1 ? Math.round((net - base * (n - 1)) * 100) / 100 : base;
                        return { amount, dueDate: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` };
                      });
                      void handleInvoicePatch(adjustTarget.id, "split_instalments", { parts });
                    }}
                  >
                    Split into instalments
                  </button>
                )}
                {adjustTarget.paidAmount > 0 && (
                  <button
                    type="button"
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700"
                    onClick={() => {
                      const amount = Number(window.prompt("Credit note amount (reduces this paid invoice; any overpayment goes to the advance wallet):", ""));
                      if (!(amount > 0)) return;
                      const reason = window.prompt("Reason (required):");
                      if (!reason) return;
                      void handleInvoicePatch(adjustTarget.id, "credit_note", { amount, reason });
                    }}
                  >
                    Credit note
                  </button>
                )}
              </div>

              {adjustTarget.paidAmount === 0 && (
                <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                  <label className="font-semibold text-rose-800">
                    Void / Cancel Unpaid Invoice
                  </label>
                  <div className="mt-2 flex gap-2">
                    <input
                      placeholder="Cancellation reason..."
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      className="flex-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handleInvoicePatch(adjustTarget.id, "void_invoice", {
                          reason: voidReason || "Voided by Accounts",
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                    >
                      <Ban className="h-3.5 w-3.5" /> Void
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SINGLE INVOICE PAY MODAL */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">
                Pay Invoice {payTarget.invoiceNo}
              </h3>
              <button onClick={() => setPayTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Balance Due:{" "}
              <strong className="text-slate-900">
                {formatCurrency(
                  Math.max(0, invoiceNetPayable(payTarget) - payTarget.paidAmount)
                )}
              </strong>
            </p>

            <form onSubmit={reviewPayment} className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Amount to Collect (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  required
                  max={payTarget.student.enrollmentStatus === "TC_ISSUED" ? (invoiceNetPayable(payTarget) - payTarget.paidAmount).toFixed(2) : undefined}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Payment Mode *
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="UPI">UPI QR (GPay / PhonePe / Paytm)</option>
                  <option value="CASH">Cash (School Counter)</option>
                  <option value="BANK_TRANSFER">NEFT / IMPS / Bank</option>
                  <option value="CARD">Debit / Credit Card</option>
                  <option value="ONLINE">Online / NetBanking</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="DD">Demand Draft (DD)</option>
                </select>
              </div>

              {payMethod === "UPI" && upiQrUrl && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-center">
                  <div className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-900">
                    <QrCode className="h-3.5 w-3.5" /> Scan &amp; Pay via UPI
                  </div>
                  <img
                    src={upiQrUrl}
                    alt="UPI QR Code"
                    className="mx-auto my-2 h-36 w-36 rounded-lg border border-white bg-white p-1 shadow-xs"
                  />
                  <div className="font-mono text-[11px] text-indigo-800">
                    {schoolConfig.upiId} · {formatCurrency(payAmount)}
                  </div>
                </div>
              )}

              {payMethod === "CHEQUE" || payMethod === "DD" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Cheque / DD Number *
                  </label>
                  <input
                    required
                    minLength={3}
                    placeholder="Cheque / DD Number *"
                    value={chequeNo}
                    onChange={(e) => setChequeNo(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    UTR / Transaction Reference {payMethod === "CASH" ? "(Optional)" : "*"}
                  </label>
                  <input
                    required={payMethod !== "CASH"}
                    minLength={payMethod !== "CASH" ? 4 : undefined}
                    placeholder={payMethod === "CASH" ? "Optional cash counter note" : "Required UTR / Transaction ID (min 4 chars)"}
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {payTarget.student.enrollmentStatus === "TC_ISSUED" ? (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">TC issued · {payTarget.student.user.name} · {payTarget.student.admissionNo}<br/>Collect part or all of this bill. The TC stays valid.</p>
              ) : <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={creditExcess}
                  onChange={(e) => setCreditExcess(e.target.checked)}
                />
                Carry forward excess amount to Student Advance Wallet
              </label>}

              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Review &amp; collect
              </button>
            </form>
          </div>
        </div>
      )}

      {/* OFFICIAL RECEIPT MODAL (2-COPY A4 + 58mm/80mm POS THERMAL PREVIEW) */}
      {receiptTarget && (() => {
        const opts = buildReceiptOptions(receiptTarget.inv, receiptTarget.payment);
        const receivedNow = Math.round((opts.paidAmount + (opts.advanceCredited || 0)) * 100) / 100;
        const itemLines =
          opts.items && opts.items.length > 0
            ? opts.items
            : [{ head: opts.title, amount: opts.grossAmount }];
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
            <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
              <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Official Fee Receipt — {opts.receiptNo}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Print on a cheap 58mm / 80mm thermal POS roller or download A4 2-Copy PDF
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setReceiptPreviewMode("A4")}
                      className={`rounded-md px-2 py-1 ${
                        receiptPreviewMode === "A4" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                      }`}
                    >
                      A4 2-Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiptPreviewMode("POS")}
                      className={`rounded-md px-2 py-1 ${
                        receiptPreviewMode === "POS" ? "bg-rose-900 text-white shadow-xs" : "text-slate-500"
                      }`}
                    >
                      POS Roll
                    </button>
                  </div>
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => selectPosWidth(58)}
                      className={`rounded-md px-2 py-1 ${
                        posWidth === 58 ? "bg-rose-900 text-white" : "text-slate-600"
                      }`}
                    >
                      58mm
                    </button>
                    <button
                      type="button"
                      onClick={() => selectPosWidth(80)}
                      className={`rounded-md px-2 py-1 ${
                        posWidth === 80 ? "bg-rose-900 text-white" : "text-slate-600"
                      }`}
                    >
                      80mm
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerPosPrint(receiptTarget.inv, receiptTarget.payment)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-950"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print {posWidth}mm POS
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPosPdf(receiptTarget.inv, receiptTarget.payment)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" /> POS PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerReceiptDownload(receiptTarget.inv, receiptTarget.payment)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" /> A4 PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptTarget(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {receiptPreviewMode === "POS" ? (
                <div className="flex justify-center bg-slate-100 py-5 rounded-xl">
                  <div
                    className={`bg-white p-4 font-mono text-[11px] leading-snug text-black shadow-md border border-slate-300 ${
                      posWidth === 58 ? "w-[245px]" : "w-[320px]"
                    }`}
                  >
                    <img
                      src="/images/school-crest.png"
                      alt="School Crest"
                      className="mx-auto mb-1.5 h-10 w-10 object-contain grayscale contrast-150"
                    />
                    <div className="text-center text-xs font-bold uppercase">
                      {opts.schoolName}
                    </div>
                    <div className="text-center text-[10px]">
                      Mandu, Ramgarh (JH) · UDISE: {opts.udiseCode || "20241204507"}
                    </div>
                    <div className="my-2 border-t border-dashed border-black" />
                    <div className="text-center font-bold">
                      FEE RECEIPT ({posWidth}mm POS)
                    </div>
                    {opts.status === "REVERSED" && (
                      <div className="my-1 border border-black py-0.5 text-center font-bold">
                        CANCELLED / REVERSED
                      </div>
                    )}
                    <div className="mt-1.5 space-y-0.5 text-[10px]">
                      <div><strong>Rcpt:</strong> {opts.receiptNo}</div>
                      <div><strong>Inv :</strong> {opts.invoiceNo}</div>
                      <div><strong>Date:</strong> {formatDateTime(opts.paidAt)}</div>
                      <div><strong>Student:</strong> {opts.studentName}</div>
                      <div><strong>Adm/Cls:</strong> {opts.admissionNo} · {opts.className}</div>
                      <div><strong>Mode:</strong> {opts.method}{opts.reference ? ` (${opts.reference})` : ""}</div>
                    </div>
                    <div className="my-2 border-t border-dashed border-black" />
                    <div className="space-y-1 text-[10px]">
                      {itemLines.map((it, i) => (
                        <div key={i} className="flex justify-between gap-2">
                          <span>{it.head}</span>
                          <span className="font-semibold shrink-0">{formatCurrency(it.amount)}</span>
                        </div>
                      ))}
                      {opts.discount > 0 && (
                        <div className="flex justify-between gap-2">
                          <span>Waiver / Concession</span>
                          <span>-{formatCurrency(opts.discount)}</span>
                        </div>
                      )}
                      {opts.lateFine > 0 && (
                        <div className="flex justify-between gap-2">
                          <span>Late Fine</span>
                          <span>+{formatCurrency(opts.lateFine)}</span>
                        </div>
                      )}
                    </div>
                    <div className="my-2 flex justify-between border border-black px-2 py-1 text-xs font-bold">
                      <span>PAID NOW</span>
                      <span>{formatCurrency(receivedNow)}</span>
                    </div>
                    <div className="text-[10px]">
                      <strong>Balance Due:</strong> {formatCurrency(opts.balance)}
                    </div>
                    <div className="mt-1 text-[9.5px] italic">
                      In Words: {numberToIndianWords(receivedNow)}
                    </div>
                    <div className="my-2 border-t border-dashed border-black" />
                    <div className="text-center text-[10px] font-semibold">
                      Thank You · Computer Verified
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {["PARENT / STUDENT COPY", "SCHOOL OFFICE / ACCOUNTS COPY"].map((copyLabel) => (
                    <div
                      key={copyLabel}
                      className="overflow-hidden rounded-xl border-2 border-[#6d1832] bg-white text-xs shadow-xs"
                    >
                      <div className="flex items-center justify-between bg-[#6d1832] px-4 py-2.5 text-white border-b-2 border-amber-400">
                        <div className="flex items-center gap-3">
                          <img
                            src="/images/school-crest.png"
                            alt="Dilip Central Academy"
                            className="h-10 w-10 rounded-full border border-amber-300 bg-[#fffaf3] object-contain p-0.5"
                          />
                          <div>
                            <div className="text-sm font-bold tracking-wide uppercase">
                              {opts.schoolName}
                            </div>
                            <div className="text-[10px] text-rose-100">
                              Mandu, Ramgarh, Jharkhand - 825316 · UDISE: {opts.udiseCode || "20241204507"}
                            </div>
                          </div>
                        </div>
                        <span className="rounded-md border border-amber-400/70 bg-[#4c0f22] px-2.5 py-1 text-[10px] font-bold text-amber-200">
                          {copyLabel}
                        </span>
                      </div>
                      <div className="space-y-2.5 p-4">
                        <div className="grid grid-cols-2 gap-2 rounded-lg border border-rose-100 bg-[#fffaf3] p-2.5 text-[11px] sm:grid-cols-3">
                          <div><strong>Receipt No:</strong> {opts.receiptNo}</div>
                          <div><strong>Invoice No:</strong> {opts.invoiceNo}</div>
                          <div><strong>Date:</strong> {formatDateTime(opts.paidAt)}</div>
                          <div>
                            <strong>Student:</strong> {opts.studentName}
                            {opts.fatherName ? ` (S/D/o ${opts.fatherName})` : ""}
                          </div>
                          <div><strong>Class / Adm:</strong> {opts.className} · {opts.admissionNo}</div>
                          <div><strong>Mode:</strong> {opts.method}{opts.reference ? ` (${opts.reference})` : ""}</div>
                        </div>
                        <div className="overflow-hidden rounded-lg border border-rose-100">
                          <div className="flex justify-between bg-[#fdf2f4] px-3 py-1.5 text-[11px] font-bold text-[#4c0f22]">
                            <span>Fee Particulars</span>
                            <span>Amount</span>
                          </div>
                          <div className="divide-y divide-rose-50 px-3 text-[11px]">
                            {itemLines.map((it, idx) => (
                              <div key={idx} className="flex justify-between py-1.5">
                                <span>{it.head}</span>
                                <span className="font-medium">{formatCurrency(it.amount)}</span>
                              </div>
                            ))}
                            {opts.discount > 0 && (
                              <div className="flex justify-between py-1 text-emerald-700">
                                <span>Concession / Waiver</span>
                                <span>-{formatCurrency(opts.discount)}</span>
                              </div>
                            )}
                            {opts.lateFine > 0 && (
                              <div className="flex justify-between py-1 text-amber-700">
                                <span>Late Fine</span>
                                <span>+{formatCurrency(opts.lateFine)}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-[#fffaf3] px-3 py-2 text-xs">
                          <div>
                            <div className="font-bold text-emerald-800">
                              Amount Received Now: {formatCurrency(receivedNow)}
                            </div>
                            <div className="text-[10.5px] italic text-slate-600">
                              In Words: {numberToIndianWords(receivedNow)}
                            </div>
                          </div>
                          <div className="text-right text-[11px]">
                            <strong>Balance Due:</strong> {formatCurrency(opts.balance)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* CREATE ITEMIZED INVOICE MODAL */}
      {showCreateInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold">
                {bulkMode
                  ? "Generate Classroom Itemized Invoices"
                  : "Create Student Itemized Invoice"}
              </h3>
              <button onClick={() => setShowCreateInvoice(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="mt-4 space-y-3">
              {bulkMode ? (
                <SearchableSelect
                  value={invoiceForm.classroomId}
                  onChange={(val) =>
                    setInvoiceForm({ ...invoiceForm, classroomId: val })
                  }
                  placeholder="Select Classroom..."
                  searchPlaceholder="Search Nursery - Class X..."
                  options={classrooms.map((c) => ({
                    value: c.id,
                    label: c.name,
                  }))}
                />
              ) : (
                <div>
                  <StudentPicker
                value={invoiceForm.studentId}
                onChange={(val) =>
                      setInvoiceForm({ ...invoiceForm, studentId: val })}
              />
                  {selectedSingleStudent?.transportRoute && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-700">
                      <Bus className="h-3.5 w-3.5" />
                      Tagged Route:{" "}
                      <strong>
                        {selectedSingleStudent.transportRoute.routeCode} (
                        {selectedSingleStudent.transportRoute.routeName}) —{" "}
                        {formatCurrency(
                          selectedSingleStudent.transportRoute.monthlyFee
                        )}
                        /mo
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Invoice Title *</label>
                  <input
                    required
                    placeholder="Invoice Title"
                    value={invoiceForm.title}
                    onChange={(e) =>
                      setInvoiceForm({ ...invoiceForm, title: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Billing Month</label>
                  <input
                    type="month"
                    value={invoiceForm.billingMonth}
                    onChange={(e) =>
                      setInvoiceForm({ ...invoiceForm, billingMonth: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Fee Heads / Line Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setInvoiceForm((p) => ({
                        ...p,
                        items: [
                          ...p.items,
                          { head: "Computer / Lab Fee", category: "LAB", amount: 300 },
                        ],
                      }))
                    }
                    className="text-indigo-600 hover:underline"
                  >
                    + Add Line Item
                  </button>
                </div>
                <div className="space-y-2">
                  {invoiceForm.items.map((it, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        aria-label={`Fee Head ${idx + 1}`}
                        required
                        placeholder="Fee Head"
                        value={it.head}
                        onChange={(e) => {
                          const next = [...invoiceForm.items];
                          next[idx].head = e.target.value;
                          setInvoiceForm({ ...invoiceForm, items: next });
                        }}
                        className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        aria-label={`Fee Amount ${idx + 1}`}
                        type="number"
                        required
                        min={1}
                        value={it.amount}
                        onChange={(e) => {
                          const next = [...invoiceForm.items];
                          next[idx].amount = Number(e.target.value);
                          setInvoiceForm({ ...invoiceForm, items: next });
                        }}
                        className="w-28 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs">
                <label className="flex items-center justify-between gap-2 font-medium text-amber-900">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={invoiceForm.includeTaggedTransport}
                      onChange={(e) =>
                        setInvoiceForm({
                          ...invoiceForm,
                          includeTaggedTransport: e.target.checked,
                        })
                      }
                    />
                    Auto-add Transport Fee based on student&apos;s tagged Bus Route
                  </span>
                  {bulkMode && (
                    <select
                      aria-label="Transport billing months"
                      value={invoiceForm.transportMonths}
                      onChange={(e) =>
                        setInvoiceForm({
                          ...invoiceForm,
                          transportMonths: Number(e.target.value),
                        })
                      }
                      className="rounded border border-amber-300 bg-white px-2 py-0.5 text-xs"
                    >
                      <option value={1}>1 Month</option>
                      <option value={3}>3 Months (Qtr)</option>
                    </select>
                  )}
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Due Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={invoiceForm.dueDate}
                    onChange={(e) =>
                      setInvoiceForm({ ...invoiceForm, dueDate: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {!bulkMode && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Concession / Discount (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Discount (₹)"
                      value={invoiceForm.discount}
                      onChange={(e) =>
                        setInvoiceForm({
                          ...invoiceForm,
                          discount: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>

              {!bulkMode && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Bill Payer Type
                    </label>
                    <select
                      value={invoiceForm.payerType}
                      onChange={(e) =>
                        setInvoiceForm({
                          ...invoiceForm,
                          payerType: e.target.value as "PARENT" | "SPONSOR",
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    >
                      <option value="PARENT">Parent / Guardian</option>
                      <option value="SPONSOR">External Sponsor / Scholarship</option>
                    </select>
                  </div>
                  {invoiceForm.payerType === "SPONSOR" && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Sponsor / Funder Name *
                      </label>
                      <input
                        required
                        placeholder="e.g. e-Kalyan / Tata Trust"
                        value={invoiceForm.sponsorName}
                        onChange={(e) =>
                          setInvoiceForm({ ...invoiceForm, sponsorName: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {bulkMode
                  ? "Generate Classroom Invoices (Duplicate-Protected + Bus)"
                  : "Create Itemized Invoice"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT FEE STRUCTURE MODAL */}
      {showStructureModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">
                {editingStructureId ? "Edit Fee Structure" : "Add Fee Structure"}
              </h3>
              <button onClick={() => setShowStructureModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveStructure} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Fee Structure Title *
                </label>
                <input
                  required
                  placeholder="Structure Title (e.g. Class X Monthly Tuition)"
                  value={structureForm.title}
                  onChange={(e) =>
                    setStructureForm({ ...structureForm, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Class / Grade Level *
                  </label>
                  <input
                    required
                    placeholder="Grade (e.g. Class X or All)"
                    value={structureForm.gradeLevel}
                    onChange={(e) =>
                      setStructureForm({ ...structureForm, gradeLevel: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    placeholder="Amount (₹)"
                    value={structureForm.amount}
                    onChange={(e) =>
                      setStructureForm({
                        ...structureForm,
                        amount: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Billing Frequency *
                  </label>
                  <select
                    value={structureForm.frequency}
                    onChange={(e) =>
                      setStructureForm({ ...structureForm, frequency: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="QUARTERLY">QUARTERLY</option>
                    <option value="ANNUAL">ANNUAL</option>
                    <option value="ONE_TIME">ONE_TIME</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    GST Rate
                  </label>
                  <select
                    value={structureForm.gstRate}
                    onChange={(e) =>
                      setStructureForm({ ...structureForm, gstRate: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value={0}>0% (Exempt Education)</option>
                    <option value={5}>5% GST</option>
                    <option value={12}>12% GST</option>
                    <option value={18}>18% GST</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Student Template Applicability
                </label>
                <select
                  value={structureForm.applicableTo}
                  onChange={(e) =>
                    setStructureForm({ ...structureForm, applicableTo: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="ALL">All Active Students</option>
                  <option value="NEW_ADMISSION">New Admissions Only</option>
                  <option value="EXISTING">Existing / Continuing Students Only</option>
                  <option value="STAFF_WARD">Staff Ward Fee Template</option>
                  <option value="DAY_SCHOLAR">Day Scholars Only</option>
                  <option value="HOSTELLER">Hostellers Only</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={structureForm.includeTransport}
                  onChange={(e) =>
                    setStructureForm({
                      ...structureForm,
                      includeTransport: e.target.checked,
                    })
                  }
                />
                Auto-add tagged student transport route fee on billing
              </label>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                {editingStructureId ? "Update Structure" : "Save Fee Structure"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* EXPENSE MODAL */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Record School Expense</h3>
              <button onClick={() => setShowExpenseModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateExpense} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Expense Description *
                </label>
                <input
                  required
                  placeholder="e.g. Bus Diesel Refill / Electricity Bill"
                  value={expenseForm.title}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Paid To (Vendor / Payee) *
                </label>
                <input
                  required
                  placeholder="Vendor or Utility Name"
                  value={expenseForm.paidTo}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, paidTo: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Amount Paid (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={expenseForm.amount}
                    onChange={(e) =>
                      setExpenseForm({
                        ...expenseForm,
                        amount: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Expense Category *
                  </label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm({ ...expenseForm, category: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="UTILITIES">UTILITIES</option>
                    <option value="TRANSPORT_FUEL">TRANSPORT_FUEL</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="SUPPLIES">SUPPLIES</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Save Expense
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ANNUAL / COMPOSITE SESSION FEE MODAL */}
      {showAnnualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Add Annual / Composite Session Charges
                </h3>
                <p className="text-xs text-slate-500">
                  Bill Annual Development, Exam, Smart Class/Lab &amp; ID/Diary charges (RTE waiver &amp; duplicate protection included)
                </p>
              </div>
              <button type="button" onClick={() => setShowAnnualModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleGenerateAnnualFees} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Billing Scope *
                  </label>
                  <select
                    value={annualForm.targetScope}
                    onChange={(e) =>
                      setAnnualForm({
                        ...annualForm,
                        targetScope: e.target.value as "STUDENT" | "CLASSROOM" | "ALL_SCHOOL",
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="CLASSROOM">Selected Classroom</option>
                    <option value="STUDENT">Single Student</option>
                    <option value="ALL_SCHOOL">Entire School (all active students)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Academic Session *
                  </label>
                  <input
                    required
                    value={annualForm.academicSession}
                    onChange={(e) =>
                      setAnnualForm({ ...annualForm, academicSession: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {annualForm.targetScope === "CLASSROOM" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Target Classroom *
                  </label>
                  <SearchableSelect
                    value={annualForm.classroomId}
                    onChange={(val) => setAnnualForm({ ...annualForm, classroomId: val })}
                    placeholder="Select Classroom..."
                    searchPlaceholder="Search Nursery - Class X..."
                    options={classrooms.map((c) => ({ value: c.id, label: c.name }))}
                  />
                </div>
              )}

              {annualForm.targetScope === "STUDENT" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Target Student *
                  </label>
                  <StudentPicker
                value={annualForm.studentId}
                onChange={(val) => setAnnualForm({ ...annualForm, studentId: val })}
              />
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Select &amp; Customize Annual Heads</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAnnualForm((p) => ({
                        ...p,
                        heads: [
                          ...p.heads,
                          { enabled: true, head: "Annual Maintenance / Library Fee", category: "ANNUAL", amount: 500 },
                        ],
                      }))
                    }
                    className="text-indigo-600 hover:underline"
                  >
                    + Add Custom Head
                  </button>
                </div>
                <div className="space-y-2">
                  {annualForm.heads.map((h, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={h.enabled}
                        onChange={(e) => {
                          const next = [...annualForm.heads];
                          next[i].enabled = e.target.checked;
                          setAnnualForm({ ...annualForm, heads: next });
                        }}
                      />
                      <input
                        aria-label="Annual Fee Head Name"
                        value={h.head}
                        onChange={(e) => {
                          const next = [...annualForm.heads];
                          next[i].head = e.target.value;
                          setAnnualForm({ ...annualForm, heads: next });
                        }}
                        className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <input
                        aria-label="Annual Fee Head Amount"
                        type="number"
                        min={0}
                        value={h.amount}
                        onChange={(e) => {
                          const next = [...annualForm.heads];
                          next[i].amount = Number(e.target.value);
                          setAnnualForm({ ...annualForm, heads: next });
                        }}
                        className="w-24 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 flex justify-between border-t border-slate-200 pt-2 text-xs font-bold text-indigo-900">
                  <span>Total Annual Package / Student:</span>
                  <span>
                    {formatCurrency(
                      annualForm.heads
                        .filter((h) => h.enabled)
                        .reduce((s, h) => s + (Number(h.amount) || 0), 0)
                    )}
                  </span>
                </div>
              </div>

              <div className="grid items-center gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Due Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={annualForm.dueDate}
                    onChange={(e) => setAnnualForm({ ...annualForm, dueDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <label className="mt-4 flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={annualForm.applySiblingDiscount}
                    onChange={(e) =>
                      setAnnualForm({ ...annualForm, applySiblingDiscount: e.target.checked })
                    }
                  />
                  Apply student sibling % discount on Annual Fee
                </label>
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Generate Annual Fee Invoices
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Review box before any counter payment is saved */}
      {confirmBox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">{confirmBox.title}</h3>
            <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {confirmBox.lines.map(([k, v], idx) => (
                <div key={idx} className="flex justify-between gap-4 px-3 py-2 text-sm">
                  <span className="text-slate-600">{k}</span>
                  <span className="text-right font-semibold text-slate-900">{v}</span>
                </div>
              ))}
            </div>
            {confirmBox.note && <p className="mt-2 text-xs text-slate-500">{confirmBox.note}</p>}
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  const run = confirmBox.onConfirm;
                  setConfirmBox(null);
                  run();
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
              >
                Confirm &amp; save receipt
              </button>
              <button type="button" onClick={() => setConfirmBox(null)} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700">
                Delete — don&apos;t save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fee reminders explained */}
      {showReminderBox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Fee reminders</h3>
            <p className="mt-1 text-xs text-slate-600">
              Reminders are free WhatsApp messages. The app writes the message for each parent; you send each one with one click
              from <strong>Accounts &amp; Reports → Reminders</strong> (or they are emailed if email is set up). Nothing is sent without you.
            </p>
            <div className="mt-4 space-y-2">
              {[
                ["POLITE_DUE", "Due reminder", "A polite note a few days before or on the due date. Use every month."],
                ["OVERDUE_1", "Overdue notice", "The due date has passed. Mentions the late fine. Use 1–2 weeks after the due date."],
                ["FINAL_NOTICE", "Final notice", "A firm last reminder for long-pending dues, asking the parent to clear dues or meet the office. Use for 30+ days overdue."],
              ].map(([id, label, help]) => (
                <label key={id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${reminderTemplate === id ? "border-indigo-500 bg-indigo-50" : "border-slate-200"}`}>
                  <input type="radio" name="tmpl" checked={reminderTemplate === id} onChange={() => setReminderTemplate(id)} className="mt-1" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{label}</div>
                    <div className="text-xs text-slate-600">{help}</div>
                  </div>
                </label>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-600">
                Send to
                <select value={reminderScope} onChange={(e) => setReminderScope(e.target.value as "ALL" | "OVERDUE")} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                  <option value="OVERDUE">Only parents with overdue fees</option>
                  <option value="ALL">All parents with any unpaid fee</option>
                </select>
              </label>
              <label className="text-xs text-slate-600">
                Language
                <select value={reminderLang} onChange={(e) => setReminderLang(e.target.value as "EN" | "HI")} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                  <option value="EN">English</option>
                  <option value="HI">हिंदी (Hindi)</option>
                </select>
              </label>
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              Tip: to remind just one parent, use the bell button on that invoice in Invoices &amp; Receipts — it picks the right type automatically.
              Automatic reminders can be switched on in Settings → Fee Rules.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={sendingReminderId !== null}
                onClick={() => {
                  setShowReminderBox(false);
                  void sendOneClickReminder();
                }}
                className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Prepare reminders
              </button>
              <button type="button" onClick={() => setShowReminderBox(false)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
