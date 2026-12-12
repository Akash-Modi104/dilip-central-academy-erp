"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderCheck,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, statusVariant } from "./Badge";
import { DocumentUploadModal } from "./DocumentUploadModal";
import {
  CUSTOM_DOCUMENT_CODE,
  MAX_DOCUMENT_BYTES,
  computeChecklistSummary,
  getAllowedTemplatesForRole,
  type DocumentScope,
} from "@/lib/documents";
import { formatDateTime } from "@/lib/format";
import type { UserRole } from "@/lib/auth";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface PendingAttachmentDocument {
  templateCode: string;
  title: string;
  documentNo: string;
  issuedBy: string;
  file: File;
}
export type PendingStudentDocument = PendingAttachmentDocument;

export function PersonDocumentsSection({
  scope,
  targetId,
  userRole,
  canUploadOverride,
}: {
  scope: "STUDENT" | "TEACHER" | "PRINCIPAL";
  targetId: string;
  userRole: UserRole;
  canUploadOverride?: boolean;
}) {
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadCode, setUploadCode] = useState<string>(CUSTOM_DOCUMENT_CODE);
  const [showChecklist, setShowChecklist] = useState(false);
  const [note, setNote] = useState("");

  const canAccess = ["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"].includes(userRole);
  const canVerify = userRole === "ADMIN" || userRole === "PRINCIPAL";
  const allowUpload =
    canUploadOverride !== undefined
      ? canUploadOverride
      : scope === "PRINCIPAL"
      ? userRole === "ADMIN" || userRole === "PRINCIPAL"
      : canAccess;

  const loadDocs = useCallback(async () => {
    if (!canAccess || !targetId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const paramKey =
        scope === "STUDENT" ? "studentId" : scope === "TEACHER" ? "teacherId" : "principalUserId";
      const res = await fetch(`/api/documents?scope=${scope}&${paramKey}=${encodeURIComponent(targetId)}`);
      if (res.ok) {
        const d = await res.json();
        setDocs(d.documents || []);
      }
    } finally {
      setLoading(false);
    }
  }, [canAccess, scope, targetId]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  if (!canAccess) return null;

  const summary = computeChecklistSummary(scope, docs);
  const allowedTemplates = getAllowedTemplatesForRole(userRole, scope);
  const headingLabel =
    scope === "STUDENT"
      ? "Student Documents"
      : scope === "TEACHER"
      ? "Faculty & Staff Documents"
      : "Principal Governance Documents";

  async function verifyDoc(id: string) {
    const res = await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify" }),
    });
    if (res.ok) {
      setNote("Document verified.");
      void loadDocs();
    }
  }

  async function deleteDoc(d: any) {
    if (!window.confirm(`Delete "${d.title}" (${d.fileName})?`)) return;
    const res = await fetch(`/api/documents/${d.id}`, { method: "DELETE" });
    if (res.ok) {
      setNote("Document deleted.");
      void loadDocs();
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <FolderCheck className="h-4 w-4 text-indigo-600" />
            {headingLabel} — Indian / Jharkhand &amp; CBSE ({docs.length})
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Optional checklist: {summary.uploadedSlots}/{summary.totalPredefined} covered · {summary.verifiedSlots} verified · {summary.customCount} custom extra
          </div>
        </div>
        {allowUpload && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setShowChecklist((s) => !s)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {showChecklist ? "Hide Checklist" : "Optional Checklist"}
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadCode(CUSTOM_DOCUMENT_CODE);
                setUploadOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4c0f22]"
            >
              <Upload className="h-3 w-3" /> Upload / Extra Doc
            </button>
          </div>
        )}
      </div>

      {note && <div className="mt-2 text-[11px] font-semibold text-emerald-700">{note}</div>}

      {showChecklist && allowUpload && (
        <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
          {allowedTemplates.map((tpl) => {
            const count = docs.filter((d) => d.templateCode === tpl.code).length;
            return (
              <button
                key={tpl.code}
                type="button"
                onClick={() => {
                  setUploadCode(tpl.code);
                  setUploadOpen(true);
                }}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[11px] hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <span className="min-w-0 truncate font-medium text-slate-800">{tpl.label}</span>
                <Badge variant={count > 0 ? "emerald" : "slate"}>{count > 0 ? `${count} uploaded` : "+ Upload"}</Badge>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2.5 space-y-1.5 text-xs">
        {loading ? (
          <div className="py-3 text-center text-[11px] text-slate-400">Loading documents…</div>
        ) : docs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-white py-3 text-center text-[11px] text-slate-500">
            No files attached yet.{allowUpload ? ' Click "Upload / Extra Doc" or "Optional Checklist" above.' : ""}
          </div>
        ) : (
          docs.map((d) => (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-900">{d.title}</span>
                  <Badge variant={statusVariant(d.verificationStatus)}>{d.verificationStatus}</Badge>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {d.fileName} ({Math.max(1, Math.round(d.fileSize / 1024))} KB)
                  {d.documentNo ? ` · Ref ${d.documentNo}` : ""}
                  {` · ${formatDateTime(d.createdAt)}`}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <a
                  href={`/api/documents/${d.id}/file`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3 w-3" /> Open
                </a>
                <a
                  href={`/api/documents/${d.id}/file?download=1`}
                  className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3" />
                </a>
                {canVerify && d.verificationStatus !== "VERIFIED" && (
                  <button
                    type="button"
                    onClick={() => void verifyDoc(d.id)}
                    title="Verify document"
                    className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Verify
                  </button>
                )}
                {(userRole === "ADMIN" || (userRole === "PRINCIPAL" && d.verificationStatus !== "VERIFIED")) && (
                  <button
                    type="button"
                    onClick={() => void deleteDoc(d)}
                    title="Delete document"
                    className="rounded border border-rose-200 bg-rose-50 px-1.5 py-1 text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          setNote("Document uploaded and logged.");
          void loadDocs();
        }}
        userRole={userRole}
        defaultScope={scope}
        defaultTemplateCode={uploadCode}
        defaultStudentId={scope === "STUDENT" ? targetId : undefined}
        defaultTeacherId={scope === "TEACHER" ? targetId : undefined}
        defaultPrincipalUserId={scope === "PRINCIPAL" ? targetId : undefined}
        lockedScopeAndTarget
      />
    </div>
  );
}

export function StudentDocumentsSection({
  studentId,
  userRole,
}: {
  studentId: string;
  userRole: UserRole;
}) {
  return <PersonDocumentsSection scope="STUDENT" targetId={studentId} userRole={userRole} />;
}

export function PersonCreateDocumentsPicker({
  scope = "STUDENT",
  userRole = "ADMIN",
  pendingDocs,
  setPendingDocs,
}: {
  scope?: DocumentScope;
  userRole?: UserRole;
  pendingDocs: PendingAttachmentDocument[];
  setPendingDocs: React.Dispatch<React.SetStateAction<PendingAttachmentDocument[]>>;
}) {
  const templates = getAllowedTemplatesForRole(userRole, scope);
  const [templateCode, setTemplateCode] = useState<string>(templates[0]?.code || CUSTOM_DOCUMENT_CODE);
  const [title, setTitle] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [issuedBy, setIssuedBy] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");

  const activeTpl = templates.find((t) => t.code === templateCode) || templates[templates.length - 1];

  function addPendingDoc() {
    setErr("");
    if (!file) {
      setErr("Choose a PDF/JPG/PNG/WebP file first.");
      return;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      setErr("File exceeds 5 MB maximum size.");
      return;
    }
    const resolvedTitle = title.trim() || (activeTpl?.isCustom ? "" : activeTpl?.label || "");
    if (activeTpl?.isCustom && resolvedTitle.length < 3) {
      setErr("Enter a title for this extra / custom document.");
      return;
    }
    setPendingDocs((prev) => [
      ...prev,
      { templateCode, title: resolvedTitle, documentNo: documentNo.trim(), issuedBy: issuedBy.trim(), file },
    ]);
    setTitle("");
    setDocumentNo("");
    setIssuedBy("");
    setFile(null);
  }

  return (
    <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
          Attach Optional / Extra Documents on Create ({pendingDocs.length})
        </div>
        <span className="text-[10px] text-slate-500">PDF / JPG / PNG / WebP · max 5 MB each</span>
      </div>

      {err && <div className="mb-2 text-[11px] font-semibold text-rose-700">{err}</div>}

      <div className="grid gap-2 sm:grid-cols-2">
        <select
          aria-label="Create Document Type"
          value={templateCode}
          onChange={(e) => setTemplateCode(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          {templates.map((t) => (
            <option key={t.code} value={t.code}>
              [{t.contextTag}] {t.label}
            </option>
          ))}
        </select>
        <input
          placeholder={activeTpl?.isCustom ? "Custom document name *" : "Optional custom title / label"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
        <input
          placeholder="Document / Cert No. (optional)"
          value={documentNo}
          onChange={(e) => setDocumentNo(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
        <div className="flex items-center gap-1.5">
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="min-w-0 flex-1 text-[11px] text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-indigo-50 file:px-2 file:py-1 file:text-[11px] file:font-semibold file:text-indigo-700"
          />
          <button
            type="button"
            onClick={addPendingDoc}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
          >
            <Plus className="h-3 w-3" /> Attach
          </button>
        </div>
      </div>

      {pendingDocs.length > 0 && (
        <div className="mt-2 space-y-1">
          {pendingDocs.map((pd, i) => (
            <div
              key={`${pd.templateCode}-${i}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
            >
              <span className="min-w-0 truncate">
                <strong>{pd.title}</strong> · {pd.file.name} ({Math.max(1, Math.round(pd.file.size / 1024))} KB)
              </span>
              <button
                type="button"
                onClick={() => setPendingDocs((prev) => prev.filter((_, idx) => idx !== i))}
                className="text-rose-600 hover:text-rose-800"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function StudentCreateDocumentsPicker({
  pendingDocs,
  setPendingDocs,
}: {
  pendingDocs: PendingStudentDocument[];
  setPendingDocs: React.Dispatch<React.SetStateAction<PendingStudentDocument[]>>;
}) {
  return (
    <PersonCreateDocumentsPicker
      scope="STUDENT"
      userRole="ADMIN"
      pendingDocs={pendingDocs}
      setPendingDocs={setPendingDocs}
    />
  );
}
