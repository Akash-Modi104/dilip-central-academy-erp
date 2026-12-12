import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";

const [database, output] = process.argv.slice(2);
if (!database?.startsWith("/") || !output?.startsWith("/")) {
  throw new Error("An absolute SQLite snapshot path and a new output path are required.");
}
const prisma = new PrismaClient({ datasourceUrl: `file:${database}` });

try {
  const [
    schoolConfig, students, invoices, payments, expenses, attendance, grades, teachers, payroll, auditLogs,
  ] = await Promise.all([
    prisma.schoolConfig.findUnique({ where: { id: "default" } }),
    prisma.studentProfile.findMany({
      include: { user: { select: { name: true, email: true } }, classroom: true, transportRoute: true },
    }),
    prisma.invoice.findMany({ include: { items: true } }),
    prisma.payment.findMany(),
    prisma.expenseRecord.findMany(),
    prisma.attendance.findMany(),
    prisma.grade.findMany(),
    prisma.teacherProfile.findMany({ include: { user: { select: { name: true, email: true } } } }),
    prisma.payrollRecord.findMany(),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" } }),
  ]);
  const payload = {
    exportedAt: new Date().toISOString(),
    schoolConfig, students, invoices, payments, expenses, attendance, grades, teachers, payroll, auditLogs,
  };
  await writeFile(output, gzipSync(JSON.stringify(payload), { level: 9 }), { mode: 0o600, flag: "wx" });
} finally {
  await prisma.$disconnect();
}
