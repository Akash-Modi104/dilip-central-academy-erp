"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  FolderCheck,
  GraduationCap,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { Pagination, paginateSlice } from "./Pagination";
import { DocumentUploadModal, type DocumentTargets } from "./DocumentUploadModal";
import {
  CUSTOM_DOCUMENT_CODE,
  computeChecklistSummary,
  getAllowedTemplatesForRole,
  type DocumentContextTag,
  type DocumentScope,
  type DocumentTemplate,
} from "@/lib/documents";
import { downloadPdfTable } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import type { SessionUser, UserRole } from "@/lib/auth";

/* eslint-disable @typescript-eslint/no-explicit-any */
const CONTEXT_FILTERS: Array<"ALL" | DocumentContextTag> = [
  "ALL",
  "All India / UDISE+",
  "Jharkhand / JAC",
  "CBSE / SARAS",
  "Extra & Takeover",
];

const ROLE_VAULT_BANNER: Record<UserRole, string> = {
  ADMIN: "Full access to upload, view, verify, reject, and manage Student, Teacher, Principal & School (Jharkhand / CBSE SARAS) documents.",
  PRINCIPAL: "Can upload, view, and verify/reject Student, Staff, Leadership & CBSE/Jharkhand School compliance documents.",
  ACCOUNTANT: "Can upload & view School Affiliation/Takeover/Bus docs, Staff PAN/Aadhaar/Bank KYC docs, and Student scholarship/income/RTE documents.",
  TEACHER: "Can view & upload academic/identity docs ONLY for students in your assigned classes, manage your own faculty docs, and view School compliance records.",
  LIBRARIAN: "Document vault requires Admin, Principal, Accountant, or Teacher role.",
  STUDENT: "Document vault requires staff authorization.",
  PARENT: "Document vault requires staff authorization.",
};

export function DocumentsClient({ user }: { user: SessionUser }) {
  const [scope, setScope] = useState<DocumentScope>("STUDENT");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("");
  const [selectedPrincipalId, setSelectedPrincipalId] = useState<string>("");
  const [contextFilter, setContextFilter] = useState<"ALL" | DocumentContextTag>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [checklistOpen, setChecklistOpen] = useState(true);

  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<any[]>([]);
  const [schoolConfig, setSchoolConfig] = useState<any>(null);
  const [templatesByScope, setTemplatesByScope] = useState<Record<DocumentScope, DocumentTemplate[]>>({
    STUDENT: [],
    TEACHER: [],
    PRINCIPAL: [],
    SCHOOL: [],
  });
  const [targets, setTargets] = useState<DocumentTargets>({ students: [], teachers: [], principals: [] });
  const [flash, setFlash] = useState<{ tone: "ok" | "err"; msg: string } | null>(null);

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadDefaultCode, setUploadDefaultCode] = useState<string>(CUSTOM_DOCUMENT_CODE);

  // Image preview modal & reject modal
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const canVerify = user.role === "ADMIN" || user.role === "PRINCIPAL";
  const canUploadScope =
    scope === "SCHOOL"
      ? ["ADMIN", "PRINCIPAL", "ACCOUNTANT"].includes(user.role)
      : scope === "PRINCIPAL"
      ? ["ADMIN", "PRINCIPAL"].includes(user.role)
      : true;

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set("scope", scope);
      if (scope === "STUDENT" && selectedStudentId) sp.set("studentId", selectedStudentId);
      if (scope === "TEACHER" && selectedTeacherId) sp.set("teacherId", selectedTeacherId);
      if (scope === "PRINCIPAL" && selectedPrincipalId) sp.set("principalUserId", selectedPrincipalId);
      if (statusFilter !== "ALL") sp.set("status", statusFilter);

      const res = await fetch(`/api/documents?${sp.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setDocuments(d.documents || []);
        setSchoolConfig(d.schoolConfig || null);
        if (d.templates) setTemplatesByScope(d.templates);
        if (d.targets) setTargets(d.targets);
      }
    } finally {
      setLoading(false);
    }
  }, [scope, selectedStudentId, selectedTeacherId, selectedPrincipalId, statusFilter]);

  // Honor deep link /documents?scope=STUDENT|TEACHER|PRINCIPAL|SCHOOL&studentId=...&teacherId=...
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const s = (sp.get("scope") || "").toUpperCase() as DocumentScope;
    if (["STUDENT", "TEACHER", "PRINCIPAL", "SCHOOL"].includes(s)) {
      setScope(s);
    }
    if (sp.get("studentId")) setSelectedStudentId(sp.get("studentId") || "");
    if (sp.get("teacherId")) setSelectedTeacherId(sp.get("teacherId") || "");
    if (sp.get("principalUserId")) setSelectedPrincipalId(sp.get("principalUserId") || "");
  }, []);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const templates = templatesByScope[scope] || [];
  const allowedCodes = new Set(getAllowedTemplatesForRole(user.role, scope).map((t) => t.code));
  const filteredTemplates = templates
    .filter((t) => user.role === "ADMIN" || user.role === "PRINCIPAL" || allowedCodes.has(t.code))
    .filter((t) => contextFilter === "ALL" || t.contextTag === contextFilter);

  // Documents shown in Checklist (scoped to chosen person if selected) and Vault table
  const filteredDocs = documents.filter((d) => matchesSearch(d, search));
  const pagedDocs = paginateSlice(filteredDocs, page, 12);
  const summary = computeChecklistSummary(scope, documents);

  async function verifyDocument(doc: any) {
    setFlash(null);
    const res = await fetch(`/api/documents/${doc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify" }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setFlash({ tone: "ok", msg: `Verified "${doc.title}".` });
      void loadDocuments();
    } else {
      setFlash({ tone: "err", msg: d.error || "Could not verify document." });
    }
  }

  async function submitReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    const res = await fetch(`/api/documents/${rejectTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reject", rejectionReason: rejectReason }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setFlash({ tone: "ok", msg: `Marked "${rejectTarget.title}" as Rejected.` });
      setRejectTarget(null);
      setRejectReason("");
      void loadDocuments();
    } else {
      setFlash({ tone: "err", msg: d.error || "Rejection failed." });
    }
  }

  async function deleteDocument(doc: any) {
    if (!window.confirm(`Delete "${doc.title}" (${doc.fileName})?`)) return;
    const res = await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setFlash({ tone: "ok", msg: `Deleted "${doc.title}".` });
      void loadDocuments();
    } else {
      setFlash({ tone: "err", msg: d.error || "Delete failed." });
    }
  }

  function openUploadForTemplate(code: string) {
    setUploadDefaultCode(code);
    setUploadOpen(true);
  }

  function exportVaultPdf() {
    void downloadPdfTable({
      filename: `Documents_Vault_${scope}.pdf`,
      schoolName: schoolConfig?.schoolName || "Dilip Central Academy",
      title: `INDIAN / JHARKHAND & CBSE DOCUMENTS VAULT — ${scope}`,
      meta: [
        `Board Setting: ${schoolConfig?.board || "JAC / CBSE"} · Uploaded Files: ${filteredDocs.length}`,
        `Checklist Coverage: ${summary.uploadedSlots}/${summary.totalPredefined} optional predefined (${summary.verifiedSlots} verified, ${summary.customCount} extra custom)`,
      ],
      columns: ["Title", "Record / Owner", "Ref No.", "Status", "Uploaded (IST)"],
      rows: filteredDocs.map((d) => [
        d.title,
        d.ownerLabel,
        d.documentNo || "—",
        d.verificationStatus,
        `${formatDateTime(d.createdAt)} (${d.uploadedByName})`,
      ]),
      colWeights: [2.4, 2, 1.3, 1, 2],
    });
  }

  const scopeTabs: Array<[DocumentScope, string, React.ComponentType<{ className?: string }>]> = [
    ["STUDENT", "Student Documents", GraduationCap],
    ["TEACHER", "Teacher & Staff Docs", Users],
    ...(canVerify ? ([["PRINCIPAL", "Principal Governance", UserCheck]] as Array<[DocumentScope, string, React.ComponentType<{ className?: string }>]>) : []),
    ["SCHOOL", "School (Jharkhand & CBSE)", Building2],
  ];

  const canDeleteDoc = (d: any) =>
    user.role === "ADMIN" ||
    (user.role === "PRINCIPAL" && d.verificationStatus !== "VERIFIED") ||
    (d.uploadedById === user.id && d.verificationStatus === "UPLOADED");

  return (
    <AppShell
      user={user}
      title="Documents Vault & Compliance"
      subtitle="Indian, Jharkhand (JAC / JharSewa / e-Kalyan) & Future CBSE (SARAS / OASIS) predefined + extra custom uploads"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportVaultPdf}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Vault PDF
          </button>
          {canUploadScope && (
            <button
              type="button"
              onClick={() => openUploadForTemplate(CUSTOM_DOCUMENT_CODE)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22]"
            >
              <FilePlus2 className="h-3.5 w-3.5" /> Upload / Extra Doc
            </button>
          )}
        </div>
      }
    >
      {/* ROLE & BOARD INFO BANNER */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950">
        <div className="flex items-start gap-2.5">
          <FolderCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
          <div>
            <div className="font-bold">
              Dual-Board Ready: Jharkhand (JAC / JharSewa / e-Kalyan) + Future CBSE Affiliation (SARAS / Appendix IX)
            </div>
            <p className="mt-0.5 text-indigo-900/90">{ROLE_VAULT_BANNER[user.role]}</p>
          </div>
        </div>
        <Badge variant="indigo">Board: {schoolConfig?.board || "JAC / CBSE"}</Badge>
      </div>

      {flash && (
        <div
          className={`mb-4 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            flash.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{flash.msg}</span>
          <button type="button" onClick={() => setFlash(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* SCOPE TABS + PERSON FILTER + CONTEXT CHIPS */}
      <div className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
            {scopeTabs.map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setScope(k);
                  setPage(1);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  scope === k
                    ? "bg-[#6d1832] text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {scope === "STUDENT" && (
              <select
                aria-label="Filter Student Documents"
                value={selectedStudentId}
                onChange={(e) => {
                  setSelectedStudentId(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-64"
              >
                <option value="">All Visible Students ({targets.students.length})</option>
                {targets.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admissionNo} · {s.classroomName})
                  </option>
                ))}
              </select>
            )}
            {scope === "TEACHER" && (
              <select
                aria-label="Filter Teacher Documents"
                value={selectedTeacherId}
                onChange={(e) => {
                  setSelectedTeacherId(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-64"
              >
                <option value="">All Accessible Faculty ({targets.teachers.length})</option>
                {targets.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.employeeId})
                  </option>
                ))}
              </select>
            )}
            {scope === "PRINCIPAL" && (
              <select
                aria-label="Filter Principal Documents"
                value={selectedPrincipalId}
                onChange={(e) => {
                  setSelectedPrincipalId(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-56"
              >
                <option value="">All Principals ({targets.principals.length})</option>
                {targets.principals.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter Verification Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-auto"
            >
              <option value="ALL">All Statuses</option>
              <option value="UPLOADED">Uploaded (Pending Review)</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        {/* Context Filter Strip (UDISE+ / Jharkhand / CBSE SARAS / Extra & Takeover) */}
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
          {CONTEXT_FILTERS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setContextFilter(tag)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                contextFilter === tag
                  ? "bg-indigo-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tag === "ALL" ? "All Contexts" : tag}
            </button>
          ))}
        </div>

        <ListSearch
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search uploaded files by title, student/staff name, admission no, ref no, or issuing authority..."
          count={filteredDocs.length}
          total={documents.length}
        />
      </div>

      {/* PREDEFINED OPTIONAL CHECKLIST PANEL */}
      <div className="mb-5 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Predefined Optional Checklist &amp; Extra Uploads ({scope})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              All checklist slots are optional — upload what applies now ({summary.uploadedSlots}/{summary.totalPredefined} predefined covered · {summary.verifiedSlots} verified · {summary.customCount} custom extra).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canUploadScope && (
              <button
                type="button"
                onClick={() => openUploadForTemplate(CUSTOM_DOCUMENT_CODE)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Upload className="h-3.5 w-3.5" /> Add Custom / Extra Document
              </button>
            )}
            <button
              type="button"
              onClick={() => setChecklistOpen((o) => !o)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {checklistOpen ? "Hide Checklist" : "Show Checklist"}
            </button>
          </div>
        </div>

        {checklistOpen && (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTemplates.map((tpl) => {
              const matching = documents.filter((d) => d.templateCode === tpl.code);
              const hasVerified = matching.some((d) => d.verificationStatus === "VERIFIED");
              const hasUploaded = matching.length > 0;
              return (
                <div
                  key={tpl.code}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-xs transition ${
                    hasVerified
                      ? "border-emerald-200 bg-emerald-50/40"
                      : hasUploaded
                      ? "border-indigo-200 bg-indigo-50/40"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                      <Badge
                        variant={
                          tpl.contextTag === "CBSE / SARAS"
                            ? "indigo"
                            : tpl.contextTag === "Jharkhand / JAC"
                            ? "amber"
                            : tpl.contextTag === "Extra & Takeover"
                            ? "sky"
                            : "slate"
                        }
                      >
                        {tpl.contextTag}
                      </Badge>
                      {tpl.isCustom ? (
                        <Badge variant="indigo">{matching.length} extra</Badge>
                      ) : hasVerified ? (
                        <Badge variant="emerald">Verified ({matching.length})</Badge>
                      ) : hasUploaded ? (
                        <Badge variant="amber">Uploaded ({matching.length})</Badge>
                      ) : (
                        <Badge variant="slate">Optional</Badge>
                      )}
                    </div>
                    <div className="mt-2 font-bold text-slate-900">{tpl.label}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{tpl.description}</p>
                    <div className="mt-1 text-[10px] font-medium text-slate-400">
                      Issuer: {tpl.issuingAuthorityHint}
                    </div>
                  </div>
                  {canUploadScope && (
                    <div className="mt-3 flex justify-end border-t border-slate-200/70 pt-2">
                      <button
                        type="button"
                        onClick={() => openUploadForTemplate(tpl.code)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        <Upload className="h-3 w-3" /> {tpl.isCustom ? "Upload Extra File" : hasUploaded ? "Upload Another" : "Upload for Slot"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* UPLOADED DOCUMENTS VAULT */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Uploaded Documents ({filteredDocs.length})
        </h2>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400">Loading document vault…</div>
        ) : pagedDocs.rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
            No documents uploaded yet for this filter. Use any optional template or &quot;Add Custom / Extra Document&quot; above.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pagedDocs.rows.map((d) => {
              const isImage = String(d.mimeType || "").startsWith("image/");
              return (
                <div
                  key={d.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-xs sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="break-words text-sm font-bold text-slate-900">{d.title}</span>
                      <Badge variant={statusVariant(d.verificationStatus)}>{d.verificationStatus}</Badge>
                      <Badge variant="slate">{d.category}</Badge>
                      {d.templateCode === CUSTOM_DOCUMENT_CODE && <Badge variant="sky">Extra / Custom</Badge>}
                    </div>
                    <div className="text-slate-700">
                      <strong>{d.ownerLabel}</strong>
                      {d.ownerSubLabel ? ` · ${d.ownerSubLabel}` : ""}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                      <span className="font-mono">{d.fileName} ({Math.max(1, Math.round(d.fileSize / 1024))} KB)</span>
                      {d.documentNo && <span>Ref: <strong className="font-mono text-slate-700">{d.documentNo}</strong></span>}
                      {d.issuedBy && <span>Issuer: {d.issuedBy}</span>}
                      {d.issueDate && <span>Issued: {formatDate(d.issueDate)}</span>}
                      {d.expiryDate && <span>Expiry: {formatDate(d.expiryDate)}</span>}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Uploaded {formatDateTime(d.createdAt)} by <strong>{d.uploadedByName}</strong>
                      {d.verifiedByName && d.verifiedAt && (
                        <> · Reviewed {formatDateTime(d.verifiedAt)} by <strong>{d.verifiedByName}</strong></>
                      )}
                    </div>
                    {d.rejectionReason && (
                      <div className="rounded-md bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-800">
                        Rejection Reason: {d.rejectionReason}
                      </div>
                    )}
                    {d.notes && <div className="text-[11px] italic text-slate-600">{d.notes}</div>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {isImage ? (
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(d)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> Preview
                      </button>
                    ) : (
                      <a
                        href={`/api/documents/${d.id}/file`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open PDF
                      </a>
                    )}
                    <a
                      href={`/api/documents/${d.id}/file?download=1`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </a>
                    {canVerify && d.verificationStatus !== "VERIFIED" && (
                      <button
                        type="button"
                        onClick={() => void verifyDocument(d)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                      </button>
                    )}
                    {canVerify && d.verificationStatus !== "REJECTED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setRejectTarget(d);
                          setRejectReason("");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    )}
                    {canDeleteDoc(d) && (
                      <button
                        type="button"
                        onClick={() => void deleteDocument(d)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-3">
          <Pagination page={page} total={filteredDocs.length} pageSize={12} onChange={setPage} label="documents" />
        </div>
      </div>

      {/* UPLOAD MODAL */}
      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          setFlash({ tone: "ok", msg: "Document uploaded safely and logged in audit trail." });
          void loadDocuments();
        }}
        userRole={user.role}
        defaultScope={scope}
        defaultTemplateCode={uploadDefaultCode}
        defaultStudentId={selectedStudentId}
        defaultTeacherId={selectedTeacherId}
        defaultPrincipalUserId={selectedPrincipalId}
        targets={targets}
      />

      {/* IMAGE PREVIEW MODAL */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-3">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-slate-900">{previewDoc.title}</div>
                <div className="text-[11px] text-slate-500">
                  {previewDoc.ownerLabel} · Uploaded {formatDateTime(previewDoc.createdAt)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/documents/${previewDoc.id}/file?download=1`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/documents/${previewDoc.id}/file`}
              alt={previewDoc.title}
              className="mx-auto max-h-[75vh] rounded-lg border border-slate-200 object-contain"
            />
          </div>
        </div>
      )}

      {/* REJECT REASON MODAL */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
          <form
            onSubmit={submitReject}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-amber-600" /> Reject Uploaded Document
              </h3>
              <button type="button" onClick={() => setRejectTarget(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-600">
              Rejecting <strong>{rejectTarget.title}</strong> ({rejectTarget.fileName}). State why so staff can re-upload a clear copy.
            </p>
            <textarea
              required
              rows={3}
              minLength={3}
              placeholder="e.g. Document image blurry / Missing Circle Officer stamp / Expired date..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="mt-2.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Confirm Reject
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
