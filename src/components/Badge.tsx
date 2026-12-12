import React from "react";

type Variant = "slate" | "indigo" | "emerald" | "amber" | "rose" | "sky";

const VARIANT_CLASSES: Record<Variant, string> = {
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  sky: "bg-sky-50 text-sky-700 border-sky-200",
};

export function statusVariant(status: string): Variant {
  const s = status.toUpperCase();
  if (
    ["ACTIVE", "PAID", "APPROVED", "PRESENT", "PUBLISHED", "ENROLLED"].includes(s)
  ) {
    return "emerald";
  }
  if (["PENDING", "PARTIAL", "LATE", "SCHEDULED", "IMPORTANT"].includes(s)) {
    return "amber";
  }
  if (["OVERDUE", "REJECTED", "ABSENT", "URGENT", "WITHDRAWN", "F"].includes(s)) {
    return "rose";
  }
  if (["EXCUSED", "COMPLETED", "UNPAID"].includes(s)) {
    return "sky";
  }
  return "slate";
}

export function Badge({
  children,
  variant,
}: {
  children: React.ReactNode;
  variant?: Variant;
}) {
  const v = variant ?? "slate";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${VARIANT_CLASSES[v]}`}
    >
      {children}
    </span>
  );
}
