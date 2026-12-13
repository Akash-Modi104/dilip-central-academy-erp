import type React from "react";
import {
  LayoutDashboard,
  IndianRupee,
  Layers,
  ShieldCheck,
  BarChart3,
  Bus,
  PenTool,
  Users,
  FileBadge2,
  BookOpen,
  CalendarCheck,
  Award,
  Briefcase,
  Database,
  ScrollText,
  Library,
  ShieldAlert,
  Settings,
} from "lucide-react";

export type RoleKey = "ADMIN" | "PRINCIPAL" | "ACCOUNTANT" | "TEACHER" | "LIBRARIAN";

export interface ScreenshotStep {
  stepTitle: string;
  instruction: string;
  hindiTip: string;
  clickHint: string;
  whatHappens: string;
  caution?: string;
  screenshot: string;
  caption: string;
}

export interface ButtonGuideItem {
  buttonName: string;
  whereIsIt: string;
  colorCue: "rose" | "indigo" | "emerald" | "amber" | "slate";
  whatItDoes: string;
  hindiMeaning: string;
  undoOrRule: string;
}

export interface RoleWorkflow {
  id: string;
  badge: string;
  title: string;
  shortTitle: string;
  summary: string;
  hindiSummary: string;
  href: string;
  actionLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  importantNote: string;
  steps: ScreenshotStep[];
  buttons: ButtonGuideItem[];
}

export const ROLE_TITLES: Record<RoleKey, string> = {
  ADMIN: "Owner / School Admin Complete Manual",
  PRINCIPAL: "Principal Academic & Campus Manual",
  ACCOUNTANT: "Accountant & Fee Counter Manual",
  TEACHER: "Teacher Classroom & Exams Manual",
  LIBRARIAN: "Librarian Book Desk Manual",
};

export const VILLAGE_GLOSSARY: Array<[string, string, string]> = [
  ["Dues / Pending", "बकाया फीस", "Total money still to be collected from parent"],
  ["POS Slip (58mm/80mm)", "छोटी रोल रसीद", "Thermal paper bill printed on counter roller printer"],
  ["Advance Wallet", "अग्रिम जमा पैसा", "Extra rupee paid by parent saved safely for next month"],
  ["Bounce Cheque", "चेक बाउंस / फेल", "Bank returned cheque unpaid — dues reopen automatically"],
  ["Credit Note", "क्रेडिट नोट (रसीद सुधार)", "Adjust paid invoice if parent was accidentally overcharged"],
  ["UDISE+ PEN / APAAR", "सरकारी छात्र आईडी", "Government Permanent Education & APAAR registration IDs"],
  ["Digital Signature", "डिजिटल हस्ताक्षर", "Saved mouse/finger sign printed on receipts & report cards"],
  ["Audit Log", "ऑडिट रिकॉर्ड", "Permanent history showing who clicked or changed what"],
];

const WF_COLLECT_POS: RoleWorkflow = {
  id: "fee-collect-pos",
  badge: "Daily Fee Counter",
  title: "Take Fees & Print 58mm / 80mm POS Slip or A4 Receipt",
  shortTitle: "Take Fees & POS Receipt",
  summary: "Step-by-step guide to search any student, collect Cash/UPI/Cheque fees, print cheap thermal POS roller slip, or send WhatsApp receipt.",
  hindiSummary: "बच्चे का नाम खोजें, बकाया फीस चुनें, नकद/UPI लें और तुरंत छोटी थर्मल रसीद या WhatsApp रसीद निकालें।",
  href: "/fees",
  actionLabel: "Open Fees Counter",
  icon: IndianRupee,
  importantNote: "Nothing is saved until you click the green 'Confirm & save payment' button on Step 3. Pick 58mm (2-inch) or 80mm (3-inch) once and the computer remembers it.",
  steps: [
    {
      stepTitle: "Find Student by Name, Admission No, Roll or Father Phone",
      instruction: "Click 'Fees & Collection' in the left sidebar. Inside box '1. Find student', type at least 2 letters of child's name, father's name, admission no (e.g. DCA-2026-001), or last digits of mobile number, then click the student row.",
      hindiTip: "बायें मेनू में 'Fees & Collection' खोलें। '1. Find student' बॉक्स में बच्चे या पिता का नाम लिखें और सूची में बच्चे पर क्लिक करें।",
      clickHint: "Left Menu -> 'Fees & Collection' -> Box '1. Find student' -> Click student row",
      whatHappens: "Shows child's class, father's name, bus route, Advance Wallet balance, and all pending fee bills.",
      caution: "Always verify Father's Name when two students in class share the same first name.",
      screenshot: "/images/guide-shots/fee-counter-search.jpg",
      caption: "Step 1 — Search student in box '1. Find student'",
    },
    {
      stepTitle: "Tick Dues to Pay & Choose Cash / UPI / Cheque",
      instruction: "In box '2. Dues to collect', unpaid bills are already ticked. Untick any month the parent is not paying today. In box '3. Payment', pick Cash, UPI / QR, Bank transfer, Card, or Cheque, enter amount & UTR reference (4+ chars for non-Cash), then click 'Review & collect'.",
      hindiTip: "बॉक्स '2. Dues to collect' में जो फीस आज देनी है उसे टिक रखें। बॉक्स '3. Payment' में नकद या UPI चुनें और 'Review & collect' दबाएं।",
      clickHint: "Tick pending bills -> Pick Cash or UPI -> Click 'Review & collect'",
      whatHappens: "If you choose 'UPI / QR', the school UPI QR code appears so parent can pay with PhonePe, Google Pay, or Paytm.",
      caution: "If parent pays extra money (e.g. ₹2,000 for ₹1,500 bill), tick 'Carry excess to Advance Wallet' so ₹500 is saved cleanly.",
      screenshot: "/images/guide-shots/fee-counter-pay.jpg",
      caption: "Step 2 — Dues selection, UPI QR code & payment box",
    },
    {
      stepTitle: "Check Final Amount & Click 'Confirm & save payment'",
      instruction: "A 'Check Before Saving' confirmation summary opens showing exact student name, bills settled, payment mode, and total rupee amount. Click the green 'Confirm & save payment' button.",
      hindiTip: "स्क्रीन पर छात्र का नाम और कुल रकम दोबारा देख लें। सही होने पर हरे रंग का 'Confirm & save payment' बटन दबाएं।",
      clickHint: "Check student & rupee total -> Click green 'Confirm & save payment'",
      whatHappens: "Saves official receipt number (e.g. RCPT-2026-5001), updates student balance & today's cash counter immediately.",
      caution: "Clicked wrong amount? Right after saving, click the red 'Cancel this receipt' link or open History to reverse.",
      screenshot: "/images/guide-shots/fee-counter-review.jpg",
      caption: "Step 3 — Final confirmation screen before saving money",
    },
    {
      stepTitle: "Print 58mm / 80mm POS Roller Slip or A4 PDF / WhatsApp",
      instruction: "Choose '58mm (2 inch)' or '80mm (3 inch)' roller size. Click 'Print 58mm POS' for direct thermal printer, 'POS PDF' for Bluetooth mobile printers, 'A4 PDF' for 2-copy stamp sheet, or 'WhatsApp Receipt' to send confirmation straight to father's phone.",
      hindiTip: "'Print 58mm POS' से सस्ती थर्मल रोलर मशीन से रसीद निकलेगी। 'A4 PDF' से 2 कॉपी वाली बड़ी रसीद और 'WhatsApp' से मोबाइल पर मैसेज भेजें।",
      clickHint: "Pick 58mm / 80mm -> Click 'Print 58mm POS' (or 'A4 PDF' / 'WhatsApp')",
      whatHappens: "Prints crisp black-and-white slip with School Crest, items paid, Accountant signature, and remaining dues.",
      screenshot: "/images/guide-shots/fee-receipt-pos.jpg",
      caption: "Step 4 — Instant 58mm/80mm POS Slip & WhatsApp receipt actions",
    },
  ],
  buttons: [
    { buttonName: "Review & collect", whereIsIt: "Box 3 (Payment)", colorCue: "indigo", whatItDoes: "Checks your amount & opens confirmation box without saving yet.", hindiMeaning: "पैसा सेव करने से पहले एक बार जाँचने के लिए पॉप-अप खोलता है।", undoOrRule: "Safe to click — nothing saves yet." },
    { buttonName: "Confirm & save payment", whereIsIt: "Confirmation Box", colorCue: "emerald", whatItDoes: "Final button that records money and generates receipt number.", hindiMeaning: "पक्की रसीद काटता है और खाते में पैसा जोड़ता है।", undoOrRule: "Requires Cash or 4+ char UTR/Reference." },
    { buttonName: "Print 58mm POS / 80mm", whereIsIt: "Receipt Strip", colorCue: "rose", whatItDoes: "Opens pure black-and-white thermal roll receipt formatted for cheap POS printers.", hindiMeaning: "दुकान जैसी छोटी थर्मल रोल रसीद प्रिंट करता है।", undoOrRule: "Select 58mm once; saved in browser." },
    { buttonName: "POS PDF / A4 PDF", whereIsIt: "Receipt Strip", colorCue: "slate", whatItDoes: "Downloads PDF for Bluetooth pocket printer (POS PDF) or 2-copy office file + parent copy (A4 PDF).", hindiMeaning: "PDF डाउनलोड करता है (A4 में स्कूल और अभिभावक दोनों की कॉपी होती है)।", undoOrRule: "Auto-embeds Accountant digital signature if saved." },
    { buttonName: "Multi-Month Quick Collect", whereIsIt: "Counter / Tab 2", colorCue: "indigo", whatItDoes: "Collects Jan+Feb+Mar or 2–12 months together in ONE single receipt (with Bus Fee included).", hindiMeaning: "कई महीनों की फीस एक साथ एक ही रसीद में जमा करता है।", undoOrRule: "Blocks already-paid months automatically." },
    { buttonName: "Apply Advance Wallet", whereIsIt: "Unpaid Bill", colorCue: "amber", whatItDoes: "Uses saved Advance Wallet credit to pay an unpaid invoice with zero cash.", hindiMeaning: "अभिभावक के जमा एडवांस पैसे से नया बिल काटता है।", undoOrRule: "Only enabled when Advance Wallet > ₹0." },
  ],
};

const WF_INVOICES_DEMAND: RoleWorkflow = {
  id: "fee-invoices-demand",
  badge: "Billing & Reminders",
  title: "Invoices, Diary Demand Slips (6-Up), Cheques, Annual Fees & WhatsApp Reminders",
  shortTitle: "Invoices, Slips & Reminders",
  summary: "Every button inside Fees & Collection tabs: billing whole classes (+Bus), 6-per-page diary fee demand slips, cheque clear/bounce, discounts, fines, and 1-click parent reminders.",
  hindiSummary: "पूरी क्लास का बिल एक साथ बनाएं, डायरी में चिपकाने वाली 6-इन-1 डिमांड स्लिप निकालें, चेक क्लियर/बाउंस करें और 1 क्लिक में WhatsApp रिमाइंडर भेजें।",
  href: "/fees",
  actionLabel: "Open Invoices & Billing",
  icon: Layers,
  importantNote: "Discounts or waivers above ₹500 by Accountant wait in 'Owner Approval Queue' automatically. Void cancelled bills never count toward school revenue.",
  steps: [
    {
      stepTitle: "Use Row Actions on Any Invoice (POS, Receipt, History, Adjust, Remind)",
      instruction: "Scroll to 'Invoices & Receipts'. Filter by Class or Status (OVERDUE / UNPAID / PARTIAL / PAID). Every row has 5 clear buttons: 'POS' (thermal slip), 'Receipt' (A4 PDF), 'History' (part-payments & cheque bounce/clear), 'Adjust' (discount, fine, split instalments, due date, void), and 'Remind' (parent WhatsApp).",
      hindiTip: "'Invoices & Receipts' तालिका में हर बच्चे के सामने 5 बटन हैं: POS रसीद, बड़ी रसीद, History (चेक क्लियर/बाउंस), Adjust (छूट/जुर्माना/किश्त) और Remind (WhatsApp मैसेज)।",
      clickHint: "Tab 'Invoices & Receipts' -> Filter Status/Class -> Click row buttons",
      whatHappens: "Lets you reprint any old receipt, check exact part payments, bounce/clear a cheque, split a big fee into instalments, or message the parent.",
      caution: "Accountants can reverse/void up to ₹5,000 and waive up to ₹500; larger amounts need Owner / Admin.",
      screenshot: "/images/guide-shots/fee-invoices.jpg",
      caption: "Step 1 — Invoice table filters and row action buttons",
    },
    {
      stepTitle: "Print 6-Up Diary Demand Slips & Send 1-Click Reminders",
      instruction: "Click top button 'Demand Slips PDF' to download printable A4 sheets with 6 student fee demand slips per page — cut and staple inside student school diaries! Click 'Fee reminders' to prepare polite English/Hindi due notices for all overdue families at once.",
      hindiTip: "ऊपर 'Demand Slips PDF' दबाने से एक पेज पर 6 बच्चों की फीस पर्ची निकलती है जिसे काटकर डायरी में लगाया जा सकता है। 'Fee reminders' से सभी बकायेदारों को मैसेज तैयार होता है।",
      clickHint: "Top Bar -> 'Demand Slips PDF' or 'Fee reminders'",
      whatHappens: "Generates cut-ready Marathi/Hindi-clear fee slips with due date & pending rupee break-up (never prints QR unless UPI payment is intended).",
      screenshot: "/images/guide-shots/fee-demand-slips.jpg",
      caption: "Step 2 — 6-Up Diary Demand Slips & Bulk Fee Reminder buttons",
    },
    {
      stepTitle: "Generate Class Monthly Bills (+Bus) or Annual Session Fees",
      instruction: "Use top buttons 'Annual Fees' (for Session Admission/Exam/Book/Uniform charges) or 'Bill Class (+Bus)' to create bills for an entire section in 1 click. Students with a bus route automatically get their bus fee line added; RTE 25% students get 100% auto-waiver.",
      hindiTip: "'Bill Class (+Bus)' से एक क्लिक में पूरी क्लास का मासिक बिल बन जाता है। बस वाले बच्चों की बस फीस अपने आप जुड़ जाती है।",
      clickHint: "Top Bar -> Click 'Annual Fees' or 'Bill Class (+Bus)'",
      whatHappens: "Skips anyone already billed for that month/session automatically so double-billing never happens.",
      screenshot: "/images/guide-shots/fee-annual-modal.jpg",
      caption: "Step 3 — Annual & Composite Class Billing dialog",
    },
    {
      stepTitle: "View Full Session Apr–Mar Fee Card Ledger",
      instruction: "Switch to the 'Apr–Mar Fee Card' tab and search any student to see their complete 12-month grid (Apr to Mar) and click 'Statement PDF' to give the parent a full year account statement.",
      hindiTip: "'Apr–Mar Fee Card' टैब में किसी भी छात्र का पूरे साल (अप्रैल से मार्च) का हिसाब देखें और 'Statement PDF' डाउनलोड करें।",
      clickHint: "Tab 'Apr–Mar Fee Card' -> Select student -> 'Statement PDF'",
      whatHappens: "Shows month-wise Paid, Due, Overdue, Waived, and Advance Wallet credit cleanly.",
      screenshot: "/images/guide-shots/fees-aprmar-card.jpg",
      caption: "Step 4 — Apr–Mar 12-Month Visual Fee Card",
    },
  ],
  buttons: [
    { buttonName: "Demand Slips PDF", whereIsIt: "Fees Header", colorCue: "rose", whatItDoes: "Downloads A4 PDF containing 6 cuttable diary demand slips per page for unpaid dues.", hindiMeaning: "डायरी में लगाने के लिए प्रति पेज 6 फीस मांग पर्ची (PDF) निकालता है।", undoOrRule: "Includes live pending totals only (ignores VOID bills)." },
    { buttonName: "Fee reminders (1-Click)", whereIsIt: "Fees Header / Row", colorCue: "amber", whatItDoes: "Prepares English/Hindi WhatsApp reminder links for overdue students.", hindiMeaning: "बकाया फीस की याद दिलाने वाला WhatsApp मैसेज तैयार करता है।", undoOrRule: "Refuses VOID or WAIVED invoices automatically." },
    { buttonName: "History -> Clear / Bounce Cheque", whereIsIt: "Row History Popup", colorCue: "indigo", whatItDoes: "Marks cheque cleared on bank deposit OR bounced (restores unpaid dues on invoice).", hindiMeaning: "चेक पास होने पर 'Clear' और फेल होने पर 'Bounce' करें।", undoOrRule: "Cannot reverse once already bounced or cleared." },
    { buttonName: "Adjust -> Split Instalments", whereIsIt: "Row Adjust Popup", colorCue: "slate", whatItDoes: "Splits one big unpaid fee into 2–12 smaller due dates (original bill is voided safely).", hindiMeaning: "बड़े बिल को 2 से 12 छोटी किश्तों में बाँट देता है।", undoOrRule: "Works only before any part payment is made." },
    { buttonName: "Adjust -> Discount / Fine / Void", whereIsIt: "Row Adjust Popup", colorCue: "amber", whatItDoes: "Applies concession (reason required), adds late fine, or cancels wrong bill as VOID.", hindiMeaning: "फीस में छूट देने, लेट फाइन लगाने या गलत बिल रद्द करने के लिए।", undoOrRule: "Discounts >₹500 wait for Owner / Admin approval." },
    { buttonName: "Annual Fees / Bill Class (+Bus)", whereIsIt: "Fees Header", colorCue: "indigo", whatItDoes: "Generates bulk itemized bills for one class or all classes with tagged bus fee + sibling discount.", hindiMeaning: "पूरी क्लास या पूरे स्कूल का वार्षिक/मासिक बिल एक साथ बनाता है।", undoOrRule: "Duplicate month/session guard prevents billing twice." },
  ],
};

const WF_ACCOUNTS_ANALYTICS: RoleWorkflow = {
  id: "accounts-analytics-daybook",
  badge: "Cash & Analytics",
  title: "Accounts Analytics KPIs, Day Book, Bank Deposits, Dues Ageing & Tally Export",
  shortTitle: "Analytics, Day Book & Tally",
  summary: "Full multi-angle charts (collection % by class, Cash vs UPI donut, 14-day trend, ageing slabs), daily physical cash reconciliation, bank deposit slips & Tally XML.",
  hindiSummary: "आज कुल कितना पैसा आया, किस क्लास की फीस बाकी है, बैंक में कितना जमा हुआ, 90 दिन से ज़्यादा बकाया और Tally XML रिपोर्ट यहाँ देखें।",
  href: "/accounts",
  actionLabel: "Open Accounts & Reports",
  icon: BarChart3,
  importantNote: "Physical cash equation always holds: Opening Cash + Cash Receipts - Cash Expenses - Cash Refunds - Cash Bank Deposits = Closing Cash.",
  steps: [
    {
      stepTitle: "Inspect 'Analytics & KPIs' Dashboard (6 Visual Charts)",
      instruction: "Open 'Accounts & Reports'. The 'Analytics & KPIs' tab shows net collectible vs collected %, Payment Mode donut (Cash/UPI/Bank), Monthly Cashflow bars, 14-Day Counter Velocity, Class-wise Recovery %, Dues Ageing slabs (0–30 / 31–60 / 61–90 / 90+ days), and Top 12 Overdue Accounts with 1-click WhatsApp links.",
      hindiTip: "'Analytics & KPIs' में ग्राफ से समझें कि कितना पैसा नकद आया और कितना UPI से, किस क्लास की वसूली कम है, और सबसे बड़े बकायेदारों को सीधे WhatsApp करें।",
      clickHint: "Left Menu -> 'Accounts & Reports' -> Tab 'Analytics & KPIs'",
      whatHappens: "All KPIs auto-calculate over your selected financial year or custom From–To date filter with Class Recovery CSV download.",
      screenshot: "/images/guide-shots/accounts-analytics.jpg",
      caption: "Step 1 — Accounts Multi-Angle Analytics & KPIs",
    },
    {
      stepTitle: "Close Daily Cash in 'Day Book' & Download Closing PDF",
      instruction: "Click the 'Day Book' tab, verify Opening Cash, Today's Cash/UPI receipts, Cash Expenses, and Closing Cash match physical drawer cash. Click 'Day Book PDF' for daily register filing.",
      hindiTip: "शाम को गल्ला मिलाने के लिए 'Day Book' खोलें — हाथ में नकद पैसा और 'Closing Cash' एक रुपये तक बराबर होना चाहिए। 'Day Book PDF' प्रिंट करके फाइल में रखें।",
      clickHint: "Tab 'Day Book' -> Verify Closing Cash -> Click 'Day Book PDF'",
      whatHappens: "Day Book total always matches 'Today Counter' in Fees & Collection identically.",
      screenshot: "/images/guide-shots/acct-approvals.jpg",
      caption: "Step 2 — Day Book Closing Sheet",
    },
    {
      stepTitle: "Record 'Cash Deposits' to Bank & Reconcile",
      instruction: "Before taking cash to SBI/Bank, open 'Cash Deposits' tab, enter Bank Name & Deposit Slip Reference, and submit. Once bank statement confirms credit, tick 'Reconciled'.",
      hindiTip: "बैंक में पैसा जमा करने के बाद 'Cash Deposits' में रसीद डालें और पासबुक में आने पर 'Reconcile' टिक करें।",
      clickHint: "Tab 'Cash Deposits' -> Enter Bank & Ref -> Create Deposit Slip",
      whatHappens: "Prevents anyone from accidentally reversing or deleting receipts that were already deposited in the bank.",
      caution: "To undo a slip made by mistake, untick Reconcile first and click Cancel Deposit.",
      screenshot: "/images/guide-shots/accounts-deposits.jpg",
      caption: "Step 3 — Bank Cash Deposits & Statement Reconciliation",
    },
    {
      stepTitle: "Download Tally XML Vouchers & Monitor Approval Queue",
      instruction: "Check 'Concession Approvals' (for >₹500 Owner approvals), 'Refunds & Wallets' (refund advance money with ₹500 Accountant limit), and 'Tally Export' to download balanced Double-Entry XML vouchers directly for your CA.",
      hindiTip: "CA को देने के लिए 'Tally Export' से सीधे टैली फाइल डाउनलोड करें। हर रसीद का डेबिट और क्रेडिट अपने आप बराबर रहता है।",
      clickHint: "Tab 'Tally Export' -> Set From/To Dates -> 'Download Tally XML'",
      whatHappens: "Creates genuine `<VOUCHER>` XML with zero-sum debits and credits across all heads.",
      screenshot: "/images/guide-shots/acct-concessions.jpg",
      caption: "Step 4 — Approval Queue, Refunds & Tally XML",
    },
  ],
  buttons: [
    { buttonName: "Analytics & KPIs Tab", whereIsIt: "Accounts Tabs", colorCue: "indigo", whatItDoes: "Shows mode donut, cashflow bars, class recovery %, ageing buckets & top defaulters.", hindiMeaning: "ग्राफ और चार्ट के रूप में पूरी आमदनी, खर्च और बकाया दिखाता है।", undoOrRule: "Filter any From–To date cleanly." },
    { buttonName: "Class Recovery CSV", whereIsIt: "Analytics Card", colorCue: "slate", whatItDoes: "Downloads Excel/CSV table of net billed, collected & pending per class.", hindiMeaning: "किस क्लास से कितनी फीस आई और कितनी बाकी है इसकी Excel शीट निकालता है।", undoOrRule: "Safe CSV export." },
    { buttonName: "Create Deposit Slip", whereIsIt: "Cash Deposits Tab", colorCue: "emerald", whatItDoes: "Bundles undeposited Cash & Cheques into one tracked bank deposit slip.", hindiMeaning: "गल्ले के नकद और चेक को एक बैंक स्लिप में दर्ज करता है।", undoOrRule: "Locks bundled receipts against deletion." },
    { buttonName: "Refund Wallet", whereIsIt: "Refunds & Wallets Tab", colorCue: "rose", whatItDoes: "Returns unused excess Advance Wallet money to parent (Cash/UPI/Bank).", hindiMeaning: "बचे हुए एडवांस पैसे को अभिभावक को वापस करने के लिए।", undoOrRule: "Accountant cumulative daily cap ₹500; Owner Admin unlimited." },
    { buttonName: "Download Tally XML", whereIsIt: "Tally Export Tab", colorCue: "indigo", whatItDoes: "Exports Double-Entry Receipt, Payment & Journal vouchers ready for Tally import.", hindiMeaning: "CA और टैली सॉफ्टवेयर के लिए पक्की वाउचर फाइल निकालता है।", undoOrRule: "Every voucher is verified Dr == Cr." },
  ],
};

const WF_DIGITAL_SIGNATURES: RoleWorkflow = {
  id: "digital-signatures-own",
  badge: "Security & Stamps",
  title: "Add Your Own Digital Signature (Strict No-Impersonation Policy)",
  shortTitle: "Digital Signatures Setup",
  summary: "Principal signs ONLY Principal Signature; Accountant signs ONLY Accountant Signature; Admin can only revoke/clear outdated staff signatures so nobody can forge someone else's sign.",
  hindiSummary: "हर अधिकारी को अपने लॉगिन से ही अपना डिजिटल हस्ताक्षर (हस्तलिखित या फोटो) सेव करना होगा — एडमिन किसी और के बदले साइन नहीं बना सकता।",
  href: "/settings",
  actionLabel: "Open School Settings",
  icon: PenTool,
  importantNote: "Audit Integrity Rule: Admin cannot draw or sign for Principal or Accountant. Principal logs in as Principal to draw Principal Signature; Accountant logs in as Accountant to draw Cashier Signature.",
  steps: [
    {
      stepTitle: "Sign In With Your Own Account & Open 'School Settings'",
      instruction: "Principal or Accountant opens 'School Settings' from the left sidebar and scrolls to 'Authorized Digital Signatures'. You only see YOUR OWN signature pad (you cannot touch anyone else's signature). Admin sees preview status cards with only 'Revoke / Clear' buttons.",
      hindiTip: "अपने खाते से लॉगिन करके 'School Settings' में जाएँ। प्रिंसिपल को केवल प्रिंसिपल का पैड और अकाउंटेंट को केवल कैशियर का पैड दिखेगा।",
      clickHint: "Left Menu -> 'School Settings' -> Scroll to 'Authorized Digital Signatures'",
      whatHappens: "Shows currently saved signature preview (or empty box) + drawing pad + Upload Image button.",
      screenshot: "/images/guide-shots/set-signatures.jpg",
      caption: "Step 1 — Role-scoped Authorized Digital Signatures pad & non-impersonation notice",
    },
    {
      stepTitle: "Draw With Finger/Mouse OR Upload Clean PNG/JPG & Save",
      instruction: "Sign smoothly inside the dashed box using your mouse or touchscreen (click 'Clear Pad' to retry), OR click 'Upload Image' to pick a scanned white-paper signature photo. Click maroon button 'Save Drawn Signature'.",
      hindiTip: "बॉक्स के अंदर माउस या उंगली से साइन करें (गलत होने पर 'Clear Pad' दबाएं), या साफ कागज पर किए गए साइन की फोटो 'Upload Image' से चुनें। फिर 'Save Drawn Signature' दबाएं।",
      clickHint: "Draw inside box (or 'Upload Image') -> Click 'Save Drawn Signature'",
      whatHappens: "Immediately embeds your crisp signature above the signature line on every newly downloaded PDF (Report Cards, Admit Cards, Certificates, ID Cards, Circulars, Fee Receipts, Demand Slips, Payslips).",
      caution: "If a teacher/clerk leaves the school, Owner/Admin clicks 'Revoke / Clear' immediately.",
      screenshot: "/images/guide-shots/set-signatures.jpg",
      caption: "Step 2 — Draw/Upload Signature & Auto-Embedding on Official PDFs",
    },
  ],
  buttons: [
    { buttonName: "Clear Pad", whereIsIt: "Above Drawing Box", colorCue: "slate", whatItDoes: "Erases ink on the drawing canvas so you can sign neatly again.", hindiMeaning: "डिब्बे में किया गया साइन मिटाता है ताकि फिर से साफ लिख सकें।", undoOrRule: "Does not delete your already saved signature until Save/Remove." },
    { buttonName: "Upload Image", whereIsIt: "Bottom-Left of Pad", colorCue: "indigo", whatItDoes: "Lets you pick a PNG/JPG photo of your signature and auto-resizes cleanly.", hindiMeaning: "कागज पर किए गए साइन की फोटो कंप्यूटर/मोबाइल से चुनने के लिए।", undoOrRule: "SVG/unsafe files are blocked for security." },
    { buttonName: "Save Drawn Signature", whereIsIt: "Bottom-Right of Pad", colorCue: "rose", whatItDoes: "Saves canvas signature into school database & updates PDF generator cache.", hindiMeaning: "साइन को पक्का सेव करता है जिससे हर नई PDF पर यह छपकर आए।", undoOrRule: "Principal/Accountant can update anytime." },
    { buttonName: "Revoke / Clear (Admin)", whereIsIt: "Admin Status Card", colorCue: "rose", whatItDoes: "Clears a departed staff member's signature so old signs stop printing.", hindiMeaning: "पुराने कर्मचारी के जाने पर उसका साइन हटाने के लिए (एडमिन किसी का साइन बना नहीं सकता)।", undoOrRule: "Only Owner/Admin can clear someone else's signature." },
  ],
};

const WF_AUDIT_LOGS: RoleWorkflow = {
  id: "audit-security-logs",
  badge: "Audit & Security",
  title: "Search & Export Dedicated Audit & Security Logs (/audit)",
  shortTitle: "Audit & Security Logs",
  summary: "Separated from School Settings into its own full-screen searchable ledger: filter by Module, Role, or search text (invoice, student, receipt, login, backup) and export Audit PDF or CSV.",
  hindiSummary: "अब ऑडिट लॉग Settings से अलग कर दिया गया है। यहाँ देखें कि किस तारीख को किस यूज़र ने कौन-सा बिल बनाया, छूट दी, पासवर्ड बदला या बैकअप लिया।",
  href: "/audit",
  actionLabel: "Open Audit Logs",
  icon: ScrollText,
  importantNote: "Audit entries cannot be edited or deleted by anyone (immutable). Principal automatically sees academic, student, certificate & campus logs ONLY — never money/payroll logs.",
  steps: [
    {
      stepTitle: "Open 'Audit & Security Logs' & Filter by Module / Role / Text",
      instruction: "Click 'Audit & Security Logs' in the left sidebar (above School Settings). Type any student admission no, receipt no, teacher name, or action in the search bar, or filter using the 'All Modules' and 'All Roles' dropdowns.",
      hindiTip: "बायें मेनू में 'Audit & Security Logs' खोलें। सर्च बॉक्स में किसी रसीद नंबर, छात्र या शिक्षक का नाम लिखें या मॉड्यूल/रोल चुनकर रिकॉर्ड छांटें।",
      clickHint: "Left Menu -> 'Audit & Security Logs' -> Type search or pick Module/Role",
      whatHappens: "Shows chronological cards with timestamp (IST), exact Action Badge, Module, User Name & Role, and full change details.",
      screenshot: "/images/guide-shots/audit-logs.jpg",
      caption: "Step 1 — Dedicated Audit & Security Logs Explorer",
    },
    {
      stepTitle: "Download Audit PDF or Safe CSV Export",
      instruction: "Click top buttons 'Audit PDF' (prints official Dilip Central Academy report) or 'CSV Export' (downloads spreadsheet-safe file) for management meetings or inspection.",
      hindiTip: "ऊपर 'Audit PDF' या 'CSV Export' बटन दबाकर निरीक्षण या मीटिंग के लिए पूरी रिपोर्ट डाउनलोड करें।",
      clickHint: "Top Bar -> 'Audit PDF' or 'CSV Export'",
      whatHappens: "Exports all currently filtered entries cleanly without leaking Principal-restricted financial rows.",
      screenshot: "/images/guide-shots/audit-logs.jpg",
      caption: "Step 2 — PDF / CSV Export & Summary Counters",
    },
  ],
  buttons: [
    { buttonName: "School Settings", whereIsIt: "Audit Header", colorCue: "slate", whatItDoes: "Quick shortcut back to School Configuration, Signatures, Users & Backups.", hindiMeaning: "वापस स्कूल सेटिंग्स पेज पर जाने का शॉर्टकट।", undoOrRule: "Admin & Principal access." },
    { buttonName: "CSV Export", whereIsIt: "Audit Header", colorCue: "indigo", whatItDoes: "Downloads filtered logs as Excel CSV with spreadsheet formula protection.", hindiMeaning: "फिल्टर किए गए ऑडिट लॉग की Excel (CSV) फाइल डाउनलोड करता है।", undoOrRule: "Principal CSV excludes money entities automatically." },
    { buttonName: "Audit PDF", whereIsIt: "Audit Header", colorCue: "indigo", whatItDoes: "Creates branded maroon/gold A4 PDF table of visible audit events.", hindiMeaning: "प्रिंट करने के लिए स्कूल लोगो वाली A4 PDF रिपोर्ट बनाता है।", undoOrRule: "Print-ready layout." },
    { buttonName: "Prev / Next", whereIsIt: "Bottom Bar", colorCue: "slate", whatItDoes: "Pages through thousands of historical logs (40 entries per page).", hindiMeaning: "पुराने ऑडिट रिकॉर्ड आगे-पीछे पेज बदलकर देखने के लिए।", undoOrRule: "Newest actions appear on Page 1." },
  ],
};

const WF_STUDENTS_FULL: RoleWorkflow = {
  id: "students-full-registry",
  badge: "Students & ID Cards",
  title: "Enroll/Edit Complete Student Profile, Passport Photo & 8-Up ID Cards",
  shortTitle: "Students, Photo & ID Cards",
  summary: "Capture complete UDISE+ admission details: compressed passport photo, House, Previous School, Father/Mother phone & occupation, Emergency SOS, Medical/Allergy notes, Documents check, BPL/RTE & print 8-per-page Photo ID Cards.",
  hindiSummary: "छात्र की पासपोर्ट फोटो, हाउस, पुराना स्कूल, माता-पिता का मोबाइल, इमरजेंसी नंबर, बीमारी/एलर्जी नोट्स दर्ज करें और 1 पेज पर 8 फोटो आईडी कार्ड प्रिंट करें।",
  href: "/students",
  actionLabel: "Open Students Registry",
  icon: Users,
  importantNote: "Passport photos are automatically compressed in your browser before saving so even 700+ students open super fast.",
  steps: [
    {
      stepTitle: "Search 700+ Students, Filter by Class & Inspect Full Profile ('View')",
      instruction: "Open 'Students'. Search by Name, Admission No, or UDISE PEN, or pick a Class filter (Nursery–Class X). Click 'View' on any student row to see their Photo, House, Father/Mother mobile, Emergency SOS contact, Medical Notes, UDISE PEN, APAAR, e-Kalyan, and Bus Route.",
      hindiTip: "'Students' में क्लास चुनें या नाम लिखकर खोजें। किसी भी बच्चे के सामने 'View' दबाने पर उसकी फोटो, हाउस, माता-पिता का नंबर और मेडिकल जानकारी दिखती है।",
      clickHint: "Search or Class Filter -> Click 'View' button on student row",
      whatHappens: "Opens complete UDISE+ & Safety card with Photo, Emergency SOS & Verified Admission Documents.",
      screenshot: "/images/guide-shots/students-list.jpg",
      caption: "Step 1 — Students Search, Class Filter, ID Cards PDF & Action Buttons",
    },
    {
      stepTitle: "Click 'Edit' or '+ Enroll Student' to Upload Photo & Extended Fields",
      instruction: "Click 'Edit' (or '+ Enroll Student') to upload a Passport Photo ('Upload Photo'), set Roll No, DOB, Blood Group, House (Ashoka/Tagore/Raman/Shivaji), Previous School, Father/Mother mobile & occupation, Emergency SOS, Medical notes (e.g. Asthma/Spectacles), Aadhaar last-4 digits, Documents checked, BPL & RTE 25% waiver.",
      hindiTip: "'Edit' दबाकर बच्चे की पासपोर्ट फोटो ('Upload Photo'), ब्लड ग्रुप, हाउस, पुराना स्कूल, मेडिकल नोट और इमरजेंसी मोबाइल भरें और 'Save Changes' दबाएं।",
      clickHint: "Click 'Edit' -> Upload Photo & Fill Sections -> 'Save Changes'",
      whatHappens: "Saves photo cleanly and automatically embeds it into Student ID Cards and Exam Admit Cards.",
      caution: "Only Owner / Admin sees & changes Sibling Discount %; Principal edits all academic/identity/safety fields.",
      screenshot: "/images/guide-shots/students-photo-edit.jpg",
      caption: "Step 2 — Complete Edit Student Modal with Passport Photo & Safety Fields",
    },
    {
      stepTitle: "Print 8-Up Photo ID Cards PDF or Register CSV / PDF",
      instruction: "Pick one class (recommended) or search, then click top maroon button 'ID Cards PDF' to generate cuttable 8-per-page photo ID cards with student photo, blood group, DOB, bus route & Principal digital signature!",
      hindiTip: "पहले ऊपर से कोई एक क्लास चुनें, फिर 'ID Cards PDF' दबाएं — एक A4 पेज पर 8 बच्चों के फोटो वाले आईडी कार्ड निकल जाएंगे।",
      clickHint: "Filter Classroom -> Click 'ID Cards PDF' (or 'CSV' / 'PDF Report')",
      whatHappens: "Creates multi-page ID card sheets ready for colour print & lamination.",
      screenshot: "/images/guide-shots/students-list.jpg",
      caption: "Step 3 — 8-Up ID Cards PDF, Register CSV & PDF Export",
    },
  ],
  buttons: [
    { buttonName: "+ Enroll Student", whereIsIt: "Students Header", colorCue: "indigo", whatItDoes: "Direct enrollment of a single student with full UDISE+, Photo & Safety details.", hindiMeaning: "नए बच्चे का सीधा दाखिला करने के लिए (पूरी जानकारी और फोटो के साथ)।", undoOrRule: "Generates auto DCA-2026-XXX admission no." },
    { buttonName: "ID Cards PDF", whereIsIt: "Students Header", colorCue: "rose", whatItDoes: "Downloads A4 sheet of 8 Photo ID Cards per page for the filtered list/class.", hindiMeaning: "फोटो, ब्लड ग्रुप, बस रूट और प्रिंसिपल साइन वाला 8-अप आईडी कार्ड निकालता है।", undoOrRule: "Select a class first so PDF builds quickly." },
    { buttonName: "View / Edit", whereIsIt: "Every Table Row", colorCue: "indigo", whatItDoes: "View shows complete read-only profile; Edit lets you update Photo, House, SOS, Status & Bus.", hindiMeaning: "'View' से पूरी कुंडली देखें और 'Edit' से फोटो/रोल नं/हाउस/फ़ोन बदलें।", undoOrRule: "Validates 10-digit Indian mobiles & realistic DOB." },
    { buttonName: "Bulk CSV Import", whereIsIt: "Students Header", colorCue: "slate", whatItDoes: "Paste CSV rows to enroll up to a full classroom at once cleanly.", hindiMeaning: "एक साथ कई छात्रों की सूची कॉपी-पेस्ट करके दाखिल करने के लिए।", undoOrRule: "Stops automatically if classroom seats are full." },
  ],
};

const WF_EXAMS_BATCH: RoleWorkflow = {
  id: "exams-marks-batch",
  badge: "Exams & Results",
  title: "Schedule Exams, Enter Marks, Print Admit Cards, Report Cards & TR Register",
  shortTitle: "Exams, Admit Cards & Results",
  summary: "Create JAC/CBSE exams, enter marks + grace marks (or Absent), print single or whole-class Batch Report Cards PDF, Batch Photo Admit Cards PDF & Tabulation Register (TR).",
  hindiSummary: "परीक्षा शेड्यूल करें, नंबर व ग्रेस मार्क्स भरें, और एक क्लिक में पूरी क्लास के फोटो एडमिट कार्ड, मार्कशीट (रिपोर्ट कार्ड) और TR रजिस्टर निकालें।",
  href: "/exams",
  actionLabel: "Open Exams & Report Cards",
  icon: Award,
  importantNote: "Students marked 'Absent' get AB on marksheets with 0 marks automatically. Teachers can only enter marks for classes/subjects they teach.",
  steps: [
    {
      stepTitle: "Pick Classroom & Exam, Enter Marks & Grace (Max 10) or Tick Absent",
      instruction: "Open 'Exams & Report Cards'. In 'Marks Entry Desk', pick Exam (or click '+ Schedule Exam' first), enter Marks Obtained (validated against Max Marks) and Grace Marks (0–10) or tick 'Absent', then click 'Save All Grades' (optionally tick 'Publish Marks Immediately').",
      hindiTip: "'Marks Entry Desk' में परीक्षा चुनें, सभी बच्चों के नंबर (या Absent टिक) भरें और 'Save All Grades' दबाएं।",
      clickHint: "Pick Exam -> Enter Marks/Grace -> 'Save All Grades'",
      whatHappens: "Auto-calculates percentage, CBSE Grade (A1–E) AND JAC Division (1st/2nd/3rd/Fail) immediately.",
      screenshot: "/images/guide-shots/exam-marks.jpg",
      caption: "Step 1 — Marks Entry Desk with auto JAC Division & CBSE Grade calculation",
    },
    {
      stepTitle: "Use Student Desk & Whole-Class Batch Print (Admit Cards / Marksheets / TR)",
      instruction: "Scroll to 'Batch Print for Class': choose Classroom and click 'Batch Admit Cards PDF' (includes student Passport Photos & Principal signature!), 'Batch Report Cards PDF' (all active students' full marksheets in 1 PDF), or 'Tabulation Register (TR) PDF' (class rank #1, #2, #3 summary register).",
      hindiTip: "'Batch Print for Class' में क्लास चुनकर 1 क्लिक में पूरी क्लास के फोटो एडमिट कार्ड PDF, मार्कशीट PDF या रैंक वाला TR रजिस्टर डाउनलोड करें।",
      clickHint: "Batch Print -> Pick Classroom -> Click 'Batch Admit Cards' / 'Report Cards' / 'TR PDF'",
      whatHappens: "Builds official Royal Maroon & Gold Dilip Central Academy PDFs with auto-embedded Principal signature & student photos.",
      screenshot: "/images/guide-shots/exams-batch-tr.jpg",
      caption: "Step 2 — Single Result Desk & Full-Class Batch PDF Downloads",
    },
  ],
  buttons: [
    { buttonName: "+ Schedule Exam", whereIsIt: "Exams Header", colorCue: "indigo", whatItDoes: "Creates a subject exam (Half-Yearly, Annual, Unit Test) with JAC/CBSE pattern & Max Marks.", hindiMeaning: "नई परीक्षा की तारीख, विषय और अधिकतम नंबर सेट करता है।", undoOrRule: "Validates Passing Marks <= Max Marks." },
    { buttonName: "Save & Publish Grades", whereIsIt: "Marks Entry Grid", colorCue: "emerald", whatItDoes: "Saves marks for the class roster and marks exam PUBLISHED.", hindiMeaning: "पूरे क्लास के नंबर सेव करके रिजल्ट घोषित करता है।", undoOrRule: "Rejects marks > Max Marks or negative numbers." },
    { buttonName: "Batch Admit Cards PDF", whereIsIt: "Batch Panel", colorCue: "rose", whatItDoes: "Generates hall-ticket PDF for every active student in that class with Photo & Timetable.", hindiMeaning: "पूरी क्लास के फोटो वाले एडमिट कार्ड एक PDF में बनाता है।", undoOrRule: "Auto-includes uploaded student photo & Principal sign." },
    { buttonName: "Batch Report Cards PDF", whereIsIt: "Batch Panel", colorCue: "indigo", whatItDoes: "Generates printable individual marksheet pages for all students in one class.", hindiMeaning: "पूरी क्लास की अलग-अलग मार्कशीट एक ही PDF में डाउनलोड करता है।", undoOrRule: "Shows CBSE Grades & JAC Division." },
    { buttonName: "Tabulation Register (TR) PDF", whereIsIt: "Batch Panel", colorCue: "amber", whatItDoes: "Downloads office register showing Subject-wise marks, Total, %, Class Rank (#1, #2...) & Division.", hindiMeaning: "ऑफिस रिकॉर्ड के लिए रैंक और डिवीज़न वाला मास्टर रिजल्ट रजिस्टर (TR)।", undoOrRule: "Absent shown clearly as AB." },
  ],
};

const WF_ATTENDANCE_ABSENTEE: RoleWorkflow = {
  id: "attendance-whatsapp",
  badge: "Daily Roll Call",
  title: "Mark Daily Attendance & Send 1-Click Absentee WhatsApp Alerts",
  shortTitle: "Attendance & Absentee Alerts",
  summary: "Select classroom & date, toggle Present/Absent/Late/Half-Day, save register & instantly open pre-filled WhatsApp alerts for every absent child's parent.",
  hindiSummary: "रोज सुबह क्लास की हाजिरी लगाएं और अनुपस्थित (Absent) बच्चों के माता-पिता को तुरंत WhatsApp पर सूचना भेजें।",
  href: "/attendance",
  actionLabel: "Open Attendance",
  icon: CalendarCheck,
  importantNote: "System blocks future dates and Gazetted School Holidays automatically so fake/accidental registers cannot be marked.",
  steps: [
    {
      stepTitle: "Pick Classroom & Date, Mark Status & Save Register",
      instruction: "Open 'Attendance', pick Classroom and today's Date. All students default to PRESENT — click 'Absent', 'Late', or 'Half Day' for anyone missing (or 'Mark All Present'). Tick 'Prepare Absentee Alerts' and click 'Save Attendance'.",
      hindiTip: "क्लास और आज की तारीख चुनें। जो बच्चा आज नहीं आया है उसके आगे 'Absent' दबाएं, फिर 'Save Attendance' दबाएं।",
      clickHint: "Pick Class -> Click Absent/Late on missing kids -> 'Save Attendance'",
      whatHappens: "Saves attendance % history for every student and generates direct 1-click WhatsApp Alert buttons right below for every absent student.",
      screenshot: "/images/guide-shots/att-mark.jpg",
      caption: "Step 1 — Daily Roll Call & 1-Click Absentee WhatsApp Alert list",
    },
  ],
  buttons: [
    { buttonName: "Present / Absent / Late", whereIsIt: "Student Row", colorCue: "emerald", whatItDoes: "Sets today's attendance state (only Absent triggers absentee alert).", hindiMeaning: "बच्चे की उपस्थिति/अनुपस्थिति चिह्नित करने के बटन।", undoOrRule: "Can be edited anytime on same date." },
    { buttonName: "Save Attendance", whereIsIt: "Register Footer", colorCue: "indigo", whatItDoes: "Commits all students in class atomically and updates % attendance.", hindiMeaning: "पूरी क्लास की हाजिरी सेव करता है।", undoOrRule: "Blocked on future dates & official holidays." },
    { buttonName: "Send WhatsApp Alert", whereIsIt: "Absentee Summary Card", colorCue: "emerald", whatItDoes: "Opens father/guardian's WhatsApp with pre-written absence notice.", hindiMeaning: "अनुपस्थित छात्र के घर पर तुरंत WhatsApp सूचना भेजता है।", undoOrRule: "Uses student's verified Guardian/Emergency phone." },
    { buttonName: "Register PDF", whereIsIt: "Top Header", colorCue: "slate", whatItDoes: "Prints today's signed register sheet with attendance percentages.", hindiMeaning: "आज की हाजिरी का रजिस्टर PDF में डाउनलोड करता है।", undoOrRule: "Safe report." },
  ],
};

const WF_PRINCIPAL_DASH_ADMISSIONS_CERTS: RoleWorkflow = {
  id: "pri-adm-certs",
  badge: "Admissions & TC",
  title: "Principal Dashboard, Online Admissions Pipeline & Certificates / TC",
  shortTitle: "Admissions & Certificates",
  summary: "Manage student inquiries from /apply, schedule entrance tests & enroll approved applicants into classrooms, plus issue/revoke TC, Bonafide, and Character certificates.",
  hindiSummary: "ऑनलाइन एडमिशन फॉर्म जांचें, टेस्ट नंबर भरकर बच्चे को क्लास में दाखिल करें और बोनाफाइड, चरित्र प्रमाण पत्र या टीसी (TC) जारी करें।",
  href: "/certificates",
  actionLabel: "Open Certificates & TC",
  icon: FileBadge2,
  importantNote: "Principal sees zero money/salary data anywhere. If a student still has unpaid fee dues, TC issue is blocked cleanly until Owner/Admin clears or overrides dues.",
  steps: [
    {
      stepTitle: "Academic Dashboard (Zero Money Exposure)",
      instruction: "Principal Dashboard shows active strength, classroom capacity bars, attendance status, open admission forms, staff leave requests, and campus circulars — with clickable shortcut cards straight to each task.",
      hindiTip: "प्रिंसिपल डैशबोर्ड पर छात्रों की संख्या, हाजिरी, एडमिशन और छुट्टी के आवेदन दिखते हैं (यहाँ पैसे/वेतन का कोई हिसाब नहीं दिखता)।",
      clickHint: "Click any KPI card to jump straight to that screen",
      whatHappens: "Keeps Academic Head focused purely on academics, discipline, admissions & staff leaves.",
      screenshot: "/images/guide-shots/dash-principal.jpg",
      caption: "Step 1 — Principal Academic Dashboard",
    },
    {
      stepTitle: "Review Admissions & Enroll Approved Students",
      instruction: "Open 'Admissions'. Check applicants from public '/apply' form, move status from PENDING -> TEST_SCHEDULED (enter score 0–100) -> APPROVED -> select Classroom & click 'Enroll', copying previous school & guardian details into Students automatically.",
      hindiTip: "'Admissions' में नए आवेदन देखें। प्रवेश परीक्षा का नंबर भरकर Approved करें और फिर क्लास चुनकर दाखिल (Enroll) करें।",
      clickHint: "Admissions -> Update Status -> Enroll into Classroom",
      whatHappens: "Creates student login & unique DCA-2026-XXX admission no while checking classroom seat capacity.",
      screenshot: "/images/guide-shots/adm-pipeline.jpg",
      caption: "Step 2 — Admissions Pipeline & Classroom Capacity Guard",
    },
    {
      stepTitle: "Issue or Revoke TC, Bonafide & Character Certificates",
      instruction: "Open 'Certificates & TC', search student by name/adm no, select Certificate Type (BONAFIDE, CHARACTER, TRANSFER [TC]), write purpose & conduct, and click 'Issue & Generate Certificate'. Click 'Print PDF' for maroon/gold Dilip Central Academy certificate with Principal digital signature!",
      hindiTip: "'Certificates & TC' में बच्चे को खोजकर Bonafide, Character या Transfer (TC) चुनें और जारी करें — प्रिंसिपल के डिजिटल साइन के साथ पक्का सर्टिफिकेट PDF मिलेगा।",
      clickHint: "Search Student -> Pick Type -> 'Issue Certificate' -> 'Print PDF'",
      whatHappens: "Issuing TC automatically marks student status TC_ISSUED so future fee bills stop. Revoking TC restores student to ACTIVE cleanly.",
      caution: "Duplicate active certificates of the same type/purpose are blocked automatically; TC with pending dues needs Owner/Admin.",
      screenshot: "/images/guide-shots/cert-tc.jpg",
      caption: "Step 3 — Certificate & TC Desk with Dues Protection",
    },
  ],
  buttons: [
    { buttonName: "Enroll (Admissions)", whereIsIt: "Admissions Row", colorCue: "emerald", whatItDoes: "Converts an APPROVED applicant into an active student in chosen classroom.", hindiMeaning: "चयनित आवेदक का पक्का एडमिशन करके रोल नंबर/खाता बनाता है।", undoOrRule: "Stops if classroom capacity is full." },
    { buttonName: "Issue Certificate", whereIsIt: "Certificates Form", colorCue: "indigo", whatItDoes: "Assigns series no (TC/2026-27/001) and marks TC_ISSUED if Transfer Certificate.", hindiMeaning: "सीरियल नंबर के साथ नया प्रमाण-पत्र जारी करता है।", undoOrRule: "Principal blocked on TC if fee dues remain." },
    { buttonName: "Print Certificate PDF", whereIsIt: "Certificates Table", colorCue: "rose", whatItDoes: "Downloads Dilip Central Academy certificate with School Crest & Principal digital sign.", hindiMeaning: "हस्ताक्षर और स्कूल लोगो के साथ रंगीन प्रमाण-पत्र PDF निकालता है।", undoOrRule: "Hides Affiliation No automatically if blank." },
    { buttonName: "Revoke Certificate", whereIsIt: "Certificates Row", colorCue: "amber", whatItDoes: "Cancels a mistaken certificate with audit reason (restores TC student back to ACTIVE).", hindiMeaning: "गलती से बने सर्टिफिकेट को रद्द करने के लिए (TC रद्द करने पर छात्र फिर Active हो जाता है)।", undoOrRule: "Requires minimum 5-char reason." },
  ],
};

const WF_ADMIN_OWNER_CONTROLS: RoleWorkflow = {
  id: "admin-owner-backups",
  badge: "Owner / System Admin",
  title: "Owner Dashboard, School Info, Staff Accounts, Rules, Class Promotion & Verified Backups",
  shortTitle: "Owner Controls & Backups",
  summary: "Everything exclusive to Owner/Admin: live P&L & surplus dashboard, affiliation toggle, Accountant expense/concession limits, staff account enable/disable & reset links, year-end bulk class promotion, and Disaster Recovery ZIP/SQLite Backups & Restore.",
  hindiSummary: "स्कूल की पूरी कमाई व खर्च डैशबोर्ड, स्कूल का नाम/एफिलिएशन सेटिंग, स्टाफ लॉगिन चालू/बंद करना, साल के अंत में पूरी क्लास को अगली कक्षा में भेजना और सुरक्षित डेटा बैकअप/रीस्टोर।",
  href: "/settings",
  actionLabel: "Open School Settings",
  icon: Database,
  importantNote: "Owner/Admin sees full P&L, Payroll & Fee Analytics, approves >₹500 concessions, and controls backups. Restore automatically creates a safety backup first.",
  steps: [
    {
      stepTitle: "Owner Financial Dashboard & Concession Approvals",
      instruction: "Admin home page displays Active Students, Fees Collected vs Billed %, Today Fee Counter, Overdue Dues, Expenses & Net Surplus, and clickable shortcuts to Fees, Accounts Analytics, and Calculators.",
      hindiTip: "एडमिन डैशबोर्ड पर आज व पूरे सत्र में कुल जमा फीस, बकाया, कुल खर्च और शुद्ध मुनाफा एक साथ दिखता है।",
      clickHint: "Home Dashboard -> Click any Card or Quick Button",
      whatHappens: "Shows real-time financial pulse of Dilip Central Academy; Principal and Teachers never see these figures.",
      screenshot: "/images/guide-shots/dash-admin.jpg",
      caption: "Step 1 — Owner Financial & Academic Command Dashboard",
    },
    {
      stepTitle: "Configure School Details, Optional Affiliation & Fee Rules",
      instruction: "Open 'School Settings'. Set School Name, UDISE code, UPI ID, Late Fine/day, and Affiliation Number (leave blank to hide affiliation across all UI & PDFs automatically!). In 'Fee Rules & Approval Limits', configure Accountant max waiver (₹500) and expense/reversal cap (₹5,000).",
      hindiTip: "'School Settings' में स्कूल का नाम, UPI ID और Affiliation नंबर सेट करें (खाली छोड़ने पर कहीं भी Affiliation नहीं दिखेगा)। अकाउंटेंट की छूट सीमा (₹500) व खर्च सीमा (₹5,000) यहाँ से बदलें।",
      clickHint: "School Settings -> Edit Identity or Fee Rules -> 'Save'",
      whatHappens: "Updates all generated PDFs, headers, UPI QR codes, and approval checks system-wide instantaneously.",
      screenshot: "/images/guide-shots/set-limits.jpg",
      caption: "Step 2 — School Identity, Optional Affiliation & Accountant Rules",
    },
    {
      stepTitle: "Download ZIP / SQLite Snapshots & Restore Safely",
      instruction: "Scroll to 'Daily Data Export & Disaster Recovery Backups'. Click 'Export All Data (.zip)' for 15 Excel CSVs, 'Download DB Snapshot (.sqlite.gz)' for full database, 'Run Server Backup Now' for SHA-256 verified server archive, or 'Email Off-Server Copy'. Click 'Restore' on any snapshot to roll back safely.",
      hindiTip: "हर रोज़ डेटा सुरक्षित रखने के लिए 'Export All Data (.zip)' या 'Run Server Backup Now' दबाएं। किसी खराबी पर पुराने बैकअप के सामने 'Restore' दबाकर डेटा वापस लाएं।",
      clickHint: "Backups Card -> 'Run Server Backup Now' / 'Export All Data (.zip)'",
      whatHappens: "Nightly cron already backs up daily/weekly/monthly automatically with SHA-256 checksums & SQLite integrity_check.",
      screenshot: "/images/guide-shots/set-backup-vault.jpg",
      caption: "Step 3 — Verified Backups, SHA-256 Vault & Safe Restore",
    },
  ],
  buttons: [
    { buttonName: "Save School Config", whereIsIt: "Settings Top-Right", colorCue: "indigo", whatItDoes: "Updates School Name, UDISE, Affiliation (optional), Address, Phone, Principal & UPI ID.", hindiMeaning: "स्कूल का नाम, पता, फ़ोन, UPI ID और Affiliation नंबर सेव करता है।", undoOrRule: "Affiliation blanks cleanly across every PDF." },
    { buttonName: "Promote Class / Graduate", whereIsIt: "Settings Promotion", colorCue: "indigo", whatItDoes: "Class teachers may move their own pupils one grade up in the same section when charges match. The owner or principal handles exceptions. Review the selected names before confirming.", hindiMeaning: "कक्षा शिक्षक समान शुल्क और उसी सेक्शन में अपनी कक्षा के चुने हुए विद्यार्थियों को अगली कक्षा में भेज सकते हैं। अन्य मामलों में प्रधानाचार्य या प्रशासक से संपर्क करें।", undoOrRule: "Promote highest classes first so sections don't mix." },
    { buttonName: "Reset Link / Disable Staff", whereIsIt: "Staff Access Card", colorCue: "rose", whatItDoes: "Generates one-time password reset link or immediately blocks a staff login.", hindiMeaning: "स्टाफ का पासवर्ड रीसेट लिंक बनाने या नौकरी छोड़ने पर लॉगिन बंद करने के लिए।", undoOrRule: "Disabling immediately logs the user out." },
    { buttonName: "Export All Data (.zip)", whereIsIt: "Backups Vault", colorCue: "indigo", whatItDoes: "Downloads complete 15-file CSV + JSON archive of all school modules.", hindiMeaning: "पूरे स्कूल का सारा डेटा Excel CSV + JSON ज़िप में डाउनलोड करता है।", undoOrRule: "All CSV cells neutralize Excel formula attacks." },
    { buttonName: "Restore (Server Backup)", whereIsIt: "Backup Snapshot Row", colorCue: "amber", whatItDoes: "Verifies SHA-256 & PRAGMA integrity_check, saves safety snapshot, and restores selected DB.", hindiMeaning: "पुराना बैकअप वापस सेट करने के लिए (पहले वर्तमान डेटा की सुरक्षा कॉपी अपने आप बनती है)।", undoOrRule: "Corrupted files are rejected automatically." },
  ],
};

const WF_CAMPUS_OPS: RoleWorkflow = {
  id: "campus-hr-transport-lib",
  badge: "HR, Bus & Campus",
  title: "Transport Bus Routes, Staff HR & Payroll, Library Books, Front Office & Calculators",
  shortTitle: "Transport, HR, Library & Ops",
  summary: "Manage Mandu/Ramgarh school buses with seat caps, staff CL/SL/EL/LOP leaves, Jharkhand PT/EPF/TDS payroll & NEFT CSV, library books with ₹10/day fines, visitor gate passes, homework, notices & calculators.",
  hindiSummary: "स्कूल बस रूट व सीट प्रबंधन, टीचर छुट्टी व वेतन (EPF/PT/TDS + बैंक NEFT शीट), लाइब्रेरी किताबें व ₹10/दिन जुर्माना, विज़िटर गेट पास और कैलकुलेटर।",
  href: "/hr",
  actionLabel: "Open Staff HR & Campus",
  icon: Briefcase,
  importantNote: "Principal sees Teacher rosters and approves Leaves & Substitutes cleanly — without seeing any Teacher salaries or Payroll figures.",
  steps: [
    {
      stepTitle: "Transport Bus Routes & Auto Bus Billing",
      instruction: "Open 'Transport & Bus'. Add routes with Driver phone, Vehicle no, Seat Capacity, and Monthly Fee. Assign students via searchable dropdown (blocked automatically if bus seats are full) and click 'Bill Bus Fee' to invoice riders.",
      hindiTip: "'Transport & Bus' में बस रूट बनाएं और बच्चों को जोड़ें। बस की सीट भरने पर सिस्टम खुद रोकता है।",
      clickHint: "Transport -> Pick Route -> Search & Assign Student -> 'Bill Bus Fee'",
      whatHappens: "Tagged bus fees also automatically appear on monthly class bills & Multi-Month Fee Counter receipts.",
      screenshot: "/images/guide-shots/transport-bus.jpg",
      caption: "Step 1 — Transport Bus Routes & Seat Capacity",
    },
    {
      stepTitle: "HR Staff Onboarding, Leave + Substitute & Jharkhand Payroll",
      instruction: "Open 'Staff HR & Payroll'. Teachers apply for CL/SL/EL/LOP leave; Principal/Admin approves leave (auto-deducting CL/SL/EL balance) and picks a substitute teacher. Accountant/Admin clicks 'Run Payroll' (computes 12% EPF, Jharkhand PT slab, TDS & LOP days), downloads 'Payslip PDF', or exports 'NEFT Bank CSV'.",
      hindiTip: "'Staff HR' में छुट्टी मंजूर करें (बैलेंस खुद घटेगा)। महीने के अंत में 'Run Payroll' दबाकर EPF/PT/TDS व LOP काटकर सभी की सैलरी स्लिप PDF और NEFT बैंक शीट निकालें।",
      clickHint: "HR -> Approve Leave / 'Run Payroll' -> 'Payslip' or 'NEFT CSV'",
      whatHappens: "Already-paid payslips lock permanently against double payment or overwrite.",
      screenshot: "/images/guide-shots/hr-admin-payroll.jpg",
      caption: "Step 2 — Jharkhand Payroll Ledger, Payslips & Leave Arrangement",
    },
    {
      stepTitle: "Library Issue/Return (₹10/Day Fine), Front Office Gate Passes & Tools",
      instruction: "Open 'Library' to issue/return books (late return automatically bills ₹10/day Library Fine invoice!). Use 'Front Office & Holidays' for early-leave student gate passes & gazetted holidays. Use 'JAC & Fee Calculators' for marks division & fee math.",
      hindiTip: "'Library' में किताब देर से लौटने पर ₹10 प्रतिदिन का फाइन खुद बन जाता है। 'Front Office' से विज़िटर व हाफ-टाइम गेट पास निकालें।",
      clickHint: "Library -> 'Issue Book' / 'Return' | Front Office -> 'Create Gate Pass'",
      whatHappens: "Tracks every returned book, library fine invoice, visitor check-out time, and gazetted holiday.",
      screenshot: "/images/guide-shots/lib-circulation.jpg",
      caption: "Step 3 — Library Desk, Issue/Return & Auto Late Fine Billing",
    },
  ],
  buttons: [
    { buttonName: "Assign Student to Bus", whereIsIt: "Transport Tab", colorCue: "indigo", whatItDoes: "Tags bus route to student profile & checks capacity.", hindiMeaning: "छात्र के नाम के साथ बस रूट जोड़ता है ताकि मासिक फीस में बस किराया जुड़ सके।", undoOrRule: "Set 'No Bus' anytime to remove." },
    { buttonName: "Run Payroll / Disburse", whereIsIt: "HR Payroll Section", colorCue: "indigo", whatItDoes: "Calculates monthly EPF/PT/TDS/LOP net salary and marks payslip PAID.", hindiMeaning: "महीने का वेतन तैयार करता है और बैंक से भुगतान होने पर PAID चिह्नित करता है।", undoOrRule: "Double-disbursement blocked (409)." },
    { buttonName: "Issue Book / Return", whereIsIt: "Library Rows", colorCue: "emerald", whatItDoes: "Reduces/restores copy stock; overdue return auto-creates ₹10/day fine invoice.", hindiMeaning: "किताब देने व वापस लेने के लिए (देरी पर ऑटो जुर्माना बनता है)।", undoOrRule: "Blocks issuing two copies of same book to one child." },
    { buttonName: "Gate Pass Check-Out", whereIsIt: "Front Office", colorCue: "amber", whatItDoes: "Stamps exact IST exit time when visitor or early-leave child leaves campus.", hindiMeaning: "स्कूल से बाहर जाने का सही समय दर्ज करता है।", undoOrRule: "Requires valid 10-digit parent/visitor mobile." },
    { buttonName: "JAC & Fee Calculators", whereIsIt: "Left Menu Tools", colorCue: "indigo", whatItDoes: "Predicts JAC 1st/2nd/3rd Division, CBSE Grades, Annual Budget & RTE/Sibling concessions.", hindiMeaning: "JAC डिवीजन, CBSE ग्रेड और सालाना फीस अनुमान निकालने का कैलकुलेटर।", undoOrRule: "Read-only helper tool — changes nothing in database." },
  ],
};

const WF_TEACHER_DAILY: RoleWorkflow = {
  id: "teacher-daily-class",
  badge: "Classroom & Faculty",
  title: "Teacher Guide: Student Roster, Timetable, Attendance, Homework, Marks & Personal HR",
  shortTitle: "Classroom, Homework & Leave",
  summary: "Everything a Faculty Teacher uses daily: see only classes you teach, mark daily attendance + absent alerts, post daily homework diary, enter JAC/CBSE marks, view your payslips & apply for leave.",
  hindiSummary: "शिक्षकों के लिए रोज़ाना गाइड: अपनी क्लास का टाइमटेबल देखें, हाजिरी लगाएं, होमवर्क लिखें, परीक्षा के नंबर भरें और अपनी छुट्टी व सैलरी स्लिप देखें।",
  href: "/homework",
  actionLabel: "Open Homework & Diary",
  icon: BookOpen,
  importantNote: "Teachers automatically see ONLY the classes & subjects assigned to them and their own leave/payslip records.",
  steps: [
    {
      stepTitle: "View Assigned Classes & Timetable + Post Daily Homework",
      instruction: "Check 'Academics & Timetable' for your periods (Monday–Saturday). Open 'Homework & Diary', pick your Classroom & Subject, write today's task & future Due Date, and click 'Post Homework' (only you or Principal/Admin can delete your homework).",
      hindiTip: "'Academics & Timetable' में अपनी क्लास और समय देखें। 'Homework & Diary' में आज का होमवर्क लिखकर 'Post Homework' दबाएं।",
      clickHint: "Homework & Diary -> Pick Class & Subject -> Fill Task -> 'Post Homework'",
      whatHappens: "Publishes assignment cleanly for that class and allows printable PDF summary.",
      screenshot: "/images/guide-shots/homework-list.jpg",
      caption: "Step 1 — Daily Homework & Assignment Diary",
    },
    {
      stepTitle: "Apply for Leave, View Leave Balances & Download Personal Payslip",
      instruction: "Open 'Staff HR & Payroll' to check remaining CL/SL/EL balance, pick a substitute teacher, and submit a leave request. Click 'Payslip PDF' beside any paid month to download your signed salary slip.",
      hindiTip: "'Staff HR' में अपनी बची हुई छुट्टी (CL/SL/EL) देखें, दूसरे शिक्षक का नाम चुनकर छुट्टी मांगें और अपनी सैलरी स्लिप PDF डाउनलोड करें।",
      clickHint: "Staff HR -> Pick Leave Type & Dates -> Submit Leave | Click 'Payslip'",
      whatHappens: "Routes leave approval straight to Principal/Admin without overlapping earlier dates.",
      screenshot: "/images/guide-shots/hr-teacher.jpg",
      caption: "Step 2 — Teacher Self-Service Leaves & Personal Payslips",
    },
  ],
  buttons: [
    { buttonName: "Post Homework", whereIsIt: "Homework Form", colorCue: "indigo", whatItDoes: "Posts classwork/homework to your subject roster.", hindiMeaning: "छात्रों के लिए आज का होमवर्क सेव करता है।", undoOrRule: "Due date cannot be in the past; only owner teacher can delete." },
    { buttonName: "Submit Leave Request", whereIsIt: "HR Teacher Desk", colorCue: "emerald", whatItDoes: "Submits CL/SL/EL/LOP request with optional substitute arrangement.", hindiMeaning: "प्रिंसिपल के पास छुट्टी का आवेदन भेजता है।", undoOrRule: "Blocks overlapping dates & self-substitution." },
    { buttonName: "Payslip PDF", whereIsIt: "Teacher Payroll List", colorCue: "slate", whatItDoes: "Downloads your personal monthly salary break-up PDF.", hindiMeaning: "आपकी अपनी महीने की सैलरी स्लिप PDF डाउनलोड करता है।", undoOrRule: "Shows only your own salary." },
    { buttonName: "Update Password", whereIsIt: "School Settings", colorCue: "rose", whatItDoes: "Lets any staff user safely update their own login password.", hindiMeaning: "अपना लॉगिन पासवर्ड बदलने के लिए (कम से कम 8 अक्षर + संख्या)।", undoOrRule: "Old cookies immediately sign out on change." },
  ],
};

const WF_LIBRARIAN_DESK: RoleWorkflow = {
  id: "librarian-full-desk",
  badge: "Library Desk",
  title: "Librarian Guide: Add Books, Issue Copies, Return Books & ₹10/Day Late Fines",
  shortTitle: "Library Issue, Return & Fines",
  summary: "Catalog library books with automatic LIB-JH accession numbers, search students by typing 2 letters to issue copies, block duplicate active loans, and collect returns with automatic ₹10/day late fine billing.",
  hindiSummary: "नई किताबें जोड़ें, बच्चे का नाम खोजकर किताब इश्यू करें और वापस लेते समय देर होने पर सिस्टम द्वारा ₹10/दिन फाइन बिल स्वतः बनते देखें।",
  href: "/library",
  actionLabel: "Open Library Catalog",
  icon: Library,
  importantNote: "Librarian sees ONLY Library, Notices, Holidays (no gate passes), Tools, User Guide, and personal Password Settings.",
  steps: [
    {
      stepTitle: "Add Catalog Books, Issue to Student & Return With Auto ₹10/Day Fine",
      instruction: "Open 'Library'. Click '+ Add Book' (copies 1–5000) to add titles with shelf no & ISBN. To lend a book, pick the Book, type 2+ letters of Student Name/Adm No, pick Return Due Date (today or future), and click 'Issue Book'. When returned late, clicking 'Return' updates stock and automatically generates a ₹10/day invoice in Accounts.",
      hindiTip: "'+ Add Book' से नई किताब जोड़ें। किताब देने के लिए बच्चा खोजें और वापसी की तारीख चुनकर 'Issue Book' दबाएं। वापस करते समय 'Return' दबाएं — देर होने पर ₹10/दिन जुर्माना अपने आप बन जाएगा।",
      clickHint: "'+ Add Book' | 'Issue Book' -> Search Student -> Return button",
      whatHappens: "Prevents lending when 0 copies remain or if the same student already holds an unreturned copy of that book.",
      screenshot: "/images/guide-shots/lib-circulation.jpg",
      caption: "Step 1 — Library Book Catalog, Live Student Search & Return Desk",
    },
    {
      stepTitle: "Read Announcements, Check School Holidays & Change Password",
      instruction: "Check 'Announcements' for school circulars, view upcoming holidays on 'Front Office & Holidays', use 'JAC & Fee Calculators', or update your login password under 'School Settings'.",
      hindiTip: "'Announcements' में स्कूल की सूचनाएं पढ़ें, छुट्टियों का कैलेंडर देखें और 'School Settings' में जाकर कभी भी अपना पासवर्ड बदलें।",
      clickHint: "Sidebar -> Announcements / Front Office / School Settings",
      whatHappens: "Clean, focused workspace with zero access to sensitive student profiles, gate passes, or finances.",
      screenshot: "/images/guide-shots/announcements.jpg",
      caption: "Step 2 — School Circulars & Staff Utilities",
    },
  ],
  buttons: [
    { buttonName: "+ Add Book", whereIsIt: "Library Header", colorCue: "indigo", whatItDoes: "Registers book with auto LIB-JH-XXXX number, author, shelf & copy count.", hindiMeaning: "पुस्तकालय में नई किताब की एंट्री जोड़ता है।", undoOrRule: "Validates 1 to 5000 copies." },
    { buttonName: "Issue Book", whereIsIt: "Issue Panel", colorCue: "emerald", whatItDoes: "Decrements available stock by 1 atomically and sets due date.", hindiMeaning: "छात्र को किताब जारी करता है।", undoOrRule: "Prevents duplicate unreturned issue of same title." },
    { buttonName: "Return", whereIsIt: "Issued Books Row", colorCue: "amber", whatItDoes: "Restores stock & bills ₹10/day fine invoice automatically if past dueDate.", hindiMeaning: "किताब वापस लेता है और लेट होने पर जुर्माना बिल जोड़ता है।", undoOrRule: "Cannot return same issue twice." },
  ],
};

const WF_GO_LIVE_ORDER: RoleWorkflow = {
  id: "go-live-data-order",
  badge: "Start Here · Day 1 Order",
  title: "School Go-Live & Data Entry Order (Replace Dummy Data Without Hiccups)",
  shortTitle: "Go-Live Order & Data Setup",
  summary:
    "Exact order to replace dummy data and enter real school records so the Fee Counter, Receipts & Student Search start working NEXT MORNING—without needing to fill every module on Day 1.",
  hindiSummary:
    "डमी डेटा हटाकर असली स्कूल डेटा सही क्रम में भरने का आसान तरीका—ताकि पहले दिन सिर्फ जरूरी जानकारी डालते ही अगले दिन सुबह से फीस काउंटर व रसीदें बिना किसी रुकावट के चालू हो जाएं।",
  href: "/migration",
  actionLabel: "Open Migration & Go-Live Plan",
  icon: Database,
  importantNote:
    "You do NOT need Timetable, Exams, Library, HR Payroll, or old paid receipts on Day 1. Follow Steps 0 → 4 in order for next-day counter readiness.",
  steps: [
    {
      stepTitle: "Step 0 & 1 (Before Day 1 / Day 1 Morning): Clean Dummy Data + School Settings",
      instruction:
        "Take a safety DB Snapshot in School Settings -> Data Backup. Clear dummy test students/invoices/receipts while keeping Admin login & Classes. Then update School Name, UDISE, Session, School UPI ID, Late Fine Mode (Flat or Slabs), Staff Logins, and Digital Signatures.",
      hindiTip:
        "सबसे पहले 'Data Backup' से एक बैकअप लें। डमी छात्र व रसीदें हटाकर स्कूल का नाम, UDISE, सेशन, UPI ID, लेट फाइन नियम और स्टाफ पासवर्ड व डिजिटल सिग्नेचर सेट करें।",
      clickHint: "School Settings -> Data Backup -> School Config -> Fee Rules -> Signatures",
      whatHappens: "Official PDFs, UPI QR codes, and secure logins are immediately ready.",
      screenshot: "/images/guide-shots/settings-overview.jpg",
      caption: "Step 1 — School Settings, Fee Rules & Backups",
    },
    {
      stepTitle: "Step 2 & 3 (Day 1): Verify Classes, Bus Routes & Active Students (Next-Day Ready)",
      instruction:
        "Confirm Classes in 'Academics' (skip Subjects & Timetable for now) and Bus Routes in 'Transport'. Next, enter/scan ONLY active students via 'Students' or 'Register Migration (OCR)' with Admission No., Name, Father Name, Class, Mobile, Bus Route, RTE/Sibling %, and any unpaid Opening Arrear. Skip APAAR/Blood Group/old passed-out students for now.",
      hindiTip:
        "पहले क्लासरूम (Nursery–Class X) और बस रूट जांचें (टाइमटेबल बाद में बना सकते हैं)। फिर सिर्फ मौजूदा सक्रिय छात्रों का नाम, पिता का नाम, क्लास, मोबाइल, बस रूट व पिछला बकाया 'Students' या 'Register Migration (OCR)' से डालें।",
      clickHint: "Academics -> Transport -> Register Migration (OCR) / Students",
      whatHappens: "Fee Counter Search, Gate Passes, Bonafide Certificates & Daily Attendance start working the very next morning.",
      screenshot: "/images/guide-shots/students-register.jpg",
      caption: "Step 2 — Active Student Master & OCR Register Import",
    },
    {
      stepTitle: "Step 4–6 (Day 2 Counter + Week 2/Month 1 Optional Rollout)",
      instruction:
        "On Day 2, add Monthly/Annual Fee Structures, click 'Auto-Link Siblings', and record any Held Caution Deposits or Pending PDC Cheques. Do NOT type last year's already-paid receipts! Turn on Attendance & HR Payroll in Week 2, and Timetable/Exams/Library/Financial Statements in Month 1.",
      hindiTip:
        "दूसरे दिन से 'Fees' में मासिक/सालाना फीस स्ट्रक्चर डालकर POS/A4 रसीदें काटना शुरू करें। पिछले साल की भरी हुई पुरानी रसीदें टाइप करने की जरूरत नहीं है। हाजिरी, सैलरी, परीक्षा व लाइब्रेरी दूसरे हफ्ते या अगले महीने आराम से शुरू करें।",
      clickHint: "Fees -> Fee Structures -> Caution/Store/PDC/Family -> Collect Fees",
      whatHappens: "Zero hiccups: daily fee counter runs cleanly while academic modules roll out gradually.",
      screenshot: "/images/guide-shots/fees-quick-collect.jpg",
      caption: "Step 3 — Live Fee Counter, Family Receipts & Gradual ERP Rollout",
    },
  ],
  buttons: [
    { buttonName: "Migration Plan PDF", whereIsIt: "Register Migration Header", colorCue: "rose", whatItDoes: "Downloads the complete 6-step Enter Now vs Skip For Later checklist.", hindiMeaning: "किस क्रम में डेटा डालना है इसकी पूरी PDF चेकलिस्ट डाउनलोड करता है।", undoOrRule: "Read-only printable checklist." },
    { buttonName: "Run Local OCR", whereIsIt: "Register Migration Scanner", colorCue: "indigo", whatItDoes: "Reads uploaded paper register photos locally without external APIs.", hindiMeaning: "रजिस्टर की फोटो से नाम व नंबर पढ़कर टेबल में भरता है।", undoOrRule: "Verify rows side-by-side before clicking Import." },
    { buttonName: "Auto-Link Siblings", whereIsIt: "Fees -> Caution, Store, PDC & Family", colorCue: "emerald", whatItDoes: "Groups brothers/sisters automatically for 1-receipt Family Checkout.", hindiMeaning: "एक ही परिवार के बच्चों को आपस में जोड़ता है ताकि एक साथ फीस जमा हो सके।", undoOrRule: "Safe to re-run anytime." },
  ],
};

export const WORKFLOWS_BY_ROLE: Record<RoleKey, RoleWorkflow[]> = {
  ACCOUNTANT: [
    WF_GO_LIVE_ORDER,
    WF_COLLECT_POS,
    WF_INVOICES_DEMAND,
    WF_ACCOUNTS_ANALYTICS,
    WF_DIGITAL_SIGNATURES,
    WF_CAMPUS_OPS,
  ],
  PRINCIPAL: [
    WF_GO_LIVE_ORDER,
    WF_PRINCIPAL_DASH_ADMISSIONS_CERTS,
    WF_STUDENTS_FULL,
    WF_ATTENDANCE_ABSENTEE,
    WF_EXAMS_BATCH,
    WF_DIGITAL_SIGNATURES,
    WF_AUDIT_LOGS,
    WF_CAMPUS_OPS,
  ],
  TEACHER: [
    WF_TEACHER_DAILY,
    WF_ATTENDANCE_ABSENTEE,
    WF_EXAMS_BATCH,
  ],
  LIBRARIAN: [
    WF_LIBRARIAN_DESK,
  ],
  ADMIN: [
    WF_GO_LIVE_ORDER,
    WF_ADMIN_OWNER_CONTROLS,
    WF_ACCOUNTS_ANALYTICS,
    WF_COLLECT_POS,
    WF_INVOICES_DEMAND,
    WF_AUDIT_LOGS,
    WF_DIGITAL_SIGNATURES,
    WF_STUDENTS_FULL,
    WF_PRINCIPAL_DASH_ADMISSIONS_CERTS,
    WF_EXAMS_BATCH,
    WF_ATTENDANCE_ABSENTEE,
    WF_CAMPUS_OPS,
  ],
};
