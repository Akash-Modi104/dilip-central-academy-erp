"use client";

import { ListSearch, matchesSearch } from "./ListSearch";
import React, { useEffect, useState } from "react";
import { Plus, Trash2, Megaphone, X, Download } from "lucide-react";
import { AppShell } from "./AppShell";
import { Badge, statusVariant } from "./Badge";
import { Pagination, paginateSlice } from "./Pagination";
import { formatDateTime } from "@/lib/format";
import { downloadNoticePdf } from "@/lib/download";
import type { SessionUser } from "@/lib/auth";

interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: string;
  priority: string;
  publishedAt: string;
  principalSignatureSnapshot?: string | null;
  author: { id: string; name: string; role: string };
}

export function AnnouncementsClient({ user }: { user: SessionUser }) {
  const [items, setItems] = useState<Announcement[]>([]);
  const [noticePage, setNoticePage] = useState(1);
  const [q, setQ] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: "",
    body: "",
    audience: "ALL",
    priority: "NORMAL",
  });

  const canPost = user.role === "PRINCIPAL" || user.role === "ADMIN" || user.role === "TEACHER";

  async function load() {
    const res = await fetch("/api/announcements");
    const data = await res.json();
    setItems(data.announcements || []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setShowCreate(false);
      setForm({ title: "", body: "", audience: "ALL", priority: "NORMAL" });
      void load();
    }
  }

  async function remove(id: string) {
    await fetch(`/api/announcements?id=${id}`, { method: "DELETE" });
    void load();
  }

  const shown = items.filter((it) => matchesSearch(it, q));

  return (
    <AppShell
      user={user}
      title="Campus Announcements & Circulars"
      subtitle="Official notices for students, parents, and faculty"
      actions={
        canPost ? (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Post Announcement
          </button>
        ) : undefined
      }
    >
      <ListSearch value={q} onChange={(v) => { setQ(v); setNoticePage(1); }} placeholder="Search notices by title, text, audience or date" count={shown.length} total={items.length} className="mb-4" />
      {q && shown.length === 0 && <p className="mb-4 text-sm text-slate-500">No notice matches “{q}”.</p>}
      <div className="space-y-4">
        {paginateSlice(shown, noticePage, 8).rows.map((item) => (
          <article
            key={item.id}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Megaphone className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Published by {item.author.name} ({item.author.role}) ·{" "}
                    {formatDateTime(item.publishedAt)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void downloadNoticePdf({
                      schoolName: "Dilip Central Academy",
                      title: item.title,
                      body: item.body,
                      audience: item.audience,
                      priority: item.priority,
                      authorName: item.author.name,
                      publishedAt: item.publishedAt,
                      principalSignatureSnapshot: item.principalSignatureSnapshot,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-[#6d1832] hover:bg-rose-100"
                >
                  <Download className="h-3 w-3" /> Circular PDF
                </button>
                <Badge variant={statusVariant(item.priority)}>
                  {item.priority}
                </Badge>
                <Badge variant="indigo">Audience: {item.audience}</Badge>
                {(user.role === "PRINCIPAL" || user.role === "ADMIN" || item.author.id === user.id) && (
                  <button
                    type="button"
                    onClick={() => void remove(item.id)}
                    className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete announcement"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">
              {item.body}
            </p>
          </article>
        ))}
      </div>
      <Pagination page={noticePage} total={shown.length} pageSize={8} onChange={setNoticePage} label="notices" />

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-semibold">Publish Announcement</h3>
              <button onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={publish} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Notice Title *</label>
                <input
                  required
                  placeholder="Announcement Title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Audience *</label>
                  <select
                    value={form.audience}
                    onChange={(e) =>
                      setForm({ ...form, audience: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ALL">All Campus</option>
                    <option value="STUDENTS">Students Only</option>
                    <option value="PARENTS">Parents Only</option>
                    <option value="TEACHERS">Teachers Only</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Priority Level *</label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="NORMAL">NORMAL</option>
                    <option value="IMPORTANT">IMPORTANT</option>
                    <option value="URGENT">URGENT</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Circular Body *</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Write announcement details..."
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Publish Notice
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
