import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, requireSession } from "@/lib/api-utils";

// Type-ahead student search for every student picker (returns at most 15 matches, never the whole list).
export async function GET(request: NextRequest) {
  const { errorResponse } = await requireSession(["PRINCIPAL", "ADMIN", "ACCOUNTANT", "TEACHER", "LIBRARIAN"]);
  if (errorResponse) return errorResponse;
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
      user: { select: { name: true } },
      classroom: { select: { id: true, name: true } },
    } as const;
    if (id) {
      const s = await prisma.studentProfile.findUnique({ where: { id }, select });
      return jsonOk({ results: s ? [s] : [] });
    }
    if (q.length < 2) return jsonOk({ results: [] });
    const digits = q.replace(/\D/g, "");
    const results = await prisma.studentProfile.findMany({
      where: {
        ...(activeOnly ? { enrollmentStatus: "ACTIVE" } : {}),
        OR: [
          { user: { name: { contains: q } } },
          { admissionNo: { contains: q.toUpperCase() } },
          { rollNumber: { contains: q.toUpperCase() } },
          { fatherName: { contains: q } },
          { classroom: { name: { contains: q } } },
          ...(digits.length >= 5 ? [{ guardianPhone: { contains: digits.slice(-5) } }] : []),
        ],
      },
      select,
      take: 15,
      orderBy: { admissionNo: "asc" },
    });
    return jsonOk({ results });
  } catch (err) {
    console.error("GET /api/students/search error:", err);
    return jsonError("Search failed.", 500);
  }
}
