import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJsonBody, forModule } from "@/lib/api-utils";
import { todayISO } from "@/lib/format";
import { isISODate } from "@/lib/money";
import { toCsv } from "@/lib/zip";
import { buildSystemName, recordAudit } from "@/lib/audit";
import { runFraudDetectionEngine } from "@/lib/fraud-engine";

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
  const { session, errorResponse } = await forModule("audit")([...STAFF_ROLES]);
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
    const scope = (sp.get("scope") || "important").trim().toLowerCase();
    const summaryDate = isISODate(sp.get("summaryDate") || "") ? String(sp.get("summaryDate")) : todayISO();
    const format = sp.get("format") || "";
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(sp.get("pageSize") || "40", 10) || 40));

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

    if (session.role === "ADMIN") {
      if (entity && entity !== "ALL") andConditions.push({ entity });
      if (actorRole && actorRole !== "ALL") andConditions.push({ actorRole });
      if (actorId && actorId !== "ALL") {
        andConditions.push({ OR: [{ actorId }, { AND: [{ action: "LOGIN_FAILED" }, { entityId: actorId }] }] });
      }
      if (operation && operation !== "ALL") andConditions.push({ operation });
      if (riskLevel && riskLevel !== "ALL") andConditions.push({ riskLevel });
      if (ipFilter) andConditions.push({ ipAddress: { contains: ipFilter } });
      if (systemFilter) andConditions.push({ systemName: { contains: systemFilter } });
    }
    if (!operation || operation === "ALL") {
      if (session.role !== "ADMIN" || scope === "important") {
        andConditions.push({ operation: { not: "VIEW" } });
      } else if (scope === "exports") {
        andConditions.push({ operation: "EXPORT" });
      } else if (scope === "security") {
        andConditions.push({
          OR: [
            { operation: "AUTH" },
            { riskLevel: { in: ["HIGH", "WATCH"] } },
            { action: { contains: "BACKUP" } },
            { action: { contains: "RESTORE" } },
          ],
        });
      }
      // scope === "all" includes every action including PAGE_VIEW / record views
    }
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
    if (isISODate(from)) andConditions.push({ createdAt: { gte: new Date(`${from}T00:00:00.000+05:30`) } });
    if (isISODate(to)) andConditions.push({ createdAt: { lte: new Date(`${to}T23:59:59.999+05:30`) } });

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
      viewCount,
      exportCount,
      dayLogs,
      staffUsers,
      schoolConfig,
      reviewResult,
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
          operation: { not: "VIEW" },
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
            { action: { contains: "UNAUTHORIZED" } },
            { action: { contains: "DENIED" } },
          ],
        },
      }),
      prisma.auditLog.count({
        where: {
          ...(Object.keys(roleScopeWhere).length > 0 ? roleScopeWhere : {}),
          riskLevel: "HIGH",
        },
      }),
      prisma.auditLog.count({
        where: {
          ...(Object.keys(roleScopeWhere).length > 0 ? roleScopeWhere : {}),
          operation: "VIEW",
        },
      }),
      prisma.auditLog.count({
        where: {
          ...(Object.keys(roleScopeWhere).length > 0 ? roleScopeWhere : {}),
          operation: "EXPORT",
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
          operation: true,
          action: true,
          entityId: true,
          ipAddress: true,
          userAgent: true,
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
      session.role === "ADMIN" && !exporting ? runFraudDetectionEngine(30) : Promise.resolve(null),
    ]);

    if (exporting) {
      const isAdminViewer = session.role === "ADMIN";
      const csv = toCsv(
        isAdminViewer
          ? ["Timestamp (IST)", "User", "Role", "Priority", "Type", "Action", "Module", "Record ID", "IP Address", "Device / System", "Details", "Changes"]
          : ["Timestamp (IST)", "User", "Role", "Action", "Module", "IP Address", "Device / System", "Details"],
        logs.map((l) =>
          isAdminViewer
            ? [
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
              ]
            : [
                new Date(l.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" }),
                l.actorName,
                l.actorRole,
                l.action,
                l.entity,
                l.ipAddress || "",
                l.systemName || (l.userAgent ? buildSystemName(l.userAgent) : ""),
                l.details,
              ]
        )
      );
      await recordAudit(
        session,
        "AUDIT_LOG_CSV_EXPORTED",
        "AuditLog",
        null,
        `Exported Activity Log CSV (${logs.length} row(s), scope=${scope}).`,
        { operation: "EXPORT" }
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="activity-log-${todayISO()}.csv"`,
        },
      });
    }

    type DayStats = {
      userId: string;
      name: string;
      email: string;
      role: string;
      isActive: boolean;
      lastLoginAt: string | null;
      loginsToday: number;
      actionsToday: number;
      viewsToday: number;
      exportsToday: number;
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
        viewsToday: 0,
        exportsToday: 0,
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
      if (dl.operation === "VIEW") {
        s.viewsToday += 1;
      } else {
        s.actionsToday += 1;
      }
      if (dl.operation === "EXPORT") s.exportsToday += 1;
      if (dl.action === "LOGIN") s.loginsToday += 1;
      if (dl.riskLevel === "HIGH") s.highRiskToday += 1;
      const iso = dl.createdAt.toISOString();
      if (!s.firstActivityAt) s.firstActivityAt = iso;
      s.lastActivityAt = iso;
      if (dl.ipAddress) {
        if (!ipSets.has(dl.actorId)) ipSets.set(dl.actorId, new Set());
        ipSets.get(dl.actorId)!.add(dl.ipAddress);
      }
      const sysLabel = dl.systemName || (dl.userAgent ? buildSystemName(dl.userAgent) : null);
      if (sysLabel) {
        if (!sysSets.has(dl.actorId)) sysSets.set(dl.actorId, new Set());
        sysSets.get(dl.actorId)!.add(sysLabel);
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

    const isAdminViewer = session.role === "ADMIN";
    const sanitizedSummary = isAdminViewer
      ? staffSummary
      : staffSummary.map((s) => ({
          userId: s.userId,
          name: s.name,
          email: s.email,
          role: s.role,
          loginsToday: s.loginsToday,
          actionsToday: s.actionsToday,
          firstActivityAt: s.firstActivityAt,
          lastActivityAt: s.lastActivityAt,
          ips: s.ips,
          systems: s.systems,
        }));

    const enrichedLogs = logs.map((l) => {
      const dev = l.systemName || (l.userAgent ? buildSystemName(l.userAgent) : null);
      if (isAdminViewer) {
        return { ...l, systemName: dev };
      }
      // Hide internal riskLevel / surveillance flags completely for non-Admin users
      return {
        id: l.id,
        actorId: l.actorId,
        actorName: l.actorName,
        actorRole: l.actorRole,
        action: l.action,
        entity: l.entity,
        details: l.details,
        ipAddress: l.ipAddress,
        systemName: dev,
        createdAt: l.createdAt,
      };
    });

    return jsonOk({
      logs: enrichedLogs,
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      entities: isAdminViewer ? entityGroups.map((g) => g.entity).filter(Boolean) : [],
      actors: isAdminViewer ? staffUsers.map((u) => ({ id: u.id, name: u.name, role: u.role })) : [],
      scopeMode: isAdminViewer
        ? "MASTER_ALL_STAFF"
        : session.role === "PRINCIPAL"
        ? "ACADEMIC_TEAM_AND_SELF"
        : "PERSONAL_ONLY",
      summaryDate,
      staffSummary: sanitizedSummary,
      reviewAlerts: isAdminViewer ? reviewResult?.alerts || [] : [],
      flaggedLogIds: isAdminViewer ? reviewResult?.flaggedLogIds || [] : [],
      reviewSummary: isAdminViewer ? reviewResult?.summary || null : null,
      feeRiskMetrics: isAdminViewer ? reviewResult?.feeRiskMetrics || null : null,
      schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
      stats: {
        totalFiltered: total,
        todayCount,
        exportCount,
        ...(isAdminViewer ? { securityCount, highRiskCount, viewCount } : {}),
      },
    });
  } catch (err) {
    console.error("GET /api/audit error:", err);
    return jsonError("Failed to fetch activity logs.", 500);
  }
}

// Owner / Admin review disposition for auto-detected exception alerts
export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("audit")(["ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;

    const alertKey = String(body.alertKey || "").trim();
    const status = String(body.status || "").toUpperCase();
    const notes = body.notes ? String(body.notes).trim().slice(0, 300) : null;

    if (!alertKey) return jsonError("Alert reference is required.", 400);
    if (!["INVESTIGATING", "DISMISSED_OK", "CONFIRMED_MISUSE"].includes(status)) {
      return jsonError("Review status must be INVESTIGATING, DISMISSED_OK, or CONFIRMED_MISUSE.", 400);
    }
    if (status !== "INVESTIGATING" && (!notes || notes.length < 5)) return jsonError("Explain the decision in at least 5 characters.", 400);
    const alert = (await runFraudDetectionEngine(30)).alerts.find(a => a.alertKey === alertKey);
    if (!alert) return jsonError("Alert no longer active. Refresh the review list.", 409);
    const review = await prisma.$transaction(async tx => {
      const current = await tx.fraudAlertReview.findUnique({ where: { alertKey } });
      if ((current?.reviewedAt.toISOString() ?? null) !== (body.previousReview ?? null)) return null;
      const data = {
        ruleCode: alert.ruleCode, severity: alert.severity, status,
        notes: notes || current?.notes || null, reviewedById: session.id,
        reviewedBy: session.name, reviewedAt: new Date(),
      };
      return tx.fraudAlertReview.upsert({ where: { alertKey }, update: data, create: { alertKey, ...data } });
    });
    if (!review) return jsonError("Review already changed. Refresh before deciding.", 409);
    const { severity, ruleCode } = alert;

    await recordAudit(
      session,
      "REVIEW_ALERT_DECIDED",
      "FraudAlertReview",
      review.id,
      `Marked activity review item ${alertKey} as ${status}${notes ? `: ${notes}` : ""}.`,
      { operation: "UPDATE", after: { alertKey, ruleCode, status, notes } }
    );

    return jsonOk({ review });
  } catch (err) {
    console.error("POST /api/audit error:", err);
    return jsonError("Failed to save review decision.", 500);
  }
}
