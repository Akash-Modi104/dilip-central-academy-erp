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
const STAFF_ROLES = ["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER", "LIBRARIAN"] as const;

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireSession([...STAFF_ROLES]);
  if (errorResponse) return errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim().slice(0, 120);
    const entity = (sp.get("entity") || "").trim();
    const actorRole = (sp.get("role") || "").trim().toUpperCase();
    const actorId = (sp.get("actorId") || "").trim();
    const operation = (sp.get("operation") || "").trim().toUpperCase();
    const riskLevel = (sp.get("riskLevel") || "").trim().toUpperCase();
    const ipFilter = (sp.get("ip") || "").trim().slice(0, 64);
    const systemFilter = (sp.get("system") || "").trim().slice(0, 80);
    const from = (sp.get("from") || "").trim();
    const to = (sp.get("to") || "").trim();
    const summaryDate = isISODate(sp.get("summaryDate") || "") ? String(sp.get("summaryDate")) : todayISO();
    const format = sp.get("format") || "";
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(sp.get("pageSize") || "40", 10) || 40));

    // Zero-Trust Role Scope:
    // - ADMIN: Master Surveillance Log across ALL staff, failed logins, IPs, systems & financial events
    // - PRINCIPAL: Own logs + Teachers & Librarians' non-money academic/ops logs
    // - ACCOUNTANT / TEACHER / LIBRARIAN: Strictly OWN activity + failed login attempts targeting own ID
    let roleScopeWhere: Record<string, unknown> = {};
    if (session.role === "PRINCIPAL") {
      roleScopeWhere = {
        AND: [
          {
            OR: [
              { actorId: session.id },
              { AND: [{ actorRole: { in: ["TEACHER", "LIBRARIAN"] } }, { entity: { notIn: MONEY_ENTITIES } }] },
              { AND: [{ action: "LOGIN_FAILED" }, { entityId: session.id }] },
            ],
          },
          { action: { notIn: PRINCIPAL_HIDDEN_ACTIONS } },
        ],
      };
    } else if (session.role !== "ADMIN") {
      roleScopeWhere = {
        OR: [
          { actorId: session.id },
          { AND: [{ action: "LOGIN_FAILED" }, { entityId: session.id }] },
        ],
      };
    }

    const andConditions: Array<Record<string, unknown>> = [];
    if (Object.keys(roleScopeWhere).length > 0) andConditions.push(roleScopeWhere);

    if (entity && entity !== "ALL") andConditions.push({ entity });
    if (actorRole && actorRole !== "ALL") andConditions.push({ actorRole });
    if (actorId && actorId !== "ALL") {
      andConditions.push({ OR: [{ actorId }, { AND: [{ action: "LOGIN_FAILED" }, { entityId: actorId }] }] });
    }
    if (operation && operation !== "ALL") andConditions.push({ operation });
    if (riskLevel && riskLevel !== "ALL") andConditions.push({ riskLevel });
    if (ipFilter) andConditions.push({ ipAddress: { contains: ipFilter } });
    if (systemFilter) andConditions.push({ systemName: { contains: systemFilter } });
    if (isISODate(from)) andConditions.push({ createdAt: { gte: new Date(`${from}T00:00:00.000+05:30`) } });
    if (isISODate(to)) andConditions.push({ createdAt: { lte: new Date(`${to}T23:59:59.999+05:30`) } });

    if (search) {
      andConditions.push({
        OR: [
          { actorName: { contains: search } },
          { action: { contains: search } },
          { entity: { contains: search } },
          { details: { contains: search } },
          { changesSummary: { contains: search } },
          { ipAddress: { contains: search } },
          { systemName: { contains: search } },
          { entityId: { contains: search } },
        ],
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};
    const dayStart = new Date(`${summaryDate}T00:00:00.000+05:30`);
    const dayEnd = new Date(`${summaryDate}T23:59:59.999+05:30`);
    const exporting = format === "csv";

    const staffUserWhere =
      session.role === "ADMIN"
        ? { role: { in: [...STAFF_ROLES] } }
        : session.role === "PRINCIPAL"
        ? { OR: [{ id: session.id }, { role: { in: ["TEACHER", "LIBRARIAN"] } }] }
        : { id: session.id };

    const [
      total,
      logs,
      entityGroups,
      todayCount,
      securityCount,
      highRiskCount,
      dayLogs,
      staffUsers,
      schoolConfig,
    ] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: exporting ? 0 : (page - 1) * pageSize,
        take: exporting ? 2000 : pageSize,
      }),
      prisma.auditLog.findMany({
        where: roleScopeWhere,
        distinct: ["entity"],
        select: { entity: true },
        orderBy: { entity: "asc" },
      }),
      prisma.auditLog.count({
        where: {
          ...(Object.keys(roleScopeWhere).length > 0 ? roleScopeWhere : {}),
          createdAt: { gte: new Date(`${todayISO()}T00:00:00.000+05:30`) },
        },
      }),
      prisma.auditLog.count({
        where: {
          ...(Object.keys(roleScopeWhere).length > 0 ? roleScopeWhere : {}),
          OR: [
            { action: { contains: "PASSWORD" } },
            { action: { contains: "LOGIN" } },
            { action: { contains: "LOGOUT" } },
            { action: { contains: "USER" } },
            { action: { contains: "BACKUP" } },
            { action: { contains: "RESTORE" } },
            { action: { contains: "SIGNATURE" } },
          ],
        },
      }),
      prisma.auditLog.count({
        where: {
          ...(Object.keys(roleScopeWhere).length > 0 ? roleScopeWhere : {}),
          riskLevel: "HIGH",
        },
      }),
      prisma.auditLog.findMany({
        where: {
          ...(Object.keys(roleScopeWhere).length > 0 ? roleScopeWhere : {}),
          createdAt: { gte: dayStart, lte: dayEnd },
        },
        select: {
          actorId: true,
          actorName: true,
          actorRole: true,
          action: true,
          entityId: true,
          ipAddress: true,
          systemName: true,
          riskLevel: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 4000,
      }),
      prisma.user.findMany({
        where: staffUserWhere,
        select: { id: true, name: true, email: true, role: true, isActive: true, lastLoginAt: true },
        orderBy: [{ role: "asc" }, { name: "asc" }],
      }),
      prisma.schoolConfig.findUnique({ where: { id: "default" }, select: { schoolName: true } }),
    ]);

    if (exporting) {
      const csv = toCsv(
        ["Timestamp (IST)", "Actor", "Role", "Risk", "Op", "Action", "Module/Entity", "Record ID", "IP Address", "System / Device", "Details", "Field Changes"],
        logs.map((l) => [
          new Date(l.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" }),
          l.actorName,
          l.actorRole,
          l.riskLevel,
          l.operation,
          l.action,
          l.entity,
          l.entityId || "",
          l.ipAddress || "",
          l.systemName || l.userAgent || "",
          l.details,
          l.changesSummary || "",
        ])
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="activity-surveillance-${todayISO()}.csv"`,
        },
      });
    }

    // Aggregate per-user Daily Presence & Surveillance Metrics ("how many times logged in / live today / IPs / systems")
    type DayStats = {
      userId: string;
      name: string;
      email: string;
      role: string;
      isActive: boolean;
      lastLoginAt: string | null;
      loginsToday: number;
      actionsToday: number;
      highRiskToday: number;
      failedLoginsToday: number;
      firstActivityAt: string | null;
      lastActivityAt: string | null;
      ips: string[];
      systems: string[];
      multiDeviceFlag: boolean;
    };
    const byUser = new Map<string, DayStats>();
    for (const u of staffUsers) {
      byUser.set(u.id, {
        userId: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
        loginsToday: 0,
        actionsToday: 0,
        highRiskToday: 0,
        failedLoginsToday: 0,
        firstActivityAt: null,
        lastActivityAt: null,
        ips: [],
        systems: [],
        multiDeviceFlag: false,
      });
    }
    const ipSets = new Map<string, Set<string>>();
    const sysSets = new Map<string, Set<string>>();
    for (const dl of dayLogs) {
      if (dl.action === "LOGIN_FAILED" && dl.entityId && byUser.has(dl.entityId)) {
        const s = byUser.get(dl.entityId)!;
        s.failedLoginsToday += 1;
        continue;
      }
      if (!dl.actorId || !byUser.has(dl.actorId)) continue;
      const s = byUser.get(dl.actorId)!;
      s.actionsToday += 1;
      if (dl.action === "LOGIN") s.loginsToday += 1;
      if (dl.riskLevel === "HIGH") s.highRiskToday += 1;
      const iso = dl.createdAt.toISOString();
      if (!s.firstActivityAt) s.firstActivityAt = iso;
      s.lastActivityAt = iso;
      if (dl.ipAddress) {
        if (!ipSets.has(dl.actorId)) ipSets.set(dl.actorId, new Set());
        ipSets.get(dl.actorId)!.add(dl.ipAddress);
      }
      if (dl.systemName) {
        if (!sysSets.has(dl.actorId)) sysSets.set(dl.actorId, new Set());
        sysSets.get(dl.actorId)!.add(dl.systemName);
      }
    }
    for (const [uid, s] of byUser) {
      s.ips = Array.from(ipSets.get(uid) || []);
      s.systems = Array.from(sysSets.get(uid) || []);
      s.multiDeviceFlag = s.ips.length > 1 || s.systems.length > 1;
    }

    const staffSummary = Array.from(byUser.values()).sort(
      (a, b) => b.highRiskToday - a.highRiskToday || b.actionsToday - a.actionsToday || a.name.localeCompare(b.name)
    );

    return jsonOk({
      logs,
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      entities: entityGroups.map((g) => g.entity).filter(Boolean),
      actors: staffUsers.map((u) => ({ id: u.id, name: u.name, role: u.role })),
      scopeMode:
        session.role === "ADMIN"
          ? "MASTER_ALL_STAFF"
          : session.role === "PRINCIPAL"
          ? "ACADEMIC_TEAM_AND_SELF"
          : "PERSONAL_ONLY",
      summaryDate,
      staffSummary,
      schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
      stats: {
        totalFiltered: total,
        todayCount,
        securityCount,
        highRiskCount,
      },
    });
  } catch (err) {
    console.error("GET /api/audit error:", err);
    return jsonError("Failed to fetch activity logs.", 500);
  }
}
