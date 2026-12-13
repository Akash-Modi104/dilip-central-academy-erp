import { teacherClassroomFilter } from "@/lib/classroom-access";
import { canOpen } from "@/lib/access";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, requireSession } from "@/lib/api-utils";
import { enrichStudentsFeeStatus } from "@/lib/fee-baseline";

// Type-ahead student search for every student picker (returns at most 15 matches, never the whole list).
export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireSession(["PRINCIPAL", "ADMIN", "ACCOUNTANT", "TEACHER", "LIBRARIAN"]);
  if (errorResponse) return errorResponse;
  if (!["students", "fees", "transport", "documents", "attendance", "library", "exams", "certificates", "front-office"].some(
    key => canOpen(session, key as import("@/lib/access").ModuleKey))) return jsonError("Student search unavailable.", 403);
  const scope = session.role === "TEACHER" ? { classroom: teacherClassroomFilter(session.teacherProfileId) } : {};
  const finance = canOpen(session, "fees");
  function directory(row: { id: string; admissionNo: string; rollNumber: string | null; user: { name: string }; classroom: { id: string; name: string } | null; enrollmentStatus: string }) {
    const { id, admissionNo, rollNumber, user, classroom, enrollmentStatus } = row;
    return { id, admissionNo, rollNumber, user, classroom, enrollmentStatus };
  }
  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  const id = request.nextUrl.searchParams.get("id") || "";
  const activeOnly = request.nextUrl.searchParams.get("active") === "1";
  try {
    const select = {
      id: true,
      admissionNo: true,
      rollNumber: true,
      fatherName: true,
      enrollmentStatus: true,
      feeStartMonth: true,
      feeSetupStatus: true,
      advanceCredit: true,
      studentType: true,
      user: { select: { name: true } },
      classroom: { select: { id: true, name: true } },
    } as const;
    if (id) {
      const s = await prisma.studentProfile.findFirst({ where: { id, ...scope }, select });
      if (!s) return jsonOk({ results: [] });
      if (!finance) return jsonOk({ results: [directory(s)] });
      const statusMap = await enrichStudentsFeeStatus([s]);
      const feeInfo = statusMap.get(s.id);
      return jsonOk({ results: [{ ...s, ...feeInfo }] });
    }
    if (q.length < 2) return jsonOk({ results: [] });
    const digits = q.replace(/\D/g, "");
    const results = await prisma.studentProfile.findMany({
      where: {
        ...scope,
        ...(activeOnly ? { enrollmentStatus: "ACTIVE" } : {}),
        OR: [
          { user: { name: { contains: q } } },
          { admissionNo: { contains: q.toUpperCase() } },
          { rollNumber: { contains: q.toUpperCase() } },
          { fatherName: { contains: q } },
          { classroom: { name: { contains: q } } },
          ...(session.role !== "LIBRARIAN" && digits.length >= 5 ? [{ guardianPhone: { contains: digits.slice(-5) } }] : []),
        ],
      },
      select,
      take: 15,
      orderBy: { admissionNo: "asc" },
    });
    if (!finance) return jsonOk({ results: results.map(directory) });
    const cfg = await prisma.schoolConfig.findUnique({ where: { id: "default" }, select: { academicSession: true } });
    const statusMap = await enrichStudentsFeeStatus(results, cfg?.academicSession || "2026-27");
    return jsonOk({
      results: results.map((s) => ({
        ...s,
        ...(statusMap.get(s.id) || {}),
      })),
    });
  } catch (err) {
    console.error("GET /api/students/search error:", err);
    return jsonError("Search failed.", 500);
  }
}
