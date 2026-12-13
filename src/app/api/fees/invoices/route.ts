import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, forModule } from "@/lib/api-utils";
import { withCurrentFeeReminderMessage } from "@/lib/fee-reminders";

const INCLUDE = {
  student: {
    include: {
      user: { select: { name: true, email: true } },
      classroom: true,
      transportRoute: true,
    },
  },
  items: true,
  payments: { orderBy: { paidAt: "desc" as const } },
  reminders: { orderBy: { sentAt: "desc" as const }, take: 1 },
} satisfies Prisma.InvoiceInclude;

function withCurrentInvoiceReminders(invoice: Prisma.InvoiceGetPayload<{ include: typeof INCLUDE }>) {
  return { ...invoice, reminders: invoice.reminders.map(withCurrentFeeReminderMessage) };
}

// Server-side search + paging for invoices (never sends the whole table).
//   ?q=<name | admission no | invoice no | receipt no | phone>&status=&classroomId=&month=YYYY-MM&page=1&pageSize=25
//   ?studentId=<id>  -> that student's profile + all their invoices (for the counters and fee card)
export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT", "STUDENT", "PARENT"]);
  if (errorResponse) return errorResponse;
  const sp = request.nextUrl.searchParams;

  try {
    // Students/parents only ever see their own invoices
    const ownScope: Prisma.InvoiceWhereInput | null =
      session.role === "STUDENT"
        ? { studentId: session.studentProfileId ?? "__none__" }
        : session.role === "PARENT"
        ? { studentId: { in: session.childIds } }
        : null;

    const studentId = sp.get("studentId");
    if (studentId) {
      if (ownScope && session.role === "STUDENT" && studentId !== session.studentProfileId) return jsonError("Forbidden.", 403);
      if (ownScope && session.role === "PARENT" && !session.childIds.includes(studentId)) return jsonError("Forbidden.", 403);
      const [student, invoices] = await Promise.all([
        prisma.studentProfile.findUnique({
          where: { id: studentId },
          include: { user: { select: { name: true, email: true } }, classroom: true, transportRoute: true },
        }),
        prisma.invoice.findMany({ where: { studentId }, include: INCLUDE, orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }] }),
      ]);
      if (!student) return jsonError("Student not found.", 404);
      return jsonOk({ student, invoices: invoices.map(withCurrentInvoiceReminders) });
    }

    const page = Math.max(1, Number(sp.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize")) || 25));
    const q = (sp.get("q") || "").trim();
    const status = sp.get("status") || "";
    const classroomId = sp.get("classroomId") || "";
    const month = sp.get("month") || "";

    const and: Prisma.InvoiceWhereInput[] = [];
    if (ownScope) and.push(ownScope);
    if (status === "TC_DUES") {
      if (ownScope) return jsonError("Forbidden.", 403);
      and.push({ student: { enrollmentStatus: "TC_ISSUED" }, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } });
    } else if (status && status !== "ALL") and.push({ status });
    if (classroomId) and.push({ student: { classroomId } });
    if (/^\d{4}-\d{2}$/.test(month)) and.push({ OR: [{ billingMonth: month }, { dueDate: { startsWith: month } }] });
    if (q) {
      const upper = q.toUpperCase();
      const digits = q.replace(/\D/g, "");
      and.push({
        OR: [
          { student: { user: { name: { contains: q } } } },
          { student: { admissionNo: { contains: upper } } },
          { student: { fatherName: { contains: q } } },
          { student: { classroom: { name: { contains: q } } } },
          { invoiceNo: { contains: upper } },
          { title: { contains: q } },
          { payments: { some: { receiptNo: { contains: upper } } } },
          ...(digits.length >= 5 ? [{ student: { guardianPhone: { contains: digits.slice(-5) } } }] : []),
        ],
      });
    }
    const where: Prisma.InvoiceWhereInput = and.length ? { AND: and } : {};

    // Most recent activity first: invoices you just collected on appear at the top
    const [total, rows] = await Promise.all([
      prisma.invoice.count({ where }),
      prisma.invoice.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ updatedAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return jsonOk({ invoices: rows.map(withCurrentInvoiceReminders), total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) });
  } catch (err) {
    console.error("GET /api/fees/invoices error:", err);
    return jsonError("Failed to load invoices.", 500);
  }
}
