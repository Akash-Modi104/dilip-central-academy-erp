import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate, invoiceNetPayable } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";
import { withCurrentFeeReminderMessage } from "@/lib/fee-reminders";

function buildMessage(opts: {
  schoolName: string;
  studentName: string;
  invoiceNo: string;
  title: string;
  balance: number;
  dueDate: string;
  templateType: string;
  language: string;
}) {
  const amt = formatCurrency(opts.balance);
  const dt = formatDate(opts.dueDate);

  if (opts.language === "HI") {
    if (opts.templateType === "FINAL_NOTICE") {
      return `अंतिम शुल्क सूचना (${opts.schoolName}): विद्यार्थी ${opts.studentName} के चालान ${opts.invoiceNo} (${opts.title}) की बकाया राशि ${amt} (देय तिथि ${dt}) है। कृपया विद्यालय के शुल्क काउंटर पर शीघ्र भुगतान करें।`;
    }
    if (opts.templateType === "OVERDUE_1") {
      return `शुल्क अनुस्मारक (${opts.schoolName}): ${opts.studentName} के चालान ${opts.invoiceNo} की राशि ${amt} देय तिथि ${dt} के बाद लंबित है। कृपया विद्यालय के शुल्क काउंटर पर शीघ्र भुगतान करें।`;
    }
    return `नमस्ते अभिभावक, ${opts.schoolName} से सूचना: ${opts.studentName} के चालान ${opts.invoiceNo} (${opts.title}) की राशि ${amt} है। भुगतान की अंतिम तिथि ${dt} है। कृपया समय रहते विद्यालय के शुल्क काउंटर पर भुगतान करें।`;
  }

  if (opts.templateType === "FINAL_NOTICE") {
    return `FINAL FEE NOTICE from ${opts.schoolName}: Invoice ${opts.invoiceNo} (${opts.title}) for ${opts.studentName} has an overdue balance of ${amt} (due ${dt}). Please pay at the school fee counter as soon as possible to avoid further late fees.`;
  }
  if (opts.templateType === "OVERDUE_1") {
    return `Overdue Fee Reminder from ${opts.schoolName}: Invoice ${opts.invoiceNo} (${opts.title}) for ${opts.studentName} has a pending balance of ${amt} (was due ${dt}). Please pay at the school fee counter.`;
  }
  return `Dear Parent, Fee Reminder from ${opts.schoolName}: Invoice ${opts.invoiceNo} (${opts.title}) for ${opts.studentName} has a balance due of ${amt} (due ${dt}). Please pay at the school fee counter by the due date.`;
}

function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export async function GET() {
  const { session, errorResponse } = await forModule("fees")([
    "ADMIN",
    "ACCOUNTANT",
    "STUDENT",
    "PARENT",
  ]);
  if (errorResponse) return errorResponse;

  try {
    let where: Record<string, unknown> = {};
    if (session.role === "STUDENT") {
      where = { studentId: session.studentProfileId ?? "__none__" };
    } else if (session.role === "PARENT") {
      where = { studentId: { in: session.childIds } };
    }

    const reminders = await prisma.feeReminder.findMany({
      where,
      include: {
        invoice: { select: { invoiceNo: true, title: true, status: true } },
        student: { include: { user: { select: { name: true } } } },
      },
      orderBy: { sentAt: "desc" },
      take: 30,
    });

    return jsonOk({ reminders: reminders.map(withCurrentFeeReminderMessage) });
  } catch (err) {
    console.error("GET /api/fees/reminders error:", err);
    return jsonError("Failed to fetch fee reminders.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")([
    "ADMIN",
    "ACCOUNTANT",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    if (body.invoiceId !== undefined && body.invoiceId !== null && typeof body.invoiceId !== "string") {
      return jsonError("Invalid invoiceId.", 400);
    }
    const invoiceId = typeof body.invoiceId === "string" && body.invoiceId.trim() ? body.invoiceId.trim() : null;
    const scopeRaw = typeof body.scope === "string" ? body.scope.toUpperCase() : "";
    if (!invoiceId && !["ALL", "OVERDUE"].includes(scopeRaw)) {
      return jsonError("Specify invoiceId or scope ('ALL' or 'OVERDUE').", 400);
    }
    const channel = typeof body.channel === "string" && body.channel.trim() ? body.channel.trim() : "PORTAL_WHATSAPP";
    const scope = scopeRaw || "ALL";
    let templateType = typeof body.templateType === "string" ? body.templateType : "";
    const language = typeof body.language === "string" && body.language.trim() ? body.language.trim() : "EN";

    const schoolConfig = await prisma.schoolConfig.findUnique({
      where: { id: "default" },
    });
    const schoolName =
      schoolConfig?.schoolName || "Dilip Central Academy";

    const invoices = await prisma.invoice.findMany({
      where: invoiceId
        ? { id: invoiceId }
        : { status: { in: scope === "OVERDUE" ? ["OVERDUE"] : ["UNPAID", "PARTIAL", "OVERDUE"] } },
      include: {
        student: {
          include: {
            user: { select: { name: true, email: true, phone: true } },
            parent: {
              include: {
                user: { select: { name: true, email: true, phone: true } },
              },
            },
          },
        },
      },
    });

    if (invoiceId && invoices.length === 0) {
      return jsonError("Invoice not found.", 404);
    }
    if (invoiceId && ["VOID", "WAIVED"].includes(invoices[0].status)) {
      return jsonError(
        `Cannot send a fee reminder for a ${invoices[0].status.toLowerCase()} invoice.`,
        400
      );
    }

    // one invoice: pick the message type from how late it is
    if (!templateType) {
      const inv = invoices[0];
      const late = inv ? Math.floor((Date.now() - new Date(inv.dueDate).getTime()) / 86400000) : 0;
      templateType = late > 30 ? "FINAL_NOTICE" : late > 0 ? "OVERDUE_1" : "POLITE_DUE";
    }
    const pendingInvoices = invoices.filter(
      (inv) => invoiceNetPayable(inv) - inv.paidAmount > 0
    );

    if (pendingInvoices.length === 0) {
      return jsonError("No unpaid or pending fee invoices to remind.", 400);
    }

    const created = await prisma.$transaction(
      pendingInvoices.map((inv) => {
        const balance = invoiceNetPayable(inv) - inv.paidAmount;
        const parentName =
          inv.student.parent?.user.name ||
          inv.student.guardianName ||
          inv.student.user.name;
        const contact =
          inv.student.parent?.user.phone ||
          inv.student.guardianPhone ||
          inv.student.user.phone ||
          "";
        const phoneNormalized = contact ? normalizeIndianPhone(contact) : null;
        const recipient = `${parentName}${contact ? ` (${contact})` : ""}`;

        const message = buildMessage({
          schoolName,
          studentName: inv.student.user.name,
          invoiceNo: inv.invoiceNo,
          title: inv.title,
          balance,
          dueDate: inv.dueDate,
          templateType,
          language,
        });

        return prisma.feeReminder.create({
          data: {
            invoiceId: inv.id,
            studentId: inv.studentId,
            recipient,
            phone: phoneNormalized,
            channel,
            templateType,
            language,
            message,
            sentById: session.id,
          },
          include: {
            invoice: { select: { invoiceNo: true, title: true, status: true } },
            student: { include: { user: { select: { name: true } } } },
          },
        });
      })
    );

    await recordAudit(
      session,
      "FEE_REMINDER_SENT",
      "FeeReminder",
      invoiceId,
      `Prepared ${created.length} fee reminder(s) [${language}/${templateType}] for WhatsApp sending.`
    );

    const first = created[0];
    const whatsappUrl = first.phone
      ? `https://wa.me/${first.phone}?text=${encodeURIComponent(first.message)}`
      : null;

    return jsonOk(
      {
        count: created.length,
        reminders: created,
        latestMessage: first.message,
        whatsappUrl,
      },
      201
    );
  } catch (err) {
    console.error("POST /api/fees/reminders error:", err);
    return jsonError("Failed to send fee reminder.", 500);
  }
}


// Staff clicked the WhatsApp link and sent it: mark the reminder as sent
export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = await forModule("fees")(["ADMIN", "ACCOUNTANT"]);
  if (errorResponse) return errorResponse;
  const body = await request.json().catch(() => ({}));
  const id = String(body.id || "");
  const reminder = await prisma.feeReminder.findUnique({
    where: { id },
    select: { deliveryStatus: true, message: true },
  });
  if (!reminder) return jsonError("Reminder not found.", 404);
  if (reminder.deliveryStatus === "TO_SEND") {
    const upd = await prisma.feeReminder.updateMany({
      where: { id, deliveryStatus: "TO_SEND" },
      data: {
        deliveryStatus: "SENT_WHATSAPP",
        deliveryNote: `Sent on WhatsApp by ${session.name}`,
        message: withCurrentFeeReminderMessage(reminder).message,
      },
    });
    if (upd.count > 0) {
      await recordAudit(
        session,
        "FEE_REMINDER_MARKED_SENT",
        "FeeReminder",
        id,
        `Confirmed WhatsApp fee reminder delivered (${id}).`,
        {
          operation: "UPDATE",
          before: { deliveryStatus: "TO_SEND" },
          after: { deliveryStatus: "SENT_WHATSAPP", sentBy: session.name },
        }
      );
    }
  }
  return jsonOk({ ok: true });
}
