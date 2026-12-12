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
  goal: string;
  checklist: string[];
}

export const REGISTER_MIGRATION_PLAN: MigrationPhase[] = [
  {
    phase: "Phase 0",
    dayWindow: "Day 0 (Evening Cutoff)",
    title: "Paper Register Cutoff & Cash Tally Freeze",
    owner: "Owner / Admin + Accountant",
    goal: "Draw a clean cutoff line across every physical register so nothing gets entered twice.",
    checklist: [
      "Draw a red ink cutoff line in Cash Book, Fee Memos book, and Admission Register after closing day collection.",
      "Note down the exact last Paper Receipt No. (e.g. Memo #1842) and last Admission No. (e.g. DCA-2026-701).",
      "Count physical cash in drawer + pending cheques (including Post-Dated Cheques / PDC dates) and sign off Day-0 closing balance.",
    ],
  },
  {
    phase: "Phase 1",
    dayWindow: "Day 1 Morning",
    title: "Setup Masters, Classes, Bus Routes & Fee Templates",
    owner: "Owner / Admin",
    goal: "Ensure every class, bus route, fee structure (New vs Existing/Staff Ward), and late fine slab exists before student import.",
    checklist: [
      "Verify Classes (Nursery–Class X) in Academics & Bus Routes (with monthly bus fee) in Transport.",
      "Add Fee Structures (Tuition, Exam, Annual, Lab) tagged to All / New Admission / Existing / Staff Ward.",
      "Add Uniforms/Books Store items in Fee Catalog and configure Flat or Slab Late Fines in Settings.",
    ],
  },
  {
    phase: "Phase 2",
    dayWindow: "Day 1–2",
    title: "Digitize Student Admission & Class Registers (Photo + OCR)",
    owner: "Clerk / Principal",
    goal: "Bring all active students class-by-class from bound admission & attendance registers into ERP.",
    checklist: [
      "Photograph each register page in bright even light (keep camera flat above the page, avoid shadows).",
      "Upload page images in the OCR Scanner below (grayscale + high-contrast auto-improves faded ink).",
      "Run Local OCR (zero cloud upload), verify Admission No., Name, Father Name, Class, Mobile, Bus Route, and Opening Arrear side-by-side.",
      "Import batch by class; ERP archives the original register photo with batch ID (MIG-2026-XXXX) for future audit.",
    ],
  },
  {
    phase: "Phase 3",
    dayWindow: "Day 2–3",
    title: "Migrate Opening Dues, Advance/Caution Deposits & Recent Fee Memos",
    owner: "Accountant",
    goal: "Load exact unpaid fee arrears, held security/caution deposits, and current-session fee memos.",
    checklist: [
      "Upload Fee Register / Defaulter Book pages -> select 'Opening Fee Dues / Arrears' -> import pending balances per student.",
      "Upload carbon-copy Fee Memo sheets from current session -> import historical receipts with original Memo No. referenced.",
      "Enter any Caution / Security Deposits held per student so TC refund settlement balances automatically later.",
      "Record any Post-Dated Cheques (PDC) in hand with maturity date & bank name.",
    ],
  },
  {
    phase: "Phase 4",
    dayWindow: "Day 3–4",
    title: "Migrate Library Accession Books & Link Sibling Families",
    owner: "Librarian + Accountant",
    goal: "Complete remaining non-tuition books and link household siblings.",
    checklist: [
      "Scan Library Accession Register pages -> import books, authors, shelf numbers, and copy counts.",
      "Click 'Auto-Link Siblings' in Fees Counter / Advance tab to group brothers/sisters for 1-click Family Receipts.",
    ],
  },
  {
    phase: "Phase 5",
    dayWindow: "Day 5–7 (Cutover)",
    title: "Parallel Check, Trial Balance Sign-Off & Go Live",
    owner: "Owner / Admin + Accountant",
    goal: "Prove ERP rupee totals match physical registers before retiring paper memos.",
    checklist: [
      "Compare ERP Accounts > Financial Statements (Trial Balance & Receivables) against physical Defaulter Register total.",
      "Run counter receipts in ERP alongside paper book for 3 days; check Day-End Cash Register at 4 PM each day.",
      "Export a verified SQLite Backup + take daily encrypted backups from Settings > Data Backup.",
    ],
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
