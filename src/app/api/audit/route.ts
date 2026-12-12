import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, requireSession } from "@/lib/api-utils";
import { todayISO } from "@/lib/format";
import { isISODate } from "@/lib/money";
import { toCsv } from "@/lib/zip";

const MONEY_ENTITIES = [
  "Invoice",
  "Payment",
  "ExpenseRecord",
  "PayrollRecord",
  "FeeStructure",
  "FeeApproval",
  "Refund",
  "BankDeposit",
  "FeeReminder",
  "CautionDeposit",
  "FeeCatalogItem",
  "RegisterScanBatch",
  "Backup",
];
const PRINCIPAL_HIDDEN_ACTIONS = ["FEE_RULES_UPDATED", "FEE_REMINDER_SENT"];

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["ADMIN", "PRINCIPAL"]);
  if (errorResponse) return errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim().slice(0, 120);
    const entity = (sp.get("entity") || "").trim();
    const actorRole = (sp.get("role") || "").trim().toUpperCase();
    const operation = (sp.get("operation") || "").trim().toUpperCase();
    const from = (sp.get("from") || "").trim();
    const to = (sp.get("to") || "").trim();
    const format = sp.get("format") || "";
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(sp.get("pageSize") || "40", 10) || 40));

    const andConditions: Array<Record<string, unknown>> = [];
    if (session.role === "PRINCIPAL") {
      andConditions.push({ entity: { notIn: MONEY_ENTITIES } });
      andConditions.push({ action: { notIn: PRINCIPAL_HIDDEN_ACTIONS } });
    }
    if (entity && entity !== "ALL") {
      andConditions.push({ entity });
    }
    if (actorRole && actorRole !== "ALL") {
      andConditions.push({ actorRole });
    }
    if (operation && operation !== "ALL") {
      andConditions.push({ operation });
    }
    if (isISODate(from)) {
      andConditions.push({ createdAt: { gte: new Date(`${from}T00:00:00.000+05:30`) } });
    }
    if (isISODate(to)) {
      andConditions.push({ createdAt: { lte: new Date(`${to}T23:59:59.999+05:30`) } });
    }
    if (search) {
      andConditions.push({
        OR: [
          { actorName: { contains: search } },
          { action: { contains: search } },
          { entity: { contains: search } },
          { details: { contains: search } },
          { changesSummary: { contains: search } },
          { entityId: { contains: search } },
        ],
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};
    const scopeWhere =
      session.role === "PRINCIPAL"
        ? { entity: { notIn: MONEY_ENTITIES }, action: { notIn: PRINCIPAL_HIDDEN_ACTIONS } }
        : {};

    const todayStart = new Date(`${todayISO()}T00:00:00.000+05:30`);
    const exporting = format === "csv";

    const [total, logs, entityGroups, todayCount, securityCount, schoolConfig] =
      await Promise.all([
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: exporting ? 0 : (page - 1) * pageSize,
          take: exporting ? 2000 : pageSize,
        }),
        prisma.auditLog.findMany({
          where: scopeWhere,
          distinct: ["entity"],
          select: { entity: true },
          orderBy: { entity: "asc" },
        }),
        prisma.auditLog.count({
          where: { ...scopeWhere, createdAt: { gte: todayStart } },
        }),
        prisma.auditLog.count({
          where: {
            ...scopeWhere,
            OR: [
              { action: { contains: "PASSWORD" } },
              { action: { contains: "LOGIN" } },
              { action: { contains: "USER" } },
              { action: { contains: "BACKUP" } },
              { action: { contains: "RESTORE" } },
              { action: { contains: "SIGNATURE" } },
            ],
          },
        }),
        prisma.schoolConfig.findUnique({
          where: { id: "default" },
          select: { schoolName: true },
        }),
      ]);

    if (exporting) {
      const csv = toCsv(
        ["Timestamp", "Actor", "Role", "Op", "Action", "Module/Entity", "Record ID", "Details", "Field Changes", "IP"],
        logs.map((l) => [
          l.createdAt.toISOString(),
          l.actorName,
          l.actorRole,
          l.operation,
          l.action,
          l.entity,
          l.entityId || "",
          l.details,
          l.changesSummary || "",
          l.ipAddress || "",
        ])
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="security-audit-logs.csv"',
        },
      });
    }

    return jsonOk({
      logs,
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      entities: entityGroups.map((g) => g.entity).filter(Boolean),
      schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
      stats: {
        totalFiltered: total,
        todayCount,
        securityCount,
      },
    });
  } catch (err) {
    console.error("GET /api/audit error:", err);
    return jsonError("Failed to fetch audit logs.", 500);
  }
}
