"use client";

import React, { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";

export type PickedStudent = {
  id: string;
  admissionNo: string;
  rollNumber: string | null;
  fatherName: string | null;
  enrollmentStatus: string;
  feeStatusSummary?: string;
  feeStatusCode?: "INACTIVE" | "SETUP_NEEDED" | "OVERDUE" | "DUE" | "CLEAR";
  paidTillLabel?: string | null;
  pendingDue?: number;
  advanceCredit?: number;
  user: { name: string };
  classroom: { id: string; name: string } | null;
};

/** Type-ahead student picker: searches the server as you type (max 15 results), never loads every student. */
export function StudentPicker({
  value,
  onChange,
  placeholder = "Type student name, admission no, roll no, class or phone…",
  activeOnly = false,
  className = "",
}: {
  value: string;
  onChange: (id: string, student: PickedStudent | null) => void;
  placeholder?: string;
  activeOnly?: boolean;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickedStudent[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<PickedStudent | null>(null);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Show the chosen student's name when a value is set from outside
  useEffect(() => {
    if (!value) {
      setSelected(null);
      return;
    }
    if (selected?.id === value) return;
    fetch(`/api/students/search?id=${encodeURIComponent(value)}`)
      .then((r) => r.json())
      .then((d) => setSelected(d.results?.[0] || null))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setLoading(true);
      const res = await fetch(`/api/students/search?q=${encodeURIComponent(q.trim())}${activeOnly ? "&active=1" : ""}`);
      const d = await res.json().catch(() => ({ results: [] }));
      setResults(d.results || []);
      setLoading(false);
      setOpen(true);
    }, 250);
    return () => clearTimeout(t);
  }, [q, activeOnly]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function pick(s: PickedStudent) {
    setSelected(s);
    setQ("");
    setResults([]);
    setOpen(false);
    onChange(s.id, s);
  }

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      {selected ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <div className="min-w-0">
            <span className="font-semibold text-slate-900">{selected.user.name}</span>
            <span className="ml-1 text-xs text-slate-500">
              · {selected.admissionNo} · {selected.classroom?.name || "—"}
            </span>
          </div>
          <button
            type="button"
            aria-label="Change student"
            onClick={() => {
              setSelected(null);
              onChange("", null);
            }}
            className="rounded p-0.5 text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => results.length && setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) {
                e.preventDefault();
                pick(results[0]);
              }
            }}
            placeholder={placeholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
      )}
      {open && !selected && (
        <div className="absolute inset-x-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {loading && <div className="px-3 py-2 text-xs text-slate-500">Searching…</div>}
          {!loading && results.length === 0 && <div className="px-3 py-2 text-xs text-slate-500">No student found.</div>}
          {results.map((s) => (
            <button key={s.id} type="button" onClick={() => pick(s)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-indigo-50">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">{s.user.name}</div>
                <div className="text-[11px] text-slate-500">
                  {s.admissionNo} · {s.classroom?.name || "—"}
                  {s.fatherName ? ` · F: ${s.fatherName}` : ""}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${s.enrollmentStatus === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                  {s.enrollmentStatus}
                </span>
                {s.feeStatusSummary && (
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    s.feeStatusCode === "OVERDUE"
                      ? "bg-rose-100 text-rose-700"
                      : s.feeStatusCode === "DUE"
                      ? "bg-amber-100 text-amber-800"
                      : s.feeStatusCode === "SETUP_NEEDED"
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}>
                    {s.feeStatusSummary}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
