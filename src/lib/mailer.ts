import nodemailer from "nodemailer";

/** True when SMTP is configured (SMTP_HOST, SMTP_USER, SMTP_PASS in /etc/school-erp.env). */
export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export async function sendMail(
  to: string,
  subject: string,
  text: string,
  html?: string,
  attachments?: MailAttachment[]
): Promise<boolean> {
  if (!mailConfigured()) return false;
  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text,
      html,
      attachments,
    });
    return true;
  } catch (err) {
    console.error("sendMail failed:", err);
    return false;
  }
}
