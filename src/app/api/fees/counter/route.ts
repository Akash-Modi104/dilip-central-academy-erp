import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { invoiceNetPayable } from "@/lib/format";
import { jsonError, jsonOk, requireSession } from "@/lib/api-utils";
import { r2 } from "@/lib/fee-ledger";

// Light endpoints for the Quick Collect counter: student search, and one student's dues.
export async function GET(request: NextRequest) {
  const { errorResponse } = await requireSession(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;
  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  const studentId = request.nextUrl.searchParams.get("studentId") || "";

  try {
    if (studentId) {
      const student = await prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { name: true } }, classroom: { select: { name: true } }, transportRoute: { select: { routeCode: true } } },
      });
      if (!student) return jsonError("Student not found.", 404);
      const invoices = await prisma.invoice.findMany({
        where: { studentId, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } },
        include: { items: { select: { head: true, amount: true } } },
        orderBy: { dueDate: "asc" },
      });
      const dues = invoices
        .map((inv) => ({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          title: inv.title,
          dueDate: inv.dueDate,
          status: inv.status,
          amount: inv.amount,
          discount: inv.discount,
          lateFine: inv.lateFine,
          paid: inv.paidAmount,
          balance: r2(invoiceNetPayable(inv) - inv.paidAmount),
          items: inv.items,
        }))
        .filter((d) => d.balance > 0);
      const lastPayment = await prisma.payment.findFirst({
        where: { invoice: { studentId }, status: "ACTIVE" },
        orderBy: { paidAt: "desc" },
        select: { receiptNo: true, amount: true, paidAt: true, method: true },
      });
      return jsonOk({
        student: {
          id: student.id,
          name: student.user.name,
          admissionNo: student.admissionNo,
          rollNumber: student.rollNumber,
          className: student.classroom?.name || "—",
          fatherName: student.fatherName,
          phone: student.guardianPhone,
          bus: student.transportRoute?.routeCode || null,
          wallet: student.advanceCredit,
          status: student.enrollmentStatus,
        },
        dues,
        totalDue: r2(dues.reduce((t, d) => t + d.balance, 0)),
        lastPayment,
      });
    }

    if (q.length < 2) return jsonOk({ results: [] });
    const digits = q.replace(/\D/g, "");
    const results = await prisma.studentProfile.findMany({
      where: {
        OR: [
          { user: { name: { contains: q } } },
          { admissionNo: { contains: q.toUpperCase() } },
          { rollNumber: { contains: q.toUpperCase() } },
          { fatherName: { contains: q } },
          ...(digits.length >= 4 ? [{ guardianPhone: { contains: digits.slice(-5) } }] : []),
        ],
      },
      include: { user: { select: { name: true } }, classroom: { select: { name: true } } },
      take: 12,
      orderBy: { admissionNo: "asc" },
    });
    return jsonOk({
      results: results.map((s) => ({
        id: s.id,
        name: s.user.name,
        admissionNo: s.admissionNo,
        className: s.classroom?.name || "—",
        fatherName: s.fatherName,
        status: s.enrollmentStatus,
      })),
    });
  } catch (err) {
    console.error("GET /api/fees/counter error:", err);
    return jsonError("Search failed.", 500);
  }
}
