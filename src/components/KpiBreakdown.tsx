"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";

export interface KpiDataRow {
  label: string;
  value: string | number;
}

export function KpiBreakdown({
  formula,
  rows,
  forceOpen = false,
  className = "",
}: {
  formula: string;
  rows: KpiDataRow[];
  forceOpen?: boolean;
  className?: string;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = forceOpen || localOpen;

  return (
    <div className={`mt-2.5 border-t border-slate-100 pt-2 ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setLocalOpen((v) => !v);
        }}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-50"
        aria-expanded={open}
      >
        <Info className="h-3 w-3 shrink-0" />
        <span>Data behind</span>
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>

      {open && (
        <div
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className="mt-2 rounded-lg border border-slate-200 bg-slate-50/90 p-2.5 text-[11px] text-slate-700"
        >
          <div className="font-mono text-[10px] leading-snug text-indigo-950">
            <span className="font-bold uppercase tracking-wide text-indigo-700">Formula: </span>
            {formula}
          </div>
          {rows.length > 0 && (
            <dl className="mt-1.5 space-y-0.5 border-t border-slate-200/80 pt-1.5">
              {rows.map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">{r.label}</dt>
                  <dd className="font-semibold text-slate-900">{r.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
