export type RegisterType = "STUDENTS" | "OPENING_DUES" | "FEE_MEMOS" | "LIBRARY_BOOKS";

export interface MigrationStudentRow {
  admissionNo: string;
  name: string;
  fatherName: string;
  className: string;
  gender: string;
  phone: string;
  category: string;
  busRouteCode: string;
  openingDue: string;
}

export interface MigrationDueRow {
  admissionNo: string;
  studentName: string;
  title: string;
  amount: string;
  paidAmount: string;
  dueDate: string;
}

export interface MigrationMemoRow {
  admissionNo: string;
  studentName: string;
  memoNo: string;
  title: string;
  billingMonth: string;
  amount: string;
  paidAmount: string;
  method: string;
  date: string;
}

export interface MigrationBookRow {
  accessionNo: string;
  title: string;
  author: string;
  category: string;
  shelf: string;
  totalCopies: string;
}

export type AnyMigrationRow =
  | MigrationStudentRow
  | MigrationDueRow
  | MigrationMemoRow
  | MigrationBookRow;

export interface MigrationPhase {
  phase: string;
  dayWindow: string;
  title: string;
  owner: string;
  href: string;
  actionLabel: string;
  goal: string;
  enterNow: string[];
  skipForLater: string[];
  worksImmediately: string;
}

export const REGISTER_MIGRATION_PLAN: MigrationPhase[] = [
  {
    phase: "Step 0 · Clean Start",
    dayWindow: "Before Day 1 (15 mins)",
    title: "Remove / Replace Dummy Data Safely",
    owner: "Owner / Admin",
    href: "/settings",
    actionLabel: "Open Settings & Backups",
    goal: "Never mix dummy demo students or test rupees with real school accounts.",
    enterNow: [
      "First take a safety snapshot in School Settings -> Data Backup (Download DB Snapshot).",
      "Keep your Admin login, School Config, and Classrooms structure; clear dummy test students, dummy invoices, dummy payments, and dummy books before real entry.",
      "Draw a red-ink cutoff line in physical Fee Register & Cash Book and note last Paper Receipt No.",
    ],
    skipForLater: [
      "Do NOT re-enter old graduated/TC students from previous years.",
      "Do NOT enter last year's already-paid fee receipts.",
    ],
    worksImmediately: "Clean zeroed ledgers ready for real opening balances.",
  },
  {
    phase: "Step 1 · Foundation",
    dayWindow: "Day 1 Morning (45 mins)",
    title: "School Identity, Signatures & Staff Passwords",
    owner: "Owner / Admin + Principal",
    href: "/settings",
    actionLabel: "Open School Settings",
    goal: "Set up official branding, late fine rules, UPI QR, and secure staff logins.",
    enterNow: [
      "Enter School Name, Address, UDISE Code, Affiliation No (leave blank if N/A), Academic Session (2026-27), and School UPI ID.",
      "Choose Late Fine rule (Flat Rs./Day or Day-Bracket Slabs) and Accountant concession approval limit.",
      "Create real staff accounts (Principal, Accountant) and draw/upload digital signatures.",
    ],
    skipForLater: [
      "Automatic nightly cron switches can stay OFF for Week 1 while staff learn manual billing.",
      "Leave SMTP email blank if not using automated email.",
    ],
    worksImmediately: "Official PDF letterheads, UPI QR code generation, and role-based login security.",
  },
  {
    phase: "Step 2 · Structure",
    dayWindow: "Day 1 Noon (20 mins)",
    title: "Classrooms & Bus Routes Only",
    owner: "Owner / Admin",
    href: "/academics",
    actionLabel: "Open Academics / Transport",
    goal: "Create the buckets students will be placed into.",
    enterNow: [
      "Confirm all active Classes & Sections (Nursery - A through Class X - B) and room capacities.",
      "Add active Bus Routes with route code (e.g. BUS-R1) and monthly bus fee in Transport & Bus.",
    ],
    skipForLater: [
      "SKIP Subjects, Class-Teacher Mapping, and Period Timetable for Week 2/Month 1 — Fees & Attendance do NOT wait on timetable!",
    ],
    worksImmediately: "Class capacity tracking and automatic bus fee calculation.",
  },
  {
    phase: "Step 3 · Next-Day Ready",
    dayWindow: "Day 1 Afternoon (2–3 hrs)",
    title: "Active Students + Unpaid Opening Arrears",
    owner: "Clerk / Principal / Admin",
    href: "/students",
    actionLabel: "Open Students / OCR Import",
    goal: "Load active students class-by-class using Register Photo OCR or CSV so the school counter works TOMORROW morning.",
    enterNow: [
      "Enter or OCR-scan only essential fields: Admission No., Student Name, Father Name, Class, 10-digit Guardian Mobile, Bus Route, RTE / Sibling %, and Opening Arrear Rs. (if unpaid).",
      "Tag Student Fee Group (Existing / New Admission / Staff Ward) for accurate billing templates.",
    ],
    skipForLater: [
      "SKIP APAAR ID, UDISE PEN, Blood Group, Mother Occupation, and Photos on Day 1 — edit them anytime later without blocking billing.",
    ],
    worksImmediately: "Fee Counter Search, Gate Passes, Bonafide Certificates, and Daily Attendance are 100% USABLE NEXT MORNING!",
  },
  {
    phase: "Step 4 · Start Counter",
    dayWindow: "Day 2 Morning (30 mins)",
    title: "Fee Structures, Sibling Links & Pending Cheques",
    owner: "Accountant + Admin",
    href: "/fees",
    actionLabel: "Open Fees & Collection",
    goal: "Start issuing live POS & A4 fee receipts from Day 2 morning with zero hiccups.",
    enterNow: [
      "Add Monthly Tuition & Annual Fee Structures in Fees -> Fee Structures.",
      "Click 'Auto-Link Siblings' once in Fees -> Caution, Store, PDC & Family.",
      "Enter any Held Caution Deposits and Unmatured Post-Dated Cheques (PDCs) currently in drawer.",
    ],
    skipForLater: [
      "SKIP Uniform/Book Store inventory and historical paid cash memos unless needed for tax/audit.",
    ],
    worksImmediately: "POS 58/80mm & A4 Receipts, Consolidated Family Receipts, WhatsApp Fee Reminders, Day-End Cash Register, and Bank Deposit Slips.",
  },
  {
    phase: "Step 5 · Week 2 Expansion",
    dayWindow: "Week 2 (When Counter Is Stable)",
    title: "Daily Attendance, Staff HR & Certificates / TC",
    owner: "Principal + Teachers",
    href: "/attendance",
    actionLabel: "Open Attendance & HR",
    goal: "Turn on non-finance campus routines once fee collection is smooth.",
    enterNow: [
      "Teachers open Attendance -> pick Class -> mark Absent/Late (uses Day 1 student list immediately).",
      "Add Teacher profiles in Staff HR & Payroll when ready to track CL/SL/EL leave and run end-of-month EPF/PT payroll.",
      "Issue TC / Bonafide / Character Certificates with automatic fee & caution deposit clearance checks.",
    ],
    skipForLater: [
      "Leave Payroll and Leave Balances for month-end if starting mid-month.",
    ],
    worksImmediately: "Live daily attendance %, instant absentee WhatsApp alerts, and dues-verified TC issuance.",
  },
  {
    phase: "Step 6 · Month 1 Full ERP",
    dayWindow: "Month 1+ (No Rush)",
    title: "Timetable, Homework, Exams, Library & Financial Statements",
    owner: "Principal + Librarian + Accountant",
    href: "/exams",
    actionLabel: "Open Exams / Library / Accounts",
    goal: "Activate remaining modules at your own pace without disrupting daily billing.",
    enterNow: [
      "Assign Subjects & Timetable in Academics, then post Homework & Schedule Exams -> Enter Marks -> Download JAC/CBSE Marksheets.",
      "Scan Library Accession Register via OCR to enable book lending + automatic Rs.10/day fines.",
      "Review Accounts -> Trial Balance / P&L / Balance Sheet / GST Summary & export Tally XML for your CA.",
    ],
    skipForLater: [
      "Turn on automatic monthly invoice / late fine switches in Settings only after 1 full month of manual review.",
    ],
    worksImmediately: "100% end-to-end automated school ERP + CA-ready financial statements.",
  },
];

function normalizeDateToken(tok: string): string {
  const iso = tok.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return tok;
  const dmy = tok.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (!dmy) return new Date().toISOString().slice(0, 10);
  const d = dmy[1].padStart(2, "0");
  const m = dmy[2].padStart(2, "0");
  const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
  return `${y}-${m}-${d}`;
}

function splitTokens(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((s) => s.trim()).filter(Boolean);
  if (line.includes("|")) return line.split("|").map((s) => s.trim()).filter(Boolean);
  if (line.includes(",")) return line.split(",").map((s) => s.trim()).filter(Boolean);
  return line.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
}

/** Parses raw OCR text or pasted Excel/CSV rows into typed editable register rows. */
export function parseRegisterOcrText(raw: string, type: RegisterType): AnyMigrationRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  const today = new Date().toISOString().slice(0, 10);
  const out: AnyMigrationRow[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    // Skip obvious table header lines
    if (idx === 0 && /admission|student\s*name|father|memo\s*no|title.*author/i.test(line)) {
      continue;
    }

    const parts = splitTokens(line);
    const phoneMatch = line.match(/(?:\+?91[\s-]?)?([6-9]\d{9})/);
    const phone = phoneMatch ? phoneMatch[1] : "";
    const dateMatch = line.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/);
    const admMatch = line.match(/\b([A-Z]{2,5}[-/]\d{2,4}[-/]\d{1,5}|\d{3,6})\b/);
    const clsMatch = line.match(/\b(Nursery|LKG|UKG|Class\s*(?:[IVX]{1,4}|\d{1,2})(?:\s*[- ]\s*[A-C])?|[1-9]0?\s*[- ]?\s*[A-C])\b/i);

    if (type === "STUDENTS") {
      if (parts.length >= 4) {
        out.push({
          admissionNo: parts[0]?.match(/\d/) ? parts[0] : "",
          name: parts[1] || parts[0] || "",
          fatherName: parts[2] || "",
          className: parts[3] || (clsMatch ? clsMatch[0] : "Class I - A"),
          gender: /^(f|girl)/i.test(parts[4] || "") ? "Female" : "Male",
          phone: (parts[5] || phone).replace(/\D/g, "").slice(-10),
          category: (parts[6] || "GENERAL").toUpperCase(),
          busRouteCode: parts[7] || "",
          openingDue: parts[8]?.replace(/[^\d.]/g, "") || "0",
        });
      } else {
        const cleaned = line
          .replace(phoneMatch?.[0] || "", "")
          .replace(dateMatch?.[0] || "", "")
          .replace(/^[0-9]{1,3}[.)\s]+/, "")
          .trim();
        const words = cleaned.split(/\s+/).filter(Boolean);
        const nameGuess = words.slice(0, 2).join(" ");
        const fatherGuess = words.slice(2, 4).join(" ");
        if (nameGuess.length >= 2) {
          out.push({
            admissionNo: admMatch && admMatch[0].includes("-") ? admMatch[0] : "",
            name: nameGuess,
            fatherName: fatherGuess,
            className: clsMatch ? clsMatch[0] : "Class I - A",
            gender: "Male",
            phone,
            category: "GENERAL",
            busRouteCode: "",
            openingDue: "0",
          });
        }
      }
      continue;
    }

    if (type === "OPENING_DUES") {
      if (parts.length >= 3) {
        out.push({
          admissionNo: parts[0] || "",
          studentName: parts[1] || "",
          title: parts[2] || "Opening Register Arrears",
          amount: (parts[3] || "0").replace(/[^\d.]/g, "") || "0",
          paidAmount: (parts[4] || "0").replace(/[^\d.]/g, "") || "0",
          dueDate: parts[5] ? normalizeDateToken(parts[5]) : today,
        });
      } else {
        const nums = [...line.matchAll(/(?:rs\.?|₹)?\s*(\d{2,6}(?:\.\d{1,2})?)/gi)].map((m) => m[1]);
        const amount = nums[nums.length - 1] || "0";
        out.push({
          admissionNo: admMatch && admMatch[0].includes("-") ? admMatch[0] : "",
          studentName: line.replace(/[\d₹.,/-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60),
          title: "Opening Paper Register Arrears",
          amount,
          paidAmount: "0",
          dueDate: dateMatch ? normalizeDateToken(dateMatch[0]) : today,
        });
      }
      continue;
    }

    if (type === "FEE_MEMOS") {
      if (parts.length >= 4) {
        out.push({
          admissionNo: parts[0] || "",
          studentName: parts[1] || "",
          memoNo: parts[2] || `MEMO-${idx + 1}`,
          title: parts[3] || "Paper Memo Fee Entry",
          billingMonth: (parts[4] || today.slice(0, 7)).slice(0, 7),
          amount: (parts[5] || "0").replace(/[^\d.]/g, "") || "0",
          paidAmount: (parts[6] || parts[5] || "0").replace(/[^\d.]/g, "") || "0",
          method: (parts[7] || "CASH").toUpperCase(),
          date: parts[8] ? normalizeDateToken(parts[8]) : today,
        });
      } else {
        const nums = [...line.matchAll(/(\d{2,6}(?:\.\d{1,2})?)/g)].map((m) => m[1]);
        const amt = nums[nums.length - 1] || "0";
        out.push({
          admissionNo: admMatch && admMatch[0].includes("-") ? admMatch[0] : "",
          studentName: line.replace(/[\d₹.,/-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60),
          memoNo: `MEMO-${100 + idx}`,
          title: "Migrated Paper Fee Memo",
          billingMonth: today.slice(0, 7),
          amount: amt,
          paidAmount: amt,
          method: "CASH",
          date: dateMatch ? normalizeDateToken(dateMatch[0]) : today,
        });
      }
      continue;
    }

    if (type === "LIBRARY_BOOKS") {
      if (parts.length >= 2) {
        out.push({
          accessionNo: parts.length >= 5 ? parts[0] : "",
          title: parts.length >= 5 ? parts[1] : parts[0],
          author: parts.length >= 5 ? parts[2] : parts[1],
          category: (parts.length >= 5 ? parts[3] : parts[2]) || "General",
          shelf: (parts.length >= 5 ? parts[4] : parts[3]) || "A-1",
          totalCopies: ((parts.length >= 6 ? parts[5] : parts[4]) || "1").replace(/\D/g, "") || "1",
        });
      } else {
        out.push({
          accessionNo: "",
          title: line.slice(0, 120),
          author: "Unknown Author",
          category: "General",
          shelf: "A-1",
          totalCopies: "1",
        });
      }
    }
  }
  return out;
}

/** Enhances a photographed register image on a local canvas before running local Tesseract OCR and compresses archival preview. */
export async function preprocessRegisterImage(
  file: File,
  opts: { rotateDeg?: number; contrast?: number; grayscale?: boolean } = {}
): Promise<{ previewDataUrl: string; ocrDataUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const rotateDeg = ((opts.rotateDeg || 0) % 360 + 360) % 360;
  const swap = rotateDeg === 90 || rotateDeg === 270;
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = swap ? h : w;
  canvas.height = swap ? w : h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotateDeg * Math.PI) / 180);
  if (opts.grayscale || (opts.contrast && opts.contrast !== 1)) {
    const c = Math.round((opts.contrast ?? 1.25) * 100);
    ctx.filter = `${opts.grayscale !== false ? "grayscale(100%) " : ""}contrast(${c}%)`;
  }
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  ctx.restore();
  bitmap.close();

  const ocrDataUrl = canvas.toDataURL("image/png");

  // Archival preview scaled under 900px and compressed JPEG so DB stays fast
  const archCanvas = document.createElement("canvas");
  const archScale = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
  archCanvas.width = Math.round(canvas.width * archScale);
  archCanvas.height = Math.round(canvas.height * archScale);
  const actx = archCanvas.getContext("2d")!;
  actx.drawImage(canvas, 0, 0, archCanvas.width, archCanvas.height);
  const previewDataUrl = archCanvas.toDataURL("image/jpeg", 0.72);

  return { previewDataUrl, ocrDataUrl };
}
