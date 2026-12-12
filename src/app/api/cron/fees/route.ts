import { NextRequest } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { todayISO } from "@/lib/format";
import { jsonError, jsonOk } from "@/lib/api-utils";
import { recordAudit } from "@/lib/audit";
import { runLateFines, runMonthlyInvoices, runReminders } from "@/lib/fee-jobs";

// Called once a night by the server's systemd timer (see deploy-vps.sh) with the CRON_SECRET header.
// Each job runs only if its switch is ON in Settings, and at most once per day / month (JobRun log).
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const given = request.headers.get("x-cron-secret") || "";
  const ok =
    secret.length >= 16 &&
    given.length === secret.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return jsonError("Forbidden.", 403);

  const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" } });
  if (!cfg) return jsonOk({ skipped: "no school config" });
  const today = todayISO();
  const ym = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  const admin = await prisma.user.findFirst({ where: { role: { in: ["PRINCIPAL", "ADMIN"] }, isActive: true }, select: { id: true } });
  const results: Record<string, unknown> = {};

  async function once(job: string, runKey: string, fn: () => Promise<unknown>) {
    const exists = await prisma.jobRun.findUnique({ where: { runKey } });
    if (exists) {
      results[job] = "already ran";
      return;
    }
    const r = await fn();
    await prisma.jobRun.create({ data: { job, runKey, result: JSON.stringify(r) } });
    results[job] = r;
    await recordAudit(null, `AUTO_${job}`, "Invoice", null, `Automatic ${job.toLowerCase().replace("_", " ")}: ${JSON.stringify(r)}`);
  }

  if (cfg.autoInvoiceEnabled && day >= cfg.autoInvoiceDay) {
    await once("AUTO_INVOICE", `AUTO_INVOICE:${ym}`, () => runMonthlyInvoices(ym));
  } else results.AUTO_INVOICE = cfg.autoInvoiceEnabled ? `waiting for day ${cfg.autoInvoiceDay}` : "off";

  if (cfg.autoLateFineEnabled) await once("LATE_FINES", `LATE_FINES:${today}`, () => runLateFines());
  else results.LATE_FINES = "off";

  if (cfg.autoReminderEnabled && admin) await once("REMINDERS", `REMINDERS:${today}`, () => runReminders(admin.id));
  else results.REMINDERS = "off";

  return jsonOk({ date: today, results });
}
