import { whole } from "@/lib/form-values";
import { isISODate } from "@/lib/money";
import { schoolDateAfter } from "@/lib/format";
import { teacherClassroomFilter } from "@/lib/classroom-access";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { nextAdmissionNos, nextInvoiceNos } from "@/lib/sequence";
import { todayISO } from "@/lib/format";
import { recordAudit } from "@/lib/audit";
import { jsonError, jsonOk, forModule, parseJsonBody } from "@/lib/api-utils";

export async function GET() {
  const { session, errorResponse } = await forModule("library")();
  if (errorResponse) return errorResponse;

  try {
    let issueWhere: Record<string, unknown> = {};
    if (session.role === "TEACHER") {
      issueWhere = { student: { classroom: teacherClassroomFilter(session.teacherProfileId) } };
    } else if (session.role === "STUDENT") {
      issueWhere = { studentId: session.studentProfileId ?? "__none__" };
    } else if (session.role === "PARENT") {
      issueWhere = { studentId: { in: session.childIds } };
    }

    const isStaff =
      session.role === "PRINCIPAL" || session.role === "ADMIN" || session.role === "LIBRARIAN";

    const [books, issues, students] = await Promise.all([
      prisma.libraryBook.findMany({ orderBy: { accessionNo: "asc" } }),
      prisma.libraryIssue.findMany({
        where: issueWhere,
        include: {
          book: true,
          student: {
            select: { id: true, admissionNo: true, user: { select: { name: true } }, classroom: { select: { name: true } } },
          },
        },
        orderBy: { issuedDate: "desc" },
      }),
      isStaff
        ? Promise.resolve([]) // students are searched as you type (/api/students/search)
        : Promise.resolve([]),
    ]);

    // Flag overdue books and show the fine accrued so far (₹10/day), so staff see it before the return
    const today = todayISO();
    const todayMs = new Date(today).getTime();
    const overdueIds: string[] = [];
    const issuesWithFine = issues.map((iss) => {
      if (iss.status === "RETURNED" || iss.dueDate >= today) return iss;
      const lateDays = Math.max(0, Math.floor((todayMs - new Date(iss.dueDate).getTime()) / 86400000));
      if (iss.status !== "OVERDUE") overdueIds.push(iss.id);
      return { ...iss, status: "OVERDUE", fineAmount: lateDays * 10, lateDays };
    });
    if (overdueIds.length) {
      const upd = await prisma.libraryIssue.updateMany({
        where: { id: { in: overdueIds }, status: "ISSUED" },
        data: { status: "OVERDUE" },
      });
      if (upd.count > 0) {
        await recordAudit(
          session,
          "LIBRARY_ISSUES_MARKED_OVERDUE",
          "LibraryIssue",
          overdueIds[0] || null,
          `Auto-flagged ${upd.count} borrowed book issue(s) as OVERDUE (₹10/day fine accruing).`,
          { operation: "SYSTEM", after: { updatedCount: upd.count, issueIds: overdueIds.slice(0, 20) } }
        );
      }
    }

    return jsonOk({ books, issues: issuesWithFine, students });
  } catch (err) {
    console.error("GET /api/library error:", err);
    return jsonError("Failed to fetch library records.", 500);
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await forModule("library")([
    "PRINCIPAL",
    "ADMIN",
    "LIBRARIAN",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const { body, errorResponse: bodyErr } = await parseJsonBody(request);
    if (bodyErr) return bodyErr;
    const action = String(body.action || "");

    if (action === "add_book") {
      const title = String(body.title || "").trim().slice(0, 160);
      const author = String(body.author || "").trim().slice(0, 120);
      if (!title || !author) {
        return jsonError("Book title and author are required.", 400);
      }
      const rawCopies = whole(body.totalCopies, 3);
      if (!Number.isInteger(rawCopies) || rawCopies < 1 || rawCopies > 5000) {
        return jsonError("Total copies must be a whole number between 1 and 5000.", 400);
      }
      const existingAcc = await prisma.libraryBook.findMany({
        where: { accessionNo: { startsWith: "LIB-JH-" } },
        select: { accessionNo: true },
      });
      const maxNum = existingAcc.reduce((m, r) => {
        const n = parseInt(r.accessionNo.slice("LIB-JH-".length), 10);
        return Number.isFinite(n) && n > m ? n : m;
      }, 1000);
      const book = await prisma.libraryBook.create({
        data: {
          accessionNo: `LIB-JH-${maxNum + 1}`,
          title,
          author,
          category: String(body.category || "General").slice(0, 60),
          isbn: body.isbn ? String(body.isbn).slice(0, 40) : null,
          shelf: body.shelf ? String(body.shelf).slice(0, 40) : null,
          totalCopies: rawCopies,
          availableCopies: rawCopies,
        },
      });
      await recordAudit(
        session,
        "BOOK_ADDED",
        "LibraryBook",
        book.id,
        `Added book "${book.title}" (${book.accessionNo}, ${rawCopies} copies) by ${author}.`,
        { operation: "CREATE", after: { accessionNo: book.accessionNo, title, author, category: book.category, totalCopies: rawCopies } }
      );
      return jsonOk({ book }, 201);
    }

    if (action === "issue_book") {
      const bookId = String(body.bookId || "");
      const studentId = String(body.studentId || "");
      const today = todayISO();
      const dueDate = body.dueDate === undefined ? schoolDateAfter(14) : body.dueDate;
      if (!isISODate(dueDate) || dueDate < today) {
        return jsonError("Due date must be today or later.", 400);
      }
      if (!bookId || !studentId) {
        return jsonError("Book and student are required.", 400);
      }

      const [book, student, activeIssue] = await Promise.all([
        prisma.libraryBook.findUnique({ where: { id: bookId } }),
        prisma.studentProfile.findUnique({ where: { id: studentId } }),
        prisma.libraryIssue.findFirst({
          where: { bookId, studentId, status: { not: "RETURNED" } },
        }),
      ]);
      if (!book || book.availableCopies <= 0) {
        return jsonError("No copies available for this book.", 400);
      }
      if (!student) {
        return jsonError("Student not found.", 404);
      }
      if (student.enrollmentStatus !== "ACTIVE") {
        return jsonError(`Cannot issue book: student is ${student.enrollmentStatus.toLowerCase()}.`, 400);
      }
      if (activeIssue) {
        return jsonError("This student already holds an active issue of this book.", 409);
      }

      const issue = await prisma.$transaction(async (tx) => {
        // Atomic decrement guarded by availability (prevents two staff issuing the last copy)
        const dec = await tx.libraryBook.updateMany({
          where: { id: bookId, availableCopies: { gt: 0 } },
          data: { availableCopies: { decrement: 1 } },
        });
        if (dec.count === 0) throw new Error("NO_COPIES");
        if (await tx.libraryIssue.findFirst({ where: { bookId, studentId, status: { not: "RETURNED" } } })) {
          throw new Error("ALREADY_ISSUED");
        }
        return tx.libraryIssue.create({
          data: {
            bookId,
            studentId,
            issuedDate: today,
            dueDate,
            status: "ISSUED",
          },
        });
      });

      await recordAudit(
        session,
        "BOOK_ISSUED",
        "LibraryIssue",
        issue.id,
        `Issued "${book.title}" (${book.accessionNo}).`
      );
      return jsonOk({ issue }, 201);
    }

    if (action === "return_book") {
      const issueId = String(body.issueId || "");
      const issue = await prisma.libraryIssue.findUnique({
        where: { id: issueId },
        include: { book: true },
      });
      if (!issue || issue.status === "RETURNED") {
        return jsonError("Issue record not found or already returned.", 400);
      }

      const today = todayISO();
      const dueMs = new Date(issue.dueDate).getTime();
      const retMs = new Date(today).getTime();
      const lateDays = Math.max(0, Math.floor((retMs - dueMs) / 86400000));
      const fine = lateDays * 10; // ₹10/day library late fine

      await prisma.$transaction(async (tx) => {
        const flipped = await tx.libraryIssue.updateMany({
          where: { id: issueId, status: { not: "RETURNED" } },
          data: { returnDate: today, fineAmount: fine, status: "RETURNED" },
        });
        if (flipped.count !== 1) throw new Error("ALREADY_RETURNED");
        await tx.libraryBook.update({
          where: { id: issue.bookId },
          data: { availableCopies: { increment: 1 } },
        });
        if (fine > 0) {
          const [fineInvNo] = await nextInvoiceNos(1, undefined, tx);
          await tx.invoice.create({
            data: {
              invoiceNo: fineInvNo,
              studentId: issue.studentId,
              title: `Library Late Fine (${issue.book.accessionNo} — ${lateDays}d)`,
              category: "LIBRARY",
              billingMonth: today.slice(0, 7),
              amount: fine,
              dueDate: today,
              status: "UNPAID",
              items: {
                create: [
                  {
                    head: `Library Late Fine (${lateDays}d @ ₹10/day)`,
                    category: "LIBRARY",
                    amount: fine,
                  },
                ],
              },
            },
          });
        }
      });

      await recordAudit(
        session,
        "BOOK_RETURNED",
        "LibraryIssue",
        issueId,
        `Returned "${issue.book.title}" (${issue.book.accessionNo})${fine > 0 ? ` with ₹${fine} late fine (${lateDays}d)` : ""}.`,
        { operation: "UPDATE", before: { status: issue.status }, after: { status: "RETURNED", returnDate: today, fineAmount: fine } }
      );

      return jsonOk({ ok: true, fine });
    }

    return jsonError("Unknown library action.", 400);
  } catch (err) {
    if (err instanceof Error && err.message === "ALREADY_ISSUED") return jsonError("Student already has this book.", 409);
    if (err instanceof Error && err.message === "NO_COPIES") {
      return jsonError("No copies available for this book.", 400);
    }
    if (err instanceof Error && err.message === "ALREADY_RETURNED") {
      return jsonError("This book issue was already returned.", 409);
    }
    console.error("POST /api/library error:", err);
    return jsonError("Failed to process library operation.", 500);
  }
}
