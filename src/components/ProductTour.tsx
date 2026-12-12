"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Languages,
  Sparkles,
  X,
} from "lucide-react";
import type { SessionUser, UserRole } from "@/lib/auth";

export interface TourStep {
  id: string;
  target: string; // matches [data-tour="..."]
  title: string;
  description: string;
  hindi: string;
  href?: string;
  isSidebarNav?: boolean;
}

const COMMON_INTRO: TourStep = {
  id: "welcome",
  target: "page-header",
  title: "Welcome to Dilip Central Academy ERP",
  description:
    "Let's take a quick 1-minute guided tour of your role's daily workspace. Click Next to highlight each tool step-by-step.",
  hindi:
    "दिलीप सेंट्रल एकेडमी ERP में आपका स्वागत है! आइए 1 मिनट में आपके काम के सभी बटन और स्क्रीन देखते हैं।",
};

const ROLE_TOUR_STEPS: Partial<Record<UserRole, TourStep[]>> = {
  ADMIN: [
    COMMON_INTRO,
    {
      id: "dash",
      target: "nav-/",
      isSidebarNav: true,
      href: "/",
      title: "Owner Dashboard & Live KPIs",
      description:
        "Track student strength, today's fee counter, overdue invoices, expenses, and campus circulars from one home screen.",
      hindi:
        "यहाँ एक ही स्क्रीन पर कुल छात्र, आज की फीस वसूली, बकाया और खर्च का पूरा हिसाब दिखता है।",
    },
    {
      id: "students",
      target: "nav-/students",
      isSidebarNav: true,
      href: "/students",
      title: "Student Registry (UDISE+, Photo, RTE/Sibling)",
      description:
        "Search any of 700+ students, edit guardian/SOS details, upload photos, or download CSV/ID lists.",
      hindi:
        "यहाँ से किसी भी छात्र की जानकारी, फोटो, मोबाइल नंबर और RTE/भाई-बहन छूट बदलें या लिस्ट डाउनलोड करें।",
    },
    {
      id: "fees",
      target: "nav-/fees",
      isSidebarNav: true,
      href: "/fees",
      title: "Fee Counter, Multi-Month & 1-Click WhatsApp",
      description:
        "Collect single or multi-month tuition + bus fees, print POS/A4 dual receipts, issue credit notes, and send 1-click WhatsApp reminders.",
      hindi:
        "यहाँ से 1 या कई महीनों की फीस जमा करें, थर्मल/A4 रसीद निकालें और एक क्लिक में व्हाट्सएप रिमाइंडर भेजें।",
    },
    {
      id: "accounts",
      target: "nav-/accounts",
      isSidebarNav: true,
      href: "/accounts",
      title: "Accounts, Bank Deposits & Tally XML",
      description:
        "Check cash vs UPI daybooks, approve accountant concessions above your threshold, reconcile bank deposits, and export TallyPrime XML.",
      hindi:
        "यहाँ कैश/बैंक डे-बुक, छूट की मंजूरी, बैंक जमा पर्ची और टैली (Tally) रिपोर्ट देखें।",
    },
    {
      id: "audit",
      target: "nav-/audit",
      isSidebarNav: true,
      href: "/audit",
      title: "Dedicated Audit & Security Logs",
      description:
        "Review every sensitive login, receipt, credit note, certificate, signature, and backup event with Admin-level transparency.",
      hindi:
        "यहाँ हर लॉगिन, रसीद बदलाव, बैकअप और सुरक्षा गतिविधि का पक्का रिकॉर्ड (Audit Log) सुरक्षित रहता है।",
    },
    {
      id: "settings",
      target: "nav-/settings",
      isSidebarNav: true,
      href: "/settings",
      title: "School Rules, Staff Control & Backups",
      description:
        "Configure UDISE+ & affiliation, fee limits, staff passwords/lockouts, and download verified SQLite + ZIP backups.",
      hindi:
        "यहाँ स्कूल का नाम, जुर्माना नियम, स्टाफ आईडी-पासवर्ड और डेली डेटा बैकअप सेट करें।",
    },
    {
      id: "guide",
      target: "header-guide",
      href: "/guide",
      title: "Step-by-Step Illustrated User Guide",
      description:
        "Anytime you get stuck, open the Guide for screenshots, Hindi tips, Word Meanings, and button-by-button help.",
      hindi:
        "कभी भी मदद चाहिए तो यहाँ क्लिक करें — हर स्क्रीन के फोटो और हिंदी समझ के साथ पूरी गाइड मिलेगी।",
    },
  ],
  PRINCIPAL: [
    COMMON_INTRO,
    {
      id: "dash",
      target: "nav-/",
      isSidebarNav: true,
      href: "/",
      title: "Principal Academic Overview",
      description:
        "Monitor classroom capacities, daily attendance progress, upcoming exams, and faculty announcements (strictly non-financial view).",
      hindi:
        "यहाँ हर क्लास की क्षमता, आज की हाजिरी और आने वाली परीक्षाओं की जानकारी देखें।",
    },
    {
      id: "students",
      target: "nav-/students",
      isSidebarNav: true,
      href: "/students",
      title: "Student Profiles & Academic Records",
      description:
        "Update student house, medical notes, emergency SOS, UDISE+ PEN, and enrollment records across classes.",
      hindi:
        "यहाँ से छात्र की प्रोफाइल, हाउस, इमरजेंसी नंबर और UDISE+ जानकारी अपडेट करें।",
    },
    {
      id: "admissions",
      target: "nav-/admissions",
      isSidebarNav: true,
      href: "/admissions",
      title: "Admissions & Entrance Tests",
      description:
        "Review online enquiries from /apply, schedule entrance tests, enter marks, and enroll approved students.",
      hindi:
        "नए एडमिशन फॉर्म देखें, टेस्ट की तारीख और नंबर डालें और छात्र को क्लास में दाखिला दें।",
    },
    {
      id: "exams",
      target: "nav-/exams",
      isSidebarNav: true,
      href: "/exams",
      title: "Exams, Marks & Batch TR/Marksheets",
      description:
        "Create exam schedules, review marks with grace moderation, and download class-wise TR & JAC/CBSE report cards.",
      hindi:
        "परीक्षा बनाएं, नंबर जांचें और एक साथ पूरी क्लास के रिपोर्ट कार्ड (Marksheet/TR) डाउनलोड करें।",
    },
    {
      id: "certificates",
      target: "nav-/certificates",
      isSidebarNav: true,
      href: "/certificates",
      title: "TC, Bonafide & Character Certificates",
      description:
        "Issue signed Transfer & Character certificates with automatic pending-dues protection.",
      hindi:
        "यहाँ से ट्रांसफर सर्टिफिकेट (TC), बोनाफाइड और चरित्र प्रमाण पत्र जारी करें।",
    },
    {
      id: "audit",
      target: "nav-/audit",
      isSidebarNav: true,
      href: "/audit",
      title: "Academic & Security Audit Logs",
      description:
        "Inspect student, attendance, exam, and login logs separately from School Settings.",
      hindi:
        "यहाँ केवल शैक्षणिक और लॉगिन सुरक्षा से जुड़े ऑडिट लॉग देख सकते हैं।",
    },
    {
      id: "settings",
      target: "nav-/settings",
      isSidebarNav: true,
      href: "/settings",
      title: "Your Principal Digital Signature",
      description:
        "Draw and save your own Principal Digital Signature (strictly own-account) to sign report cards and TCs automatically.",
      hindi:
        "यहाँ अपना खुद का डिजिटल हस्ताक्षर (Signature) बनाएं, जो रिपोर्ट कार्ड और TC पर छपेगा।",
    },
  ],
  ACCOUNTANT: [
    COMMON_INTRO,
    {
      id: "fees",
      target: "nav-/fees",
      isSidebarNav: true,
      href: "/fees",
      title: "Daily Fee Counter & Multi-Month Billing",
      description:
        "Search students quickly, collect single/multi-month fees via Cash/UPI/Cheque, print 2-copy receipts, and send WhatsApp reminders.",
      hindi:
        "रोज़ की फीस यहाँ से लें — छात्र खोजें, Cash/UPI/Cheque से जमा करें और POS या A4 रसीद प्रिंट करें।",
    },
    {
      id: "accounts",
      target: "nav-/accounts",
      isSidebarNav: true,
      href: "/accounts",
      title: "Daybook, Bank Deposits & Ageing Reports",
      description:
        "Reconcile closing cash every evening, log bank deposit slips, track overdue ageing slabs, and export Tally XML.",
      hindi:
        "शाम को कैश मिलाएं, बैंक जमा पर्ची बनाएं और बकाया लिस्ट या टैली XML डाउनलोड करें।",
    },
    {
      id: "hr",
      target: "nav-/hr",
      isSidebarNav: true,
      href: "/hr",
      title: "Staff Payroll & Bank NEFT Sheet",
      description:
        "Generate monthly staff payroll, export bank NEFT CSV, disburse salaries, and print payslips.",
      hindi:
        "यहाँ से शिक्षकों का मासिक वेतन (Payroll) और बैंक NEFT शीट निकालें।",
    },
    {
      id: "settings",
      target: "nav-/settings",
      isSidebarNav: true,
      href: "/settings",
      title: "Your Accountant Digital Signature",
      description:
        "Draw and save your own Cashier/Accountant Digital Signature shown on official fee receipts.",
      hindi:
        "यहाँ अपना खुद का डिजिटल हस्ताक्षर बनाएं जो हर फीस रसीद पर दिखेगा।",
    },
    {
      id: "guide",
      target: "header-guide",
      href: "/guide",
      title: "Accountant Training Guide",
      description:
        "Need help with bounce cheques, credit notes, or POS receipts? Open the step-by-step Guide anytime.",
      hindi:
        "चेक बाउंस, क्रेडिट नोट या रसीद प्रिंटर की जानकारी के लिए गाइड देखें।",
    },
  ],
  TEACHER: [
    COMMON_INTRO,
    {
      id: "attendance",
      target: "nav-/attendance",
      isSidebarNav: true,
      href: "/attendance",
      title: "Daily Class Attendance",
      description:
        "Pick your class and date, mark Present/Absent/Late in seconds, and save with full register history.",
      hindi:
        "अपनी क्लास चुनें और रोज़ की हाजिरी (Present/Absent) कुछ ही सेकंड में सेव करें।",
    },
    {
      id: "homework",
      target: "nav-/homework",
      isSidebarNav: true,
      href: "/homework",
      title: "Homework & Classwork Diary",
      description:
        "Post daily assignments with due dates so students and the office stay synced.",
      hindi:
        "रोज़ का होमवर्क और जमा करने की तारीख यहाँ डालें।",
    },
    {
      id: "exams",
      target: "nav-/exams",
      isSidebarNav: true,
      href: "/exams",
      title: "Marks Entry & Report Cards",
      description:
        "Enter subject marks or mark absentees cleanly; grades and divisions compute automatically.",
      hindi:
        "परीक्षा के नंबर यहाँ भरें — डिवीजन और ग्रेड अपने आप बन जाएंगे।",
    },
    {
      id: "hr",
      target: "nav-/hr",
      isSidebarNav: true,
      href: "/hr",
      title: "Leave Applications & Salary Slips",
      description:
        "Submit CL/SL/EL leave requests with dates and view your approved salary slips.",
      hindi:
        "यहाँ से छुट्टी की अर्जी भेजें और अपनी सैलरी स्लिप देखें।",
    },
    {
      id: "guide",
      target: "header-guide",
      href: "/guide",
      title: "Teacher Quick Guide",
      description:
        "Check screenshots and Hindi step-by-step help for attendance and marks entry anytime.",
      hindi:
        "हाजिरी और नंबर भरने की पूरी विधि हिंदी में देखने के लिए गाइड खोलें।",
    },
  ],
  LIBRARIAN: [
    COMMON_INTRO,
    {
      id: "library",
      target: "nav-/library",
      isSidebarNav: true,
      href: "/library",
      title: "Book Catalog, Issue & Returns",
      description:
        "Add new books with accession numbers, issue copies to students by search, and record returns with auto overdue fine calculation.",
      hindi:
        "नई किताबें जोड़ें, छात्र को किताब जारी (Issue) करें और वापसी पर लेट फाइन देखें।",
    },
    {
      id: "guide",
      target: "header-guide",
      href: "/guide",
      title: "Librarian Guide",
      description:
        "Open the step-by-step Library manual with screenshots and button guides whenever needed.",
      hindi:
        "लाइब्रेरी के हर बटन की आसान जानकारी गाइड में देखें।",
    },
  ],
};

interface BoxRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function ProductTour({
  user,
  onSetMobileNav,
}: {
  user: SessionUser;
  onSetMobileNav: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const steps = useMemo<TourStep[]>(() => {
    const roleSteps = ROLE_TOUR_STEPS[user.role] || ROLE_TOUR_STEPS.TEACHER || [COMMON_INTRO];
    return [
      ...roleSteps,
      {
        id: "logout",
        target: "header-logout",
        title: "Safe Sign Out When Done",
        description:
          "Always click Logout when stepping away from a shared office or counter computer. You can replay this tour anytime using the Tour button!",
        hindi:
          "काम पूरा होने पर Logout दबाना न भूलें। आप ऊपर दिए 'Tour' बटन से यह टूर कभी भी दोबारा चला सकते हैं!",
      },
    ];
  }, [user.role]);

  const activeStorageKey = `dca_tour_active_${user.id}`;
  const doneStorageKey = `dca_tour_done_${user.id}`;

  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [showHindi, setShowHindi] = useState(true);
  const [hasCompletedOnce, setHasCompletedOnce] = useState(true);
  const [rect, setRect] = useState<BoxRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1200, h: 800 });

  const startTour = useCallback(
    (startIndex = 0) => {
      setStepIdx(Math.max(0, Math.min(steps.length - 1, startIndex)));
      setOpen(true);
      try {
        localStorage.setItem(activeStorageKey, String(startIndex));
      } catch {}
    },
    [activeStorageKey, steps.length]
  );

  const closeTour = useCallback(
    (markDone = true) => {
      setOpen(false);
      onSetMobileNav(false);
      try {
        localStorage.removeItem(activeStorageKey);
        if (markDone) {
          localStorage.setItem(doneStorageKey, "1");
          setHasCompletedOnce(true);
        }
      } catch {}
    },
    [activeStorageKey, doneStorageKey, onSetMobileNav]
  );

  // Restore tour if user clicked "Open Screen" across routes, and check first-time dot
  useEffect(() => {
    try {
      setHasCompletedOnce(Boolean(localStorage.getItem(doneStorageKey)));
      const saved = localStorage.getItem(activeStorageKey);
      if (saved !== null) {
        const idx = parseInt(saved, 10);
        if (!Number.isNaN(idx) && idx >= 0 && idx < steps.length) {
          setStepIdx(idx);
          setOpen(true);
        }
      }
    } catch {}
  }, [activeStorageKey, doneStorageKey, steps.length]);

  // Listen for global event from /guide ("Start Interactive Screen Tour")
  useEffect(() => {
    const onStart = () => startTour(0);
    window.addEventListener("dca:start-tour", onStart);
    return () => window.removeEventListener("dca:start-tour", onStart);
  }, [startTour]);

  const currentStep = steps[Math.min(stepIdx, steps.length - 1)];

  // Locate target DOM element, open mobile nav automatically when needed, and track resize/scroll
  const measureTarget = useCallback(() => {
    if (!open || !currentStep) return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const el = document.querySelector(`[data-tour="${currentStep.target}"]`) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setRect(null);
      return;
    }
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [open, currentStep]);

  useEffect(() => {
    if (!open || !currentStep) return;
    try {
      localStorage.setItem(activeStorageKey, String(stepIdx));
    } catch {}
    const isMobile = window.innerWidth < 1024;
    if (isMobile) {
      onSetMobileNav(Boolean(currentStep.isSidebarNav));
    }
    const t = setTimeout(measureTarget, isMobile && currentStep.isSidebarNav ? 260 : 80);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [open, stepIdx, currentStep, activeStorageKey, measureTarget, onSetMobileNav]);

  // Keyboard shortcuts (Left/Right/Escape) while tour is active
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour(true);
      else if (e.key === "ArrowRight") {
        if (stepIdx < steps.length - 1) setStepIdx((i) => i + 1);
        else closeTour(true);
      } else if (e.key === "ArrowLeft") {
        if (stepIdx > 0) setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, stepIdx, steps.length, closeTour]);

  // Calculate safe non-overflowing card coordinates
  const cardWidth = Math.min(360, Math.max(280, viewport.w - 24));
  const cardHeightEst = showHindi ? 295 : 230;
  let cardLeft = Math.max(12, Math.round((viewport.w - cardWidth) / 2));
  let cardTop = Math.max(12, Math.round((viewport.h - cardHeightEst) / 2));

  if (rect) {
    if (viewport.w >= 1024 && currentStep.isSidebarNav) {
      cardLeft = Math.min(viewport.w - cardWidth - 16, Math.round(rect.left + rect.width + 18));
      cardTop = Math.max(16, Math.min(viewport.h - cardHeightEst - 16, Math.round(rect.top - 12)));
    } else if (viewport.w < 1024 && currentStep.isSidebarNav) {
      // Bottom right / bottom edge so user clearly sees the opened mobile drawer item above
      cardLeft = Math.max(12, viewport.w - cardWidth - 12);
      cardTop = Math.max(12, viewport.h - cardHeightEst - 14);
    } else {
      cardLeft = Math.max(12, Math.min(viewport.w - cardWidth - 12, Math.round(rect.left)));
      const spaceBelow = viewport.h - (rect.top + rect.height);
      if (spaceBelow >= cardHeightEst + 20) {
        cardTop = Math.round(rect.top + rect.height + 12);
      } else if (rect.top >= cardHeightEst + 20) {
        cardTop = Math.round(rect.top - cardHeightEst - 12);
      } else {
        cardTop = Math.max(12, viewport.h - cardHeightEst - 16);
      }
    }
  }

  return (
    <>
      <button
        type="button"
        data-tour="tour-trigger"
        onClick={() => startTour(0)}
        title="Start interactive guided tour"
        className="relative inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
      >
        <Compass className="h-3.5 w-3.5 text-indigo-600" />
        <span className="hidden sm:inline">Tour</span>
        {!hasCompletedOnce && (
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white"
          />
        )}
      </button>

      {open && currentStep && (
        <div role="dialog" aria-modal="true" aria-label="Interactive ERP Product Tour">
          {/* Clickable dim backdrop when no target rect (or covers rest of screen via spotlight) */}
          {!rect && (
            <div
              onClick={() => closeTour(true)}
              className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[1px]"
            />
          )}

          {/* Spotlight cutout ring over exact live DOM element */}
          {rect && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed z-[70] rounded-xl border-2 border-indigo-400 transition-all duration-200"
              style={{
                top: Math.max(2, rect.top - 4),
                left: Math.max(2, rect.left - 4),
                width: rect.width + 8,
                height: rect.height + 8,
                boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.58)",
              }}
            />
          )}

          {/* Interactive Callout Card */}
          <div
            className="fixed z-[75] rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xl transition-all duration-200"
            style={{ width: cardWidth, left: cardLeft, top: cardTop }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#6d1832] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-100">
                <Sparkles className="h-3 w-3" />
                Step {stepIdx + 1} of {steps.length} · {user.role}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowHindi((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                    showHindi
                      ? "border-amber-300 bg-amber-50 text-amber-950"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  <Languages className="h-3 w-3" />
                  हिंदी {showHindi ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  aria-label="Close tour"
                  onClick={() => closeTour(true)}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <h3 className="mt-2.5 text-sm font-bold text-slate-900">
              {currentStep.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {currentStep.description}
            </p>
            {showHindi && (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/90 px-2.5 py-1.5 text-[11px] font-medium leading-relaxed text-amber-950">
                सरल हिंदी: {currentStep.hindi}
              </p>
            )}

            {/* Step Dots */}
            <div className="mt-3 flex items-center gap-1">
              {steps.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Go to step ${idx + 1}`}
                  onClick={() => setStepIdx(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === stepIdx
                      ? "w-5 bg-[#6d1832]"
                      : idx < stepIdx
                      ? "w-2 bg-emerald-500"
                      : "w-2 bg-slate-200"
                  }`}
                />
              ))}
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </button>
                {currentStep.href && pathname !== currentStep.href && (
                  <button
                    type="button"
                    onClick={() => router.push(currentStep.href!)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Open <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => closeTour(true)}
                  className="px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Skip
                </button>
                {stepIdx < steps.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setStepIdx((s) => Math.min(steps.length - 1, s + 1))}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22]"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => closeTour(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Finish Tour
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
