"use client";

import React, { useEffect, useState } from "react";
import { Plus, Award, Printer, Edit3, X, Ticket, Download, Trash2, FileSpreadsheet } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { Pagination, paginateSlice } from "./Pagination";
import { StudentPicker } from "@/components/StudentPicker";
import { SearchableSelect } from "./SearchableSelect";
import { computeJacDivision, computeLetterGrade, formatDate, formatDateTime } from "@/lib/format";
import {
  downloadAdmitCardPdf,
  downloadBatchAdmitCardsPdf,
  downloadBatchReportCardsPdf,
  downloadPdfTable,
  downloadReportCardPdf,
  downloadTabulationRegisterPdf,
} from "@/lib/download";
import { trackClientActivity } from "@/lib/client-audit";
import type { SessionUser } from "@/lib/auth";

interface SchoolConfig {
  schoolName: string;
  tagline: string;
  address?: string;
  udiseCode: string;
  affiliationNo: string;
  academicSession: string;
  principalName: string;
}

interface ExamRow {
  id: string;
  title: string;
  term: string;
  boardPattern: string;
  examDate: string;
  createdAt?: string;
  maxMarks: number;
  passingMarks: number;
  status: string;
  classroomId: string;
  _count?: { grades: number };
  classroom: { id: string; name: string };
  subject: { id: string; name: string; code: string };
  grades?: Array<{
    id: string;
    studentId: string;
    marksObtained: number;
    isAbsent: boolean;
    graceMarks: number;
    letterGrade: string;
    division: string | null;
    remarks: string | null;
    student: { user: { name: string } };
  }>;
}

interface GradeRow {
  id: string;
  marksObtained: number;
  isAbsent: boolean;
  graceMarks: number;
  letterGrade: string;
  division: string | null;
  remarks: string | null;
  studentId: string;
  student: {
    user: { name: string };
    admissionNo?: string;
    rollNumber?: string | null;
    fatherName?: string | null;
    boardRegNo?: string | null;
    classroom?: { name: string } | null;
  };
  exam: {
    id: string;
    title: string;
    term: string;
    boardPattern: string;
    maxMarks: number;
    passingMarks: number;
    examDate: string;
    subject: { name: string; code: string };
    classroom: { name: string };
  };
}

interface StudentOption {
  id: string;
  admissionNo?: string;
  rollNumber?: string | null;
  fatherName?: string | null;
  motherName?: string | null;
  dateOfBirth?: string | null;
  udisePen?: string | null;
  photoDataUrl?: string | null;
  classroomId: string | null;
  user: { name: string };
  classroom?: { name: string } | null;
}

export function ExamsClient({ user }: { user: SessionUser }) {
  const [schoolConfig, setSchoolConfig] = useState<SchoolConfig | null>(null);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [grades, setGrades] = useState<GradeRow[]>([]);
  const [classrooms, setClassrooms] = useState<Array<{ id: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<
    Array<{ id: string; name: string; code: string }>
  >([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [batchClassId, setBatchClassId] = useState("");
  const [batchBusy, setBatchBusy] = useState(false);
  const [deskClassFilter] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [examPage, setExamPage] = useState(1);
  const [examSearch, setExamSearch] = useState("");
  const [showAdmitCard, setShowAdmitCard] = useState(false);
  const [gradeTarget, setGradeTarget] = useState<ExamRow | null>(null);
  const [gradeEntries, setGradeEntries] = useState<
    Array<{
      studentId: string;
      name: string;
      marksObtained: number | string;
      isAbsent: boolean;
      graceMarks: number | string;
      remarks: string;
    }>
  >([]);
  const [publishOnSave, setPublishOnSave] = useState(false);
  const [examForm, setExamForm] = useState({
    title: "",
    term: "Half-Yearly",
    boardPattern: "JAC",
    classroomId: "",
    subjectId: "",
    examDate: new Date().toISOString().slice(0, 10),
    maxMarks: 100 as number | string,
    passingMarks: 33 as number | string,
  });

  const isStaff = user.role === "PRINCIPAL" || user.role === "ADMIN" || user.role === "TEACHER";

  async function load() {
    const res = await fetch("/api/exams");
    const data = await res.json();
    setSchoolConfig(data.schoolConfig || null);
    setExams(data.exams || []);
    setGrades(data.grades || []);
    setClassrooms(data.classrooms || []);
    setSubjects(data.subjects || []);
    if (!isStaff) {
      setStudents(data.students || []);
      if (!selectedStudentId && data.students?.[0]) setSelectedStudentId(data.students[0].id);
    }
      if (!batchClassId && data.classrooms?.[0]) {
        setBatchClassId(data.classrooms[0].id);
      }
      if (!examForm.classroomId && data.classrooms?.[0]) {
      setExamForm((prev) => ({
        ...prev,
        classroomId: data.classrooms[0].id,
        subjectId: data.subjects?.[0]?.id || "",
      }));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // staff desk: load one student's published results when picked
  useEffect(() => {
    if (!isStaff || !selectedStudentId) return;
    void (async () => {
      const res = await fetch(`/api/exams?studentId=${encodeURIComponent(selectedStudentId)}`);
      if (!res.ok) return;
      const d = await res.json();
      setStudents(d.student ? [d.student] : []);
      setGrades(d.grades || []);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudentId]);

  async function openGradebook(exam: ExamRow) {
    const res = await fetch(`/api/exams?examId=${encodeURIComponent(exam.id)}`);
    const d = await res.json();
    if (!res.ok) {
      alert(d.error || "Could not open the gradebook.");
      return;
    }
    const classStudents: Array<{ id: string; user: { name: string } }> = d.roster || [];
    const existingMap = new Map<string, { marksObtained: number; isAbsent: boolean; graceMarks: number; remarks: string | null }>(
      (d.grades || []).map((g: { studentId: string; marksObtained: number; isAbsent: boolean; graceMarks: number; remarks: string | null }) => [g.studentId, g])
    );
    setGradeEntries(
      classStudents.map((s) => {
        const g = existingMap.get(s.id);
        return {
          studentId: s.id,
          name: s.user.name,
          marksObtained: g ? g.marksObtained : "",
          isAbsent: g?.isAbsent ?? false,
          graceMarks: g?.graceMarks ?? 0,
          remarks: g?.remarks || "",
        };
      })
    );
    setPublishOnSave(false);
    setGradeTarget(exam);
  }

  async function saveGrades(e: React.FormEvent) {
    e.preventDefault();
    if (!gradeTarget) return;
    if ((publishOnSave || gradeTarget.status === "PUBLISHED") && !window.confirm("Save these marks to official report cards?")) return;
    const res = await fetch("/api/grades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        examId: gradeTarget.id,
        publish: publishOnSave,
        entries: gradeEntries,
      }),
    });
    if (res.ok) {
      setGradeTarget(null);
      void load();
    } else {
      const d = await res.json().catch(() => ({}));
      alert(d.error || "Could not save marks.");
    }
  }

  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/exams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(examForm),
    });
    if (res.ok) {
      setShowCreate(false);
      setExamForm({ ...examForm, title: "" });
      void load();
    }
  }

  async function togglePublish(examId: string, status: string) {
    await fetch("/api/exams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_status", examId, status }),
    });
    void load();
  }

  async function deleteExam(examId: string) {
    await fetch(`/api/exams?id=${examId}`, { method: "DELETE" });
    void load();
  }

  async function handleBatchPrint(kind: "report" | "admit" | "tr") {
    const cid = batchClassId || classrooms[0]?.id;
    if (!cid) return;
    setBatchBusy(true);
    try {
      const res = await fetch(`/api/exams?classroomId=${encodeURIComponent(cid)}`);
      const data = await res.json();
      if (!res.ok || !data.students?.length) {
        alert(data.error || "No active students found in this classroom.");
        return;
      }
      const clsName = data.classroom?.name || "Class";
      const clsStudents: StudentOption[] = data.students;
      const clsExams: ExamRow[] = data.exams || [];
      const clsGrades: GradeRow[] = data.grades || [];

      if (kind === "admit") {
        await downloadBatchAdmitCardsPdf(
          clsStudents.map((st) => ({
            schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
            address: schoolConfig?.address,
            udiseCode: schoolConfig?.udiseCode,
            principalName: schoolConfig?.principalName,
            session: schoolConfig?.academicSession || "2026-27",
            studentName: st.user.name,
            fatherName: st.fatherName,
            motherName: st.motherName,
            admissionNo: st.admissionNo,
            className: clsName,
            rollNumber: st.rollNumber || st.admissionNo || "—",
            photoDataUrl: st.photoDataUrl || null,
            exams: clsExams.map((ex) => ({
              subject: ex.subject.name,
              title: ex.title,
              date: ex.examDate,
              maxMarks: ex.maxMarks,
            })),
          })),
          `Admit_Cards_${clsName.replace(/\s+/g, "_")}.pdf`
        );
        return;
      }

      if (kind === "report") {
        const payload = clsStudents
          .map((st) => {
            const stGrades = clsGrades.filter((g) => g.studentId === st.id);
            if (stGrades.length === 0) return null;
            const totObt = stGrades.reduce(
              (s, r) => s + (r.isAbsent ? 0 : Math.min(r.exam.maxMarks, r.marksObtained + r.graceMarks)),
              0
            );
            const totMax = stGrades.reduce((s, r) => s + r.exam.maxMarks, 0);
            const pct = totMax > 0 ? Math.round((totObt / totMax) * 100) : 0;
            const div = computeJacDivision(totObt, totMax, false);
            return {
              schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
              tagline: schoolConfig?.tagline || "JAC / CBSE Pattern",
              address: schoolConfig?.address,
              udiseCode: schoolConfig?.udiseCode || "20241204507",
              affiliationNo: schoolConfig?.affiliationNo,
              session: schoolConfig?.academicSession || "2026-27",
              principalName: schoolConfig?.principalName || "Principal",
              studentName: st.user.name,
              fatherName: st.fatherName,
              motherName: st.motherName,
              admissionNo: st.admissionNo,
              rollNumber: st.rollNumber,
              dob: st.dateOfBirth,
              udisePen: st.udisePen,
              className: clsName,
              totalObtained: totObt,
              totalMax: totMax,
              aggregatePct: pct,
              division: div,
              rows: stGrades.map((g) => {
                const fm = g.isAbsent
                  ? 0
                  : Math.min(g.exam.maxMarks, g.marksObtained + g.graceMarks);
                return {
                  subject: g.exam.subject.name,
                  subjectCode: g.exam.subject.code,
                  exam: g.exam.title,
                  pattern: g.exam.boardPattern,
                  maxMarks: g.exam.maxMarks,
                  passingMarks: g.exam.passingMarks,
                  obtainedDisplay: g.isAbsent
                    ? "AB"
                    : `${g.marksObtained}${g.graceMarks > 0 ? `+${g.graceMarks}` : ""}`,
                  graceMarks: g.graceMarks,
                  totalMarksDisplay: g.isAbsent ? "AB" : String(fm),
                  grade: g.letterGrade,
                  division: g.division || "—",
                  remarks: g.remarks || "—",
                };
              }),
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        if (payload.length === 0) {
          alert("No published marks recorded yet for students in this classroom.");
          return;
        }
        await downloadBatchReportCardsPdf(
          payload,
          `Report_Cards_${clsName.replace(/\s+/g, "_")}.pdf`
        );
        return;
      }

      // Tabulation Register (TR Sheet)
      const subjectNames = Array.from(new Set(clsExams.map((e) => e.subject.name)));
      const scored = clsStudents.map((st) => {
        const stGrades = clsGrades.filter((g) => g.studentId === st.id);
        const totObt = stGrades.reduce(
          (s, r) => s + (r.isAbsent ? 0 : Math.min(r.exam.maxMarks, r.marksObtained + r.graceMarks)),
          0
        );
        const totMax = stGrades.reduce((s, r) => s + r.exam.maxMarks, 0);
        const pct = totMax > 0 ? Math.round((totObt / totMax) * 1000) / 10 : 0;
        const div = totMax > 0 ? computeJacDivision(totObt, totMax, false) : "—";
        const subjScores = subjectNames.map((sub) => {
          const matches = stGrades.filter((g) => g.exam.subject.name === sub);
          if (matches.length === 0) return "—";
          if (matches.some((m) => m.isAbsent)) return "AB";
          const sumS = matches.reduce((a, m) => a + Math.min(m.exam.maxMarks, m.marksObtained + m.graceMarks), 0);
          return String(sumS);
        });
        return { st, totObt, totMax, pct, div, subjScores };
      });
      const sortedPctDesc = [...scored].sort((a, b) => b.pct - a.pct);
      await downloadTabulationRegisterPdf({
        schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
        session: schoolConfig?.academicSession || "2026-27",
        className: clsName,
        subjects: subjectNames,
        rows: scored.map((item) => {
          const rankIdx = item.totMax > 0 ? sortedPctDesc.findIndex((x) => x.st.id === item.st.id) + 1 : 0;
          return {
            roll: item.st.rollNumber || "—",
            admissionNo: item.st.admissionNo || "—",
            name: item.st.user.name,
            subjectScores: item.subjScores,
            total: item.totMax > 0 ? `${item.totObt}/${item.totMax}` : "—",
            pct: item.totMax > 0 ? `${item.pct}%` : "—",
            rank: rankIdx > 0 ? `#${rankIdx}` : "—",
            division: item.div,
          };
        }),
      });
    } finally {
      setBatchBusy(false);
    }
  }

  const deskStudents = deskClassFilter
    ? students.filter((s) => s.classroomId === deskClassFilter)
    : students;
  const activeStudent =
    deskStudents.find((s) => s.id === selectedStudentId) || deskStudents[0] || null;
  const activeStudentGrades = activeStudent
    ? grades.filter((g) => g.studentId === activeStudent.id)
    : [];
  const activeTotalObt = activeStudentGrades.reduce(
    (s, r) => s + (r.isAbsent ? 0 : Math.min(r.exam.maxMarks, r.marksObtained + r.graceMarks)),
    0
  );
  const activeTotalMax = activeStudentGrades.reduce(
    (s, r) => s + r.exam.maxMarks,
    0
  );
  const activePct =
    activeTotalMax > 0 ? Math.round((activeTotalObt / activeTotalMax) * 100) : 0;
  const activeDiv = computeJacDivision(activeTotalObt, activeTotalMax, false);
  const activeStudentExams = activeStudent?.classroomId
    ? exams.filter((e) => e.classroomId === activeStudent.classroomId)
    : exams;

  const gradesByStudent = grades.reduce<Record<string, GradeRow[]>>((acc, g) => {
    const key = g.student.user.name;
    if (!acc[key]) acc[key] = [];
    acc[key].push(g);
    return acc;
  }, {});

  return (
    <AppShell
      user={user}
      title="Exams, Result Creation & Report Cards"
      subtitle="JAC & CBSE pattern marksheets, division calculation, admit cards & gradebook"
      actions={
        isStaff ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                downloadPdfTable({
                  filename: "Exams_Schedule_Report.pdf",
                  schoolName: schoolConfig?.schoolName,
                  title: "EXAMINATIONS & GRADING SUMMARY REPORT",
                  columns: ["Title", "Class", "Subject", "Pattern", "Date", "Status"],
                  rows: exams.map((ex) => [
                    ex.title,
                    ex.classroom.name,
                    ex.subject.name,
                    ex.boardPattern,
                    formatDate(ex.examDate),
                    ex.status,
                  ]),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Download Report
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Schedule Exam
            </button>
          </div>
        ) : (
          <div className="no-print flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                downloadAdmitCardPdf({
                  schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
                  address: schoolConfig?.address,
                  udiseCode: schoolConfig?.udiseCode,
                  principalName: schoolConfig?.principalName,
                  session: schoolConfig?.academicSession || "2026-27",
                  studentName: students[0]?.user.name || user.name,
                  fatherName: students[0]?.fatherName,
                  motherName: students[0]?.motherName,
                  admissionNo: students[0]?.admissionNo,
                  className: students[0]?.classroom?.name || "—",
                  rollNumber: students[0]?.rollNumber || "—",
                  photoDataUrl: students[0]?.photoDataUrl || null,
                  exams: exams.map((e) => ({
                    subject: e.subject.name,
                    title: e.title,
                    date: e.examDate,
                    maxMarks: e.maxMarks,
                  })),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Ticket className="h-4 w-4" />
              Download Admit Card
            </button>
            <button
              type="button"
              onClick={() => setShowAdmitCard(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Preview Admit Card
            </button>
            <button
              type="button"
              onClick={() => {
                trackClientActivity({
                  action: "MARKSHEET_PRINTED",
                  entity: "Grade",
                  entityId: user.id,
                  details: `Printed Marksheet via browser print (${user.name})`,
                });
                window.print();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              Print Marksheet
            </button>
          </div>
        )
      }
    >
      {/* Official JAC / CBSE Student Report Card & Admit Card Desk */}
      {isStaff && (
        <div className="mb-6 rounded-xl border border-indigo-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Student Report Card &amp; Admit Card Desk
                </h2>
                <p className="text-xs text-slate-500">
                  Select a student to preview marksheets or download official JAC/CBSE PDFs
                </p>
              </div>
            </div>
            <div className="no-print flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <StudentPicker
                className="w-full sm:w-72"
                value={selectedStudentId}
                onChange={(id) => setSelectedStudentId(id)}
                placeholder="Search student by name, admission no or class…"
              />
              {activeStudent && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAdmitCardPdf({
                        schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
                        address: schoolConfig?.address,
                        udiseCode: schoolConfig?.udiseCode,
                        principalName: schoolConfig?.principalName,
                        session: schoolConfig?.academicSession || "2026-27",
                        studentName: activeStudent.user.name,
                        fatherName: activeStudent.fatherName,
                        motherName: activeStudent.motherName,
                        admissionNo: activeStudent.admissionNo,
                        className: activeStudent.classroom?.name || "—",
                        rollNumber: activeStudent.rollNumber || activeStudent.admissionNo || "—",
                        photoDataUrl: activeStudent.photoDataUrl || null,
                        exams: activeStudentExams.map((e) => ({
                          subject: e.subject.name,
                          title: e.title,
                          date: e.examDate,
                          maxMarks: e.maxMarks,
                        })),
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Ticket className="h-3.5 w-3.5" /> Admit Card PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAdmitCard(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Preview Admit
                  </button>
                  {activeStudentGrades.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadReportCardPdf({
                          schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
                          tagline: schoolConfig?.tagline || "JAC / CBSE Pattern",
                          address: schoolConfig?.address,
                          udiseCode: schoolConfig?.udiseCode || "20241204507",
                          affiliationNo: schoolConfig?.affiliationNo,
                          session: schoolConfig?.academicSession || "2026-27",
                          principalName: schoolConfig?.principalName || "Principal",
                          studentName: activeStudent.user.name,
                          fatherName: activeStudent.fatherName,
                          motherName: activeStudent.motherName,
                          admissionNo: activeStudent.admissionNo,
                          rollNumber: activeStudent.rollNumber,
                          dob: activeStudent.dateOfBirth,
                          udisePen: activeStudent.udisePen,
                          className: activeStudent.classroom?.name || "—",
                          totalObtained: activeTotalObt,
                          totalMax: activeTotalMax,
                          aggregatePct: activePct,
                          division: activeDiv,
                          rows: activeStudentGrades.map((g) => {
                            const finalM = g.isAbsent
                              ? 0
                              : Math.min(g.exam.maxMarks, g.marksObtained + g.graceMarks);
                            return {
                              subject: g.exam.subject.name,
                              subjectCode: g.exam.subject.code,
                              exam: g.exam.title,
                              pattern: g.exam.boardPattern,
                              maxMarks: g.exam.maxMarks,
                              passingMarks: g.exam.passingMarks,
                              obtainedDisplay: g.isAbsent
                                ? "AB"
                                : `${g.marksObtained}${g.graceMarks > 0 ? `+${g.graceMarks}` : ""}`,
                              graceMarks: g.graceMarks,
                              totalMarksDisplay: g.isAbsent ? "AB" : String(finalM),
                              grade: g.letterGrade,
                              division: g.division || "—",
                              remarks: g.remarks || "—",
                            };
                          }),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Download className="h-3.5 w-3.5" /> Report Card PDF
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Whole-Class Batch Print & Tabulation Register (TR Sheet) */}
          <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200/80 bg-[#fffaf3] p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#6d1832]">Whole-Class Batch Print:</span>
              <select
                aria-label="Select classroom for batch exam prints"
                value={batchClassId}
                onChange={(e) => setBatchClassId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:w-44"
              >
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={batchBusy || !batchClassId}
                onClick={() => void handleBatchPrint("admit")}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
              >
                <Ticket className="h-3.5 w-3.5" /> Class Admit Cards
              </button>
              <button
                type="button"
                disabled={batchBusy || !batchClassId}
                onClick={() => void handleBatchPrint("report")}
                className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> Class Report Cards
              </button>
              <button
                type="button"
                disabled={batchBusy || !batchClassId}
                onClick={() => void handleBatchPrint("tr")}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Tabulation Register (TR)
              </button>
            </div>
          </div>

          {activeStudent && activeStudentGrades.length > 0 ? (
            <div className="mt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-4 py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-slate-900">
                    {activeStudent.user.name}
                  </span>{" "}
                  · {activeStudent.classroom?.name || "—"} · Roll:{" "}
                  {activeStudent.rollNumber || "—"}
                </div>
                <div className="font-bold text-indigo-700">
                  Total: {activeTotalObt} / {activeTotalMax} ({activePct}%) · {activeDiv}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Subject</th>
                      <th className="py-2 pr-3">Exam</th>
                      <th className="py-2 pr-3">Marks</th>
                      <th className="py-2 pr-3">Grade</th>
                      <th className="py-2">Division</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeStudentGrades.map((g) => (
                      <tr key={g.id}>
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          {g.exam.subject.name}
                        </td>
                        <td className="py-2 pr-3 text-slate-600">
                          {g.exam.title} ({g.exam.boardPattern})
                        </td>
                        <td className="py-2 pr-3 font-semibold text-slate-900">
                          {g.isAbsent
                            ? "AB"
                            : `${g.marksObtained}${g.graceMarks > 0 ? `+${g.graceMarks}` : ""} / ${g.exam.maxMarks}`}
                        </td>
                        <td className="py-2 pr-3">
                          <Badge variant={statusVariant(g.letterGrade)}>
                            {g.letterGrade}
                          </Badge>
                        </td>
                        <td className="py-2">
                          <Badge variant="indigo">{g.division || "—"}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">
              No published marksheets recorded for this student yet. Create &amp; publish exam results below.
            </p>
          )}
        </div>
      )}

      {/* Official JAC / CBSE Report Card View */}
      {!isStaff && (
        <div className="mb-6 space-y-5">
          {Object.keys(gradesByStudent).length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No published report card marksheets yet.
            </div>
          ) : (
            Object.entries(gradesByStudent).map(([studentName, rows]) => {
              const totalObtained = rows.reduce(
                (s, r) => s + (r.isAbsent ? 0 : Math.min(r.exam.maxMarks, r.marksObtained + r.graceMarks)),
                0
              );
              const totalMax = rows.reduce((s, r) => s + r.exam.maxMarks, 0);
              const pct = totalMax > 0 ? Math.round((totalObtained / totalMax) * 100) : 0;
              const overallDiv = computeJacDivision(totalObtained, totalMax, false);
              return (
                <div
                  key={studentName}
                  className="rounded-xl border-2 border-slate-300 bg-white p-6 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-200 pb-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                        <Award className="h-6 w-6" />
                      </div>
                      <div>
                        <div className="text-base font-bold text-slate-900">
                          {schoolConfig?.schoolName || "Dilip Central Academy"}
                        </div>
                        <div className="text-xs text-slate-500">
                          {schoolConfig?.tagline} · UDISE: {schoolConfig?.udiseCode} · Session{" "}
                          {schoolConfig?.academicSession}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-indigo-700">
                          Student: {studentName} · {rows[0]?.exam.classroom.name}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 text-right">
                      <div className="text-xs text-slate-500">Aggregate &amp; Division</div>
                      <div className="text-xl font-bold text-indigo-700">
                        {pct}% · {overallDiv}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadReportCardPdf({
                            schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
                            tagline: schoolConfig?.tagline || "JAC / State Pattern",
                            address: schoolConfig?.address,
                            udiseCode: schoolConfig?.udiseCode || "20241204507",
                            affiliationNo: schoolConfig?.affiliationNo,
                            session: schoolConfig?.academicSession || "2026-27",
                            principalName: schoolConfig?.principalName || "Principal",
                            studentName,
                            fatherName: rows[0]?.student.fatherName,
                            admissionNo: rows[0]?.student.admissionNo,
                            rollNumber: rows[0]?.student.rollNumber,
                            className: rows[0]?.exam.classroom.name || "—",
                            totalObtained,
                            totalMax,
                            aggregatePct: pct,
                            division: overallDiv,
                            rows: rows.map((g) => {
                              const finalM = g.isAbsent
                                ? 0
                                : Math.min(g.exam.maxMarks, g.marksObtained + g.graceMarks);
                              return {
                                subject: g.exam.subject.name,
                                subjectCode: g.exam.subject.code,
                                exam: g.exam.title,
                                pattern: g.exam.boardPattern,
                                maxMarks: g.exam.maxMarks,
                                passingMarks: g.exam.passingMarks,
                                obtainedDisplay: g.isAbsent
                                  ? "AB"
                                  : `${g.marksObtained}${g.graceMarks > 0 ? `+${g.graceMarks}` : ""}`,
                                graceMarks: g.graceMarks,
                                totalMarksDisplay: g.isAbsent ? "AB" : String(finalM),
                                grade: g.letterGrade,
                                division: g.division || "—",
                                remarks: g.remarks || "—",
                              };
                            }),
                          })
                        }
                        className="no-print inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Report Card (PDF)
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="py-2.5 pr-4">Subject</th>
                          <th className="py-2.5 pr-4">Exam / Pattern</th>
                          <th className="py-2.5 pr-4">Marks</th>
                          <th className="py-2.5 pr-4">CBSE Grade</th>
                          <th className="py-2.5 pr-4">JAC Division</th>
                          <th className="py-2.5">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.map((g) => (
                          <tr key={g.id}>
                            <td className="py-3 pr-4 font-medium text-slate-900">
                              {g.exam.subject.name}{" "}
                              <span className="text-xs text-slate-400">
                                ({g.exam.subject.code})
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-xs text-slate-600">
                              {g.exam.title} ({g.exam.boardPattern})
                            </td>
                            <td className="py-3 pr-4 font-semibold text-slate-900">
                              {g.isAbsent
                                ? "AB"
                                : `${g.marksObtained}${g.graceMarks > 0 ? `+${g.graceMarks}` : ""} / ${g.exam.maxMarks}`}
                            </td>
                            <td className="py-3 pr-4">
                              <Badge variant={statusVariant(g.letterGrade)}>
                                {g.letterGrade}
                              </Badge>
                            </td>
                            <td className="py-3 pr-4">
                              <Badge variant="indigo">{g.division || "—"}</Badge>
                            </td>
                            <td className="py-3 text-xs text-slate-600">
                              {g.remarks || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-6 flex justify-between border-t border-slate-200 pt-4 text-xs text-slate-500">
                    <span>Class Teacher Signature</span>
                    <span>Controller of Examinations</span>
                    <span>Principal ({schoolConfig?.principalName})</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Exams Schedule */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Examinations &amp; Result Creation ({exams.filter((ex) => matchesSearch(ex, examSearch)).length})
          </h2>
          <ListSearch
            value={examSearch}
            onChange={(v) => {
              setExamSearch(v);
              setExamPage(1);
            }}
            placeholder="Search exams by title, class, subject, term..."
            count={exams.filter((ex) => matchesSearch(ex, examSearch)).length}
            total={exams.length}
            className="w-full sm:w-72"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Assessment</th>
                <th className="px-4 py-3">Class / Subject</th>
                <th className="px-4 py-3">Pattern</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Max / Pass</th>
                <th className="px-4 py-3">Status</th>
                {isStaff && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginateSlice(exams.filter((ex) => matchesSearch(ex, examSearch)), examPage, 10).rows.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{ex.title}</div>
                    <div className="text-xs text-slate-500">{ex.term}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-900">{ex.classroom.name}</div>
                    <div className="text-xs text-slate-500">{ex.subject.name}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="indigo">{ex.boardPattern}</Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>{formatDate(ex.examDate)}</div>
                    {ex.createdAt && (
                      <div className="text-[11px] text-slate-400">
                        Scheduled {formatDateTime(ex.createdAt)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {ex.maxMarks} / {ex.passingMarks}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={statusVariant(ex.status)}>{ex.status}</Badge>
                  </td>
                  {isStaff && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          disabled={user.role === "TEACHER" && ex.status === "PUBLISHED"}
                          onClick={() => openGradebook(ex)}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {(ex._count?.grades ?? 0) > 0
                            ? `Update Results (${ex._count?.grades})`
                            : "Create Results"}
                        </button>
                        {user.role !== "TEACHER" && ex.status !== "PUBLISHED" && (
                          <button
                            type="button"
                            onClick={() => void togglePublish(ex.id, "PUBLISHED")}
                            className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            Publish
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={ex.status === "PUBLISHED" || !!ex._count?.grades}
                          onClick={() => void deleteExam(ex.id)}
                          title="Delete exam"
                          className="rounded-md border border-slate-200 p-1 text-slate-400 hover:border-rose-200 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-3">
          <Pagination page={examPage} total={exams.filter((ex) => matchesSearch(ex, examSearch)).length} pageSize={10} onChange={setExamPage} label="exams" />
        </div>
      </div>

      {/* Gradebook Modal */}
      {gradeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Result Creation: {gradeTarget.subject.name} —{" "}
                  {gradeTarget.classroom.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {gradeTarget.title} ({gradeTarget.boardPattern}) · Max:{" "}
                  {gradeTarget.maxMarks} · Pass: {gradeTarget.passingMarks}
                </p>
              </div>
              <button onClick={() => setGradeTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={saveGrades} className="mt-4 space-y-3">
              {gradeEntries.map((entry, idx) => {
                const finalMarks = Math.min(
                  gradeTarget.maxMarks,
                  Number(entry.marksObtained) + Number(entry.graceMarks)
                );
                const letter = computeLetterGrade(
                  finalMarks,
                  gradeTarget.maxMarks,
                  entry.isAbsent
                );
                const div = computeJacDivision(
                  finalMarks,
                  gradeTarget.maxMarks,
                  entry.isAbsent
                );
                return (
                  <div
                    key={entry.studentId}
                    className="grid items-center gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12"
                  >
                    <div className="text-xs font-semibold text-slate-900 sm:col-span-3">
                      {entry.name}
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Marks</label>
                      <input
                        aria-label={`Marks obtained for ${entry.name}`}
                        type="number"
                        disabled={entry.isAbsent}
                        min={0}
                        max={gradeTarget.maxMarks}
                        step="0.5"
                        required
                        value={entry.marksObtained}
                        onChange={(e) => {
                          const next = [...gradeEntries];
                          next[idx].marksObtained = e.target.value;
                          setGradeEntries(next);
                        }}
                        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-100"
                      />
                    </div>
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <label className="flex items-center gap-1 text-[11px] font-medium text-rose-700">
                        <input
                          type="checkbox"
                          checked={entry.isAbsent}
                          onChange={(e) => {
                            const next = [...gradeEntries];
                            next[idx].isAbsent = e.target.checked;
                            setGradeEntries(next);
                          }}
                        />
                        AB
                      </label>
                      <input
                        aria-label={`Grace marks for ${entry.name}`}
                        type="number"
                        min={0}
                        max={Math.min(10, Math.max(0, gradeTarget.maxMarks - Number(entry.marksObtained)))}
                        required disabled={entry.isAbsent}
                        title="Grace marks"
                        placeholder="+Grace"
                        value={entry.graceMarks}
                        onChange={(e) => {
                          const next = [...gradeEntries];
                          next[idx].graceMarks = e.target.value;
                          setGradeEntries(next);
                        }}
                        className="w-14 rounded-md border border-slate-300 px-1.5 py-1 text-[11px]"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 sm:col-span-2">
                      <Badge variant={statusVariant(letter)}>{letter}</Badge>
                      <span className="text-[11px] font-medium text-indigo-700">
                        {div}
                      </span>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Remarks</label>
                      <input
                        aria-label={`Remarks for ${entry.name}`}
                        placeholder="Remarks..."
                        value={entry.remarks}
                        onChange={(e) => {
                          const next = [...gradeEntries];
                          next[idx].remarks = e.target.value;
                          setGradeEntries(next);
                        }}
                        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                {user.role === "TEACHER" ? <span className="text-xs">Draft · Principal or Admin publishes results</span> : gradeTarget.status === "PUBLISHED" ? <span className="text-xs">Published · corrections affect report cards</span> :
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={publishOnSave}
                    onChange={(e) => setPublishOnSave(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Publish marksheet to Official Gradebook &amp; Report Cards
                </label>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setGradeTarget(null)}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Save Results
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admit Card Modal */}
      {showAdmitCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border-2 border-slate-300 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {schoolConfig?.schoolName || "Dilip Central Academy"}
                </h3>
                <p className="text-xs text-slate-500">
                  EXAMINATION ADMIT CARD · SESSION {schoolConfig?.academicSession}
                </p>
              </div>
              <button className="no-print" onClick={() => setShowAdmitCard(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Candidate:</span>
                <span className="font-semibold text-slate-900">
                  {activeStudent?.user.name || user.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Class / Roll No:</span>
                <span className="font-semibold text-slate-900">
                  {activeStudent?.classroom?.name || "—"} (Roll{" "}
                  {activeStudent?.rollNumber || activeStudent?.admissionNo || "—"})
                </span>
              </div>
            </div>
            <div className="mt-4 border-t border-slate-200 pt-3">
              <div className="mb-2 text-xs font-semibold text-slate-700">
                Scheduled Examinations
              </div>
              <div className="space-y-1.5 text-xs">
                {activeStudentExams.slice(0, 6).map((ex) => (
                  <div key={ex.id} className="flex justify-between">
                    <span>{ex.subject.name}</span>
                    <span className="font-mono">{formatDate(ex.examDate)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="no-print mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  trackClientActivity({
                    action: "ADMIT_CARD_PRINTED",
                    entity: "Exam",
                    entityId: user.id,
                    details: `Printed Admit Card via browser print (${user.name})`,
                  });
                  window.print();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Admit Card
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Exam Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Schedule Examination</h3>
              <button onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={createExam} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Examination Title *</label>
                <input
                  required
                  placeholder="e.g. Annual Examination 2026-27"
                  maxLength={120} pattern=".*\S.*" value={examForm.title}
                  onChange={(e) =>
                    setExamForm({ ...examForm, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Classroom *</label>
                  <SearchableSelect
                    value={examForm.classroomId}
                    onChange={(val) =>
                      setExamForm({ ...examForm, classroomId: val })
                    }
                    placeholder="Select Class..."
                    searchPlaceholder="Search Nursery - Class X..."
                    options={classrooms.map((c) => ({ value: c.id, label: c.name }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Subject *</label>
                  <select
                    value={examForm.subjectId}
                    onChange={(e) =>
                      setExamForm({ ...examForm, subjectId: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Board Pattern *</label>
                  <select
                    value={examForm.boardPattern}
                    onChange={(e) =>
                      setExamForm({ ...examForm, boardPattern: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="JAC">JAC Pattern</option>
                    <option value="CBSE">CBSE Pattern</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Assessment Term *</label>
                  <select
                    value={examForm.term}
                    onChange={(e) =>
                      setExamForm({ ...examForm, term: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="PT-1">PT-1</option>
                    <option value="Half-Yearly">Half-Yearly</option>
                    <option value="PT-2">PT-2</option>
                    <option value="Pre-Board">Pre-Board</option>
                    <option value="Annual">Annual</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Exam Date *</label>
                  <input
                    type="date"
                    value={examForm.examDate}
                    onChange={(e) =>
                      setExamForm({ ...examForm, examDate: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Max Marks *</label>
                  <input
                    type="number"
                    required min={1} max={1000} placeholder="Max"
                    value={examForm.maxMarks}
                    onChange={(e) =>
                      setExamForm({
                        ...examForm,
                        maxMarks: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Pass Marks *</label>
                  <input
                    type="number"
                    required min={0} max={examForm.maxMarks} placeholder="Pass"
                    value={examForm.passingMarks}
                    onChange={(e) =>
                      setExamForm({
                        ...examForm,
                        passingMarks: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Schedule Exam
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
