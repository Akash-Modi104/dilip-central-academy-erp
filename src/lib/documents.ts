export type DocumentScope = "STUDENT" | "TEACHER" | "PRINCIPAL" | "SCHOOL";

export type DocumentContextTag =
  | "All India / UDISE+"
  | "Jharkhand / JAC"
  | "CBSE / SARAS"
  | "Extra & Takeover";

export const VALID_DOCUMENT_SCOPES: readonly DocumentScope[] = [
  "STUDENT",
  "TEACHER",
  "PRINCIPAL",
  "SCHOOL",
];

export const CUSTOM_DOCUMENT_CODE = "CUSTOM_DOCUMENT";

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB max per file

export interface DocumentTemplate {
  code: string;
  label: string;
  category: string;
  contextTag: DocumentContextTag;
  recommendedFor: string;
  issuingAuthorityHint: string;
  description: string;
  hasExpiry?: boolean;
  optional?: boolean;
  isCustom?: boolean;
}

export const STUDENT_DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    code: "BIRTH_CERT",
    label: "Birth Certificate (Janam Praman Patra)",
    category: "Statutory Identity",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Admissions (NEP 2020 / CBSE / JAC Age Proof)",
    issuingAuthorityHint: "Gram Panchayat / Nagar Nigam / Municipal Corp",
    description: "Official birth registration proof confirming age criteria per NEP 2020, CBSE & Jharkhand norms.",
    optional: true,
  },
  {
    code: "AADHAAR_STUDENT",
    label: "Student Aadhaar Card (Copy / Masked)",
    category: "Statutory Identity",
    contextTag: "All India / UDISE+",
    recommendedFor: "UDISE+ & APAAR Verification",
    issuingAuthorityHint: "UIDAI",
    description: "Masked Aadhaar copy used for UDISE+ / APAAR validation (last 4 digits stored in bio).",
    optional: true,
  },
  {
    code: "APAAR_ABC",
    label: "APAAR / ABC ID Card",
    category: "UDISE+ & NEP 2020",
    contextTag: "All India / UDISE+",
    recommendedFor: "One Nation One Student ID (CBSE / JAC)",
    issuingAuthorityHint: "MoE / DigiLocker / Academic Bank of Credits",
    description: "12-digit Automated Permanent Academic Account Registry printout or DigiLocker PDF.",
    optional: true,
  },
  {
    code: "UDISE_PEN_SLIP",
    label: "UDISE+ PEN / Student Transfer Tracking Slip",
    category: "UDISE+ & NEP 2020",
    contextTag: "All India / UDISE+",
    recommendedFor: "Transfer Students (All Classes)",
    issuingAuthorityHint: "Previous School UDISE+ Portal / BRC",
    description: "11-digit Permanent Education Number (PEN) import slip from previous school's UDISE+ SDMS.",
    optional: true,
  },
  {
    code: "TRANSFER_CERT",
    label: "Transfer Certificate (TC / SLC)",
    category: "Previous Academic",
    contextTag: "All India / UDISE+",
    recommendedFor: "Class II & Above Admissions",
    issuingAuthorityHint: "Previous School Head / Counter-signed DEO/BEO",
    description: "Signed School Leaving / Transfer Certificate (with PEN & APAAR where applicable).",
    optional: true,
  },
  {
    code: "CBSE_COUNTERSIGNED_TC",
    label: "Countersigned Inter-Board / Interstate TC",
    category: "Previous Academic",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE Transfer / Interstate Admissions",
    issuingAuthorityHint: "CBSE Regional Office (Patna) / DEO / Counter-Sign Authority",
    description: "Countersigned TC required by CBSE Examination Bye-Laws for inter-state or unrecognised school transfers.",
    optional: true,
  },
  {
    code: "PREV_MARKSHEET",
    label: "Previous Class Marksheet / Report Card",
    category: "Previous Academic",
    contextTag: "All India / UDISE+",
    recommendedFor: "Lateral Admissions",
    issuingAuthorityHint: "Previous School / JAC / CBSE",
    description: "Final promotional report card or Board statement of marks for class placement.",
    optional: true,
  },
  {
    code: "MIGRATION_CERT",
    label: "Board Migration / Character Certificate",
    category: "Previous Academic",
    contextTag: "CBSE / SARAS",
    recommendedFor: "Class IX / XI Board Registration",
    issuingAuthorityHint: "CBSE / JAC Ranchi / ICSE / DigiLocker",
    description: "Required for inter-board Class X/XII migration and Class XI CBSE/JAC admission.",
    optional: true,
  },
  {
    code: "CBSE_LOC_REG_SLIP",
    label: "CBSE / JAC Board Registration & LOC Slip (Class IX–XII)",
    category: "Board Registration",
    contextTag: "CBSE / SARAS",
    recommendedFor: "Class IX, X, XI & XII Candidates",
    issuingAuthorityHint: "CBSE Pariksha Sangam / JAC Registration Portal",
    description: "Student List of Candidates (LOC) & Class IX/XI registration confirmation slip.",
    optional: true,
  },
  {
    code: "JH_RESIDENCE_CERT",
    label: "Jharkhand Residential / Domicile Certificate (Awasiya)",
    category: "Jharkhand State (JharSewa)",
    contextTag: "Jharkhand / JAC",
    recommendedFor: "State Scholarships & Quota",
    issuingAuthorityHint: "JharSewa (CO / SDO, Jharkhand)",
    description: "Local Residential Certificate issued via Pragya Kendra / JharSewa for Jharkhand state schemes.",
    optional: true,
  },
  {
    code: "JH_CASTE_CERT",
    label: "Caste Certificate (Jati Praman Patra — SC/ST/BC-I/BC-II/OBC)",
    category: "Jharkhand State (JharSewa)",
    contextTag: "Jharkhand / JAC",
    recommendedFor: "SC / ST / BC-I / BC-II / OBC Students",
    issuingAuthorityHint: "JharSewa (CO / SDO / DC, Jharkhand)",
    description: "For Jharkhand & CBSE reservation records, Board fee concession & e-Kalyan eligibility.",
    optional: true,
  },
  {
    code: "JH_INCOME_CERT",
    label: "Family Income Certificate (Aay Praman Patra)",
    category: "Jharkhand State (JharSewa)",
    contextTag: "Jharkhand / JAC",
    recommendedFor: "e-Kalyan / EWS / RTE Scholarships",
    issuingAuthorityHint: "JharSewa Circle Officer / SDO",
    description: "Valid annual family income certificate required for e-Kalyan scholarship & EWS fee aid.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "EKALYAN_PASSBOOK",
    label: "e-Kalyan Scholarship Bank Passbook / DBT Seed",
    category: "Scholarships & Welfare",
    contextTag: "Jharkhand / JAC",
    recommendedFor: "DBT / Pre- & Post-Matric Scholarships",
    issuingAuthorityHint: "SBI / Bank of India / Jharkhand Gramin Bank",
    description: "First page of student's Aadhaar-seeded bank passbook for e-Kalyan & cycle/uniform DBT.",
    optional: true,
  },
  {
    code: "BPL_RATION_CARD",
    label: "BPL / Antyodaya / Jharkhand Ration Card",
    category: "Scholarships & Welfare",
    contextTag: "Jharkhand / JAC",
    recommendedFor: "BPL / Free-Ship Students",
    issuingAuthorityHint: "Govt. of Jharkhand Food & Civil Supplies",
    description: "Pila / Lal / PHH / AAY Ration card page listing the student or parent.",
    optional: true,
  },
  {
    code: "EWS_RTE_CERT",
    label: "RTE 25% Quota Allotment / EWS Certificate",
    category: "Scholarships & Welfare",
    contextTag: "All India / UDISE+",
    recommendedFor: "RTE Section 12(1)(c) Students (JAC & CBSE)",
    issuingAuthorityHint: "DSE Ramgarh / District RTE Cell",
    description: "District Education Officer (DSE) allotment order confirming 25% free-education RTE seat.",
    optional: true,
  },
  {
    code: "DIVYANG_CERT",
    label: "UDID / Divyangjan Disability Certificate",
    category: "Welfare & Medical",
    contextTag: "All India / UDISE+",
    recommendedFor: "CWSN / Special Needs (CBSE/JAC Exam Concession)",
    issuingAuthorityHint: "Sadar Hospital Medical Board / UDID Portal",
    description: "For CWSN UDISE+ tagging and CBSE/JAC scribe or extra-time exam accommodations.",
    optional: true,
  },
  {
    code: "PARENT_ID_PROOF",
    label: "Parent / Guardian Aadhaar or Voter ID",
    category: "Guardian KYC",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Admissions & Gate Pick-up Security",
    issuingAuthorityHint: "UIDAI / Election Commission",
    description: "Guardian photo ID for safe early-leave gate pass verification and emergency contact.",
    optional: true,
  },
  {
    code: "MEDICAL_IMMUNIZATION",
    label: "Medical Fitness, Blood Group & Immunization Card",
    category: "Welfare & Medical",
    contextTag: "All India / UDISE+",
    recommendedFor: "Optional Health Record",
    issuingAuthorityHint: "CHC Mandu / Registered Medical Officer",
    description: "Allergy notes, fitness clearance, or childhood immunization record.",
    optional: true,
  },
  {
    code: CUSTOM_DOCUMENT_CODE,
    label: "Extra / Custom Student Document",
    category: "Extra & Custom",
    contextTag: "Extra & Takeover",
    recommendedFor: "Any Additional Required File",
    issuingAuthorityHint: "Custom Authority / Court / Sports / NCC",
    description: "Upload any extra document (NCC, Sports certificate, Fee undertaking, Affidavit, Hostel consent, etc.).",
    optional: true,
    isCustom: true,
  },
];

export const TEACHER_DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    code: "STAFF_AADHAAR",
    label: "Faculty Aadhaar Card (KYC)",
    category: "Staff Identity",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Teaching & Non-Teaching Staff",
    issuingAuthorityHint: "UIDAI",
    description: "Official Aadhaar identity verification for UDISE+, CBSE OASIS & EPF KYC.",
    optional: true,
  },
  {
    code: "STAFF_PAN",
    label: "PAN Card (Salary & TDS Compliance)",
    category: "Tax & Payroll",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Salaried Staff",
    issuingAuthorityHint: "Income Tax Dept. / NSDL",
    description: "Required for monthly TDS deduction and Form 16 generation.",
    optional: true,
  },
  {
    code: "JTET_CTET_CERT",
    label: "JTET / CTET Qualification Certificate",
    category: "Jharkhand & NCTE Compliance",
    contextTag: "Jharkhand / JAC",
    recommendedFor: "PRT / TGT Teachers (JAC & CBSE Mandatory)",
    issuingAuthorityHint: "CBSE (CTET) / JAC Ranchi (JTET)",
    description: "Teacher Eligibility Test pass certificate & scorecard per NCTE, CBSE & Jharkhand RTE norms.",
    optional: true,
  },
  {
    code: "BED_DELED_QUAL",
    label: "B.Ed. / D.El.Ed. / NCTE Training Degree",
    category: "Jharkhand & NCTE Compliance",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Academic Faculty (CBSE & JAC)",
    issuingAuthorityHint: "VBU Hazaribagh / Ranchi Univ. / NIOS / NCTE",
    description: "Professional teaching qualification degree & NCTE recognition verification.",
    optional: true,
  },
  {
    code: "CBSE_CBP_50HRS",
    label: "CBSE 50-Hour CPD / DIKSHA Training Certificate",
    category: "CBSE OASIS & NEP Compliance",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE Faculty (50 Hrs/Year Mandatory)",
    issuingAuthorityHint: "CBSE CoE / DIKSHA / NISHTHA Portal",
    description: "Annual 50-hour Continuous Professional Development hours required under CBSE Affiliation Bye-Laws.",
    optional: true,
  },
  {
    code: "CBSE_OASIS_FACULTY_ID",
    label: "CBSE OASIS / UDISE+ Teacher Profile Extract",
    category: "CBSE OASIS & NEP Compliance",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE / UDISE+ Reporting",
    issuingAuthorityHint: "CBSE OASIS Portal / School UDISE+",
    description: "Faculty registration sheet mapped to CBSE OASIS for board evaluation & inspector verification.",
    optional: true,
  },
  {
    code: "TEACHER_MATRIC_GRAD",
    label: "Matric, Intermediate & Graduation/PG Degrees",
    category: "Academic Qualifications",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Faculty (PRT/TGT/PGT)",
    issuingAuthorityHint: "CBSE / JAC / Recognised University",
    description: "Combined academic transcripts verified during appointment.",
    optional: true,
  },
  {
    code: "APPOINTMENT_LETTER",
    label: "Signed Appointment & Joining Letter",
    category: "HR & Compliance",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Active Faculty",
    issuingAuthorityHint: "School Managing Committee / Principal",
    description: "Countersigned employment contract and joining report (CBSE service rules / salary grade).",
    optional: true,
  },
  {
    code: "STAFF_BANK_CANCELLED_CHEQUE",
    label: "Bank Passbook / Cancelled Cheque (NEFT Payroll)",
    category: "Tax & Payroll",
    contextTag: "All India / UDISE+",
    recommendedFor: "All Staff",
    issuingAuthorityHint: "SBI / BOI / Nationalised Bank",
    description: "Confirms IFSC code and salary disbursement bank account.",
    optional: true,
  },
  {
    code: "POLICE_VERIFICATION",
    label: "Police Character Verification / POCSO Safety NOC",
    category: "Child Safety (CBSE/JAC)",
    contextTag: "CBSE / SARAS",
    recommendedFor: "Teachers, Drivers & Support Staff",
    issuingAuthorityHint: "Ramgarh Police / Jharkhand Citizen Portal",
    description: "Mandatory background verification certificate for child safety compliance under CBSE/NCPCR.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "EPF_UAN_ESIC",
    label: "EPF UAN Card / ESIC Pehchan Card",
    category: "Tax & Payroll",
    contextTag: "All India / UDISE+",
    recommendedFor: "Eligible PF/ESIC Staff (CBSE Mandatory)",
    issuingAuthorityHint: "EPFO Ranchi / ESIC",
    description: "Statutory provident fund and medical insurance registration record.",
    optional: true,
  },
  {
    code: "EXPERIENCE_RELIEVING",
    label: "Previous Experience / Relieving Certificate",
    category: "HR & Compliance",
    contextTag: "All India / UDISE+",
    recommendedFor: "Experienced Hires",
    issuingAuthorityHint: "Previous Institution",
    description: "Prior teaching service certificate and relieving NOC.",
    optional: true,
  },
  {
    code: CUSTOM_DOCUMENT_CODE,
    label: "Extra / Custom Staff Document",
    category: "Extra & Custom",
    contextTag: "Extra & Takeover",
    recommendedFor: "Any Additional Staff Paperwork",
    issuingAuthorityHint: "Heavy Bus License / Medical / Training",
    description: "Upload any extra document (Commercial PSV driving license for bus drivers, medical certificate, awards).",
    optional: true,
    isCustom: true,
  },
];

export const PRINCIPAL_DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    code: "PRINCIPAL_APPOINTMENT",
    label: "Principal Appointment & SMC Approval Order",
    category: "School Leadership",
    contextTag: "All India / UDISE+",
    recommendedFor: "School Head / Principal",
    issuingAuthorityHint: "School Managing Committee / Trust",
    description: "Official resolution appointing the Head of Institution for CBSE/JAC/UDISE+ signatory powers.",
    optional: true,
  },
  {
    code: "PRINCIPAL_QUALIFICATION",
    label: "PG, B.Ed. & 10-Yr CBSE Teaching Experience Dossier",
    category: "CBSE Affiliation Qualifications",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE Senior Secondary / Secondary Affiliation",
    issuingAuthorityHint: "Recognised University / CBSE School Experience",
    description: "Post-Graduate degree, B.Ed. & experience certificates per CBSE Affiliation Bye-Laws.",
    optional: true,
  },
  {
    code: "CBSE_SQAA_LEADERSHIP",
    label: "CBSE SQAA / Leadership Capacity Certificate",
    category: "CBSE Affiliation Qualifications",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE Inspection & SARAS Readiness",
    issuingAuthorityHint: "CBSE Centre of Excellence / NCPA",
    description: "School Quality Assessment and Assurance self-assessment / Principal leadership training.",
    optional: true,
  },
  {
    code: "PRINCIPAL_IDENTITY_PAN",
    label: "Principal Aadhaar / PAN Signatory KYC",
    category: "Statutory Identity",
    contextTag: "All India / UDISE+",
    recommendedFor: "Authorised Signatory Verification",
    issuingAuthorityHint: "UIDAI / Income Tax Dept.",
    description: "Identity & PAN verification of authorised TC and Board register signatory.",
    optional: true,
  },
  {
    code: "SIGNATURE_AUTHORITY_SPECIMEN",
    label: "Board / Bank Specimen Signature Authorization",
    category: "Governance",
    contextTag: "All India / UDISE+",
    recommendedFor: "TC Counter-Signature & CBSE/JAC Portal",
    issuingAuthorityHint: "Managing Committee / DEO Office",
    description: "Attested specimen signature sheet submitted to CBSE/JAC and school bank.",
    optional: true,
  },
  {
    code: CUSTOM_DOCUMENT_CODE,
    label: "Extra / Custom Leadership Document",
    category: "Extra & Custom",
    contextTag: "Extra & Takeover",
    recommendedFor: "Any Additional Governance Record",
    issuingAuthorityHint: "DEEO / CBSE RO / Trust Board",
    description: "Upload any extra leadership award, inspection clearance, or authorization letter.",
    optional: true,
    isCustom: true,
  },
];

export const SCHOOL_DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    code: "UDISE_DCF_ANNUAL",
    label: "UDISE+ Annual School Profile (DCF) Acknowledgement",
    category: "UDISE+ & State Reporting",
    contextTag: "All India / UDISE+",
    recommendedFor: "Annual Mandatory Reporting",
    issuingAuthorityHint: "UDISE+ Portal / BRC Mandu",
    description: "Certified UDISE+ annual school, teacher & student profile submission certificate.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "JAC_CBSE_AFFILIATION",
    label: "CBSE Affiliation / Extension Order (SARAS) or JAC Recognition",
    category: "Board & Affiliation",
    contextTag: "CBSE / SARAS",
    recommendedFor: "Secondary / Sr. Secondary Affiliation Validity",
    issuingAuthorityHint: "CBSE SARAS / New Delhi or JAC Ranchi",
    description: "Current affiliation sanction & extension letter required for Appendix IX disclosure & Board exams.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "JH_EDUCATION_NOC",
    label: "State Education Dept. NOC & RTE Recognition (Class I–VIII / XII)",
    category: "Jharkhand & CBSE Pre-Requisite",
    contextTag: "Jharkhand / JAC",
    recommendedFor: "State NOC & Mandatory CBSE SARAS Step-1",
    issuingAuthorityHint: "Dept. of School Education & Literacy, Govt. of Jharkhand / DSE / DEO",
    description: "State RTE recognition & formal NOC for CBSE affiliation / Jharkhand school operation.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "CBSE_LAND_CERTIFICATE",
    label: "CBSE Appendix X Land Certificate & 30-Yr Deed / Mutation",
    category: "CBSE SARAS & Land",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE Affiliation & Campus Verification",
    issuingAuthorityHint: "Circle Officer (CO) / Sub-Registrar / Tehsildar",
    description: "Contiguous single-plot land certificate in prescribed CBSE SARAS Appendix X format + Khata/Plot lease deed.",
    optional: true,
  },
  {
    code: "FIRE_BUILDING_SAFETY",
    label: "Fire Safety NOC & Building Structural Safety Certificate (NBC)",
    category: "CBSE SARAS & Campus Safety",
    contextTag: "CBSE / SARAS",
    recommendedFor: "Annual Safety Inspection (Appendix IX)",
    issuingAuthorityHint: "Jharkhand Fire Service / PWD / Empanelled Structural Engg.",
    description: "Valid Fire Safety NOC and National Building Code structural stability certificate mandated by CBSE & state.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "DRINKING_WATER_SANITATION",
    label: "Safe Drinking Water & Sanitary Conditions Certificate",
    category: "CBSE SARAS & Campus Safety",
    contextTag: "CBSE / SARAS",
    recommendedFor: "Annual Health Compliance (Appendix IX)",
    issuingAuthorityHint: "PHED / Civil Surgeon / Municipal Health Officer",
    description: "Potable water lab test report and clean separate toilet inspection certificate.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "CBSE_FEE_DISCLOSURE",
    label: "CBSE Appendix IX Mandatory Public Disclosure & Fee Schedule",
    category: "CBSE Transparency & Compliance",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE Website Compliance & Audits",
    issuingAuthorityHint: "Principal / School Management Committee",
    description: "Signed Appendix IX summary containing approved fee structure, class section strength & staff statement.",
    optional: true,
  },
  {
    code: "CBSE_ACADEMIC_CALENDAR",
    label: "CBSE Academic Calendar, NCERT Booklist Affidavit & Lab/Library List",
    category: "CBSE Transparency & Compliance",
    contextTag: "CBSE / SARAS",
    recommendedFor: "CBSE Inspection & OASIS Verification",
    issuingAuthorityHint: "Principal / Managing Committee",
    description: "Annual academic calendar, NCERT prescribed textbooks declaration, Science/Computer lab & library stock statement.",
    optional: true,
  },
  {
    code: "SOCIETY_TRUST_DEED",
    label: "Society / Trust / Sec-8 Registration Deed & Non-Proprietary Affidavit",
    category: "Trust & Land Governance",
    contextTag: "All India / UDISE+",
    recommendedFor: "Permanent School Record & CBSE SARAS",
    issuingAuthorityHint: "IG Registration Jharkhand / Sub-Registrar",
    description: "Registered educational society/trust deed, bye-laws, and Non-Proprietary Character affidavit on ₹100 stamp.",
    optional: true,
  },
  {
    code: "SMC_PTA_RESOLUTION",
    label: "SMC / PTA Committee Constitution & Meeting Register",
    category: "Trust & Land Governance",
    contextTag: "All India / UDISE+",
    recommendedFor: "Annual RTE & CBSE Management Compliance",
    issuingAuthorityHint: "School Management Committee",
    description: "Reconstituted SMC (including parent & DEO nominee members per CBSE) and PTA minutes.",
    optional: true,
  },
  {
    code: "BUS_PERMIT_FITNESS",
    label: "School Bus Permit, Fitness, Insurance, GPS & CCTV Pack",
    category: "Transport Safety",
    contextTag: "All India / UDISE+",
    recommendedFor: "All School Vehicles (SC & CBSE Guidelines)",
    issuingAuthorityHint: "DTO Ramgarh / Transport Dept.",
    description: "Commercial school bus fitness, permit, insurance, pollution, first-aid, fire extinguisher & lady attendant compliance.",
    hasExpiry: true,
    optional: true,
  },
  {
    code: "TAKEOVER_NOC_BALANCE_AUDIT",
    label: "School Takeover Due-Diligence Pack (Board NOC / CA Audit / Legal Clearance)",
    category: "School Acquisition & Future Takeover",
    contextTag: "Extra & Takeover",
    recommendedFor: "Acquiring / Taking Over a CBSE or Private School",
    issuingAuthorityHint: "CA Firm / Legal Counsel / Previous Trust / Bank",
    description: "3-year audited Balance Sheet, zero-dues/litigation affidavit, staff liability takeover MoU & Trust handover deed.",
    optional: true,
  },
  {
    code: CUSTOM_DOCUMENT_CODE,
    label: "Extra / Custom School Compliance Document",
    category: "Extra & Custom",
    contextTag: "Extra & Takeover",
    recommendedFor: "Any Other Regulatory, Board or Takeover File",
    issuingAuthorityHint: "CBSE / JAC / DEO / Bank / Trust",
    description: "Upload any extra document (12A/80G, Income Tax ITR, Property Tax, Lab Equipment Invoice, Building Blueprint, etc.).",
    optional: true,
    isCustom: true,
  },
];

export function getTemplatesForScope(scope: DocumentScope): DocumentTemplate[] {
  switch (scope) {
    case "STUDENT":
      return STUDENT_DOCUMENT_TEMPLATES;
    case "TEACHER":
      return TEACHER_DOCUMENT_TEMPLATES;
    case "PRINCIPAL":
      return PRINCIPAL_DOCUMENT_TEMPLATES;
    case "SCHOOL":
    default:
      return SCHOOL_DOCUMENT_TEMPLATES;
  }
}

export function findDocumentTemplate(scope: DocumentScope, code: string): DocumentTemplate | undefined {
  return getTemplatesForScope(scope).find((t) => t.code === code);
}

export const ACCOUNTANT_TEACHER_CODES = new Set([
  "STAFF_AADHAAR",
  "STAFF_PAN",
  "STAFF_BANK_CANCELLED_CHEQUE",
  "EPF_UAN_ESIC",
  "APPOINTMENT_LETTER",
  CUSTOM_DOCUMENT_CODE,
]);

export const ACCOUNTANT_STUDENT_CODES = new Set([
  "AADHAAR_STUDENT",
  "PARENT_ID_PROOF",
  "JH_INCOME_CERT",
  "JH_CASTE_CERT",
  "EKALYAN_PASSBOOK",
  "BPL_RATION_CARD",
  "EWS_RTE_CERT",
  "CBSE_LOC_REG_SLIP",
  CUSTOM_DOCUMENT_CODE,
]);

export const TEACHER_ALLOWED_STUDENT_CODES = new Set([
  "BIRTH_CERT",
  "AADHAAR_STUDENT",
  "APAAR_ABC",
  "UDISE_PEN_SLIP",
  "TRANSFER_CERT",
  "CBSE_COUNTERSIGNED_TC",
  "PREV_MARKSHEET",
  "MIGRATION_CERT",
  "CBSE_LOC_REG_SLIP",
  "PARENT_ID_PROOF",
  "DIVYANG_CERT",
  "MEDICAL_IMMUNIZATION",
  CUSTOM_DOCUMENT_CODE,
]);

/** Single source of truth used by both UI upload pickers and server RBAC checks. */
export function getAllowedTemplatesForRole(role: string, scope: DocumentScope): DocumentTemplate[] {
  const all = getTemplatesForScope(scope);
  if (role === "ADMIN" || role === "PRINCIPAL") return all;
  if (role === "ACCOUNTANT") {
    if (scope === "SCHOOL") return all;
    if (scope === "TEACHER") return all.filter((t) => ACCOUNTANT_TEACHER_CODES.has(t.code));
    if (scope === "STUDENT") return all.filter((t) => ACCOUNTANT_STUDENT_CODES.has(t.code));
    return [];
  }
  if (role === "TEACHER") {
    if (scope === "TEACHER") return all;
    if (scope === "STUDENT") return all.filter((t) => TEACHER_ALLOWED_STUDENT_CODES.has(t.code));
    return [];
  }
  return [];
}

export function computeChecklistSummary(
  scope: DocumentScope,
  docs: Array<{ templateCode: string; verificationStatus: string }>
) {
  const templates = getTemplatesForScope(scope).filter((t) => !t.isCustom);
  const byCode = new Map<string, string[]>();
  for (const d of docs) {
    const arr = byCode.get(d.templateCode) || [];
    arr.push(d.verificationStatus);
    byCode.set(d.templateCode, arr);
  }
  const uploadedSlots = templates.filter((t) => (byCode.get(t.code) || []).length > 0).length;
  const verifiedSlots = templates.filter((t) => (byCode.get(t.code) || []).includes("VERIFIED")).length;
  const customCount = docs.filter((d) => d.templateCode === CUSTOM_DOCUMENT_CODE).length;
  return {
    totalPredefined: templates.length,
    uploadedSlots,
    verifiedSlots,
    customCount,
    totalFiles: docs.length,
  };
}
