"use client";

import { whole, decimal } from "@/lib/form-values";
import React, { useState } from "react";
import { Calculator } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { computeJacDivision, computeLetterGrade, formatCurrency } from "@/lib/format";
import type { SessionUser } from "@/lib/auth";

export function ToolsClient({ user }: { user: SessionUser }) {
  const [calcMarks, setCalcMarks] = useState("385");
  const [calcMax, setCalcMax] = useState("500");
  const [rawFeeTotal, setCalcFeeTotal] = useState("18000");
  const [rawDiscPct, setCalcDiscPct] = useState("10");
  const [rawMonths, setCalcMonths] = useState("4");

  const marks = Number(calcMarks);
  const maximumMarks = Number(calcMax);
  const maximumInvalid = !Number.isFinite(maximumMarks) || maximumMarks <= 0;
  const marksInvalid = calcMarks === "" || !Number.isFinite(marks) || marks < 0 || marks > maximumMarks;
  const marksError = maximumInvalid
    ? "Enter maximum marks greater than zero."
    : marksInvalid
      ? `Enter marks obtained between 0 and ${maximumMarks}.`
      : null;
  const calcFeeTotal = decimal(rawFeeTotal), calcDiscPct = decimal(rawDiscPct), calcMonths = whole(rawMonths);
  const feesValid = calcFeeTotal >= 0 && calcFeeTotal <= 10000000 && calcDiscPct >= 0 && calcDiscPct <= 100 && calcMonths > 0;
  const netFee = Math.max(0, calcFeeTotal - (calcFeeTotal * calcDiscPct) / 100);
  const perInstallment = calcMonths > 0 ? netFee / calcMonths : netFee;

  return (
    <AppShell
      user={user}
      title="JAC & Fee Calculators"
      subtitle="Quick division predictor and fee installment planner"
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <Calculator className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              JAC / CBSE Marks Division Predictor
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="text-slate-600">
              Marks Obtained
              <input
                type="number"
                min={0}
                max={maximumInvalid ? undefined : maximumMarks}
                step="any"
                value={calcMarks}
                onChange={(e) => setCalcMarks(e.target.value)}
                aria-invalid={!maximumInvalid && marksInvalid}
                aria-describedby={!maximumInvalid && marksInvalid ? "marks-calculator-error" : undefined}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="text-slate-600">
              Maximum Marks
              <input
                type="number"
                min={0}
                step="any"
                value={calcMax}
                onChange={(e) => setCalcMax(e.target.value)}
                aria-invalid={maximumInvalid}
                aria-describedby={maximumInvalid ? "marks-calculator-error" : undefined}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
          </div>
          <div aria-live="polite" className="mt-4">
            {marksError ? (
              <p id="marks-calculator-error" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">
                {marksError}
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs">
                <span className="text-sm font-bold text-indigo-700">{Math.round((marks / maximumMarks) * 100)}%</span>
                <Badge variant="indigo">{computeJacDivision(marks, maximumMarks)}</Badge>
                <Badge variant="emerald">CBSE Grade: {computeLetterGrade(marks, maximumMarks)}</Badge>
              </div>
            )}
          </div>
        </div>

        {user.role !== "PRINCIPAL" && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <Calculator className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Fee Concession &amp; EMI Planner
              </h2>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="text-slate-600">
                Annual Fee (₹)
                <input
                  type="number"
                  min={0}
                  value={rawFeeTotal}
                  onChange={(e) => setCalcFeeTotal(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </label>
              <label className="text-slate-600">
                Discount (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={rawDiscPct}
                  onChange={(e) => setCalcDiscPct(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </label>
              <label className="text-slate-600">
                Installments
                <input
                  type="number"
                  min={1}
                  value={rawMonths}
                  onChange={(e) => setCalcMonths(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </label>
            </div>
            {!feesValid ? <p role="alert" className="mt-3 text-xs text-red-700">Enter a fee from ₹0 to ₹1 crore, discount from 0 to 100%, and a positive whole number of installments.</p> :
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <span>Net Payable: <strong className="text-slate-900">{formatCurrency(netFee)}</strong></span>
              <span>Per Installment: <strong className="text-indigo-700">{formatCurrency(perInstallment)}</strong></span>
            </div>}
          </div>
        )}
      </div>
    </AppShell>
  );
}
