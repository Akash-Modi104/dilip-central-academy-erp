"use client";

import { ListSearch, matchesSearch } from "./ListSearch";
import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Clock, BookOpen, Building2, Download, X } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { downloadPdfTable } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

interface Classroom {
  id: string;
  name: string;
  gradeLevel: string;
  section: string;
  capacity: number;
  roomNumber: string | null;
  classTeacher: { user: { name: string } } | null;
  classSubjects: Array<{
    id: string;
    subject: { id: string; code: string; name: string };
    teacher: { user: { name: string } };
  }>;
  _count: { students: number };
}

interface Subject {
  id: string;
  code: string;
  name: string;
  department: string;
  credits: number;
}

interface TimetableSlot {
  id: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room: string | null;
  classroom: { id: string; name: string };
  subject: { id: string; name: string; code: string };
  teacher: { user: { name: string } };
}

interface TeacherOption {
  id: string;
  employeeId: string;
  user: { name: string };
}

export function AcademicsClient({ user }: { user: SessionUser }) {
  const [q, setQ] = useState("");
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [classroomFilter, setClassroomFilter] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState<
    "classroom" | "subject" | "timetable" | "assign_subject" | null
  >(null);

  const [classForm, setClassForm] = useState({
    name: "",
    gradeLevel: "Class XI",
    section: "A",
    capacity: 40 as number | string,
    roomNumber: "",
    classTeacherId: "",
  });
  const [assignForm, setAssignForm] = useState({
    classroomId: "",
    subjectId: "",
    teacherId: "",
  });
  const [subjectForm, setSubjectForm] = useState({
    code: "",
    name: "",
    department: "Natural Sciences",
    credits: 3,
  });
  const [slotForm, setSlotForm] = useState({
    classroomId: "",
    subjectId: "",
    teacherId: "",
    dayOfWeek: "MONDAY",
    startTime: "11:45",
    endTime: "12:35",
    room: "",
  });

  const load = useCallback(async () => {
    const q = classroomFilter ? `?classroomId=${classroomFilter}` : "";
    const res = await fetch(`/api/academics${q}`);
    const data = await res.json();
    setClassrooms(data.classrooms || []);
    setSubjects(data.subjects || []);
    setSlots(data.timetableSlots || []);
    setTeachers(data.teachers || []);
    if (!slotForm.classroomId && data.classrooms?.[0]) {
      setSlotForm((prev) => ({
        ...prev,
        classroomId: data.classrooms[0].id,
        subjectId: data.subjects?.[0]?.id || "",
        teacherId: data.teachers?.[0]?.id || "",
      }));
    }
    if (!assignForm.classroomId && data.classrooms?.[0]) {
      setAssignForm({
        classroomId: data.classrooms[0].id,
        subjectId: data.subjects?.[0]?.id || "",
        teacherId: data.teachers?.[0]?.id || "",
      });
    }
  }, [classroomFilter, slotForm.classroomId, assignForm.classroomId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitAcademic(type: string, payload: Record<string, unknown>) {
    setError("");
    const res = await fetch("/api/academics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to save academic record.");
      return;
    }
    setModal(null);
    void load();
  }

  async function deleteSlot(id: string) {
    await fetch(`/api/academics?type=timetable&id=${id}`, { method: "DELETE" });
    void load();
  }

  async function unlinkClassSubject(id: string) {
    await fetch(`/api/academics?type=assign_subject&id=${id}`, { method: "DELETE" });
    void load();
  }

  async function deleteClassroom(id: string, name: string) {
    if (!window.confirm(`Delete empty classroom "${name}"? This is blocked if any students, attendance, exams, or homework exist.`)) return;
    setError("");
    const res = await fetch(`/api/academics?type=classroom&id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || `Failed to delete classroom ${name}.`);
      return;
    }
    void load();
  }

  async function deleteSubject(id: string, name: string) {
    if (!window.confirm(`Delete unused subject "${name}"?`)) return;
    setError("");
    const res = await fetch(`/api/academics?type=subject&id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || `Failed to delete subject ${name}.`);
      return;
    }
    void load();
  }

  const classroomsShown = classrooms.filter((c) => matchesSearch(c, q));
  const subjectsShown = subjects.filter((c) => matchesSearch(c, q));

  return (
    <AppShell
      user={user}
      title="Academics & Timetable"
      subtitle="Weekly class schedules, classrooms, subjects, and faculty assignments"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: "Weekly_Timetable.pdf",
                title: "ACADEMIC WEEKLY TIMETABLE",
                columns: ["Day", "Time", "Class", "Subject", "Faculty", "Room"],
                rows: slots.map((s) => [
                  s.dayOfWeek,
                  `${s.startTime}-${s.endTime}`,
                  s.classroom.name,
                  s.subject.name,
                  s.teacher.user.name,
                  s.room || "TBA",
                ]),
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Timetable PDF
          </button>
          {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
            <>
              <button
                type="button"
                onClick={() => setModal("classroom")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Classroom
              </button>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setModal("subject");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Subject
              </button>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setModal("assign_subject");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" /> Assign Subject Teacher
              </button>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setModal("timetable");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" /> Timetable Slot
              </button>
            </>
          )}
        </div>
      }
    >
      <ListSearch value={q} onChange={setQ} placeholder="Search classes (e.g. Nursery), sections, rooms, class teachers or subjects" count={classroomsShown.length + subjectsShown.length} total={classrooms.length + subjects.length} className="mb-4" />
      {/* Weekly Timetable */}
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}
      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Weekly Timetable
            </h2>
          </div>
          <select
            value={classroomFilter}
            onChange={(e) => setClassroomFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">Default Scope (All / My Classes)</option>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
          {DAYS.map((day) => {
            const daySlots = slots.filter((s) => s.dayOfWeek === day);
            return (
              <div
                key={day}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"
              >
                <div className="mb-2.5 text-xs font-bold tracking-wider text-slate-600">
                  {day}
                </div>
                <div className="space-y-2">
                  {daySlots.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      No sessions
                    </p>
                  ) : (
                    daySlots.map((slot) => (
                      <div
                        key={slot.id}
                        className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[11px] font-semibold text-indigo-600">
                            {slot.startTime} – {slot.endTime}
                          </span>
                          {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                            <button
                              type="button"
                              onClick={() => void deleteSlot(slot.id)}
                              className="text-slate-400 hover:text-rose-600"
                              title="Remove slot"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-900">
                          {slot.subject.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {slot.classroom.name} · {slot.room || "TBA"}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          {slot.teacher.user.name}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Classrooms & Subjects */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Classrooms &amp; Faculty
            </h2>
          </div>
          {q && classroomsShown.length === 0 && <p className="text-sm text-slate-500">No class matches “{q}”.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {classroomsShown.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-slate-200 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {c.name}
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="indigo">
                      {c._count.students}/{c.capacity}
                    </Badge>
                    {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                      <button
                        type="button"
                        onClick={() => void deleteClassroom(c.id, c.name)}
                        title={c._count.students > 0 ? "Move/clear students before deleting class" : "Delete empty classroom"}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Homeroom: {c.classTeacher?.user.name || "Unassigned"} ·{" "}
                  {c.roomNumber || "TBA"}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.classSubjects.map((cs) => (
                    <span
                      key={cs.id}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      {cs.subject.code}: {cs.teacher.user.name.split(" ").pop()}
                      {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                        <button
                          type="button"
                          onClick={() => void unlinkClassSubject(cs.id)}
                          title="Unassign subject"
                          className="ml-0.5 text-slate-400 hover:text-rose-600"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Subject Catalog
            </h2>
          </div>
          {q && subjectsShown.length === 0 && <p className="text-sm text-slate-500">No subject matches “{q}”.</p>}
          <div className="divide-y divide-slate-100">
            {subjectsShown.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center justify-between py-2.5"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    {sub.name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {sub.code} · {sub.department}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge>{sub.credits} cr</Badge>
                  {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                    <button
                      type="button"
                      onClick={() => void deleteSubject(sub.id, sub.name)}
                      title="Delete unused subject"
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modals */}
      {modal === "classroom" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Add Classroom</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitAcademic("classroom", classForm);
              }}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Classroom Name *</label>
                <input
                  required
                  placeholder="e.g. Class XI - A"
                  value={classForm.name}
                  onChange={(e) =>
                    setClassForm({ ...classForm, name: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <p className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">For Class I C, use Class I as the grade and C as the section. Use the same grade for every section.</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Grade Level *</label>
                  <input
                    required
                    list="school-grades" placeholder="Class XI"
                    value={classForm.gradeLevel}
                    onChange={(e) =>
                      setClassForm({ ...classForm, gradeLevel: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <datalist id="school-grades">{Array.from(new Set(classrooms.map(c=>c.gradeLevel))).map(g=><option key={g} value={g}/>)}</datalist>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Section *</label>
                  <input
                    required
                    placeholder="A"
                    value={classForm.section}
                    onChange={(e) =>
                      setClassForm({ ...classForm, section: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Room Number</label>
                  <input
                    placeholder="Room 302"
                    value={classForm.roomNumber}
                    onChange={(e) =>
                      setClassForm({ ...classForm, roomNumber: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Seat Capacity *</label>
                  <input
                    type="number" required min={1} max={5000} step={1}
                    placeholder="Capacity"
                    value={classForm.capacity}
                    onChange={(e) =>
                      setClassForm({
                        ...classForm,
                        capacity: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Class Teacher</label>
                <select
                  value={classForm.classTeacherId}
                  onChange={(e) =>
                    setClassForm({ ...classForm, classTeacherId: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select Homeroom Teacher</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.user.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Create Classroom
              </button>
            </form>
          </div>
        </div>
      )}

      {modal === "subject" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Add Subject</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitAcademic("subject", subjectForm);
              }}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Subject Code *</label>
                <input
                  required
                  placeholder="e.g. BIO-101"
                  value={subjectForm.code}
                  onChange={(e) =>
                    setSubjectForm({ ...subjectForm, code: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Subject Name *</label>
                <input
                  required
                  placeholder="Subject Name"
                  value={subjectForm.name}
                  onChange={(e) =>
                    setSubjectForm({ ...subjectForm, name: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Department *</label>
                <input
                  required
                  placeholder="Department"
                  value={subjectForm.department}
                  onChange={(e) =>
                    setSubjectForm({ ...subjectForm, department: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Create Subject
              </button>
            </form>
          </div>
        </div>
      )}

      {modal === "assign_subject" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Assign Subject &amp; Faculty to Class</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitAcademic("assign_subject", assignForm);
              }}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Classroom *</label>
                <select
                  required
                  value={assignForm.classroomId}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, classroomId: e.target.value })
                  }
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
                  required
                  value={assignForm.subjectId}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, subjectId: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Assigned Teacher *</label>
                <select
                  required
                  value={assignForm.teacherId}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, teacherId: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.user.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save Subject Assignment
              </button>
            </form>
          </div>
        </div>
      )}

      {modal === "timetable" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Add Timetable Slot</h3>
              <button onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitAcademic("timetable", slotForm);
              }}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Classroom *</label>
                <select
                  required
                  value={slotForm.classroomId}
                  onChange={(e) =>
                    setSlotForm({ ...slotForm, classroomId: e.target.value })
                  }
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
                  required
                  value={slotForm.subjectId}
                  onChange={(e) =>
                    setSlotForm({ ...slotForm, subjectId: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Teacher *</label>
                <select
                  required
                  value={slotForm.teacherId}
                  onChange={(e) =>
                    setSlotForm({ ...slotForm, teacherId: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.user.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Day of Week *</label>
                <select
                  value={slotForm.dayOfWeek}
                  onChange={(e) =>
                    setSlotForm({ ...slotForm, dayOfWeek: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Start Time</label>
                  <input
                    type="time"
                    value={slotForm.startTime}
                    onChange={(e) =>
                      setSlotForm({ ...slotForm, startTime: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">End Time</label>
                  <input
                    type="time"
                    value={slotForm.endTime}
                    onChange={(e) =>
                      setSlotForm({ ...slotForm, endTime: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Room Number</label>
                <input
                  placeholder="Room (e.g. Room 201)"
                  value={slotForm.room}
                  onChange={(e) =>
                    setSlotForm({ ...slotForm, room: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Add to Timetable
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
