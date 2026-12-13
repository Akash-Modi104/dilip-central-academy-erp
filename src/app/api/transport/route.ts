import { normalizeIndianMobile } from "@/lib/validation";
import { whole } from "@/lib/form-values";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { busCapacityError } from "@/lib/capacity";
import { isISODate, parseMoney } from "@/lib/money";
import { nextInvoiceNos } from "@/lib/sequence";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await forModule("transport")();
  if (errorResponse) return errorResponse;

  try {
    const staff = session.role === "ADMIN" || session.role === "ACCOUNTANT";
    const sp = request.nextUrl.searchParams;
    const q = (sp.get("q") || "").trim();
    const routeFilter = sp.get("routeId") || "ALL";
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "30", 10) || 30));

    const routesRaw = await prisma.transportRoute.findMany({
      include: {
        _count: { select: { students: { where: { enrollmentStatus: "ACTIVE" } } } },
        // rider names only for office staff (privacy), and only a preview
        students: staff
          ? { where: { enrollmentStatus: "ACTIVE" }, take: 5, orderBy: { admissionNo: "asc" }, select: { id: true, user: { select: { name: true } }, classroom: { select: { name: true } } } }
          : { where: { id: "__none__" }, select: { id: true } },
      },
      orderBy: { routeCode: "asc" },
    });
    const routes = routesRaw.map(({ _count, ...r }) => ({ ...r, riderCount: _count.students }));

    if (!staff) return jsonOk({ routes, students: [], total: 0, pages: 1 });

    const where: Record<string, unknown> = { enrollmentStatus: "ACTIVE" };
    if (routeFilter === "NONE") where.transportRouteId = null;
    else if (routeFilter !== "ALL") where.transportRouteId = routeFilter;
    if (q) {
      where.OR = [
        { admissionNo: { contains: q } },
        { user: { name: { contains: q } } },
        { classroom: { name: { contains: q } } },
      ];
    }
    const [total, students, activeTotal] = await Promise.all([
      prisma.studentProfile.count({ where }),
      prisma.studentProfile.findMany({
        where,
        select: { id: true, admissionNo: true, transportRouteId: true, user: { select: { name: true } }, classroom: { select: { name: true } } },
        orderBy: { admissionNo: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.studentProfile.count({ where: { enrollmentStatus: "ACTIVE" } }),
    ]);
    return jsonOk({ routes, students, total, activeTotal, page, pages: Math.max(1, Math.ceil(total / pageSize)) });
  } catch (err) {
    console.error("GET /api/transport error:", err);
    return jsonError("Failed to fetch transport data.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("transport")([
    "ADMIN",
    "ACCOUNTANT",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "create_route");

    if (action === "assign_student") {
      const studentId = String(body.studentId || "");
      const transportRouteId = body.transportRouteId
        ? String(body.transportRouteId)
        : null;
      const stu = await prisma.studentProfile.findUnique({ where: { id: studentId }, include: { user: { select: { name: true } }, transportRoute: true } });
      if (!stu) return jsonError("Student not found.", 404);
      if (stu.enrollmentStatus !== "ACTIVE") return jsonError("Only active students can be put on a bus.", 400);
      if ((stu.transportRouteId || null) === transportRouteId) return jsonOk({ ok: true, unchanged: true });
      const capErr = await busCapacityError(transportRouteId, studentId);
      if (capErr) return jsonError(capErr, 409);
      const updated = await prisma.studentProfile.update({
        where: { id: studentId },
        data: { transportRouteId },
        include: { transportRoute: true },
      });
      await recordAudit(
        session,
        "TRANSPORT_ASSIGNED",
        "StudentProfile",
        studentId,
        `${stu.user.name}: ${stu.transportRoute?.routeCode || "No bus"} -> ${updated.transportRoute?.routeCode || "No bus"}`,
        {
          operation: "UPDATE",
          before: { transportRouteId: stu.transportRoute?.routeCode || null },
          after: { transportRouteId: updated.transportRoute?.routeCode || null },
        }
      );
      return jsonOk({ ok: true });
    }

    if (action === "bill_transport") {
      const monthLabel = String(body.monthLabel || "Dec 2026").trim().slice(0, 40);
      const dueDate = String(
        body.dueDate || new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10)
      );
      if (!monthLabel || !isISODate(dueDate)) {
        return jsonError("Billing month label and a valid due date are required.", 400);
      }
      const riders = await prisma.studentProfile.findMany({
        where: { transportRouteId: { not: null }, enrollmentStatus: "ACTIVE" },
        include: { transportRoute: true },
      });
      // skip anyone already billed bus fee for this month (by the monthly invoices or an earlier run)
      const alreadyBilled = await prisma.invoice.findMany({
        where: {
          studentId: { in: riders.map((r) => r.id) },
          status: { not: "VOID" },
          OR: [
            { title: { startsWith: `Bus Fee (${monthLabel})` } },
            { items: { some: { category: "TRANSPORT", head: { contains: monthLabel } } } },
          ],
        },
        select: { studentId: true },
      });
      const billedSet = new Set(alreadyBilled.map((b) => b.studentId));
      const toBill = riders.filter((r) => !billedSet.has(r.id));
      if (toBill.length === 0) {
        return jsonError(`All bus riders are already billed for ${monthLabel}.`, 409);
      }
      if (riders.length === 0) {
        return jsonError("No active students assigned to bus routes.", 400);
      }
      const busNos = await nextInvoiceNos(toBill.length);
      await prisma.$transaction(
        toBill.map((stu, idx) =>
          prisma.invoice.create({
            data: {
              invoiceNo: busNos[idx],
              studentId: stu.id,
              title: `Bus Fee (${monthLabel}) — ${stu.transportRoute?.routeCode}`,
              category: "TRANSPORT",
              amount: stu.transportRoute?.monthlyFee || 1200,
              dueDate,
              status: "UNPAID",
            },
          })
        )
      );
      await recordAudit(
        session,
        "TRANSPORT_FEES_BILLED",
        "Invoice",
        null,
        `Generated ${toBill.length} transport invoices for ${monthLabel}.`
      );
      return jsonOk({ count: toBill.length, skipped: billedSet.size }, 201);
    }

    const routeCode = String(body.routeCode || "").trim().toUpperCase().slice(0, 20);
    const routeName = String(body.routeName || "").trim().slice(0, 120);
    const vehicleNumber = String(body.vehicleNumber || "").trim().toUpperCase().slice(0, 30);
    const driverName = String(body.driverName || "").trim().slice(0, 80);
    const driverPhone = typeof body.driverPhone === "string" ? normalizeIndianMobile(body.driverPhone) : null;
    if (!driverPhone) return jsonError("Enter a valid 10-digit driver mobile number.", 400);
    const stops = String(body.stops || "").trim().slice(0, 400);
    const monthlyFee = parseMoney(body.monthlyFee, { max: 50000 });
    const capacity = whole(body.capacity, 40);

    if (!routeCode || !routeName || !vehicleNumber || !driverName) {
      return jsonError("Route code, name, vehicle no, and driver are required.", 400);
    }
    if (monthlyFee === null || monthlyFee < 1) {
      return jsonError("Monthly bus fee must be a positive amount (₹1 to ₹50,000).", 400);
    }
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 120) {
      return jsonError("Bus capacity must be between 1 and 120 seats.", 400);
    }
    const existingCode = await prisma.transportRoute.findUnique({ where: { routeCode } });
    if (existingCode) {
      return jsonError(`Route code "${routeCode}" already exists.`, 409);
    }

    const route = await prisma.transportRoute.create({
      data: {
        routeCode,
        routeName,
        vehicleNumber,
        driverName,
        driverPhone,
        stops,
        monthlyFee,
        capacity,
      },
    });
    await recordAudit(
      session,
      "TRANSPORT_ROUTE_CREATED",
      "TransportRoute",
      route.id,
      `Added bus route ${routeCode} (${routeName}, ₹${monthlyFee}/mo, ${capacity} seats).`,
      { operation: "CREATE", after: { routeCode, routeName, vehicleNumber, monthlyFee, capacity } }
    );

    return jsonOk({ route }, 201);
  } catch (err) {
    console.error("POST /api/transport error:", err);
    return jsonError("Failed to save transport record.", 500);
  }
}
