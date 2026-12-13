"use client";

import { useState } from "react";

type Pupil = { id: string; admissionNo: string; rollNumber: string | null; user: { name: string } };
type Move = { fromClassroomId: string; toClassroomId: string; markGraduated: boolean };

export function PromotionReview({ move, source, target, reload, teacher = false }: {
  move: Move; teacher?: boolean; source?: string; target?: string; reload: () => Promise<void>;
}) {
  const [roster, setRoster] = useState<Pupil[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [session, setSession] = useState("");
  const [query, setQuery] = useState("");
  const [merge, setMerge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const destination = move.markGraduated ? "Alumni" : target;
  const shown = roster.filter(p => [p.user.name, p.rollNumber, p.admissionNo].join(" ").toLowerCase().includes(query.trim().toLowerCase()));

  async function submit(save: boolean) {
    if (busy || !source || !destination) return;
    if (save && (!selected.length || !window.confirm(
      session + " · " + source + " → " + destination + "\nMove " + selected.length +
      " pupils? " + (roster.length - selected.length) + " will remain in " + source + "."
    ))) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/settings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(save ? { action: "promote_class", ...move, studentIds: selected,
          expectedSession: session, allowMerge: merge } : { action: "promotion_roster", fromClassroomId: move.fromClassroomId }),
      });
      const data = await res.json();
      if (!res.ok) return setMessage(data.error || "Could not complete the request.");
      setSelected([]);
      setQuery("");
      setMerge(false);
      if (save) {
        setRoster([]);
        setMessage("Moved " + data.count + " to " + destination + ". " + (roster.length - data.count) + " remain in " + source + ".");
        void reload();
      } else {
        setRoster(data.roster);
        setSession(data.session);
        if (!data.roster.length) setMessage("No active pupils in this class.");
      }
    } catch {
      setMessage("Connection interrupted. Reload the roster and check saved records before retrying.");
    } finally { setBusy(false); }
  }

  return <section className="mt-3 space-y-3 text-xs text-slate-700">
    <button type="button" disabled={busy || !source || !destination} onClick={() => void submit(false)}
      className="rounded-lg border border-indigo-200 px-3 py-2 font-semibold text-indigo-800 disabled:opacity-50">
      {roster.length ? "Reload roster" : "Review students · विद्यार्थी चुनें"}
    </button>
    {!!roster.length && <fieldset disabled={busy} className="min-w-0 space-y-2">
      <legend className="font-semibold">{session} · {source} → {destination}</legend>
      <input type="search" aria-label="Find pupil" placeholder="Name, roll or admission number" value={query}
        onChange={e => setQuery(e.target.value)} className="w-full rounded-lg border p-2" />
      <div className="flex flex-wrap gap-3 text-indigo-700">
        <button type="button" onClick={() => setSelected([...new Set([...selected, ...shown.map(p => p.id)])])}>Select visible ({shown.length})</button>
        <button type="button" onClick={() => setSelected([])}>Clear all</button>
      </div>
      <div className="max-h-64 divide-y overflow-auto rounded-lg border">
        {!shown.length && <p className="p-3">No matching pupils.</p>}
        {shown.map(p => <label key={p.id} className="flex items-center gap-2 p-3">
          <input type="checkbox" checked={selected.includes(p.id)} onChange={e => setSelected(e.target.checked ?
            [...selected, p.id] : selected.filter(id => id !== p.id))} />
          <span>{p.user.name} · {p.admissionNo}{p.rollNumber && " · Roll " + p.rollNumber}</span>
        </label>)}
      </div>
      {!teacher && !move.markGraduated && <label className="flex items-center gap-2 py-2">
        <input type="checkbox" checked={merge} onChange={e => setMerge(e.target.checked)} />
        Allow joining pupils already in {destination}, within capacity
      </label>}
      <p>{selected.length} selected across all searches · {roster.length - selected.length} staying in {source}</p>
      <button type="button" disabled={!selected.length} onClick={() => void submit(true)}
        className="rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white disabled:opacity-50">
        {move.markGraduated ? "Graduate" : "Promote"} selected ({selected.length})
      </button>
    </fieldset>}
    <p role="status" className="font-medium">{busy ? "Please wait…" : message}</p>
  </section>;
}
