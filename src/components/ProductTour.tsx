"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Languages,
  Sparkles,
  X,
} from "lucide-react";
import type { SessionUser, UserRole } from "@/lib/auth";
import { trackClientActivity } from "@/lib/client-audit";

export interface TourStep {
  id: string;
  route?: string; // if provided, navigating to this step auto-opens that route
  feesTab?: "quick" | "invoices" | "monthly_card" | "structures" | "cashier" | "reminders";
  target: string; // matches [data-tour="..."]
  fallbackTarget?: string;
  title: string;
  description: string;
  hindi: string;
  isSidebarNav?: boolean;
}

const PRACTICE: Record<string, { task: string; hindi: string }> = {
  "/students": { task: "Find a pupil by admission number. Check their class and section before opening the record.", hindi: "प्रवेश संख्या से बच्चा खोजें। नाम, क्लास और सेक्शन मिलाकर रिकॉर्ड खोलें।" },
  "/fees": { task: "Find the pupil, check the outstanding amount, then review the payment. Save only when real money has been received.", hindi: "बच्चे का नाम और बकाया मिलाएँ। असली भुगतान मिलने पर ही रकम, माध्यम और रसीद की पुष्टि करें।" },
  "/attendance": { task: "Check the date and section, then compare the register before saving attendance.", hindi: "तारीख और सेक्शन देखें। रजिस्टर से हाजिरी मिलाकर ही सेव करें।" },
  "/settings": { task: "Locate Backups. Before reset or restore, read every confirmation and check the selected backup.", hindi: "बैकअप का विकल्प पहचानें। रीसेट या रिस्टोर से पहले चुनी फ़ाइल और हर चेतावनी पढ़ें।" },
  "/migration": { task: "Start with a small register batch. Verify every row and read the import result before continuing.", hindi: "पहले छोटा बैच लें। हर पंक्ति जाँचें और अगले बैच से पहले परिणाम पढ़ें।" },
  "/exams": { task: "Check the session, class and subject before entering marks.", hindi: "अंक भरने से पहले सत्र, क्लास और विषय मिलाएँ।" },
  "/profiles": { task: "Search for a pupil and open School journey to check dated class changes.", hindi: "बच्चा खोजें और School journey में तारीख के साथ क्लास की हिस्ट्री देखें।" },
};

const WELCOME_STEP: TourStep = {
  id: "welcome",
  target: "page-header",
  title: "Welcome to Dilip Central Academy ERP",
  description:
    "Follow this quick guided tour across your role's key screens. Each step highlights the exact button or workspace on screen.",
  hindi:
    "दिलीप सेंट्रल एकेडमी ERP में आपका स्वागत है! आइए आपके रोल की मुख्य स्क्रीन और बटन एक-एक करके देखते हैं।",
};

const LOGOUT_STEP: TourStep = {
  id: "logout",
  target: "header-logout",
  title: "Safe Sign Out & Replay Tour Anytime",
  description:
    "Always click Logout when stepping away from a shared counter computer. Click the Tour button in the header anytime to replay this walkthrough.",
  hindi:
    "साझा कंप्यूटर से उठते समय Logout ज़रूर दबाएं। ऊपर दिए 'Tour' बटन से आप यह टूर कभी भी दोबारा चला सकते हैं!",
};

const ROLE_TOUR_STEPS: Partial<Record<UserRole, TourStep[]>> = {
  ADMIN: [
    WELCOME_STEP,
    {
      id: "dash-hero",
      route: "/",
      target: "dash-hero",
      fallbackTarget: "page-header",
      title: "1. Owner Command Center",
      description:
        "See your school name, UDISE code, academic session, and quick shortcuts tailored exclusively for Owner / Admin.",
      hindi:
        "यहाँ आपका स्कूल नाम, UDISE कोड, सत्र और एडमिन के त्वरित शॉर्टकट दिखते हैं।",
    },
    {
      id: "dash-kpis",
      route: "/",
      target: "dash-kpis",
      fallbackTarget: "dash-hero",
      title: "2. Live Clickable KPI Cards",
      description:
        "Every financial and attendance KPI card is clickable — tap Fees Collected, Overdue, or Today Attendance to jump straight to that screen.",
      hindi:
        "हर कार्ड पर क्लिक किया जा सकता है — आज की वसूली, बकाया या हाजिरी देखने के लिए सीधे कार्ड पर टैप करें।",
    },
    {
      id: "students",
      route: "/students",
      target: "students-toolbar",
      fallbackTarget: "page-header",
      title: "3. Find and manage students",
      description:
        "Export CSV/PDF registers, generate Student ID cards, edit guardian SOS contacts, upload photos, or add a new student from this toolbar.",
      hindi:
        "यहाँ से छात्र लिस्ट CSV/PDF डाउनलोड करें, ID कार्ड बनाएं, फोटो जोड़ें या नया छात्र दर्ज करें।",
    },
    {
      id: "fees",
      route: "/fees",
      target: "fees-actions",
      fallbackTarget: "page-header",
      title: "4. Fee Counter, Multi-Month & 1-Click WhatsApp",
      description:
        "Prepare 1-click WhatsApp fee reminders, collect Annual/Session fees, run monthly class billing (+Bus), or issue individual invoices right here.",
      hindi:
        "यहाँ से एक क्लिक में व्हाट्सएप रिमाइंडर भेजें, सालाना/मासिक फीस (बस सहित) बनाएं और POS/A4 रसीद काटें।",
    },
    {
      id: "accounts",
      route: "/accounts",
      target: "accounts-tabs",
      fallbackTarget: "page-header",
      title: "5. Analytics, Day Book, Deposits & Tally XML",
      description:
        "Switch tabs to inspect Cash vs UPI visual KPIs, daily Day Book reconciliation, Dues Ageing, Concession Approvals, Bank Slips, and TallyPrime XML.",
      hindi:
        "इन टैब्स से कैश/UPI ग्राफ, शाम की डे-बुक मिलान, बैंक जमा पर्ची, छूट की मंजूरी और टैली XML देखें।",
    },
    {
      id: "audit",
      route: "/audit",
      target: "audit-filters",
      fallbackTarget: "page-header",
      title: "6. Dedicated Security & Audit Trail",
      description:
        "Search or filter every login, receipt edit, credit note, certificate, digital signature, and backup event — separated cleanly from School Settings.",
      hindi:
        "हर लॉगिन, रसीद बदलाव, सर्टिफिकेट और बैकअप का पूरा ऑडिट रिकॉर्ड अलग से यहाँ खोजें और PDF निकालें।",
    },
    {
      id: "settings-sig",
      route: "/settings",
      target: "settings-signatures",
      fallbackTarget: "page-header",
      title: "7. Own-Account Digital Signatures",
      description:
        "Each officer signs from their own login for strict audit safety; Owner / Admin can inspect status and Revoke outdated signatures here.",
      hindi:
        "सुरक्षा के लिए प्रिंसिपल और अकाउंटेंट अपने ही लॉगिन से हस्ताक्षर करते हैं — एडमिन यहाँ से पुराने हस्ताक्षर हटा सकते हैं।",
    },
    {
      id: "settings-bak",
      route: "/settings",
      target: "settings-backups",
      fallbackTarget: "page-header",
      title: "8. Automated Backups & Zero-Data-Loss Vault",
      description:
        "Download full 15-file ZIP exports or verified SQLite snapshots, trigger instant server backups, or email an off-server copy.",
      hindi:
        "यहाँ से एक क्लिक में पूरे डेटा का ZIP बैकअप या वेरिफाइड डेटाबेस कॉपी डाउनलोड और ईमेल करें।",
    },
    {
      id: "guide",
      route: "/guide",
      target: "page-header",
      title: "9. Full Step-by-Step Illustrated Manual",
      description:
        "Explore role-specific guides with real screenshots, Word Meanings glossary, A-to-Z button dictionaries, and सरल हिंदी help.",
      hindi:
        "स्क्रीनशॉट, शब्दकोश और हर बटन के सरल हिंदी विवरण के लिए कभी भी यह गाइड खोलें।",
    },
  ],
  PRINCIPAL: [
    WELCOME_STEP,
    {
      id: "dash-hero",
      route: "/",
      target: "dash-hero",
      fallbackTarget: "page-header",
      title: "1. Principal Academic Overview",
      description:
        "Track student strength, classroom capacities, attendance, and upcoming exams — with financial accounts strictly separated.",
      hindi:
        "यहाँ स्कूल की कक्षा क्षमता, आज की हाजिरी और परीक्षाओं की पूरी जानकारी देखें (वित्तीय हिस्से से अलग)।",
    },
    {
      id: "students",
      route: "/students",
      target: "students-toolbar",
      fallbackTarget: "page-header",
      title: "2. Student Profiles & UDISE+ Records",
      description:
        "Search 700+ students, export UDISE+ registers & ID cards, and update student house, emergency SOS, or medical notes.",
      hindi:
        "छात्र प्रोफाइल खोजें, UDISE रजिस्टर/ID कार्ड निकालें और हाउस व इमरजेंसी नंबर अपडेट करें।",
    },
    {
      id: "admissions",
      route: "/admissions",
      target: "nav-/admissions",
      isSidebarNav: true,
      title: "3. Online Enquiries & Entrance Pipeline",
      description:
        "Schedule entrance tests, enter entrance scores, and convert approved /apply candidates straight into enrolled students.",
      hindi:
        "नए एडमिशन फॉर्म की जांच करें, टेस्ट शेड्यूल करें और चयनित बच्चों को कक्षा में दाखिला दें।",
    },
    {
      id: "exams",
      route: "/exams",
      target: "nav-/exams",
      isSidebarNav: true,
      title: "4. Exams, Grace Moderation & Batch TR",
      description:
        "Schedule exams, review marks with grace adjustment, and generate class-wide TR & JAC/CBSE report cards in one PDF.",
      hindi:
        "परीक्षा शेड्यूल करें, नंबर जांचें और एक क्लिक में पूरी कक्षा के रिपोर्ट कार्ड (Marksheet/TR) निकालें।",
    },
    {
      id: "certificates",
      route: "/certificates",
      target: "nav-/certificates",
      isSidebarNav: true,
      title: "5. Transfer, Bonafide & Character Certificates",
      description:
        "Issue signed Transfer Certificates (with automatic pending-dues guard), Bonafide, and Character certificates.",
      hindi:
        "यहाँ से TC (बकाया जांच के साथ), बोनाफाइड और चरित्र प्रमाण पत्र जारी करें।",
    },
    {
      id: "audit",
      route: "/audit",
      target: "audit-filters",
      fallbackTarget: "page-header",
      title: "6. Academic & Security Audit Logs",
      description:
        "Review admissions, attendance, exam, and sign-in logs separately from School Settings (financial logs stay hidden).",
      hindi:
        "यहाँ केवल शैक्षणिक और लॉगिन ऑडिट रिकॉर्ड अलग से देख सकते हैं।",
    },
    {
      id: "settings-sig",
      route: "/settings",
      target: "settings-signatures",
      fallbackTarget: "page-header",
      title: "7. Your Principal Digital Signature",
      description:
        "Draw and save your own Principal Digital Signature here — it prints automatically on Report Cards, Admit Cards, TCs, and ID Cards.",
      hindi:
        "यहाँ अपना डिजिटल हस्ताक्षर बनाएं और सेव करें — यह रिपोर्ट कार्ड, एडमिट कार्ड और TC पर अपने आप छपेगा।",
    },
  ],
  ACCOUNTANT: [
    WELCOME_STEP,
    {
      id: "fees",
      route: "/fees",
      target: "fees-actions",
      fallbackTarget: "page-header",
      title: "1. Daily Fee Counter & Reminders",
      description:
        "Collect single/multi-month fees via Cash/UPI/Cheque, print 2-copy POS/A4 receipts, manage annual fees, and send 1-click WhatsApp reminders.",
      hindi:
        "रोज़ की फीस यहाँ से जमा करें, POS या A4 रसीद प्रिंट करें और एक क्लिक में व्हाट्सएप रिमाइंडर भेजें।",
    },
    {
      id: "accounts",
      route: "/accounts",
      target: "accounts-tabs",
      fallbackTarget: "page-header",
      title: "2. Day Book, Deposits & Tally Export",
      description:
        "Balance closing cash every evening, log bank deposit slips, monitor overdue ageing, and download TallyPrime XML vouchers.",
      hindi:
        "शाम को कैश डे-बुक मिलाएं, बैंक जमा पर्ची भरें और टैली (Tally) वाउचर डाउनलोड करें।",
    },
    {
      id: "hr",
      route: "/hr",
      target: "nav-/hr",
      isSidebarNav: true,
      title: "3. Staff Payroll & Bank NEFT Sheet",
      description:
        "Generate monthly staff payroll with EPF/PT/TDS deductions, download bank NEFT CSV, and mark salaries paid.",
      hindi:
        "मासिक स्टाफ वेतन तैयार करें, बैंक NEFT शीट निकालें और वेतन भुगतान दर्ज करें।",
    },
    {
      id: "settings-sig",
      route: "/settings",
      target: "settings-signatures",
      fallbackTarget: "page-header",
      title: "4. Your Accountant / Cashier Signature",
      description:
        "Draw and save your own Digital Signature here — it prints cleanly on every Fee Receipt and Demand Slip.",
      hindi:
        "यहाँ अपना खुद का हस्ताक्षर सेव करें ताकि हर फीस रसीद पर आपका नाम और साइन दिखे।",
    },
    {
      id: "guide",
      route: "/guide",
      target: "page-header",
      title: "5. Accountant Manual & Button Guide",
      description:
        "Learn bounce-cheque handling, credit notes, and POS printer setup anytime with step-by-step screenshots.",
      hindi:
        "चेक बाउंस, क्रेडिट नोट और थर्मल प्रिंटर की पूरी जानकारी गाइड में देखें।",
    },
  ],
  TEACHER: [
    WELCOME_STEP,
    {
      id: "attendance",
      route: "/attendance",
      target: "nav-/attendance",
      isSidebarNav: true,
      title: "1. Daily Class Roll Call",
      description:
        "Select your class and date, mark Present/Absent/Late quickly, and export attendance registers.",
      hindi:
        "अपनी क्लास और तारीख चुनें और कुछ सेकंड में रोज़ की हाजिरी दर्ज करें।",
    },
    {
      id: "homework",
      route: "/homework",
      target: "nav-/homework",
      isSidebarNav: true,
      title: "2. Homework & Diary",
      description:
        "Assign daily classwork and homework with due dates by class and subject.",
      hindi:
        "हर विषय का रोज़ाना होमवर्क और जमा करने की अंतिम तारीख यहाँ डालें।",
    },
    {
      id: "exams",
      route: "/exams",
      target: "nav-/exams",
      isSidebarNav: true,
      title: "3. Marks Entry & Divisions",
      description:
        "Enter marks or mark absent cleanly — JAC/CBSE grades, percentages, and 1st/2nd/3rd divisions calculate automatically.",
      hindi:
        "परीक्षा के नंबर भरें — प्रतिशत, ग्रेड और डिवीजन अपने आप बन जाएंगे।",
    },
    {
      id: "hr",
      route: "/hr",
      target: "nav-/hr",
      isSidebarNav: true,
      title: "4. Leave Requests & Payslips",
      description:
        "Apply for CL/SL/EL leave and download your monthly salary slips.",
      hindi:
        "यहाँ से छुट्टी का आवेदन करें और अपनी सैलरी स्लिप देखें।",
    },
    {
      id: "guide",
      route: "/guide",
      target: "page-header",
      title: "5. Faculty Training Guide",
      description:
        "View step-by-step screenshots and Hindi instructions anytime.",
      hindi:
        "किसी भी समय हिंदी और फोटो गाइड के लिए User Guide खोलें।",
    },
  ],
  LIBRARIAN: [
    WELCOME_STEP,
    {
      id: "library",
      route: "/library",
      target: "nav-/library",
      isSidebarNav: true,
      title: "1. Book Catalog, Issue & Returns",
      description:
        "Manage accession numbers, search students to issue books, and process returns with automatic overdue fine notices.",
      hindi:
        "किताबों की सूची जोड़ें, छात्र को किताब जारी करें और वापसी पर लेट फाइन देखें।",
    },
    {
      id: "guide",
      route: "/guide",
      target: "page-header",
      title: "2. Librarian Quick Manual",
      description:
        "Check illustrated library workflows and Hindi button explanations anytime.",
      hindi:
        "लाइब्रेरी के हर बटन की जानकारी इस गाइड में देखें।",
    },
  ],
};

const FEES_DEEP_TOUR: TourStep[] = [
  {
    id: "fees-intro",
    route: "/fees",
    target: "fees-actions",
    fallbackTarget: "page-header",
    title: "Fee & Collection Top Action Bar",
    description:
      "Every key billing action sits in one bar: Reminders, Annual Fees, Class Monthly Billing (+Bus), and Custom Invoices. Let's walk through each button one-by-one!",
    hindi:
      "यहाँ ऊपर सभी मुख्य फीस बटन हैं — रिमाइंडर, सालाना फीस, मासिक क्लास बिल (+बस) और नया बिल। आइए हर एक बटन को विस्तार से देखें!",
  },
  {
    id: "fees-btn-reminders",
    route: "/fees",
    target: "fees-btn-reminders",
    title: "Button: 'Fee reminders' (1-Click WhatsApp)",
    description:
      "Click to prepare polite, overdue, or final-notice fee reminders in English or हिंदी for All unpaid or Overdue students, ready for 1-click WhatsApp sending.",
    hindi:
      "'Fee reminders' दबाकर सभी या बकायादारों के लिए अंग्रेजी/हिंदी में एक क्लिक में व्हाट्सएप रिमाइंडर तैयार करें।",
  },
  {
    id: "fees-btn-annual",
    route: "/fees",
    target: "fees-btn-annual",
    title: "Button: 'Annual Fees' (Session Billing)",
    description:
      "Bill an entire class for Annual / Admission / Exam / Lab / Sports / Books / Hostel fees at once. Already-billed students for the selected year are automatically skipped.",
    hindi:
      "'Annual Fees' से पूरी क्लास का सालाना/एडमिशन/परीक्षा/किताब/यूनिफॉर्म शुल्क एक साथ बनाएं। पहले से बिल हुए छात्र अपने आप छूट जाते हैं।",
  },
  {
    id: "fees-btn-billclass",
    route: "/fees",
    target: "fees-btn-billclass",
    title: "Button: 'Bill Class (+Bus)'",
    description:
      "Generates monthly tuition invoices for every active student in a classroom and automatically adds each student's tagged Bus Route fee (preventing double-billing).",
    hindi:
      "'Bill Class (+Bus)' से किसी क्लास की महीने की ट्यूशन फीस और प्रत्येक छात्र का बस किराया एक क्लिक में जुड़ जाता है।",
  },
  {
    id: "fees-btn-newinvoice",
    route: "/fees",
    target: "fees-btn-newinvoice",
    title: "Button: '+ New Invoice' (Custom Bill)",
    description:
      "Create an individual itemized fee bill for one student with custom fee heads (ID Card, Transfer Fee, Picnic, Fine, etc.), due date, and notes.",
    hindi:
      "'+ New Invoice' से किसी एक छात्र का अलग कस्टम बिल (जैसे ID कार्ड, एग्जाम या अतिरिक्त शुल्क) कई आइटम के साथ बनाएं।",
  },
  {
    id: "fees-kpi-row",
    route: "/fees",
    target: "fees-kpi-row",
    title: "Live Fee KPIs Strip",
    description:
      "Track school-wide Net Billed, Total Collected, Outstanding balance (with due invoice count), and Today's Counter total at a glance.",
    hindi:
      "यहाँ स्कूल का कुल बिल, कुल वसूली, बकाया (और बकाया बिल गिनती) तथा आज काउंटर पर जमा रकम तुरंत दिखती है।",
  },
  {
    id: "fees-tabs-strip",
    route: "/fees",
    target: "fees-tabs-strip",
    title: "7 Fee & Collection Workspaces",
    description:
      "Switch smoothly between Instant Collect, Advance/Concessions & Multi-Month, Invoices & Receipts, Apr–Mar Fee Card, Fee Structures, Cash/Expenses, and Reminder Log.",
    hindi:
      "इन 7 टैब्स से तुरंत फीस जमा, एडवांस/मल्टी-मंथ, रसीदें, सालाना कार्ड, फीस रेट, डे-एंड कैश और रिमाइंडर लॉग खोलें।",
  },
  {
    id: "fees-qc-search",
    route: "/fees",
    feesTab: "quick",
    target: "fees-qc-search",
    title: "Collect Fees (Tab 1): 1. Find Student",
    description:
      "Type student name, admission no, roll no, father's name, or mobile. Selecting a student loads all pending dues, advance wallet balance, and bus tag.",
    hindi:
      "Collect Fees टैब में नाम, एडमिशन नंबर, रोल नंबर, पिता का नाम या मोबाइल लिखकर छात्र चुनें — सारा बकाया तुरंत दिख जाएगा।",
  },
  {
    id: "fees-qc-payment",
    route: "/fees",
    feesTab: "quick",
    target: "fees-qc-payment",
    title: "Collect Fees: Amount, Mode, UPI QR & Confirm",
    description:
      "Choose Cash / UPI QR (live scan) / Bank / Cheque, optionally carry extra to Advance Wallet, then click 'Review & collect' to double-check before printing 58/80mm POS or A4 receipts (or WhatsApp/Cancel).",
    hindi:
      "रकम और माध्यम (Cash/UPI/Cheque) चुनें, ज़्यादा रकम वॉलेट में रखें, और रसीद सेव करने से पहले Review पर जांचें। सेव के बाद POS, A4 PDF, WhatsApp या Cancel बटन मिलते हैं।",
  },
  {
    id: "fees-qc-card",
    route: "/fees",
    feesTab: "quick",
    target: "fees-qc-card",
    fallbackTarget: "fees-tabs-strip",
    title: "Collect Fees: the 12-month fee card",
    description:
      "Every month shows Paid, Due, Overdue or Not billed. Tap months to add them — months are paid in order, so earlier open months are added automatically. '+3 months advance' collects ahead. Any advance balance is used first automatically.",
    hindi:
      "हर महीना Paid / Due / Overdue / Not billed दिखता है। महीने क्रम से ही जमा होते हैं; पहले के बकाया महीने अपने-आप जुड़ जाते हैं। '+3 months advance' से आगे की फीस लें। वॉलेट की एडवांस रकम पहले अपने-आप इस्तेमाल होती है।",
  },
  {
    id: "fees-qc-concession",
    route: "/fees",
    feesTab: "quick",
    target: "fees-qc-concession",
    fallbackTarget: "fees-tabs-strip",
    title: "Concessions in the same screen",
    description:
      "'Concession' next to the student sets RTE or a % discount for future bills (Admin). 'Concession' / 'Waive fine' under a bill in 'This payment' changes just that bill. Every concession needs a reason and is logged.",
    hindi:
      "छात्र के पास 'Concession' से RTE या % छूट आगे के बिलों पर लगाएं (Admin)। 'This payment' में किसी बिल के नीचे 'Concession' / 'Waive fine' से सिर्फ़ उसी बिल पर छूट दें। हर छूट का कारण लिखना ज़रूरी है।",
  },
  {
    id: "fees-inv-search",
    route: "/fees",
    feesTab: "invoices",
    target: "fees-inv-search",
    fallbackTarget: "fees-tabs-strip",
    title: "Invoices & Receipts (Tab 3): Search & Filters",
    description:
      "Search across every invoice by student, father's name, invoice no, receipt no, or phone, and filter by Status (Overdue/Unpaid/Paid/Void) or Class.",
    hindi:
      "Invoices टैब में छात्र, पिता, रसीद नंबर या फोन से खोजें और Overdue/Paid स्टेटस या कक्षा के हिसाब से छांटें।",
  },
  {
    id: "fees-inv-fines",
    route: "/fees",
    feesTab: "invoices",
    target: "fees-inv-fines",
    fallbackTarget: "fees-inv-exports",
    title: "Button: 'Sync Late Fines'",
    description:
      "Recomputes overdue late fines across pending invoices using your School Settings rate per day, grace days, and maximum fine cap (waived fines stay waived).",
    hindi:
      "'Sync Late Fines' बटन सेटिंग्स के अनुसार देर से जमा बिलों पर ऑटोमैटिक लेट फाइन जोड़ता है (माफ किया फाइन दोबारा नहीं जुड़ता)।",
  },
  {
    id: "fees-inv-exports",
    route: "/fees",
    feesTab: "invoices",
    target: "fees-inv-exports",
    fallbackTarget: "fees-tabs-strip",
    title: "Buttons: 'Defaulters PDF', 'CSV' & 'PDF Report'",
    description:
      "Download full pending-dues Defaulters PDF (sorted by oldest unpaid date), spreadsheet CSV export, or the filtered Collection Summary PDF report anytime.",
    hindi:
      "यहाँ से एक क्लिक में बकायादारों की PDF लिस्ट (Defaulters PDF), Excel CSV या पूरा कलेक्शन रिपोर्ट PDF डाउनलोड करें।",
  },
  {
    id: "fees-inv-table",
    route: "/fees",
    feesTab: "invoices",
    target: "fees-inv-table",
    fallbackTarget: "fees-tabs-strip",
    title: "Invoice Row Actions: POS · Receipt · History · Adjust · Remind · Pay",
    description:
      "On each invoice row: POS (thermal slip), Receipt (A4 2-copy PDF), History (payments, Credit Notes, Split Instalments, Cheque Clear/Bounce, Reverse/Void), Adjust (discount/fine), Remind (WhatsApp), and Pay.",
    hindi:
      "हर लाइन पर 6 बटन हैं: POS (थर्मल स्लिप), Receipt (A4 रसीद), History (किस्त बांटें/क्रेडिट नोट/चेक क्लियर-बाउंस/रद्द), Adjust (छूट/जुर्माना), Remind (व्हाट्सएप), और Pay।",
  },
  {
    id: "fees-monthly-toolbar",
    route: "/fees",
    feesTab: "monthly_card",
    target: "fees-monthly-toolbar",
    fallbackTarget: "fees-tabs-strip",
    title: "Apr–Mar Fee Card (Tab 4): Student Selector & Annual PDF",
    description:
      "Pick any student to check their Advance Wallet, Bus Route tag, and download a full 12-month Annual Fee Statement PDF for parents.",
    hindi:
      "इस टैब में किसी भी छात्र का एडवांस वॉलेट, बस रूट और पूरे साल (Apr–Mar) का Fee Statement PDF डाउनलोड करें।",
  },
  {
    id: "fees-monthly-grid",
    route: "/fees",
    feesTab: "monthly_card",
    target: "fees-monthly-grid",
    fallbackTarget: "fees-tabs-strip",
    title: "12-Month Apr–Mar Visual Status Cards",
    description:
      "Green = Paid, Amber = Overdue/Partial, Grey = Not billed yet. Instant visual clarity of every month in Session 2026–27.",
    hindi:
      "हर महीने का कार्ड रंग से स्थिति बताता है: हरा = जमा, पीला = बकाया, ग्रे = अभी बिल नहीं बना।",
  },
  {
    id: "fees-struct-add",
    route: "/fees",
    feesTab: "structures",
    target: "fees-struct-add",
    fallbackTarget: "fees-tabs-strip",
    title: "Fee Structures (Tab 5): '+ Add Fee Structure'",
    description:
      "Define class-wise monthly/quarterly/annual rates once, choose whether to auto-add each student's Bus Route fee, and set default due day.",
    hindi:
      "यहाँ हर कक्षा की मासिक/वार्षिक फीस रेट तय करें और तय करें कि छात्र की बस फीस अपने आप जुड़े या नहीं।",
  },
  {
    id: "fees-struct-grid",
    route: "/fees",
    feesTab: "structures",
    target: "fees-struct-grid",
    fallbackTarget: "fees-tabs-strip",
    title: "Structure Cards: Edit & 1-Click Class Billing",
    description:
      "Edit any class fee master or click Bill Class on a card to generate bills for every active student in that class immediately.",
    hindi:
      "किसी भी क्लास कार्ड से फीस रेट बदलें या एक क्लिक में उस पूरी क्लास के सभी छात्रों का बिल तैयार करें।",
  },
  {
    id: "fees-cash-register",
    route: "/fees",
    feesTab: "cashier",
    target: "fees-cash-register",
    fallbackTarget: "fees-cash-class",
    title: "Analytics, Cash & Expenses (Tab 6): Day-End Cash & Class PDFs",
    description:
      "Inspect Class-Wise & Head-Wise billing reports, balance today's Cash vs UPI Counter Register (Day-End PDF), and record or audit School Expenses.",
    hindi:
      "यहाँ क्लास-वार/हेड-वार रिपोर्ट, शाम की Daily Cash Register (Day-End PDF) और स्कूल के खर्च (Expense Ledger) दर्ज व चेक करें।",
  },
  {
    id: "fees-reminders-log",
    route: "/fees",
    feesTab: "reminders",
    target: "fees-reminders-log",
    fallbackTarget: "fees-tabs-strip",
    title: "Reminder Log (Tab 7): WhatsApp Audit & Re-Send",
    description:
      "View every fee reminder prepared by staff (English/Hindi, student & invoice) with 1-click links to open WhatsApp directly anytime.",
    hindi:
      "यहाँ सभी भेजे/तैयार किए गए व्हाट्सएप रिमाइंडर का रिकॉर्ड और दोबारा WhatsApp खोलने का बटन दिखता है।",
  },
];

interface BoxRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

type ArrowSide = "top" | "bottom" | "left" | "right" | "none";

export function ProductTour({
  user,
  onSetMobileNav,
}: {
  user: SessionUser;
  onSetMobileNav: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const maskId = useMemo(() => `dca-tour-mask-${user.id.replace(/[^a-zA-Z0-9_-]/g, "")}`, [user.id]);

  const activeKey = `dca_tour_active_${user.id}`;
  const modeKey = `dca_tour_mode_${user.id}`;
  const doneKey = `dca_tour_done_${user.id}`;
  const canDoFeesTour = user.role === "ADMIN" || user.role === "ACCOUNTANT";

  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [tourMode, setTourMode] = useState<"overview" | "fees_deep">("overview");
  const [stepIdx, setStepIdx] = useState(0);
  const [showHindi, setShowHindi] = useState(true);
  const [hasCompletedOnce, setHasCompletedOnce] = useState(true);
  const [rect, setRect] = useState<BoxRect | null>(null);
  const [cardSize, setCardSize] = useState({ w: 360, h: 280 });
  const [viewport, setViewport] = useState({ w: 1200, h: 800 });

  const steps = useMemo<TourStep[]>(() => {
    if (tourMode === "fees_deep" && canDoFeesTour) {
      return FEES_DEEP_TOUR;
    }
    const roleSteps = ROLE_TOUR_STEPS[user.role] || ROLE_TOUR_STEPS.TEACHER || [WELCOME_STEP];
    return [...roleSteps, LOGOUT_STEP];
  }, [canDoFeesTour, tourMode, user.role]);

  useEffect(() => {
    setMounted(true);
    try {
      setHasCompletedOnce(Boolean(localStorage.getItem(doneKey)));
      const savedMode = localStorage.getItem(modeKey);
      const effectiveMode: "overview" | "fees_deep" =
        savedMode === "fees_deep" && canDoFeesTour ? "fees_deep" : "overview";
      if (effectiveMode !== tourMode) setTourMode(effectiveMode);
      const saved = localStorage.getItem(activeKey);
      if (saved !== null) {
        const idx = parseInt(saved, 10);
        const list =
          effectiveMode === "fees_deep" && canDoFeesTour
            ? FEES_DEEP_TOUR
            : [...(ROLE_TOUR_STEPS[user.role] || ROLE_TOUR_STEPS.TEACHER || [WELCOME_STEP]), LOGOUT_STEP];
        if (!Number.isNaN(idx) && idx >= 0 && idx < list.length) {
          setStepIdx(idx);
          setOpen(true);
        }
      }
    } catch {}
  }, [activeKey, canDoFeesTour, doneKey, modeKey, tourMode, user.role]);

  const startTourInMode = useCallback(
    (mode: "overview" | "fees_deep", idx = 0) => {
      const safeMode = mode === "fees_deep" && canDoFeesTour ? "fees_deep" : "overview";
      const list =
        safeMode === "fees_deep"
          ? FEES_DEEP_TOUR
          : [...(ROLE_TOUR_STEPS[user.role] || ROLE_TOUR_STEPS.TEACHER || [WELCOME_STEP]), LOGOUT_STEP];
      const clamped = Math.max(0, Math.min(list.length - 1, idx));
      const targetStep = list[clamped];
      setTourMode(safeMode);
      setStepIdx(clamped);
      setOpen(true);
      try {
        localStorage.setItem(modeKey, safeMode);
        localStorage.setItem(activeKey, String(clamped));
      } catch {}
      if (targetStep?.feesTab) {
        window.dispatchEvent(
          new CustomEvent("dca:fees-switch-tab", { detail: { tab: targetStep.feesTab } })
        );
      }
      if (targetStep?.route && pathname !== targetStep.route) {
        setRect(null);
        router.push(targetStep.route);
      }
      if (idx === 0) {
        trackClientActivity({
          action: "TOUR_EVENT",
          entity: "UserGuide",
          entityId: safeMode,
          details: `Started Interactive Tour (${safeMode})`,
          path: targetStep?.route || pathname,
        });
      }
    },
    [activeKey, canDoFeesTour, modeKey, pathname, router, user.role]
  );

  const goToStep = useCallback(
    (nextIdx: number) => {
      startTourInMode(tourMode, nextIdx);
    },
    [startTourInMode, tourMode]
  );

  const startTour = useCallback(() => {
    startTourInMode(pathname.startsWith("/fees") && canDoFeesTour ? "fees_deep" : "overview", 0);
  }, [canDoFeesTour, pathname, startTourInMode]);

  const closeTour = useCallback(
    (markDone = true) => {
      setOpen(false);
      setRect(null);
      onSetMobileNav(false);
      try {
        localStorage.removeItem(activeKey);
        localStorage.removeItem(modeKey);
        if (markDone) {
          localStorage.setItem(doneKey, "1");
          setHasCompletedOnce(true);
        }
        trackClientActivity({
          action: "TOUR_EVENT",
          entity: "UserGuide",
          entityId: tourMode,
          details: `${markDone ? "Completed/Skipped" : "Paused"} Interactive Tour (${tourMode}) at step ${stepIdx + 1}/${steps.length}`,
        });
      } catch {}
    },
    [activeKey, doneKey, modeKey, onSetMobileNav]
  );

  useEffect(() => {
    const onStart = (ev: Event) => {
      const requestedMode = (ev as CustomEvent<{ mode?: "overview" | "fees_deep" }>).detail?.mode;
      if (requestedMode === "fees_deep" && canDoFeesTour) {
        startTourInMode("fees_deep", 0);
      } else if (requestedMode === "overview") {
        startTourInMode("overview", 0);
      } else {
        startTour();
      }
    };
    window.addEventListener("dca:start-tour", onStart);
    return () => window.removeEventListener("dca:start-tour", onStart);
  }, [canDoFeesTour, startTour, startTourInMode]);

  const currentStep = steps[Math.min(stepIdx, steps.length - 1)];

  const findTargetEl = useCallback((): HTMLElement | null => {
    if (!currentStep) return null;
    const primary = document.querySelector(`[data-tour="${currentStep.target}"]`) as HTMLElement | null;
    if (primary) {
      const section = primary.closest("details");
      if (section && !section.open && currentStep.target.startsWith("nav-")) section.open = true;
      const r = primary.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) return primary;
    }
    if (currentStep.fallbackTarget) {
      const fb = document.querySelector(`[data-tour="${currentStep.fallbackTarget}"]`) as HTMLElement | null;
      if (fb) {
        const r = fb.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) return fb;
      }
    }
    return null;
  }, [currentStep]);

  const measureTarget = useCallback(() => {
    if (!open || !currentStep) return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const el = findTargetEl();
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    // Clamp tall workspace sections safely so the spotlight stays cleanly inside the screen
    const top = Math.max(4, r.top);
    const bottom = Math.min(window.innerHeight - 4, r.bottom);
    const left = Math.max(4, r.left);
    const right = Math.min(window.innerWidth - 4, r.right);
    if (right <= left || bottom <= top) {
      setRect(null);
      return;
    }
    setRect({
      top,
      left,
      width: right - left,
      height: bottom - top,
    });
  }, [open, currentStep, findTargetEl]);

  // Wait cleanly for target element after route navigation / tab switch / async loading
  useEffect(() => {
    if (!open || !currentStep) return;
    if (currentStep.feesTab && pathname.startsWith("/fees")) {
      window.dispatchEvent(
        new CustomEvent("dca:fees-switch-tab", { detail: { tab: currentStep.feesTab } })
      );
    }
    const isMobile = window.innerWidth < 1024;
    onSetMobileNav(Boolean(isMobile && currentStep.isSidebarNav));

    let cancelled = false;
    let scrolled = false;
    let tries = 0;

    const tick = () => {
      if (cancelled) return;
      const el = findTargetEl();
      if (el) {
        if (!scrolled) {
          scrolled = true;
          el.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        measureTarget();
        return;
      }
      tries += 1;
      if (tries < 25) {
        setTimeout(tick, 120);
      } else {
        measureTarget();
      }
    };

    const initialTimer = setTimeout(tick, isMobile && currentStep.isSidebarNav ? 260 : 80);
    const obs = new MutationObserver(() => {
      if (!scrolled) tick();
      else measureTarget();
    });
    obs.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      obs.disconnect();
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [open, currentStep, pathname, findTargetEl, measureTarget, onSetMobileNav]);

  // Measure real popover card dimensions for exact, overlap-free placement
  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const updateSize = () => {
      if (!cardRef.current) return;
      const r = cardRef.current.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCardSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(cardRef.current);
    return () => ro.disconnect();
  }, [open, stepIdx, showHindi, viewport.w]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour(true);
      else if (e.key === "ArrowRight") {
        if (stepIdx < steps.length - 1) goToStep(stepIdx + 1);
        else closeTour(true);
      } else if (e.key === "ArrowLeft") {
        if (stepIdx > 0) goToStep(stepIdx - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, stepIdx, steps.length, goToStep, closeTour]);

  // Compute optimal placement + pointer arrow
  const pad = 6;
  const hole = rect
    ? {
        top: Math.max(2, rect.top - pad),
        left: Math.max(2, rect.left - pad),
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      }
    : null;

  const vw = viewport.w;
  const vh = viewport.h;
  const cardWidth = Math.min(370, Math.max(280, vw - 24));
  const ch = cardSize.h || 260;

  let cardLeft = Math.max(12, Math.round((vw - cardWidth) / 2));
  let cardTop = Math.max(12, Math.round((vh - ch) / 2));
  let arrowSide: ArrowSide = "none";
  let arrowOffset = 28;

  if (hole) {
    const isSmall = vw < 640;
    const holeCenterY = hole.top + hole.height / 2;
    const holeCenterX = hole.left + hole.width / 2;

    if (isSmall) {
      // Mobile: attach directly below/above spotlighted control when space fits, else dock cleanly
      cardLeft = Math.max(12, Math.round((vw - cardWidth) / 2));
      const spaceBelow = vh - (hole.top + hole.height + 14);
      const spaceAbove = hole.top - 14;
      if (spaceBelow >= ch) {
        cardTop = Math.round(hole.top + hole.height + 12);
        arrowSide = "top";
      } else if (spaceAbove >= ch) {
        cardTop = Math.round(hole.top - ch - 12);
        arrowSide = "bottom";
      } else if (holeCenterY < vh * 0.48) {
        cardTop = Math.max(12, vh - ch - 14);
        arrowSide = "none";
      } else {
        cardTop = 12;
        arrowSide = "none";
      }
      arrowOffset = Math.max(20, Math.min(cardWidth - 28, Math.round(holeCenterX - cardLeft - 6)));
    } else {
      const spaceRight = vw - (hole.left + hole.width + 16);
      const spaceLeft = hole.left - 16;
      const spaceBelow = vh - (hole.top + hole.height + 16);
      const spaceAbove = hole.top - 16;

      if (currentStep?.isSidebarNav && spaceRight >= cardWidth) {
        cardLeft = Math.round(hole.left + hole.width + 14);
        cardTop = Math.max(12, Math.min(vh - ch - 12, Math.round(holeCenterY - ch / 2)));
        arrowSide = "left";
        arrowOffset = Math.max(18, Math.min(ch - 26, Math.round(holeCenterY - cardTop - 6)));
      } else if (spaceBelow >= ch) {
        cardLeft = Math.max(12, Math.min(vw - cardWidth - 12, Math.round(holeCenterX - cardWidth / 2)));
        cardTop = Math.round(hole.top + hole.height + 14);
        arrowSide = "top";
        arrowOffset = Math.max(20, Math.min(cardWidth - 28, Math.round(holeCenterX - cardLeft - 6)));
      } else if (spaceAbove >= ch) {
        cardLeft = Math.max(12, Math.min(vw - cardWidth - 12, Math.round(holeCenterX - cardWidth / 2)));
        cardTop = Math.round(hole.top - ch - 14);
        arrowSide = "bottom";
        arrowOffset = Math.max(20, Math.min(cardWidth - 28, Math.round(holeCenterX - cardLeft - 6)));
      } else if (spaceRight >= cardWidth) {
        cardLeft = Math.round(hole.left + hole.width + 14);
        cardTop = Math.max(12, Math.min(vh - ch - 12, Math.round(holeCenterY - ch / 2)));
        arrowSide = "left";
        arrowOffset = Math.max(18, Math.min(ch - 26, Math.round(holeCenterY - cardTop - 6)));
      } else if (spaceLeft >= cardWidth) {
        cardLeft = Math.round(hole.left - cardWidth - 14);
        cardTop = Math.max(12, Math.min(vh - ch - 12, Math.round(holeCenterY - ch / 2)));
        arrowSide = "right";
        arrowOffset = Math.max(18, Math.min(ch - 26, Math.round(holeCenterY - cardTop - 6)));
      } else {
        // Large workspace fallback: center safely near bottom/top opposite center
        cardLeft = Math.max(12, Math.round((vw - cardWidth) / 2));
        cardTop = Math.max(12, vh - ch - 20);
      }
    }
  }

  const progressPct = Math.round(((stepIdx + 1) / steps.length) * 100);

  const portalOverlay =
    mounted && open && currentStep
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Interactive ERP Product Tour"
            className="fixed inset-0 z-[9998]"
          >
            {/* Click-outside scrim catcher */}
            <div
              onClick={() => closeTour(true)}
              className="fixed inset-0"
              aria-hidden="true"
            />

            {/* Crisp Full-Viewport SVG Spotlight Mask (Zero stacking-context clipping) */}
            <svg
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 h-full w-full"
            >
              <defs>
                <mask id={maskId}>
                  <rect x="0" y="0" width="100%" height="100%" fill="white" />
                  {hole && (
                    <rect
                      x={hole.left}
                      y={hole.top}
                      width={hole.width}
                      height={hole.height}
                      rx="12"
                      ry="12"
                      fill="black"
                    />
                  )}
                </mask>
              </defs>
              <rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                fill="rgba(15, 23, 42, 0.62)"
                mask={`url(#${maskId})`}
              />
            </svg>

            {/* Glowing Spotlight Ring */}
            {hole && (
              <div
                aria-hidden="true"
                className="pointer-events-none fixed z-[9998] rounded-xl border-2 border-indigo-400 shadow-[0_0_0_4px_rgba(99,102,241,0.28)] transition-all duration-200"
                style={{
                  top: hole.top,
                  left: hole.left,
                  width: hole.width,
                  height: hole.height,
                }}
              />
            )}

            {/* Floating Tour Callout Card */}
            <div
              ref={cardRef}
              className="fixed z-[9999] overflow-y-auto overscroll-contain rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xl transition-shadow duration-150"
              style={{ width: cardWidth, left: cardLeft, top: cardTop, maxHeight: Math.max(120, vh - 24) }}
            >
              {/* Directional Pointer Arrow */}
              {arrowSide === "top" && (
                <div
                  aria-hidden="true"
                  className="absolute -top-1.5 h-3 w-3 rotate-45 border-t border-l border-indigo-200 bg-white"
                  style={{ left: arrowOffset }}
                />
              )}
              {arrowSide === "bottom" && (
                <div
                  aria-hidden="true"
                  className="absolute -bottom-1.5 h-3 w-3 rotate-45 border-r border-b border-indigo-200 bg-white"
                  style={{ left: arrowOffset }}
                />
              )}
              {arrowSide === "left" && (
                <div
                  aria-hidden="true"
                  className="absolute -left-1.5 h-3 w-3 rotate-45 border-b border-l border-indigo-200 bg-white"
                  style={{ top: arrowOffset }}
                />
              )}
              {arrowSide === "right" && (
                <div
                  aria-hidden="true"
                  className="absolute -right-1.5 h-3 w-3 rotate-45 border-t border-r border-indigo-200 bg-white"
                  style={{ top: arrowOffset }}
                />
              )}

              {/* Smooth Progress Bar */}
              <div className="mb-3 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#6d1832] to-indigo-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#6d1832] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-100">
                    <Sparkles className="h-3 w-3" />
                    Step {stepIdx + 1} of {steps.length} · {tourMode === "fees_deep" ? "FEES" : user.role}
                  </span>
                  {canDoFeesTour && tourMode === "overview" && (
                    <button
                      type="button"
                      onClick={() => startTourInMode("fees_deep", 0)}
                      className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Fee Deep Tour (21) →
                    </button>
                  )}
                  {canDoFeesTour && tourMode === "fees_deep" && (
                    <button
                      type="button"
                      onClick={() => startTourInMode("overview", 0)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Overview Tour
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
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
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/90 px-2.5 py-1.5 text-xs font-medium leading-relaxed text-amber-950">
                  सरल हिंदी: {currentStep.hindi}
                </p>
              )}

              {currentStep.route && PRACTICE[currentStep.route] && (
                <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-xs leading-relaxed text-indigo-950">
                  <strong className="mb-1 block">{showHindi ? "इस स्क्रीन पर क्या करें" : "Your next task"}</strong>
                  {showHindi ? PRACTICE[currentStep.route].hindi : PRACTICE[currentStep.route].task}
                </div>
              )}
              {/* Clickable Step Dots */}
              <div className="mt-3 flex flex-wrap items-center gap-1">
                {steps.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Go to step ${idx + 1}: ${s.title}`}
                    onClick={() => goToStep(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === stepIdx
                        ? "w-5 bg-[#6d1832]"
                        : idx < stepIdx
                        ? "w-2 bg-emerald-500"
                        : "w-2 bg-slate-200 hover:bg-slate-300"
                    }`}
                  />
                ))}
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => goToStep(stepIdx - 1)}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </button>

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
                      onClick={() => goToStep(stepIdx + 1)}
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
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        data-tour="tour-trigger"
        onClick={startTour}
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
      {portalOverlay}
    </>
  );
}
