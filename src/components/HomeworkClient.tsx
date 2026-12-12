"use client";

import { ListSearch, matchesSearch } from "./ListSearch";
import React, { useEffect, useState } from "react";
import { Plus, Trash2, NotebookPen, X } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { Pagination, paginateSlice } from "./Pagination";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import type { SessionUser } from "@/lib/auth";

interface Homework {
  teacherId: string;
  id: string;
  title: string;
  description: string;
  dueDate: string;
  createdAt?: string;
  classroom: { name: string };
  subject: { name: string; code: string };
  teacher: { user: { name: string } };
}

export function HomeworkClient({ user }: { user: SessionUser }) {
  const [items, setItems] = useState<Homework[]>([]);
  const [hwPage, setHwPage] = useState(1);
  const [q, setQ] = useState("");
  const [classrooms, setClassrooms] = useState<Array<{ id: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [classSubjects, setClassSubjects] = useState<Array<{ classroomId: string; subjectId: string }>>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    classroomId: "",
    subjectId: "",
    title: "",
    description: "",
    dueDate: todayISO(),
  });

  const canPost = user.role === "PRINCIPAL" || user.role === "ADMIN" || user.role === "TEACHER";

  async function load() {
    const res = await fetch("/api/homework");
    const data = await res.json();
    setItems(data.homeworks || []);
    setClassrooms(data.classrooms || []);
    setSubjects(data.subjects || []);
    const links: Array<{ classroomId: string; subjectId: string }> = data.classSubjects || [];
    setClassSubjects(links);
    if (!form.classroomId && data.classrooms?.[0]) {
      const firstRoomId = links[0]?.classroomId || data.classrooms[0].id;
      const roomLink = links.find((l) => l.classroomId === firstRoomId);
      setForm((p) => ({
        ...p,
        classroomId: firstRoomId,
        subjectId: roomLink?.subjectId || "",
      }));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const roomSubjectIds = new Set(
    classSubjects.filter((cs) => cs.classroomId === form.classroomId).map((cs) => cs.subjectId)
  );
  const availableSubjects =
    roomSubjectIds.size > 0
      ? subjects.filter((s) => roomSubjectIds.has(s.id))
      : classSubjects.length > 0
      ? []
      : subjects;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const res = await fetch("/api/homework", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setShowCreate(false);
      setForm({ ...form, title: "", description: "" });
      void load();
    } else {
      setFormError(d.error || "Failed to publish homework.");
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this assignment?")) return;
    const res = await fetch(`/api/homework?id=${id}`, { method: "DELETE" });
    if (!res.ok) window.alert((await res.json()).error);
    void load();
  }

  const shown = items.filter((it) => matchesSearch(it, q));

  return (
    <AppShell
      user={user}
      title="Homework & Class Diary"
      subtitle="Daily assignments, NCERT exercises, and submission deadlines"
      actions={
        canPost ? (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Post Homework
          </button>
        ) : undefined
      }
    >
      <ListSearch value={q} onChange={(v) => { setQ(v); setHwPage(1); }} placeholder="Search homework by class (e.g. Nursery), subject, title or teacher" count={shown.length} total={items.length} className="mb-4" />
      {q && shown.length === 0 && <p className="mb-4 text-sm text-slate-500">No homework matches “{q}”.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {paginateSlice(shown, hwPage, 8).rows.map((hw) => (
          <div
            key={hw.id}
            className="card-hover rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <NotebookPen className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {hw.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {hw.classroom.name} · {hw.subject.name}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="amber">Due {formatDate(hw.dueDate)}</Badge>
                {canPost && (user.role !== "TEACHER" || hw.teacherId === user.teacherProfileId) && (
                  <button
                    onClick={() => void remove(hw.id)}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              {hw.description}
            </p>
            <div className="mt-3 text-[11px] font-medium text-slate-400">
              Assigned by {hw.teacher.user.name}
              {hw.createdAt ? ` · Posted ${formatDateTime(hw.createdAt)}` : ""}
            </div>
            {(user.role !== "TEACHER" || hw.teacherId === user.teacherProfileId) && <WorkRegister hw={hw} role={user.role} />}
          </div>
        ))}
      </div>
      <Pagination page={hwPage} total={shown.length} pageSize={8} onChange={setHwPage} label="homework items" />

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Post Daily Homework</h3>
              <button onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={submit} className="space-y-3">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Classroom *</label>
                  <select
                    value={form.classroomId}
                    onChange={(e) => {
                      const nextRoom = e.target.value;
                      const linked = classSubjects.find((cs) => cs.classroomId === nextRoom);
                      setForm({
                        ...form,
                        classroomId: nextRoom,
                        subjectId: linked?.subjectId || (classSubjects.length > 0 ? "" : subjects[0]?.id || ""),
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Subject *</label>
                  <select
                    value={form.subjectId}
                    onChange={(e) =>
                      setForm({ ...form, subjectId: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {availableSubjects.length === 0 ? (
                      <option value="">No subject mapped to this class</option>
                    ) : (
                      availableSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Homework Title *</label>
                <input
                  required
                  placeholder="Homework Title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Assignment Instructions *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Instructions / textbook exercises..."
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Submission Due Date *</label>
                <input
                  type="date"
                  required
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Publish Homework
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

type WorkRow = {
  id: string;
  rollNumber: string | null;
  user: { name: string };
  submissions: { feedback: string | null; answer: string; paper: boolean; submittedAt: string }[];
};

function WorkRegister({ hw, role }: { hw: Homework; role: SessionUser["role"] }) {
  const [rows, setRows] = useState<WorkRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const staff = role !== "STUDENT" && role !== "PARENT";
  async function refresh() {
    try {
      const res = await fetch("/api/homework/work?id=" + encodeURIComponent(hw.id));
      if (!res.ok) throw new Error();
      setRows((await res.json()).rows);
      setError("");
    } catch { setError("Could not load. Reopen to check saved work."); }
  }
  async function save(studentId: string, action: string, text = "") {
    if (busy || !window.confirm("Save this entry? Once saved it cannot be overwritten.")) return;
    setBusy(true);
    try {
      const res = await fetch("/api/homework/work", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeworkId: hw.id, studentId, action, text }) });
      if (!res.ok) return setError((await res.json()).error);
      await refresh();
    } catch { setError("Connection lost. Reopen to check before trying again."); }
    finally { setBusy(false); }
  }
  return <details className="mt-3 border-t border-slate-200 pt-2 text-xs" onToggle={e => { if (e.currentTarget.open) void refresh(); }}>
    <summary className="cursor-pointer font-semibold text-indigo-700">{staff ? "Notebook & online register · कॉपी जाँच" : "Homework status · गृहकार्य"}</summary>
    {error && <p role="alert" className="mt-2 text-rose-700">{error}</p>}
    {staff && <p className="mt-2">{rows.filter(row => row.submissions.length).length} of {rows.length} submitted</p>}
    {rows.map(row => {
      const work = row.submissions[0];
      return <div key={row.id} className="mt-3 rounded-lg bg-slate-50 p-3">
        <strong>{row.rollNumber} {row.user.name}</strong>
        <p className="my-1">{work ? (work.paper ? "Notebook received" : "Online") + " · " + formatDateTime(work.submittedAt) : "Pending · बाकी"}</p>
        {work?.answer && <p className="whitespace-pre-wrap break-words">{work.answer}</p>}
        {work?.feedback && <p className="mt-2 break-words text-emerald-800">Feedback · {work.feedback}</p>}
        {!work && staff && <button disabled={busy} className="py-2 font-semibold text-indigo-700" onClick={() => void save(row.id, "paper")}>Mark notebook received</button>}
        {((!work && role === "STUDENT") || (staff && work && !work.feedback)) &&
          <form key={work ? "review" : "submit"} onSubmit={e => {
            e.preventDefault();
            void save(row.id, work ? "review" : "submit", String(new FormData(e.currentTarget).get("text")));
          }}>
            <textarea name="text" required maxLength={3000} className="my-2 w-full rounded border bg-white p-2" placeholder={work ? "Teacher feedback" : "Your answer · आपका उत्तर"} />
            <button disabled={busy} className="rounded bg-indigo-700 px-3 py-2 text-white">{work ? "Send feedback" : "Submit answer"}</button>
          </form>}
      </div>;
    })}
  </details>;
}
