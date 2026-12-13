"use client";

import React, { useEffect, useState } from "react";
import { FileBadge2, Printer, Plus, Download, X, Ban, Search } from "lucide-react";
import { AppShell } from "./AppShell";
import { StudentPicker } from "./StudentPicker";
import { Badge, statusVariant } from "./Badge";
import { Pagination, paginateSlice } from "./Pagination";
import { SearchableSelect } from "./SearchableSelect";
import { formatDate, formatDateTime } from "@/lib/format";
import { downloadCertificatePdf } from "@/lib/download";
import { trackClientActivity } from "@/lib/client-audit";
import type { SessionUser } from "@/lib/auth";

interface Certificate {
  id: string;
  certificateNo: string;
  type: string;
  reason: string | null;
  conduct: string;
  feeCleared: boolean;
  includeFeeStatus?: boolean;
  overrideReason?: string | null;
  status?: string;
  revokedAt?: string | null;
  revokeReason?: string | null;
  issuedByName: string;
  issuedAt: string;
  principalSignatureSnapshot?: string | null;
  schoolNameSnapshot?: string | null;
  addressSnapshot?: string | null;
  udiseCodeSnapshot?: string | null;
  affiliationNoSnapshot?: string | null;
  student: {
    admissionNo: string;
    fatherName?: string | null;
    motherName?: string | null;
    dateOfBirth?: string | null;
    udisePen?: string | null;
    category?: string;
    user: { name: string };
    classroom: { name: string } | null;
  };
}

interface StudentOption {
  id: string;
  admissionNo: string;
  user: { name: string };
  classroom: { name: string } | null;
}

export function CertificatesClient({ user }: { user: SessionUser }) {
  const [schoolConfig, setSchoolConfig] = useState<{
    schoolName: string;
    udiseCode: string;
    affiliationNo: string;
    address: string;
    principalName: string;
    principalSignature?: string;
  } | null>(null);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [preview, setPreview] = useState<Certificate | null>(null);
  const [showIssue, setShowIssue] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    studentId: "",
    type: "BONAFIDE",
    reason: "e-Kalyan Jharkhand Scholarship",
    conduct: "Good & Satisfactory",
    includeFeeStatus: false,
    includeSignature: true,
    overrideFeeCheck: false,
    overrideReason: "",
  });
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [certPage, setCertPage] = useState(1);
  const [notice, setNotice] = useState("");

  async function revokeCertificate(cert: Certificate) {
    const revokeReason = window.prompt(`Revoke ${cert.certificateNo} for ${cert.student.user.name}?\nEnter reason (required):`);
    if (!revokeReason) return;
    const res = await fetch("/api/certificates", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cert.id, revokeReason }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || "Failed to revoke certificate.");
      return;
    }
    setNotice(`${cert.certificateNo} revoked.`);
    void load();
  }

  const visibleCertificates = certificates.filter((c) => {
    if (typeFilter !== "ALL" && c.type !== typeFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.certificateNo.toLowerCase().includes(q) ||
      c.student.user.name.toLowerCase().includes(q) ||
      c.student.admissionNo.toLowerCase().includes(q) ||
      (c.reason || "").toLowerCase().includes(q)
    );
  });

  async function load() {
    const res = await fetch("/api/certificates");
    const data = await res.json();
    setSchoolConfig(data.schoolConfig || null);
    setCertificates(data.certificates || []);
    setStudents(data.students || []);
    if (!form.studentId && data.students?.[0]) {
      setForm((p) => ({ ...p, studentId: data.students[0].id }));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function issueCertificate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to issue certificate.");
      return;
    }
    setShowIssue(false);
    setPreview(data.certificate);
    void load();
  }

  return (
    <AppShell
      user={user}
      title="Certificates & Transfer Certificate (TC)"
      subtitle="Official Bonafide, Character, Fee Paid & TC issuance with fee clearance check"
      actions={
        (user.role === "ADMIN" || user.role === "PRINCIPAL") ? (
          <button
            type="button"
            onClick={() => setShowIssue(true)}
            className="no-print inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Issue Certificate / TC
          </button>
        ) : undefined
      }
    >
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCertPage(1); }}
            placeholder="Search by name, admission no, certificate no or purpose..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => { setTypeFilter(e.target.value); setCertPage(1); }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">All types ({certificates.length})</option>
          <option value="TRANSFER">Transfer (TC)</option>
          <option value="BONAFIDE">Bonafide</option>
          <option value="CHARACTER">Character</option>
          <option value="FEE_PAID">Fee Paid</option>
        </select>
      </div>
      {notice && (
        <div className="no-print mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{notice}</div>
      )}
      {visibleCertificates.length === 0 && (
        <div className="no-print rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          No certificates match your search.
        </div>
      )}
      <div className="no-print grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {paginateSlice(visibleCertificates, certPage, 9).rows.map((cert) => (
          <div
            key={cert.id}
            className="card-hover flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileBadge2 className="h-5 w-5 text-indigo-600" />
                  <div>
                    <div className="font-mono text-xs font-semibold text-indigo-700">
                      {cert.certificateNo}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      {cert.student.user.name}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant={statusVariant(cert.type)}>{cert.type.replace("_", " ")}</Badge>
                  {cert.status === "REVOKED" && <Badge variant={statusVariant("REJECTED")}>REVOKED</Badge>}
                  {!cert.feeCleared && cert.status !== "REVOKED" && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Dues overridden</span>
                  )}
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {cert.student.classroom?.name || "—"} · Adm {cert.student.admissionNo}
              </p>
              {cert.reason && (
                <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
                  Purpose: {cert.reason}
                </p>
              )}
              {cert.status === "REVOKED" && (
                <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">
                  Revoked {cert.revokedAt ? formatDateTime(cert.revokedAt) : ""}: {cert.revokeReason}
                </p>
              )}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-400">
                Issued {formatDateTime(cert.issuedAt)}
              </span>
              {cert.status === "REVOKED" ? (
                <span className="font-semibold text-rose-600">Not valid</span>
              ) : (
              <div className="flex items-center gap-3">
                {(user.role === "ADMIN" || user.role === "PRINCIPAL") && (
                  <button
                    type="button"
                    onClick={() => void revokeCertificate(cert)}
                    className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Revoke
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    downloadCertificatePdf({
                      schoolName: cert.schoolNameSnapshot || schoolConfig?.schoolName || "Dilip Central Academy",
                      address: cert.addressSnapshot || schoolConfig?.address || "Mandu, Ramgarh, Jharkhand - 825316",
                      udiseCode: cert.udiseCodeSnapshot || schoolConfig?.udiseCode || "20241204507",
                      affiliationNo: cert.affiliationNoSnapshot ?? (schoolConfig?.affiliationNo || ""),
                      certificateNo: cert.certificateNo,
                      type: cert.type,
                      studentName: cert.student.user.name,
                      fatherName: cert.student.fatherName || "—",
                      motherName: cert.student.motherName || "—",
                      admissionNo: cert.student.admissionNo,
                      udisePen: cert.student.udisePen || "—",
                      className: cert.student.classroom?.name || "—",
                      category: cert.student.category,
                      dob: cert.student.dateOfBirth ? formatDate(cert.student.dateOfBirth) : "As per register",
                      conduct: cert.conduct,
                      reason: cert.reason || "Official request",
                      feeCleared: cert.feeCleared,
                      includeFeeStatus: cert.includeFeeStatus ?? cert.type === "FEE_PAID",
                      issuedAt: cert.issuedAt,
                      issuedByName: cert.issuedByName,
                      principalSignatureSnapshot: cert.principalSignatureSnapshot,
                    })
                  }
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreview(cert)}
                  className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
              </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <Pagination page={certPage} total={visibleCertificates.length} pageSize={9} onChange={setCertPage} label="certificates" />

      {/* Printable Certificate Preview */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border-4 border-double border-indigo-900/30 bg-white p-8 shadow-2xl">
            <div className="no-print mb-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  trackClientActivity({
                    action: "CERTIFICATE_PRINTED",
                    entity: "Certificate",
                    entityId: preview.certificateNo,
                    details: `Printed ${preview.type} Certificate ${preview.certificateNo} (${preview.student.user.name})`,
                  });
                  window.print();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print Official Copy
              </button>
              <button onClick={() => setPreview(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="border-b-2 border-slate-300 pb-4 text-center">
              <img
                src="/images/school-crest.png"
                alt="School Crest"
                className="mx-auto mb-2 h-14 w-14 rounded-full border border-rose-200 bg-[#fffaf3] object-contain p-0.5"
              />
              <h2 className="text-xl font-bold tracking-wide text-slate-900">
                {preview.schoolNameSnapshot || schoolConfig?.schoolName || "Dilip Central Academy"}
              </h2>
              <p className="text-xs text-slate-600">{preview.addressSnapshot || schoolConfig?.address}</p>
              <p className="text-xs font-medium text-indigo-700">
                UDISE Code: {preview.udiseCodeSnapshot || schoolConfig?.udiseCode}
                {(preview.affiliationNoSnapshot ?? schoolConfig?.affiliationNo)
                  ? ` · Affiliation No: ${preview.affiliationNoSnapshot ?? schoolConfig?.affiliationNo}`
                  : ""}
              </p>
              <div className="mt-3 inline-block rounded-full border border-slate-300 bg-slate-100 px-4 py-1 text-xs font-bold uppercase tracking-widest text-slate-900">
                {preview.type === "TRANSFER"
                  ? "TRANSFER CERTIFICATE (T.C.)"
                  : preview.type === "BONAFIDE"
                  ? "BONAFIDE STUDENT CERTIFICATE"
                  : preview.type === "CHARACTER"
                  ? "CHARACTER CERTIFICATE"
                  : "FEE CLEARANCE CERTIFICATE"}
              </div>
            </div>

            <div className="mt-4 flex justify-between text-xs font-semibold text-slate-700">
              <span>Certificate No: {preview.certificateNo}</span>
              <span>Date &amp; Time: {formatDateTime(preview.issuedAt)}</span>
            </div>

            <div className="mt-5 space-y-3 text-sm leading-relaxed text-slate-800">
              <p>
                This is to certify that{" "}
                <strong>{preview.student.user.name}</strong>, Son/Daughter of
                Shri <strong>{preview.student.fatherName || "—"}</strong> and
                Smt. <strong>{preview.student.motherName || "—"}</strong>,
                bearing Admission No.{" "}
                <strong className="font-mono">
                  {preview.student.admissionNo}
                </strong>
                {preview.student.udisePen
                  ? ` (UDISE PEN: ${preview.student.udisePen})`
                  : ""}
                , is/was a bonafide student of{" "}
                <strong>{preview.student.classroom?.name || "this school"}</strong>.
              </p>
              <p>
                Date of Birth:{" "}
                <strong>
                  {preview.student.dateOfBirth
                    ? formatDate(preview.student.dateOfBirth)
                    : "As per school admission register"}
                </strong>
                . Conduct &amp; Character: <strong>{preview.conduct}</strong>.
              </p>
              {preview.reason && (
                <p>
                  Purpose / Reason for Issuance:{" "}
                  <strong>{preview.reason}</strong>.
                </p>
              )}
              <p>
                All school dues status:{" "}
                <strong>
                  {preview.feeCleared ? "Cleared in Full" : "Dues pending on issue date"}
                </strong>
                .
              </p>
            </div>

            <div className="mt-10 flex items-end justify-between border-t border-slate-200 pt-4 text-xs font-semibold text-slate-700">
              <span>Prepared By (Office Clerk)</span>
              <span>School Seal</span>
              <div className="flex flex-col items-center">
                {(() => {
                  const lockedSig =
                    preview.principalSignatureSnapshot !== undefined && preview.principalSignatureSnapshot !== null
                      ? preview.principalSignatureSnapshot
                      : (schoolConfig?.principalSignature || "");
                  return lockedSig ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={lockedSig}
                      alt="Principal Signature"
                      className="mb-1 h-10 max-w-[140px] object-contain"
                    />
                  ) : null;
                })()}
                <span>Principal ({preview.issuedByName})</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Issue Certificate Modal */}
      {showIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Issue Official Certificate</h3>
              <button onClick={() => setShowIssue(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {error && (
              <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
            <form onSubmit={issueCertificate} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Student *</label>
                <StudentPicker value={form.studentId} onChange={(val) => setForm({ ...form, studentId: val, overrideFeeCheck: false, overrideReason: "" })} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Certificate Type *</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value, overrideFeeCheck: false, overrideReason: "" })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="BONAFIDE">Bonafide Certificate</option>
                  <option value="TRANSFER">Transfer Certificate (TC)</option>
                  <option value="CHARACTER">Character Certificate</option>
                  {user.role === "ADMIN" && <option value="FEE_PAID">Fee Paid Certificate</option>}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Reason / Scholarship Purpose</label>
                <input
                  placeholder="Reason / Purpose"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Conduct &amp; Character</label>
                <input
                  placeholder="Conduct"
                  value={form.conduct}
                  onChange={(e) => setForm({ ...form, conduct: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {user.role === "ADMIN" && form.type !== "FEE_PAID" && (
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={form.includeFeeStatus}
                    onChange={(e) =>
                      setForm({ ...form, includeFeeStatus: e.target.checked })
                    }
                  />
                  Include School Fee Dues Status row on Certificate PDF (Optional)
                </label>
              )}
              {form.type === "FEE_PAID" && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  Fee Paid certificates can only be issued when the student has no pending dues.
                </p>
              )}
              {form.type === "TRANSFER" && user.role === "ADMIN" && form.overrideFeeCheck && (
                <input
                  placeholder="Override reason (required)"
                  value={form.overrideReason}
                  onChange={(e) => setForm({ ...form, overrideReason: e.target.value })}
                  className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm"
                />
              )}
              {form.type === "TRANSFER" && user.role === "ADMIN" && (
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={form.overrideFeeCheck}
                    onChange={(e) =>
                      setForm({ ...form, overrideFeeCheck: e.target.checked })
                    }
                  />
                  Issue TC with dues (Owner / Admin). Collect later under Fees → Invoices &amp; Receipts → TC dues.
                </label>
              )}
              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.includeSignature}
                  onChange={(e) => setForm({ ...form, includeSignature: e.target.checked })}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-800">
                    Stamp active Principal signature (locked permanently)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Future signature updates in Settings will apply only to newly issued certificates, never to older certificates.
                  </div>
                </div>
              </label>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                Generate &amp; Issue Certificate
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
