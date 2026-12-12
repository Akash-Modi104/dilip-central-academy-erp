"use client";

import React, { useEffect, useState } from "react";
import { Upload, X, FileCheck2, Info } from "lucide-react";
import {
  CUSTOM_DOCUMENT_CODE,
  MAX_DOCUMENT_BYTES,
  getAllowedTemplatesForRole,
  getTemplatesForScope,
  type DocumentScope,
  type DocumentTemplate,
} from "@/lib/documents";
import type { UserRole } from "@/lib/auth";

export interface DocumentTargets {
  students: Array<{ id: string; admissionNo: string; name: string; classroomName?: string }>;
  teachers: Array<{ id: string; employeeId: string; name: string; department?: string; isSelf?: boolean }>;
  principals: Array<{ id: string; name: string; email?: string }>;
}

interface DocumentUploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
  userRole: UserRole;
  defaultScope: DocumentScope;
  defaultTemplateCode?: string;
  defaultStudentId?: string;
  defaultTeacherId?: string;
  defaultPrincipalUserId?: string;
  lockedScopeAndTarget?: boolean;
  targets?: DocumentTargets;
}

const EMPTY_TARGETS: DocumentTargets = { students: [], teachers: [], principals: [] };

export function DocumentUploadModal({
  open,
  onClose,
  onUploaded,
  userRole,
  defaultScope,
  defaultTemplateCode,
  defaultStudentId,
  defaultTeacherId,
  defaultPrincipalUserId,
  lockedScopeAndTarget = false,
  targets = EMPTY_TARGETS,
}: DocumentUploadModalProps) {
  const [scope, setScope] = useState<DocumentScope>(defaultScope);
  const [templateCode, setTemplateCode] = useState<string>(defaultTemplateCode || CUSTOM_DOCUMENT_CODE);
  const [studentId, setStudentId] = useState<string>(defaultStudentId || "");
  const [teacherId, setTeacherId] = useState<string>(defaultTeacherId || "");
  const [principalUserId, setPrincipalUserId] = useState<string>(defaultPrincipalUserId || "");
  const [title, setTitle] = useState<string>("");
  const [documentNo, setDocumentNo] = useState<string>("");
  const [issuedBy, setIssuedBy] = useState<string>("");
  const [issueDate, setIssueDate] = useState<string>("");
  const [expiryDate, setExpiryDate] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const templates: DocumentTemplate[] = getAllowedTemplatesForRole(userRole, scope);
  const activeTemplate = templates.find((t) => t.code === templateCode) || templates[templates.length - 1];

  const targetsRef = React.useRef(targets);
  targetsRef.current = targets;

  useEffect(() => {
    if (!open) return;
    const curTargets = targetsRef.current;
    const roleAllowed = getAllowedTemplatesForRole(userRole, defaultScope);
    const preferred =
      roleAllowed.find((t) => t.code === defaultTemplateCode)?.code ||
      roleAllowed[0]?.code ||
      CUSTOM_DOCUMENT_CODE;
    setScope(defaultScope);
    setTemplateCode(preferred);
    setStudentId(defaultStudentId || curTargets.students[0]?.id || "");
    const selfTeacher = curTargets.teachers.find((t) => t.isSelf)?.id;
    setTeacherId(defaultTeacherId || selfTeacher || curTargets.teachers[0]?.id || "");
    setPrincipalUserId(defaultPrincipalUserId || curTargets.principals[0]?.id || "");
    setTitle("");
    setDocumentNo("");
    setIssuedBy("");
    setIssueDate("");
    setExpiryDate("");
    setNotes("");
    setFile(null);
    setError("");
  }, [open, userRole, defaultScope, defaultTemplateCode, defaultStudentId, defaultTeacherId, defaultPrincipalUserId]);

  if (!open) return null;

  const allowedScopes: DocumentScope[] =
    userRole === "ADMIN" || userRole === "PRINCIPAL"
      ? ["STUDENT", "TEACHER", "PRINCIPAL", "SCHOOL"]
      : userRole === "ACCOUNTANT"
      ? ["STUDENT", "TEACHER", "SCHOOL"]
      : ["STUDENT", "TEACHER"];

  function handleScopeChange(nextScope: DocumentScope) {
    setScope(nextScope);
    const list = getAllowedTemplatesForRole(userRole, nextScope);
    setTemplateCode(list[0]?.code || getTemplatesForScope(nextScope)[0]?.code || CUSTOM_DOCUMENT_CODE);
    setTitle("");
    setError("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setError("");
    if (!file) {
      setError("Please select a PDF, JPG, PNG, or WebP document file to upload.");
      return;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      setError("Selected file exceeds 5 MB limit.");
      return;
    }
    if (activeTemplate?.isCustom && title.trim().length < 3) {
      setError("Please enter a clear custom document name (at least 3 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("scope", scope);
      fd.set("templateCode", templateCode);
      if (scope === "STUDENT") fd.set("studentId", studentId);
      if (scope === "TEACHER") fd.set("teacherId", teacherId);
      if (scope === "PRINCIPAL") fd.set("principalUserId", principalUserId);
      if (title.trim()) fd.set("title", title.trim());
      if (documentNo.trim()) fd.set("documentNo", documentNo.trim());
      if (issuedBy.trim()) fd.set("issuedBy", issuedBy.trim());
      if (issueDate) fd.set("issueDate", issueDate);
      if (expiryDate) fd.set("expiryDate", expiryDate);
      if (notes.trim()) fd.set("notes", notes.trim());
      fd.set("file", file);

      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Upload failed.");
      } else {
        onUploaded();
        onClose();
      }
    } catch {
      setError("Network error while uploading document.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Upload Indian / Jharkhand / CBSE Document</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Select an optional predefined checklist slot or upload any extra custom file (PDF, JPG, PNG, WebP · max 5 MB).
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
          {!lockedScopeAndTarget && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Document Scope *</label>
                <select
                  aria-label="Document Scope"
                  value={scope}
                  onChange={(e) => handleScopeChange(e.target.value as DocumentScope)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {allowedScopes.map((s) => (
                    <option key={s} value={s}>
                      {s === "STUDENT"
                        ? "Student Document"
                        : s === "TEACHER"
                        ? "Teacher / Staff Document"
                        : s === "PRINCIPAL"
                        ? "Principal Document"
                        : "School / CBSE & JAC Compliance"}
                    </option>
                  ))}
                </select>
              </div>

              {scope === "STUDENT" && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Student *</label>
                  <select
                    aria-label="Target Student"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select Student…</option>
                    {targets.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.admissionNo}{s.classroomName ? ` · ${s.classroomName}` : ""})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {scope === "TEACHER" && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Teacher / Staff *</label>
                  <select
                    aria-label="Target Teacher"
                    value={teacherId}
                    onChange={(e) => setTeacherId(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select Teacher…</option>
                    {targets.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.employeeId}{t.department ? ` · ${t.department}` : ""})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {scope === "PRINCIPAL" && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Principal *</label>
                  <select
                    aria-label="Target Principal"
                    value={principalUserId}
                    onChange={(e) => setPrincipalUserId(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select Principal…</option>
                    {targets.principals.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Document Type (Predefined Optional or Extra) *</label>
            <select
              aria-label="Document Template"
              value={templateCode}
              onChange={(e) => setTemplateCode(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {templates.map((t) => (
                <option key={t.code} value={t.code}>
                  [{t.contextTag}] {t.label}
                </option>
              ))}
            </select>
            {activeTemplate && (
              <div className="mt-1.5 flex items-start gap-2 rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-[11px] text-indigo-900">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                <div>
                  <div><strong>{activeTemplate.recommendedFor}</strong> — {activeTemplate.description}</div>
                  <div className="mt-0.5 text-indigo-700">Usual Issuer: {activeTemplate.issuingAuthorityHint}</div>
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Document Title {activeTemplate?.isCustom ? "*" : "(Optional custom label)"}
              </label>
              <input
                required={Boolean(activeTemplate?.isCustom)}
                placeholder={activeTemplate?.isCustom ? "e.g. National Karate Certificate / Land NOC" : activeTemplate?.label}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Certificate / Reference No.</label>
              <input
                placeholder="e.g. JHRC/2026/11402 or CBSE/AFF/..."
                value={documentNo}
                onChange={(e) => setDocumentNo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Issuing Authority</label>
              <input
                placeholder={activeTemplate?.issuingAuthorityHint.slice(0, 34) || "JharSewa / UIDAI / JAC / CBSE"}
                value={issuedBy}
                onChange={(e) => setIssuedBy(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Issue Date</label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Valid Until / Expiry {activeTemplate?.hasExpiry ? "(Recommended)" : "(Optional)"}
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Notes / Remarks (Optional)</label>
            <input
              placeholder="Any remark (e.g. Original verified against DigiLocker, Valid for Session 2026-27)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Attach File (PDF, JPG, PNG, WebP · Max 5 MB) *</label>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40">
              {file ? (
                <>
                  <FileCheck2 className="h-6 w-6 text-emerald-600" />
                  <span className="font-semibold text-slate-900">{file.name}</span>
                  <span className="text-[11px] text-slate-500">
                    {Math.max(1, Math.round(file.size / 1024))} KB · Click to replace file
                  </span>
                </>
              ) : (
                <>
                  <Upload className="h-6 w-6 text-indigo-600" />
                  <span className="font-semibold text-slate-700">Choose PDF or Scanned Photo</span>
                  <span className="text-[11px] text-slate-500">PDF, JPG, PNG or WebP up to 5 MB</span>
                </>
              )}
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6d1832] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4c0f22] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {submitting ? "Uploading…" : "Upload Document"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
