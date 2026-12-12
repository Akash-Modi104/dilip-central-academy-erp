"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Search,
  ArrowUpRight,
  Download,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  MousePointerClick,
  ZoomIn,
  X,
  Sparkles,
  AlertTriangle,
  Languages,
  HelpCircle,
  Compass,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge } from "./Badge";
import { downloadPdfTable } from "@/lib/download";
import {
  ROLE_TITLES,
  VILLAGE_GLOSSARY,
  WORKFLOWS_BY_ROLE,
  type ButtonGuideItem,
  type RoleKey,
} from "@/lib/guide-data";
import type { SessionUser } from "@/lib/auth";

const BUTTON_COLOR_CLS: Record<ButtonGuideItem["colorCue"], string> = {
  rose: "border-rose-300 bg-[#6d1832] text-white",
  indigo: "border-indigo-300 bg-indigo-600 text-white",
  emerald: "border-emerald-300 bg-emerald-600 text-white",
  amber: "border-amber-300 bg-amber-500 text-slate-950",
  slate: "border-slate-300 bg-slate-100 text-slate-800",
};

export function GuideClient({ user }: { user: SessionUser }) {
  const userRole: RoleKey =
    user.role === "ADMIN" ||
    user.role === "PRINCIPAL" ||
    user.role === "ACCOUNTANT" ||
    user.role === "TEACHER" ||
    user.role === "LIBRARIAN"
      ? user.role
      : "TEACHER";

  const [previewRole, setPreviewRole] = useState<RoleKey>(userRole);
  const effectiveRole: RoleKey = userRole === "ADMIN" ? previewRole : userRole;

  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string>(
    WORKFLOWS_BY_ROLE[userRole][0].id
  );
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [showHindi, setShowHindi] = useState(true);
  const [showGlossary, setShowGlossary] = useState(false);
  const [zoomShot, setZoomShot] = useState<{ src: string; caption: string } | null>(
    null
  );

  const visibleWorkflows = useMemo(() => {
    const base = WORKFLOWS_BY_ROLE[effectiveRole];
    const s = q.trim().toLowerCase();
    if (!s) return base;
    return base.filter(
      (wf) =>
        wf.title.toLowerCase().includes(s) ||
        wf.shortTitle.toLowerCase().includes(s) ||
        wf.summary.toLowerCase().includes(s) ||
        wf.hindiSummary.toLowerCase().includes(s) ||
        wf.buttons.some(
          (b) =>
            b.buttonName.toLowerCase().includes(s) ||
            b.whatItDoes.toLowerCase().includes(s) ||
            b.hindiMeaning.toLowerCase().includes(s)
        ) ||
        wf.steps.some(
          (st) =>
            st.stepTitle.toLowerCase().includes(s) ||
            st.instruction.toLowerCase().includes(s) ||
            st.hindiTip.toLowerCase().includes(s) ||
            st.clickHint.toLowerCase().includes(s)
        )
    );
  }, [effectiveRole, q]);

  const activeWorkflow =
    visibleWorkflows.find((w) => w.id === selectedId) ||
    visibleWorkflows[0] ||
    WORKFLOWS_BY_ROLE[effectiveRole][0];

  function handleRoleChange(nextRole: RoleKey) {
    setPreviewRole(nextRole);
    setQ("");
    setSelectedId(WORKFLOWS_BY_ROLE[nextRole][0].id);
    setActiveStepIdx(0);
  }

  const ActiveIcon = activeWorkflow.icon;
  const totalSteps = activeWorkflow.steps.length;
  const safeStepIdx = Math.min(activeStepIdx, Math.max(0, totalSteps - 1));

  return (
    <AppShell
      user={user}
      title={ROLE_TITLES[effectiveRole]}
      subtitle="Step-by-step enterprise training manual with real screens, every button explained & Hindi support"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("dca:start-tour"))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
          >
            <Compass className="h-3.5 w-3.5" />
            Start Interactive Tour
          </button>
          <button
            type="button"
            onClick={() => setShowHindi((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              showHindi
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            <Languages className="h-3.5 w-3.5" />
            सरल हिंदी Help: {showHindi ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadPdfTable({
                filename: `DCA_Enterprise_Guide_${effectiveRole}.pdf`,
                schoolName: "Dilip Central Academy",
                schoolSubtitle: `Mandu, Ramgarh, Jharkhand - 825316 · ${ROLE_TITLES[effectiveRole]}`,
                title: `${ROLE_TITLES[effectiveRole].toUpperCase()} — COMPLETE MANUAL`,
                meta: [
                  `Prepared exclusively for ${effectiveRole} role`,
                  `Chapters: ${WORKFLOWS_BY_ROLE[effectiveRole].length} · Covers every screen & button`,
                ],
                columns: ["Module / Task", "Step-by-Step Guide", "All Buttons & Safety Rules"],
                colWeights: [1.3, 2.5, 2.3],
                rows: WORKFLOWS_BY_ROLE[effectiveRole].map((w) => [
                  w.title,
                  w.steps
                    .map((s, i) => `Step ${i + 1} (${s.stepTitle}): ${s.clickHint} -> ${s.whatHappens}`)
                    .join(" | "),
                  `${w.buttons.map((b) => `[${b.buttonName}]: ${b.whatItDoes} (${b.undoOrRule})`).join(" ; ")} | Rule: ${w.importantNote}`,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22]"
          >
            <Download className="h-3.5 w-3.5" />
            Download Manual PDF
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Role Header, Search & Village Glossary Toggle */}
        <div className="rounded-2xl border border-rose-200/80 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-[11px] font-semibold text-[#6d1832]">
                <BookOpen className="h-3.5 w-3.5" />
                {ROLE_TITLES[effectiveRole]}
              </div>
              <h2 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
                Every Button &amp; Screen Explained Step-by-Step (Zero Guesswork)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Shows only tasks allowed for your role. Click any screenshot to enlarge full screen.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGlossary((g) => !g)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                {showGlossary ? "Hide Word Meanings" : "Word Meanings (शब्दकोश)"}
              </button>

              {userRole === "ADMIN" && (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                  <span className="font-semibold text-slate-600">Preview Role:</span>
                  <select
                    aria-label="Preview manual by role"
                    value={previewRole}
                    onChange={(e) => handleRoleChange(e.target.value as RoleKey)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                  >
                    <option value="ADMIN">Owner / Admin</option>
                    <option value="ACCOUNTANT">Accountant</option>
                    <option value="PRINCIPAL">Principal</option>
                    <option value="TEACHER">Teacher</option>
                    <option value="LIBRARIAN">Librarian</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {showGlossary && (
            <div className="mt-4 grid gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {VILLAGE_GLOSSARY.map(([term, hindi, exp]) => (
                <div key={term} className="rounded-lg border border-indigo-100 bg-white p-2.5 text-xs">
                  <div className="font-bold text-slate-900">{term}</div>
                  <div className="text-[11px] font-semibold text-[#6d1832]">{hindi}</div>
                  <p className="mt-0.5 text-[11px] text-slate-600">{exp}</p>
                </div>
              ))}
            </div>
          )}

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search any button, topic or Hindi term (e.g. POS, cheque, signature, audit, photo, TC, रसीद)..."
              className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-xs"
            />
          </div>
        </div>

        {/* Left Chapter List + Right Stepper Workspace */}
        <div className="grid gap-5 lg:grid-cols-[275px_1fr]">
          <div className="space-y-2">
            <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Training Chapters ({visibleWorkflows.length})
            </div>
            <div className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
              {visibleWorkflows.map((wf, idx) => {
                const Icon = wf.icon;
                const isSelected = wf.id === activeWorkflow.id;
                return (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(wf.id);
                      setActiveStepIdx(0);
                    }}
                    className={`flex min-w-[195px] shrink-0 items-center gap-3 rounded-xl border p-3 text-left transition sm:min-w-[225px] lg:min-w-0 lg:w-full ${
                      isSelected
                        ? "border-[#6d1832] bg-[#fffaf3] shadow-xs ring-1 ring-[#6d1832]/20"
                        : "border-slate-200 bg-white hover:border-rose-200 hover:bg-rose-50/30"
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isSelected
                          ? "bg-[#6d1832] text-amber-200"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Chapter {idx + 1} · {wf.steps.length} Step{wf.steps.length > 1 ? "s" : ""} · {wf.buttons.length} Buttons
                      </div>
                      <div className="truncate text-xs font-bold text-slate-900">
                        {wf.shortTitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {/* Chapter Header & Interactive Connected Stepper */}
            <div className="border-b border-slate-200 bg-[#fffaf3] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#6d1832] px-2.5 py-0.5 text-[11px] font-semibold text-amber-100">
                      <ActiveIcon className="h-3 w-3" />
                      {activeWorkflow.badge}
                    </span>
                    <Badge variant="indigo">
                      {totalSteps} Guided Step{totalSteps > 1 ? "s" : ""}
                    </Badge>
                    <Badge variant="emerald">
                      {activeWorkflow.buttons.length} Buttons Explained
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
                    {activeWorkflow.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {activeWorkflow.summary}
                  </p>
                  {showHindi && (
                    <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-xs font-medium text-amber-950">
                      सरल हिंदी: {activeWorkflow.hindiSummary}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={activeWorkflow.href}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#6d1832] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4c0f22]"
                  >
                    {activeWorkflow.actionLabel} <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                  {totalSteps > 1 && (
                    <button
                      type="button"
                      onClick={() => setShowAllSteps((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      {showAllSteps ? "1 Step at a Time" : "Show All Steps"}
                    </button>
                  )}
                </div>
              </div>

              {/* Visual Connected Stepper Track */}
              {totalSteps > 1 && (
                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>Step-by-Step Progress</span>
                    <span>
                      {showAllSteps
                        ? `Viewing all ${totalSteps} steps`
                        : `Step ${safeStepIdx + 1} of ${totalSteps}`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-rose-100">
                    <div
                      className="h-full rounded-full bg-[#6d1832] transition-all duration-300"
                      style={{
                        width: showAllSteps
                          ? "100%"
                          : `${Math.round(((safeStepIdx + 1) / totalSteps) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {activeWorkflow.steps.map((st, idx) => {
                      const active = !showAllSteps && safeStepIdx === idx;
                      const done = !showAllSteps && idx < safeStepIdx;
                      return (
                        <button
                          key={st.stepTitle}
                          type="button"
                          onClick={() => {
                            setShowAllSteps(false);
                            setActiveStepIdx(idx);
                          }}
                          className={`flex items-center gap-2 rounded-xl border p-2 text-left text-[11px] transition ${
                            active
                              ? "border-[#6d1832] bg-[#6d1832] text-white shadow-xs"
                              : done
                              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                              : "border-slate-200 bg-white text-slate-700 hover:border-rose-300"
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                              active
                                ? "bg-amber-400 text-[#4c0f22]"
                                : done
                                ? "bg-emerald-600 text-white"
                                : "bg-rose-100 text-[#6d1832]"
                            }`}
                          >
                            {done ? "✓" : idx + 1}
                          </span>
                          <span className="line-clamp-2 font-semibold leading-tight">
                            {st.stepTitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Step Instructions + Hindi Helper + Screenshot */}
            <div className="divide-y divide-slate-200 p-5 sm:p-6">
              {(showAllSteps
                ? activeWorkflow.steps.map((step, idx) => ({ step, idx }))
                : [
                    {
                      step: activeWorkflow.steps[safeStepIdx] || activeWorkflow.steps[0],
                      idx: safeStepIdx,
                    },
                  ]
              ).map(({ step, idx }) => (
                <div key={step.stepTitle} className="py-6 first:pt-0 last:pb-0">
                  <div className="max-w-3xl space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#6d1832] text-xs font-bold text-amber-200">
                        {idx + 1}
                      </span>
                      <h4 className="text-base font-bold text-slate-900">
                        Step {idx + 1}: {step.stepTitle}
                      </h4>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700">
                      {step.instruction}
                    </p>
                    {showHindi && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-amber-950">
                        <strong>सरल हिंदी (कदम {idx + 1}):</strong> {step.hindiTip}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800">
                        <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
                        Exact Click: {step.clickHint}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        {step.whatHappens}
                      </span>
                    </div>
                    {step.caution && (
                      <div className="inline-flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-1.5 text-xs text-rose-900">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                        <span>
                          <strong>Check Carefully:</strong> {step.caution}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3.5 py-2 text-[11px]">
                      <span className="font-semibold text-slate-700">
                        Step {idx + 1} Real Screen — {step.caption}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setZoomShot({
                            src: step.screenshot,
                            caption: `Step ${idx + 1}: ${step.stepTitle}`,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ZoomIn className="h-3.5 w-3.5" /> Zoom Full Size
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomShot({
                          src: step.screenshot,
                          caption: `Step ${idx + 1}: ${step.stepTitle}`,
                        })
                      }
                      className="block w-full cursor-zoom-in text-left"
                    >
                      <img
                        src={step.screenshot}
                        alt={step.caption}
                        loading="lazy"
                        className="w-full object-cover transition hover:opacity-95"
                      />
                    </button>
                  </div>
                </div>
              ))}

              {!showAllSteps && totalSteps > 1 && (
                <div className="flex items-center justify-between pt-5">
                  <button
                    type="button"
                    disabled={safeStepIdx === 0}
                    onClick={() => setActiveStepIdx((s) => Math.max(0, s - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous Step
                  </button>
                  <span className="text-xs font-semibold text-slate-500">
                    Step {safeStepIdx + 1} of {totalSteps}
                  </span>
                  <button
                    type="button"
                    disabled={safeStepIdx >= totalSteps - 1}
                    onClick={() =>
                      setActiveStepIdx((s) => Math.min(totalSteps - 1, s + 1))
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#6d1832] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4c0f22] disabled:opacity-40"
                  >
                    Next Step <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Every Button Dictionary (Comprehensive per-button explanation) */}
            {activeWorkflow.buttons.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-50/80 p-5 sm:p-6">
                <div className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6d1832]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Every Button on This Screen Explained ({activeWorkflow.buttons.length})
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {activeWorkflow.buttons.map((b) => (
                    <div
                      key={b.buttonName}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            BUTTON_COLOR_CLS[b.colorCue]
                          }`}
                        >
                          {b.buttonName}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          {b.whereIsIt}
                        </span>
                      </div>
                      <p className="mt-2 font-medium leading-relaxed text-slate-800">
                        {b.whatItDoes}
                      </p>
                      {showHindi && (
                        <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-950">
                          हिंदी: {b.hindiMeaning}
                        </p>
                      )}
                      <div className="mt-1.5 text-[11px] text-slate-500">
                        <strong>Safety / Undo:</strong> {b.undoOrRule}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-amber-200/70 bg-amber-50/70 px-5 py-3 text-xs text-amber-950">
              <strong>Important Safety Rule:</strong> {activeWorkflow.importantNote}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Zoom Modal */}
      {zoomShot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setZoomShot(null)}
        >
          <div
            className="max-h-[94vh] w-full max-w-6xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-sm font-bold text-slate-900">{zoomShot.caption}</span>
              <button
                type="button"
                onClick={() => setZoomShot(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[84vh] overflow-auto bg-slate-100 p-3">
              <img
                src={zoomShot.src}
                alt={zoomShot.caption}
                className="mx-auto w-full rounded-lg border border-slate-200 shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
