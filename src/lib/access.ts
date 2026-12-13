import type { UserRole } from "./auth";

export const modules = {
  "": { label: "Dashboard", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"] },
  "profiles": { label: "360° People Profiles", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"] },
  "promotion": { label: "Class promotion", roles: ["TEACHER", "ADMIN", "PRINCIPAL"] },
  "students": { label: "Students", roles: ["PRINCIPAL", "ADMIN", "TEACHER", "PARENT"] },
  "admissions": { label: "Admissions", roles: ["PRINCIPAL", "ADMIN"] },
  "academics": { label: "Academics & Timetable", roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"] },
  "attendance": { label: "Attendance", roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"] },
  "homework": { label: "Homework & Diary", roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"] },
  "exams": { label: "Exams & Report Cards", roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"] },
  "fees": { label: "Fees & Collection", roles: ["ADMIN", "ACCOUNTANT", "STUDENT", "PARENT"] },
  "accounts": { label: "Accounts & Reports", roles: ["ADMIN", "ACCOUNTANT"] },
  "certificates": { label: "Certificates & TC", roles: ["PRINCIPAL", "ADMIN", "STUDENT", "PARENT"] },
  "documents": { label: "Documents Vault", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "TEACHER"] },
  "transport": { label: "Transport & Bus", roles: ["ADMIN", "ACCOUNTANT", "STUDENT", "PARENT"] },
  "library": { label: "Library", roles: ["PRINCIPAL", "ADMIN", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"] },
  "front-office": { label: "Front Office & Holidays", roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"] },
  "hr": { label: "Staff HR & Payroll", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "TEACHER"] },
  "announcements": { label: "Announcements", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"] },
  "tools": { label: "JAC & Fee Calculators", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"] },
  "guide": { label: "User Guide", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"] },
  "audit": { label: "Activity Logs", roles: ["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER", "LIBRARIAN"] },
  "migration": { label: "Register Migration (OCR)", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT"] },
  "settings": { label: "School Settings", roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"] },
  "health": { label: "API & System Health", roles: ["ADMIN"] },
} satisfies Record<string, { label: string; roles: UserRole[] }>;
export type ModuleKey = keyof typeof modules;
export const configurable = (role: UserRole) =>
  (Object.keys(modules) as ModuleKey[]).filter(key =>
    !["", "settings", "guide", "accounts"].includes(key) && role !== "ADMIN" &&
    (modules[key].roles as UserRole[]).includes(role));

export function canOpen(user: { role: UserRole; blockedModules?: string }, key: ModuleKey) {
  return (modules[key].roles as UserRole[]).includes(user.role) &&
    (!key || !user.blockedModules?.split(",").includes(key === "accounts" ? "fees" : key));
}
