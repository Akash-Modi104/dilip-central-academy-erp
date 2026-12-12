"use client";

import React, { useState } from "react";
import { Calculator } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { computeJacDivision, computeLetterGrade, formatCurrency } from "@/lib/format";
import type { SessionUser } from "@/lib/auth";

export function ToolsClient({ user }: { user: SessionUser }) {
  const [calcMarks, setCalcMarks] = useState(385);
  const [calcMax, setCalcMax] = useState(500);
  const [calcFeeTotal, setCalcFeeTotal] = useState(18000);
  const [calcDiscPct, setCalcDiscPct] = useState(10);
  const [calcMonths, setCalcMonths] = useState(4);

  const calcPct = calcMax > 0 ? Math.round((calcMarks / calcMax) * 100) : 0;
  const calcDiv = computeJacDivision(calcMarks, calcMax, false);
  const calcGrade = computeLetterGrade(calcMarks, calcMax, false);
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
                value={calcMarks}
                onChange={(e) => setCalcMarks(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="text-slate-600">
              Maximum Marks
              <input
                type="number"
                min={1}
                value={calcMax}
                onChange={(e) => setCalcMax(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs">
            <span className="text-sm font-bold text-indigo-700">{calcPct}%</span>
            <Badge variant="indigo">{calcDiv}</Badge>
            <Badge variant="emerald">CBSE Grade: {calcGrade}</Badge>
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
                  value={calcFeeTotal}
                  onChange={(e) => setCalcFeeTotal(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </label>
              <label className="text-slate-600">
                Discount (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={calcDiscPct}
                  onChange={(e) => setCalcDiscPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </label>
              <label className="text-slate-600">
                Installments
                <input
                  type="number"
                  min={1}
                  value={calcMonths}
                  onChange={(e) => setCalcMonths(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <span>Net Payable: <strong className="text-slate-900">{formatCurrency(netFee)}</strong></span>
              <span>Per Installment: <strong className="text-indigo-700">{formatCurrency(perInstallment)}</strong></span>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
