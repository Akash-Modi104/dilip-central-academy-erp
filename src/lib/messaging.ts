// Free reminder delivery only — no paid SMS/WhatsApp services.
//  1. Email, if the school has set up its own (free) SMTP sender, e.g. a Gmail app password, and the parent has an email.
//  2. Otherwise a ready-made WhatsApp click-to-chat link (wa.me): staff click it, WhatsApp opens with the message typed,
//     and they press Send. Costs nothing.
import { mailConfigured, sendMail } from "./mailer";

/** 10-digit Indian mobile -> 91XXXXXXXXXX, else null */
export function toIntlPhone(raw: string | null | undefined): string | null {
  const d = String(raw || "").replace(/\D/g, "");
  const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(ten) ? `91${ten}` : null;
}

export function whatsappLink(phone: string | null, message: string): string | null {
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : null;
}

export type Delivery = { status: "EMAILED" | "TO_SEND"; note: string };

export async function deliverReminder(email: string | null | undefined, subject: string, message: string): Promise<Delivery> {
  if (email && mailConfigured() && /@/.test(email) && !/@school\.edu\.in$/.test(email)) {
    const ok = await sendMail(email, subject, message);
    if (ok) return { status: "EMAILED", note: `Emailed to ${email}` };
  }
  return { status: "TO_SEND", note: "Send from the WhatsApp link" };
}
