"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { GraduationCap, CheckCircle2, ArrowLeft } from "lucide-react";

export default function PublicApplyPage() {
  const [submittedId, setSubmittedId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const blank = {
    applicantName: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    gender: "Male",
    applyingGrade: "Class IX",
    fatherName: "",
    motherName: "",
    guardianName: "",
    guardianPhone: "",
    category: "GENERAL",
    aadhaarMasked: "",
    previousSchool: "",
    notes: "",
    website: "", // honeypot — hidden from humans
  };
  const [form, setForm] = useState(blank);
  const [school, setSchool] = useState({
    schoolName: "Dilip Central Academy, Mandu",
    address: "Mandu, Ramgarh, Jharkhand - 825316",
    academicSession: "2026-27",
  });
  useEffect(() => {
    fetch("/api/public/apply")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.school && setSchool(d.school))
      .catch(() => {});
  }, []);
  const today = new Date();
  const maxDob = new Date(today.getFullYear() - 2, today.getMonth(), today.getDate()).toISOString().slice(0, 10);
  const minDob = new Date(today.getFullYear() - 22, today.getMonth(), today.getDate()).toISOString().slice(0, 10);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/public/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not submit application.");
        return;
      }
      setForm(blank);
      setSubmittedId(data.applicationNo);
    } catch {
      setError("Network error while submitting application.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/images/school-crest.png"
              alt="School Crest"
              className="h-11 w-11 rounded-full border border-rose-200 bg-[#fffaf3] object-contain p-0.5 shadow-xs"
            />
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {school.schoolName}
              </h1>
              <p className="text-xs text-slate-500">
                {school.address} · Online Admission · Session {school.academicSession}
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Portal Login
          </Link>
        </div>

        <details open={!!submittedId} className="mb-4 rounded-xl border border-indigo-100 bg-white p-4 text-sm text-slate-700">
          <summary className="cursor-pointer font-semibold">Office visit checklist · प्रवेश के लिए दस्तावेज़</summary>
          <p className="my-2">Bring these for verification · सत्यापन के लिए साथ लाएँ</p>
          {["Birth certificate · जन्म प्रमाण पत्र", "Child and guardian Aadhaar · बच्चे और अभिभावक का आधार",
            "Address proof · पते का प्रमाण", "Mobile number · मोबाइल नंबर", "Recent photo · हाल की फोटो"].map(item =>
              <label className="block py-1" key={item}><input type="checkbox" /> {item}</label>)}
          <p className="mt-2">For Nursery and LKG, confirm age on 1 April with the office. If a document is unavailable, speak to the office.</p>
        </details>
        {submittedId ? (
          <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              Admission Application Submitted!
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Your application reference number is{" "}
              <code className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-indigo-700">
                {submittedId}
              </code>
              . Please note it down. The school admissions office will review your
              application and contact you on the mobile number you provided for
              document verification.
            </p>
            <button type="button" className="mt-4 font-semibold text-indigo-700 print:hidden" onClick={() => window.print()}>Print reference · रसीद प्रिंट करें</button>
            <div className="mt-6 flex flex-wrap justify-center gap-3 print:hidden">
              <button
                type="button"
                onClick={() => setSubmittedId("")}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Submit Another Application
              </button>
              <Link
                href="/login"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Go to School Portal
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Student Admission Application Form
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Fill in student and parent details. Required documents (TC, Birth
              Certificate, Aadhaar) will be verified during campus counseling.
            </p>

            {error && (
              <div className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Student Full Name *
                </label>
                <input
                  required
                  value={form.applicantName}
                  onChange={(e) =>
                    setForm({ ...form, applicantName: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Applying Class *
                </label>
                <select
                  value={form.applyingGrade}
                  onChange={(e) =>
                    setForm({ ...form, applyingGrade: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {[
                    "Nursery",
                    "LKG",
                    "UKG",
                    "Class I",
                    "Class II",
                    "Class III",
                    "Class IV",
                    "Class V",
                    "Class VI",
                    "Class VII",
                    "Class VIII",
                    "Class IX",
                    "Class X",
                    "Class XI (Science)",
                    "Class XI (Commerce)",
                    "Class XI (Arts)",
                    "Class XII",
                  ].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Date of Birth *
                </label>
                <input
                  type="date"
                  min={minDob}
                  max={maxDob}
                  required
                  value={form.dateOfBirth}
                  onChange={(e) =>
                    setForm({ ...form, dateOfBirth: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Father&apos;s Name *
                </label>
                <input
                  required
                  value={form.fatherName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      fatherName: e.target.value,
                      guardianName: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Mother&apos;s Name
                </label>
                <input
                  value={form.motherName}
                  onChange={(e) =>
                    setForm({ ...form, motherName: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Parent Mobile (+91) *
                </label>
                <input
                  required
                  placeholder="10-digit mobile, e.g. 98351 00000"
                  inputMode="numeric"
                  pattern="(\+?91[\s-]?)?0?[6-9][0-9]{4}[\s-]?[0-9]{5}"
                  title="Enter a valid 10-digit Indian mobile number"
                  maxLength={16}
                  value={form.guardianPhone}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      guardianPhone: e.target.value,
                      phone: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Social Category (Jharkhand Norms)
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="GENERAL">General</option>
                  <option value="OBC">OBC</option>
                  <option value="BC-I">BC-I</option>
                  <option value="BC-II">BC-II</option>
                  <option value="SC">SC</option>
                  <option value="ST">ST</option>
                  <option value="EWS">EWS</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Aadhaar (Last 4 Digits / Masked)
                </label>
                <input
                  placeholder="Last 4 digits only, e.g. 1234"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  title="Enter only the last 4 digits of Aadhaar"
                  maxLength={4}
                  value={form.aadhaarMasked}
                  onChange={(e) =>
                    setForm({ ...form, aadhaarMasked: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-slate-700">
                  Previous School &amp; Board
                </label>
                <input
                  value={form.previousSchool}
                  onChange={(e) =>
                    setForm({ ...form, previousSchool: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-slate-700">
                  Additional Remarks (Transport / Scholarship / RTE)
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }}
            />
            <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {loading ? "Submitting..." : "Submit Online Application"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
