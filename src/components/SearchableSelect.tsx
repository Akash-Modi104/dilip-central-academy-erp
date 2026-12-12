"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";

export interface SearchOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
}

interface SearchableSelectProps {
  options: SearchOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyOptionLabel?: string;
  className?: string;
  maxVisible?: number;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Type to search...",
  emptyOptionLabel,
  className = "",
  maxVisible = 60,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.sublabel || ""} ${o.keywords || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const visible = useMemo(
    () => filtered.slice(0, maxVisible),
    [filtered, maxVisible]
  );

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 10);
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function selectValue(val: string) {
    onChange(val);
    setOpen(false);
    setQuery("");
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-medium text-slate-800 shadow-2xs transition hover:border-indigo-400 focus:border-indigo-500 focus:outline-none"
      >
        <span className="min-w-0 truncate">
          {selected ? (
            <>
              <span className="font-semibold text-slate-900">{selected.label}</span>
              {selected.sublabel && (
                <span className="ml-1.5 text-slate-500">· {selected.sublabel}</span>
              )}
            </>
          ) : (
            <span className="text-slate-500">
              {emptyOptionLabel && value === "" ? emptyOptionLabel : placeholder}
            </span>
          )}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && visible.length > 0) {
                  e.preventDefault();
                  selectValue(visible[0].value);
                }
              }}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="rounded p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto py-1">
            {emptyOptionLabel !== undefined && (
              <button
                type="button"
                onClick={() => selectValue("")}
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-indigo-50 ${
                  value === "" ? "bg-indigo-50/70 font-semibold text-indigo-700" : "text-slate-600"
                }`}
              >
                <span>{emptyOptionLabel}</span>
                {value === "" && <Check className="h-3.5 w-3.5 text-indigo-600" />}
              </button>
            )}

            {visible.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No matching records for &ldquo;{query}&rdquo;
              </div>
            ) : (
              visible.map((opt) => {
                const isActive = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => selectValue(opt.value)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition hover:bg-indigo-50 ${
                      isActive ? "bg-indigo-50/80 text-indigo-800" : "text-slate-800"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="truncate text-[11px] text-slate-500">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600" />}
                  </button>
                );
              })
            )}

            {filtered.length > maxVisible && (
              <div className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-center text-[11px] text-slate-500">
                Showing {maxVisible} of {filtered.length} matches — keep typing to narrow
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
