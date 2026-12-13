"use client";

import React from "react";
import { Search, X } from "lucide-react";

/** True when every word typed appears somewhere in the item (any field, any case). */
export function matchesSearch(item: unknown, q: string): boolean {
  const words = q.normalize().trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  function searchable(value: unknown): string {
    if (value == null) return "";
    if (typeof value === "object") return Object.values(value).map(searchable).join(" ");
    return String(value);
  }
  const hay = searchable(item).normalize().toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Small search box used on list pages. */
export function ListSearch({
  value,
  onChange,
  placeholder = "Search…",
  count,
  total,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  count?: number;
  total?: number;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <div className="relative min-w-0 flex-[1_1_220px]">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-8 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
        {value && (
          <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="absolute right-2 top-2.5 text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {value && typeof count === "number" && (
        <span className="whitespace-nowrap text-xs text-slate-500">{count}{typeof total === "number" ? ` of ${total}` : ""} shown</span>
      )}
    </div>
  );
}
