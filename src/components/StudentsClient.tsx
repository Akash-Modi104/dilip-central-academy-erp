"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  Eye,
  Pencil,
  X,
  UserCheck,
  Download,
  Upload,
  CreditCard,
  ExternalLink,
} from "lucide-react";
import { PromotionReview } from "./PromotionReview";
import { canOpen } from "@/lib/access";
import { GraduationCap, Users } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import {
  StudentCreateDocumentsPicker,
  StudentDocumentsSection,
  type PendingStudentDocument,
} from "./StudentDocumentsSection";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import { getSessionMonthOptions } from "@/lib/money";
import { downloadPdfTable, downloadStudentIdCardsPdf } from "@/lib/download";
import { parseStudentImportCsv } from "@/lib/student-import";
import { trackClientActivity } from "@/lib/client-audit";
import type { SessionUser } from "@/lib/auth";

interface StudentRow {
  id: string;
  admissionNo: string;
  rollNumber: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  bloodGroup: string | null;
  address: string | null;
  photoDataUrl: string;
  nationality: string;
  motherTongue: string | null;
  birthPlace: string | null;
  previousSchool: string | null;
  houseName: string | null;
  documentsChecked: string | null;
  fatherName: string | null;
  fatherPhone: string | null;
  fatherOccupation: string | null;
  motherName: string | null;
  motherPhone: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  emergencyContact: string | null;
  medicalNotes: string | null;
  udisePen: string | null;
  apaarId: string | null;
  aadhaarMasked: string | null;
  category: string;
  rteQuota: boolean;
  bplStatus: boolean;
  ekalyanId: string | null;
  boardRegNo: string | null;
  siblingDiscount: number;
  studentType?: string;
  familyGroupId?: string | null;
  enrollmentStatus: string;
  admissionDate?: string;
  classroomId: string | null;
  transportRouteId: string | null;
  user: { id: string; name: string; email: string; phone: string | null };
  classroom: { id: string; name: string } | null;
  transportRoute: { id: string; routeCode: string; routeName: string } | null;
  parent?: { user: { name: string; email: string; phone: string | null } } | null;
}

const HOUSE_OPTIONS = ["Ashoka (Red)", "Tagore (Blue)", "Raman (Green)", "Shivaji (Yellow)"];
const BLOOD_GROUPS = ["", "O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const ENROLLMENT_STATUSES = ["ACTIVE", "PENDING", "TC_ISSUED", "WITHDRAWN", "GRADUATED"];

/** Resize uploaded passport photo client-side to 180x220 JPEG for fast ID/Admit PDF rendering. */
async function compressStudentPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const w = 180;
    const h = 220;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    const scale = Math.max(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function StudentsClient({ user }: { user: SessionUser }) {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classrooms, setClassrooms] = useState<Array<{ id: string; name: string }>>([]);
  const [routes, setRoutes] = useState<
    Array<{ id: string; routeCode: string; routeName: string }>
  >([]);
  const [search, setSearch] = useState("");
  const [classroomFilter, setClassroomFilter] = useState("");
  const [page, setPage] = useState(1);
  const PER_PAGE = 50;
  const [total, setTotal] = useState(0);
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<StudentRow | null>(null);
  const [editTarget, setEditTarget] = useState<StudentRow | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    phone: "",
    rollNumber: "",
    classroomId: "",
    transportRouteId: "",
    category: "GENERAL",
    gender: "Female",
    dateOfBirth: "",
    bloodGroup: "",
    photoDataUrl: "",
    nationality: "Indian",
    motherTongue: "",
    birthPlace: "",
    previousSchool: "",
    houseName: "",
    documentsChecked: "",
    udisePen: "",
    apaarId: "",
    aadhaarMasked: "",
    ekalyanId: "",
    rteQuota: false,
    bplStatus: false,
    siblingDiscount: 0 as number | string,
    studentType: "EXISTING",
    familyGroupId: "",
    enrollmentStatus: "ACTIVE",
    fatherName: "",
    fatherPhone: "",
    fatherOccupation: "",
    motherName: "",
    motherPhone: "",
    guardianName: "",
    guardianPhone: "",
    emergencyContact: "",
    medicalNotes: "",
    address: "",
  });
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState(
    "Name,Email,AdmissionNo,Gender"
  );
  const [importClassroomId, setImportClassroomId] = useState("");
  const [promoting, setPromoting] = useState(false);
  const allowPromotion = canOpen(user, "promotion") && (user.role !== "TEACHER" || !!user.teacherProfileId);
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");
  const emptyCreateForm = {
    admissionDate: todayISO(),
    name: "",
    email: "",
    phone: "",
    classroomId: "",
    parentId: "",
    transportRouteId: "",
    rollNumber: "",
    dateOfBirth: "2014-05-10",
    gender: "Female",
    bloodGroup: "O+",
    photoDataUrl: "",
    nationality: "Indian",
    motherTongue: "Hindi",
    birthPlace: "",
    previousSchool: "",
    houseName: "",
    documentsChecked: "Birth Certificate, Aadhaar",
    fatherName: "",
    fatherPhone: "",
    fatherOccupation: "",
    motherName: "",
    motherPhone: "",
    guardianName: "",
    guardianPhone: "",
    emergencyContact: "",
    medicalNotes: "",
    udisePen: "",
    apaarId: "",
    aadhaarMasked: "",
    category: "GENERAL",
    rteQuota: false,
    bplStatus: false,
    ekalyanId: "",
    siblingDiscount: 0 as number | string,
    studentType: "NEW_ADMISSION",
    familyGroupId: "",
    address: "",
    feePaidTillMonth: "",
    feeStartMonth: "",
  };
  const [form, setForm] = useState(emptyCreateForm);
  const [pendingDocs, setPendingDocs] = useState<PendingStudentDocument[]>([]);

  const latestLoad = React.useRef(0);
  const load = useCallback(async () => {
    const requestId = ++latestLoad.current;
    setLoading(true);
    const params = new URLSearchParams();
    if (debounced) params.set("search", debounced);
    if (classroomFilter) params.set("classroomId", classroomFilter);
    params.set("page", String(page));
    params.set("pageSize", String(PER_PAGE));
    const res = await fetch(`/api/students?${params.toString()}`).catch(()=>null);
    const data = await res?.json().catch(()=>null);
    if(requestId !== latestLoad.current) return;
    if(!res?.ok || !data) {
      setLoading(false);setStudents([]);setTotal(0);setBanner("Could not load students. Refresh to try again.");return;
    }
    if(page > Math.max(1,data.pages)) setPage(Math.max(1,data.pages));
    setStudents(data.students || []);
    setTotal(data.total || 0);
    setClassrooms(data.classrooms || []);
    setRoutes(data.routes || []);
    setImportClassroomId(id=>id || data.classrooms?.[0]?.id || "");
    setLoading(false);
  }, [debounced, classroomFilter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to enroll student.");
      return;
    }
    let uploadedCount = 0;
    for (const pd of pendingDocs) {
      const fd = new FormData();
      fd.set("scope", "STUDENT");
      fd.set("templateCode", pd.templateCode);
      fd.set("studentId", data.student.id);
      if (pd.title) fd.set("title", pd.title);
      if (pd.documentNo) fd.set("documentNo", pd.documentNo);
      if (pd.issuedBy) fd.set("issuedBy", pd.issuedBy);
      fd.set("file", pd.file);
      const upRes = await fetch("/api/documents", { method: "POST", body: fd });
      if (upRes.ok) uploadedCount++;
    }
    setShowCreate(false);
    setForm(emptyCreateForm);
    setPendingDocs([]);
    setBanner(
      `Enrolled ${data.student.user.name} (${data.student.admissionNo})${
        uploadedCount > 0 ? ` with ${uploadedCount} uploaded document(s)` : ""
      }.`
    );
    void load();
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    let rows;
    try {
      rows = parseStudentImportCsv(csvText);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check the CSV and try again.");
      return;
    }

    const res = await fetch("/api/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "bulk_import",
        classroomId: importClassroomId,
        rows,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to import students.");
      return;
    }
    setShowImport(false);
    setBanner(
      `Bulk import complete: ${data.createdCount} enrolled, ${data.skippedCount} skipped.`
    );
    void load();
  }

  async function handleAssignClassroom(studentId: string, classroomId: string) {
    await fetch(`/api/students/${studentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classroomId: classroomId || null }),
    });
    void load();
  }

  function openEditStudent(s: StudentRow) {
    setError("");
    setEditTarget(s);
    setEditForm({
      name: s.user.name,
      phone: s.user.phone || "",
      rollNumber: s.rollNumber || "",
      classroomId: s.classroomId || "",
      transportRouteId: s.transportRouteId || "",
      category: s.category || "GENERAL",
      gender: s.gender || "Female",
      dateOfBirth: s.dateOfBirth ? s.dateOfBirth.slice(0, 10) : "",
      bloodGroup: s.bloodGroup || "",
      photoDataUrl: s.photoDataUrl || "",
      nationality: s.nationality || "Indian",
      motherTongue: s.motherTongue || "",
      birthPlace: s.birthPlace || "",
      previousSchool: s.previousSchool || "",
      houseName: s.houseName || "",
      documentsChecked: s.documentsChecked || "",
      udisePen: s.udisePen || "",
      apaarId: s.apaarId || "",
      aadhaarMasked: s.aadhaarMasked || "",
      ekalyanId: s.ekalyanId || "",
      rteQuota: Boolean(s.rteQuota),
      bplStatus: Boolean(s.bplStatus),
      siblingDiscount: s.siblingDiscount || 0,
      studentType: s.studentType || "EXISTING",
      familyGroupId: s.familyGroupId || "",
      enrollmentStatus: s.enrollmentStatus || "ACTIVE",
      fatherName: s.fatherName || "",
      fatherPhone: s.fatherPhone || "",
      fatherOccupation: s.fatherOccupation || "",
      motherName: s.motherName || "",
      motherPhone: s.motherPhone || "",
      guardianName: s.guardianName || s.fatherName || "",
      guardianPhone: s.guardianPhone || "",
      emergencyContact: s.emergencyContact || "",
      medicalNotes: s.medicalNotes || "",
      address: s.address || "",
    });
  }

  async function handleEditSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setError("");
    const payload: Record<string, unknown> = {
      ...editForm,
      classroomId: editForm.classroomId || null,
      transportRouteId: editForm.transportRouteId || null,
    };
    if (user.role !== "ADMIN") {
      delete payload.siblingDiscount;
    }
    const res = await fetch(`/api/students/${editTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update student.");
      return;
    }
    setBanner(`Updated student record for ${data.student.user.name}.`);
    setEditTarget(null);
    void load();
  }

  async function handlePhotoUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    apply: (url: string) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressStudentPhoto(file);
      if (dataUrl) apply(dataUrl);
    } catch {
      setError("Could not process uploaded photo. Try a PNG or JPG image.");
    } finally {
      e.target.value = "";
    }
  }

  function renderSharedFormSections<T extends typeof editForm>(
    val: T,
    patch: (next: Partial<T>) => void
  ) {
    return (
      <>
        <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center gap-3">
            {val.photoDataUrl ? (
              <img
                src={val.photoDataUrl}
                alt="Student passport preview"
                className="h-16 w-14 rounded-lg border border-slate-300 bg-white object-cover"
              />
            ) : (
              <div className="flex h-16 w-14 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-[10px] font-medium text-slate-400">
                Photo
              </div>
            )}
            <div className="flex-1 min-w-[180px]">
              <label className="block text-xs font-semibold text-slate-700">
                Passport Photo (ID &amp; Admit Cards)
              </label>
              <p className="text-[11px] text-slate-500">
                Auto-resized to 180×220 JPEG for fast PDF ID cards and admit cards.
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <label className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
                  Upload Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handlePhotoUpload(e, (photoDataUrl) => patch({ photoDataUrl } as Partial<T>))}
                    className="hidden"
                  />
                </label>
                {val.photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => patch({ photoDataUrl: "" } as Partial<T>)}
                    className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="sm:col-span-2 mt-1 border-b border-slate-100 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Identity, Birth &amp; House
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Roll Number</label>
          <input
            placeholder="e.g. 5A-12"
            value={val.rollNumber}
            onChange={(e) => patch({ rollNumber: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Date of Birth</label>
          <input
            type="date"
            value={val.dateOfBirth}
            onChange={(e) => patch({ dateOfBirth: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Gender</label>
          <select
            value={val.gender}
            onChange={(e) => patch({ gender: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="Female">Female</option>
            <option value="Male">Male</option>
            <option value="Other">Other</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Blood Group</label>
          <select
            value={val.bloodGroup}
            onChange={(e) => patch({ bloodGroup: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {BLOOD_GROUPS.map((bg) => (
              <option key={bg || "none"} value={bg}>
                {bg || "Unknown / Not Set"}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">School House</label>
          <select
            value={val.houseName}
            onChange={(e) => patch({ houseName: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Unassigned</option>
            {HOUSE_OPTIONS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Previous School</label>
          <input
            placeholder="Earlier school / Fresh Admission"
            value={val.previousSchool}
            onChange={(e) => patch({ previousSchool: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Nationality</label>
          <input
            value={val.nationality}
            onChange={(e) => patch({ nationality: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Mother Tongue &amp; Birth Place</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              placeholder="Hindi / Khortha"
              value={val.motherTongue}
              onChange={(e) => patch({ motherTongue: e.target.value } as Partial<T>)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
            <input
              placeholder="Ramgarh / Mandu"
              value={val.birthPlace}
              onChange={(e) => patch({ birthPlace: e.target.value } as Partial<T>)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>
        </div>

        <div className="sm:col-span-2 mt-1 border-b border-slate-100 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Parents, Emergency &amp; Medical
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Father&apos;s Name</label>
          <input
            placeholder="Father's Name"
            value={val.fatherName}
            onChange={(e) =>
              patch({ fatherName: e.target.value, guardianName: val.guardianName || e.target.value } as Partial<T>)
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Father&apos;s Mobile &amp; Occupation</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              placeholder="+91 9431..."
              value={val.fatherPhone}
              onChange={(e) => patch({ fatherPhone: e.target.value } as Partial<T>)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
            <input
              placeholder="Occupation"
              value={val.fatherOccupation}
              onChange={(e) => patch({ fatherOccupation: e.target.value } as Partial<T>)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Mother&apos;s Name</label>
          <input
            placeholder="Mother's Name"
            value={val.motherName}
            onChange={(e) => patch({ motherName: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Mother&apos;s Mobile</label>
          <input
            placeholder="+91 9835..."
            value={val.motherPhone}
            onChange={(e) => patch({ motherPhone: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Guardian Name</label>
          <input
            placeholder="Guardian Name"
            value={val.guardianName}
            onChange={(e) => patch({ guardianName: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Guardian Mobile (WhatsApp / Fee Alerts)</label>
          <input
            placeholder="+91 9431..."
            value={val.guardianPhone}
            onChange={(e) => patch({ guardianPhone: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Emergency SOS Contact</label>
          <input
            placeholder="Relative phone in case of medical SOS"
            value={val.emergencyContact}
            onChange={(e) => patch({ emergencyContact: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Medical / Allergy Notes</label>
          <input
            placeholder="Asthma, peanut allergy, spectacles, etc."
            value={val.medicalNotes}
            onChange={(e) => patch({ medicalNotes: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">Residential Address</label>
          <input
            placeholder="Village / Ward, Mandu, Ramgarh, Jharkhand - 825316"
            value={val.address}
            onChange={(e) => patch({ address: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="sm:col-span-2 mt-1 border-b border-slate-100 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          UDISE+, Category, Documents &amp; Transport
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Social Category</label>
          <select
            value={val.category}
            onChange={(e) => patch({ category: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="GENERAL">General</option>
            <option value="OBC">OBC</option>
            <option value="BC-I">BC-I</option>
            <option value="BC-II">BC-II</option>
            <option value="SC">SC</option>
            <option value="ST">ST</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">UDISE+ PEN</label>
          <input
            placeholder="20241204507..."
            value={val.udisePen}
            onChange={(e) => patch({ udisePen: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">APAAR ID</label>
          <input
            placeholder="914-882-..."
            value={val.apaarId}
            onChange={(e) => patch({ apaarId: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Masked Aadhaar (Last 4 Digits)</label>
          <input
            placeholder="XXXX-XXXX-1234"
            value={val.aadhaarMasked}
            onChange={(e) => patch({ aadhaarMasked: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">e-Kalyan Scholarship ID</label>
          <input
            placeholder="JH-EKALYAN-..."
            value={val.ekalyanId}
            onChange={(e) => patch({ ekalyanId: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Transport Bus Route</label>
          <select
            value={val.transportRouteId}
            onChange={(e) => patch({ transportRouteId: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Self / No Bus Route</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.routeCode} — {r.routeName}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">Admission Documents Verified</label>
          <input
            placeholder="Birth Certificate, Aadhaar, Previous TC, Caste/Income Cert"
            value={val.documentsChecked}
            onChange={(e) => patch({ documentsChecked: e.target.value } as Partial<T>)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={val.rteQuota}
              onChange={(e) => patch({ rteQuota: e.target.checked } as Partial<T>)}
            />
            RTE 25% Quota (Full Fee Waiver)
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={val.bplStatus}
              onChange={(e) => patch({ bplStatus: e.target.checked } as Partial<T>)}
            />
            BPL Card Holder
          </label>
          {user.role === "ADMIN" && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-700">Sibling Discount (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                required step="0.01" value={val.siblingDiscount}
                onChange={(e) => patch({ siblingDiscount: e.target.value } as Partial<T>)}
                className="w-20 rounded-lg border border-slate-300 px-2.5 py-1 text-sm"
              />
            </div>
          )}
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-700">Student Fee Group</label>
            <select
              value={(val as any).studentType || "EXISTING"}
              onChange={(e) => patch({ studentType: e.target.value } as Partial<T>)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
            >
              <option value="EXISTING">Existing / Continuing</option>
              <option value="NEW_ADMISSION">New Admission</option>
              <option value="STAFF_WARD">Staff Ward</option>
              <option value="DAY_SCHOLAR">Day Scholar</option>
              <option value="HOSTELLER">Hosteller</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-700">Family Code</label>
            <input
              placeholder="e.g. FAM-0001"
              value={(val as any).familyGroupId || ""}
              onChange={(e) => patch({ familyGroupId: e.target.value } as Partial<T>)}
              className="w-28 rounded-lg border border-slate-300 px-2.5 py-1 text-xs uppercase"
            />
          </div>
        </div>
      </>
    );
  }

  const tabs = allowPromotion && <nav aria-label="Student tools" className="mb-5 flex gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm sm:w-fit">
    {[false,true].map(active => <button key={String(active)} aria-pressed={promoting===active}
      onClick={()=>{ if (active===promoting) return; setPromoting(active); if (!active) void load(); }}
      className={"inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold sm:flex-none sm:px-6 "+(promoting===active?"bg-indigo-700 text-white":"text-slate-600 hover:bg-slate-50")}>
      {active ? <GraduationCap size={19}/> : <Users size={18}/>}
      {active ? "Class Promotion" : "Student Register"}
    </button>)}
  </nav>;
  if (allowPromotion && promoting) return <AppShell user={user} title="Students" subtitle="Class promotion & graduation">
    {tabs}<PromotionReview role={user.role} />
  </AppShell>;
  return (
    <AppShell
      user={user}
      title={user.role === "PARENT" ? "My Children" : "Students & UDISE+ Registry"}
      subtitle="Student profiles, UDISE PEN / APAAR ID, category, RTE & transport allocation"
      actions={
        user.role === "PRINCIPAL" || user.role === "ADMIN" ? (
          <div data-tour="students-toolbar" className="flex flex-wrap gap-2">
            <a
              href="/api/students?format=csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </a>
            <button
              type="button"
              onClick={async () => {
                const params = new URLSearchParams({ page: "1", pageSize: "2000" });
                if (debounced) params.set("search", debounced);
                if (classroomFilter) params.set("classroomId", classroomFilter);
                const all: StudentRow[] = (await (await fetch(`/api/students?${params.toString()}`)).json()).students || [];
                downloadPdfTable({
                  filename: "Student_UDISE_Register.pdf",
                  title: "STUDENT ENROLLMENT & UDISE+ REGISTER",
                  meta: [`Total Students: ${all.length}`],
                  columns: ["Adm No", "Name", "Class", "Category", "UDISE PEN", "Guardian"],
                  rows: all.map((s) => [
                    s.admissionNo,
                    s.user.name,
                    s.classroom?.name || "—",
                    s.category,
                    s.udisePen || "—",
                    s.fatherName || s.guardianName || "—",
                  ]),
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              PDF Report
            </button>
            <button
              type="button"
              onClick={async () => {
                const params = new URLSearchParams({ page: "1", pageSize: "2000" });
                if (debounced) params.set("search", debounced);
                if (classroomFilter) params.set("classroomId", classroomFilter);
                const all: StudentRow[] = (await (await fetch(`/api/students?${params.toString()}`)).json()).students || [];
                await downloadStudentIdCardsPdf({
                  schoolName: "Dilip Central Academy",
                  session: "2026-27",
                  students: all.map((s) => ({
                    name: s.user.name,
                    admissionNo: s.admissionNo,
                    className: s.classroom?.name || "—",
                    rollNumber: s.rollNumber,
                    fatherName: s.fatherName || s.guardianName,
                    phone: s.guardianPhone || s.user.phone,
                    bloodGroup: s.bloodGroup,
                    busRoute: s.transportRoute ? `${s.transportRoute.routeCode} (${s.transportRoute.routeName})` : null,
                    dob: s.dateOfBirth,
                    photoDataUrl: s.photoDataUrl || null,
                  })),
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-[#6d1832] hover:bg-rose-100"
            >
              <CreditCard className="h-3.5 w-3.5" />
              ID Cards PDF
            </button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setShowImport(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Bulk CSV Import
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Enroll Student
            </button>
          </div>
        ) : undefined
      }
    >
      {tabs}
      {banner && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <span>{banner}</span>
          <button onClick={() => setBanner("")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {user.role !== "PARENT" && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative w-full sm:min-w-[220px] sm:flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, admission no, UDISE PEN, or email..."
              className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <select
            value={classroomFilter}
            onChange={(e) => {
              setClassroomFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Classrooms</option>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Adm / Roll</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">UDISE / Category</th>
                <th className="px-4 py-3">Parents / Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Loading student records...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No student records match your filter.
                  </td>
                </tr>
              ) : (
                students
                  .map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      <div className="font-semibold">{s.admissionNo}</div>
                      <div className="text-[11px] text-slate-400">
                        Roll: {s.rollNumber || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {s.user.name}
                      </div>
                      <div className="text-xs text-slate-500">{s.user.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      {user.role === "PRINCIPAL" || user.role === "ADMIN" ? (
                        <select
                          value={s.classroomId || ""}
                          onChange={(e) =>
                            void handleAssignClassroom(s.id, e.target.value)
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                        >
                          <option value="">Unassigned</option>
                          {classrooms.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-700">
                          {s.classroom?.name || "Unassigned"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="indigo">{s.category}</Badge>
                        {s.rteQuota && <Badge variant="emerald">RTE Quota</Badge>}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-500">
                        PEN: {s.udisePen || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-800">
                        {s.fatherName || s.guardianName || s.parent?.user.name || "—"}
                      </div>
                      <div className="text-slate-500">
                        {s.guardianPhone || s.parent?.user.phone || ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(s.enrollmentStatus)}>
                        {s.enrollmentStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(s);
                            trackClientActivity({
                              action: "STUDENT_PROFILE_VIEWED",
                              entity: "StudentProfile",
                              entityId: s.id,
                              details: `Opened profile details for ${s.user.name} (${s.admissionNo})`,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        {(user.role === "PRINCIPAL" || user.role === "ADMIN") && (
                          <button
                            type="button"
                            onClick={() => openEditStudent(s)}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {total > PER_PAGE && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {(page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, total)} of{" "}
              <strong>{total}</strong> students
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                Prev
              </button>
              <span className="font-semibold">
                Page {page} / {Math.ceil(total / PER_PAGE)}
              </span>
              <button
                type="button"
                disabled={page >= Math.ceil(total / PER_PAGE)}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Student Profile Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex min-w-0 items-center gap-3.5">
                {selected.photoDataUrl ? (
                  <img
                    src={selected.photoDataUrl}
                    alt={selected.user.name}
                    className="h-16 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs font-semibold text-slate-400">
                    No Photo
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="break-words text-lg font-semibold text-slate-900">
                    {selected.user.name}
                  </h3>
                  <p className="font-mono text-xs text-slate-500">
                    {selected.admissionNo} · Roll #{selected.rollNumber || "N/A"} ·{" "}
                    {selected.classroom?.name || "Unassigned"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {selected.houseName && (
                      <span className="inline-block rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        House: {selected.houseName}
                      </span>
                    )}
                    <Link
                      href={`/profiles?type=STUDENT&id=${selected.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      360° Profile <ExternalLink className="h-3 w-3" />
                    </Link>
                    {user.role !== "STUDENT" && user.role !== "PARENT" && (
                      <Link
                        href={`/documents?scope=STUDENT&studentId=${selected.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#6d1832] hover:bg-rose-100"
                      >
                        Docs Vault <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="mt-4 grid grid-cols-1 gap-3.5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Father&apos;s Name &amp; Phone</dt>
                <dd className="font-medium text-slate-900">
                  {selected.fatherName || "—"}
                  {selected.fatherPhone ? ` (${selected.fatherPhone})` : ""}
                  {selected.fatherOccupation ? ` · ${selected.fatherOccupation}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Mother&apos;s Name &amp; Phone</dt>
                <dd className="font-medium text-slate-900">
                  {selected.motherName || "—"}
                  {selected.motherPhone ? ` (${selected.motherPhone})` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Guardian / Emergency SOS</dt>
                <dd className="font-medium text-slate-900">
                  {selected.guardianPhone || "—"}
                  {selected.emergencyContact ? ` · SOS: ${selected.emergencyContact}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">DOB · Gender · Blood · Admitted</dt>
                <dd className="font-medium text-slate-900">
                  {selected.dateOfBirth ? formatDate(selected.dateOfBirth) : "—"} ·{" "}
                  {selected.gender || "—"} · {selected.bloodGroup || "—"} ·{" "}
                  {selected.admissionDate ? formatDateTime(selected.admissionDate) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">UDISE+ PEN / APAAR / Aadhaar</dt>
                <dd className="font-mono text-xs font-medium text-slate-900">
                  {selected.udisePen || "—"} · {selected.apaarId || "—"}
                  {selected.aadhaarMasked ? ` · ${selected.aadhaarMasked}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Category / BPL / e-Kalyan</dt>
                <dd className="font-medium text-slate-900">
                  {selected.category}
                  {selected.bplStatus ? " · BPL" : ""}
                  {selected.ekalyanId ? ` (${selected.ekalyanId})` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Previous School &amp; Birth Place</dt>
                <dd className="font-medium text-slate-900">
                  {selected.previousSchool || "Fresh Admission"}
                  {selected.birthPlace ? ` · ${selected.birthPlace}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Nationality &amp; Mother Tongue</dt>
                <dd className="font-medium text-slate-900">
                  {selected.nationality || "Indian"}
                  {selected.motherTongue ? ` · ${selected.motherTongue}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Transport Route</dt>
                <dd className="font-medium text-slate-900">
                  {selected.transportRoute
                    ? `${selected.transportRoute.routeCode} — ${selected.transportRoute.routeName}`
                    : "Self / No Bus"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Medical / Allergy Notes</dt>
                <dd className="font-medium text-rose-700">
                  {selected.medicalNotes || "None reported"}
                </dd>
              </div>
              {selected.documentsChecked && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Documents Verified at Admission</dt>
                  <dd className="font-medium text-slate-900">{selected.documentsChecked}</dd>
                </div>
              )}
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Address</dt>
                <dd className="font-medium text-slate-900">
                  {selected.address || "—"}
                </dd>
              </div>
              <StudentDocumentsSection studentId={selected.id} userRole={user.role} />
            </dl>
          </div>
        </div>
      )}

      {/* Enroll Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Direct Student Enrollment (UDISE+ / Jharkhand Format)
                </h3>
              </div>
              <button onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {error && (
              <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
            <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">Joining date · प्रवेश तिथि
                <input type="date" required min={form.dateOfBirth || "1900-01-01"} max={todayISO()} value={form.admissionDate}
                  onChange={e=>setForm({...form,admissionDate:e.target.value})} className="mt-1 w-full rounded-lg border border-slate-300 p-2"/>
              </label>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Student Full Name *</label>
                <input
                  required
                  placeholder="Student Full Name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Student Email *</label>
                <input
                  type="email"
                  required
                  placeholder="student@dca-mandu.edu.in"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Student Login Phone</label>
                <input
                  placeholder="+91 9835..."
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Classroom</label>
                <select
                  value={form.classroomId}
                  onChange={(e) => setForm({ ...form, classroomId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select Classroom</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {renderSharedFormSections(form as unknown as typeof editForm, (patch) =>
                setForm((prev) => ({ ...prev, ...patch }))
              )}
              <div className="sm:col-span-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-indigo-900">
                  Initial Fee Status (Paper Register / Paid Till When)
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Fee Already Paid Till (Paper Register)</label>
                    <select
                      aria-label="Fee Already Paid Till"
                      value={form.feePaidTillMonth}
                      onChange={(e) => setForm({ ...form, feePaidTillMonth: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Ask at first fee payment (Fee Counter)</option>
                      <option value="NOT_PAID">Not Paid Yet (Collect from Start Month)</option>
                      {getSessionMonthOptions().filter((m) => m.ym <= todayISO().slice(0, 7)).map((m) => (
                        <option key={m.ym} value={m.ym}>Paid Till {m.longLabel}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Fees Applicable From (Joining Month)</label>
                    <select
                      aria-label="Fees Applicable From"
                      value={form.feeStartMonth}
                      onChange={(e) => setForm({ ...form, feeStartMonth: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Session Start ({getSessionMonthOptions()[0]?.longLabel})</option>
                      {getSessionMonthOptions().map((m) => (
                        <option key={m.ym} value={m.ym}>{m.longLabel}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              <StudentCreateDocumentsPicker pendingDocs={pendingDocs} setPendingDocs={setPendingDocs} />
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Save &amp; Enroll Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Student Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Edit Student Profile — {editTarget.admissionNo}
                </h3>
                <p className="text-xs text-slate-500">{editTarget.user.email}</p>
              </div>
              <button type="button" onClick={() => setEditTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {error && (
              <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
            <form onSubmit={handleEditSave} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Student Phone</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Classroom</label>
                <select
                  value={editForm.classroomId}
                  onChange={(e) => setEditForm({ ...editForm, classroomId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Enrollment Status</label>
                <select
                  value={editForm.enrollmentStatus}
                  onChange={(e) =>
                    setEditForm({ ...editForm, enrollmentStatus: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {ENROLLMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              {renderSharedFormSections(editForm, (patch) =>
                setEditForm((prev) => ({ ...prev, ...patch }))
              )}
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Save Changes
                </button>
              </div>
            </form>
            <StudentDocumentsSection studentId={editTarget.id} userRole={user.role} />
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold">Bulk CSV Student Import</h3>
              <button onClick={() => setShowImport(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleBulkImport} className="mt-4 space-y-3">
              {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Target Classroom *</label>
                <select
                  value={importClassroomId}
                  onChange={(e) => setImportClassroomId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      Target Classroom: {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="student-import-csv" className="mb-1 block text-xs font-medium text-slate-700">CSV Rows *</label>
                <textarea
                  id="student-import-csv"
                  rows={6}
                  required
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
                />
                <p className="mt-1 text-xs text-slate-500">Name and Email are required. Leave AdmissionNo blank to assign it automatically.</p>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Import Students
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
