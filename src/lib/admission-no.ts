import { prisma } from "./prisma";

/** Next human-readable admission application number, e.g. APP-2026-0007 */
export async function nextApplicationNo(): Promise<string> {
  const prefix = `APP-${new Date().getFullYear()}-`;
  const last = await prisma.admissionApplication.findFirst({
    where: { applicationNo: { startsWith: prefix } },
    orderBy: { applicationNo: "desc" },
    select: { applicationNo: true },
  });
  const nextSeq = (parseInt(last?.applicationNo?.slice(prefix.length) || "0", 10) || 0) + 1;
  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}
