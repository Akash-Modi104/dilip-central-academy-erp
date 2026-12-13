"use client";

import { todayISO, schoolDateAfter } from "@/lib/format";
import React, { useEffect, useState } from "react";
import { Library, Plus, BookCheck, RotateCcw, Download, X } from "lucide-react";
import { AppShell } from "./AppShell";
import { StudentPicker } from "./StudentPicker";
import { Badge, statusVariant } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { Pagination, paginateSlice } from "./Pagination";
import { SearchableSelect } from "./SearchableSelect";
import { formatCurrency, formatDate } from "@/lib/format";
import { downloadPdfTable, inrPdf } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Book {
  id: string;
  accessionNo: string;
  title: string;
  author: string;
  category: string;
  shelf: string | null;
  totalCopies: number;
  availableCopies: number;
}

interface Issue {
  id: string;
  issuedDate: string;
  dueDate: string;
  returnDate: string | null;
  fineAmount: number;
  status: string;
  book: { accessionNo: string; title: string };
  student: { user: { name: string }; classroom: { name: string } | null };
}

export function LibraryClient({ user }: { user: SessionUser }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [students, setStudents] = useState<
    Array<{
      id: string;
      admissionNo?: string;
      user: { name: string };
      classroom?: { name: string } | null;
    }>
  >([]);
  const [modal, setModal] = useState<"book" | "issue" | null>(null);
  const [bookPage, setBookPage] = useState(1);
  const [issuePage, setIssuePage] = useState(1);
  const [q, setQ] = useState("");
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [bookForm, setBookForm] = useState({
    title: "",
    author: "",
    category: "Science",
    shelf: "Rack A-1",
    totalCopies: 5 as number | string,
  });
  const [issueForm, setIssueForm] = useState({
    bookId: "",
    studentId: "",
    dueDate: schoolDateAfter(14),
  });

  const isStaff = user.role === "PRINCIPAL" || user.role === "ADMIN" || user.role === "LIBRARIAN";

  async function load() {
    const res = await fetch("/api/library");
    const data = await res.json();
    setBooks(data.books || []);
    setIssues(data.issues || []);
    setStudents(data.students || []);
    if (!issueForm.bookId && data.books?.[0]) {
      setIssueForm((p) => ({
        ...p,
        bookId: data.books[0].id,
        studentId: data.students?.[0]?.id || "",
      }));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitBook(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_book", ...bookForm }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add book.");
      return;
    }
    setModal(null);
    setBookForm({ ...bookForm, title: "", author: "" });
    void load();
  }

  async function submitIssue(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "issue_book", ...issueForm }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to issue book.");
      return;
    }
    setModal(null);
    setToast("Book issued to student.");
    void load();
  }

  async function returnBook(issueId: string) {
    setError("");
    const res = await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "return_book", issueId }),
    });
    const data = await res.json();
    if (res.ok) {
      setToast(
        data.fine > 0
          ? `Book returned. Late fine of ${formatCurrency(data.fine)} billed to student Fees.`
          : "Book returned on time."
      );
      void load();
    } else {
      setError(data.error || "Failed to return book.");
    }
  }

  return (
    <AppShell
      user={user}
      title="Library Catalog & Circulation"
      subtitle="NCERT / Reference book tracking, student issue/return & auto ₹10/day overdue fine"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "Library_Circulation_Report.pdf",
                title: "LIBRARY CATALOG & CIRCULATION REPORT",
                columns: ["Book", "Student", "Issued", "Due", "Fine", "Status"],
                rows: issues.map((i) => [
                  i.book.title,
                  i.student.user.name,
                  formatDate(i.issuedDate),
                  formatDate(i.dueDate),
                  inrPdf(i.fineAmount),
                  i.status,
                ]),
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Report PDF
          </button>
          {isStaff && (
            <>
              <button
                type="button"
                onClick={() => setModal("issue")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                <BookCheck className="h-3.5 w-3.5" /> Issue Book
              </button>
              <button
                type="button"
                onClick={() => setModal("book")}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add Book
              </button>
            </>
          )}
        </div>
      }
    >
      {toast && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {toast}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <ListSearch
        value={q}
        onChange={(v) => {
          setQ(v);
          setBookPage(1);
          setIssuePage(1);
        }}
        placeholder="Search books, author, accession no, rack or borrower..."
        count={books.filter((b) => matchesSearch(b, q)).length + issues.filter((iss) => matchesSearch(iss, q)).length}
        total={books.length + issues.length}
        className="mb-4"
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <Library className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Book Catalog ({books.filter((b) => matchesSearch(b, q)).length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {paginateSlice(books.filter((b) => matchesSearch(b, q)), bookPage, 8).rows.map((b) => (
              <div key={b.id} className="flex items-center justify-between py-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">{b.title}</div>
                  <div className="text-xs text-slate-500">
                    {b.accessionNo} · {b.author} · {b.shelf || "Shelf TBA"}
                  </div>
                </div>
                <Badge variant={b.availableCopies > 0 ? "emerald" : "rose"}>
                  {b.availableCopies} / {b.totalCopies} avail
                </Badge>
              </div>
            ))}
          </div>
          <Pagination page={bookPage} total={books.filter((b) => matchesSearch(b, q)).length} pageSize={8} onChange={setBookPage} label="books" />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Circulation History ({issues.filter((iss) => matchesSearch(iss, q)).length})
          </h2>
          <div className="space-y-3">
            {paginateSlice(issues.filter((iss) => matchesSearch(iss, q)), issuePage, 8).rows.map((iss) => (
              <div
                key={iss.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {iss.book.title}
                  </div>
                  <div className="text-xs text-slate-500">
                    {iss.student.user.name} · Due {formatDate(iss.dueDate)}
                    {iss.fineAmount > 0 &&
                      (iss.status === "OVERDUE"
                        ? ` · Fine so far ${formatCurrency(iss.fineAmount)}`
                        : ` · Fine ${formatCurrency(iss.fineAmount)}`)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={statusVariant(iss.status)}>{iss.status}</Badge>
                  {isStaff && iss.status !== "RETURNED" && (
                    <button
                      type="button"
                      onClick={() => void returnBook(iss.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      <RotateCcw className="h-3 w-3" /> Return
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Pagination page={issuePage} total={issues.filter((item) => matchesSearch(item, q)).length} pageSize={8} onChange={setIssuePage} label="loans" />
        </div>
      </div>

      {modal === "book" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Add Library Book</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={submitBook} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Book Title *</label>
                <input
                  required
                  placeholder="Book Title"
                  value={bookForm.title}
                  onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Author / Publisher *</label>
                <input
                  required
                  placeholder="Author"
                  value={bookForm.author}
                  onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
                  <input
                    placeholder="Category"
                    value={bookForm.category}
                    onChange={(e) =>
                      setBookForm({ ...bookForm, category: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Shelf / Rack</label>
                  <input
                    placeholder="Shelf"
                    value={bookForm.shelf}
                    onChange={(e) =>
                      setBookForm({ ...bookForm, shelf: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Copies *</label>
                  <input
                    type="number"
                    min={1} max={5000} required
                    value={bookForm.totalCopies}
                    onChange={(e) =>
                      setBookForm({
                        ...bookForm,
                        totalCopies: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Add to Catalog
              </button>
            </form>
          </div>
        </div>
      )}

      {modal === "issue" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Issue Book to Student</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={submitIssue} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Select Book *</label>
                <SearchableSelect
                  value={issueForm.bookId}
                  onChange={(val) => setIssueForm({ ...issueForm, bookId: val })}
                  placeholder="Select Book..."
                  searchPlaceholder="Search book title, accession no, or author..."
                  options={books.map((b) => ({
                    value: b.id,
                    label: b.title,
                    sublabel: `${b.accessionNo} · ${b.availableCopies}/${b.totalCopies} avail`,
                    keywords: `${b.author} ${b.category}`,
                  }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Select Student *</label>
                <StudentPicker value={issueForm.studentId} onChange={(val) => setIssueForm({ ...issueForm, studentId: val })} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Return Due Date *</label>
                <input
                  type="date"
                  required
                  min={todayISO()} value={issueForm.dueDate}
                  onChange={(e) =>
                    setIssueForm({ ...issueForm, dueDate: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Confirm Issue
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
