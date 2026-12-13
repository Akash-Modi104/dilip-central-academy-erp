"use client";

import { whole, decimal } from "@/lib/form-values";
import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Download,
  FileCheck2,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
} from "lucide-react";
import { Badge, statusVariant } from "./Badge";
import { ListSearch, matchesSearch } from "./ListSearch";
import { StudentPicker } from "./StudentPicker";
import { formatCurrency, formatDate, formatDateTime, todayISO } from "@/lib/format";
import { downloadCSV, downloadPdfTable } from "@/lib/download";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function EnterpriseFeeSuite({
  schoolName,
  userRole,
  onChanged,
}: {
  schoolName: string;
  userRole: string;
  onChanged?: () => void;
}) {
  const [subTab, setSubTab] = useState<"caution" | "store" | "pdc" | "family">("caution");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [banner, setBanner] = useState<{ text: string; error?: boolean } | null>(null);
  const [q, setQ] = useState("");

  // Caution deposit collect state
  const [cautionStudentId, setCautionStudentId] = useState("");
  const [cautionAmt, setCautionAmt] = useState("2000");
  const [cautionMethod, setCautionMethod] = useState("CASH");
  const [cautionRef, setCautionRef] = useState("");
  const [cautionNotes, setCautionNotes] = useState("");

  // Caution settle modal
  const [settleDep, setSettleDep] = useState<any | null>(null);
  const [settleMode, setSettleMode] = useState<"REFUND" | "ADJUST_FEES" | "PARTIAL_REFUND">("REFUND");
  const [deductAmt, setDeductAmt] = useState("0");
  const [deductReason, setDeductReason] = useState("");
  const [refundMethod, setRefundMethod] = useState("BANK_TRANSFER");
  const [refundRef, setRefundRef] = useState("");

  // Store catalog & sale state
  const [catForm, setCatForm] = useState({ sku: "", name: "", category: "UNIFORM", unitPrice: "650", gstRate: "5", stockQty: "40" });
  const [saleStudentId, setSaleStudentId] = useState("");
  const [saleItemId, setSaleItemId] = useState("");
  const [saleQty, setSaleQty] = useState("1");
  const [saleCollectNow, setSaleCollectNow] = useState(true);
  const [saleMethod, setSaleMethod] = useState("CASH");
  const [saleRef, setSaleRef] = useState("");

  // Family linking state
  const [famStu1, setFamStu1] = useState("");
  const [famStu2, setFamStu2] = useState("");
  const [famCode, setFamCode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/fees/enterprise");
    if (res.ok) {
      const json = await res.json();
      setData(json);
      if (!saleItemId && json.catalogItems?.[0]?.id) {
        setSaleItemId(json.catalogItems[0].id);
      }
    }
    setLoading(false);
  }, [saleItemId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function postEnterprise(payload: Record<string, unknown>, okMsg: string) {
    setBanner(null);
    const res = await fetch("/api/fees/enterprise", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ text: out.error || "Action failed.", error: true });
      return null;
    }
    setBanner({ text: okMsg });
    await load();
    onChanged?.();
    return out;
  }

  async function chequeAction(paymentId: string, action: "clear_cheque" | "bounce_cheque") {
    setBanner(null);
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, paymentId }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ text: out.error || "Failed to update cheque status.", error: true });
      return;
    }
    setBanner({ text: action === "clear_cheque" ? "Cheque marked CLEARED." : "Cheque marked BOUNCED and invoice dues reopened." });
    await load();
    onChanged?.();
  }

  const deposits = data?.cautionDeposits || [];
  const catalog = data?.catalogItems || [];
  const pdcs = data?.pdcQueue || [];
  const chequeHist = data?.chequeHistory || [];
  const families = data?.familyGroups || [];
  const suggestedPairs = data?.suggestedSiblingPairs || [];

  return (
    <div className="space-y-4">
      {/* Sub-navigation cards */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["caution", "Caution Deposits", `${data?.cautionSummary?.heldCount ?? 0} held (${formatCurrency(data?.cautionSummary?.heldTotal || 0)})`, ShieldCheck],
          ["store", "Uniform / Books Store", `${catalog.filter((c: any) => c.isActive).length} catalog items`, ShoppingBag],
          ["pdc", "Cheques & PDC Queue", `${pdcs.length} pending (${pdcs.filter((p: any) => p.isMatured).length} matured)`, FileCheck2],
          ["family", "Sibling / Family Groups", `${families.length} linked (${suggestedPairs.length} suggested)`, Users],
        ].map(([id, title, sub, Icon]: any) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
              subTab === id
                ? "border-[#6d1832] bg-rose-50/60 ring-1 ring-[#6d1832]"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <div className={`rounded-lg p-2 ${subTab === id ? "bg-[#6d1832] text-white" : "bg-slate-100 text-slate-600"}`}>
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">{title}</div>
              <div className="text-[11px] text-slate-500">{sub}</div>
            </div>
          </button>
        ))}
      </div>

      {banner && (
        <div className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-xs font-medium ${banner.error ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"}`}>
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {loading && !data && <p className="text-xs text-slate-500">Loading caution deposits, store catalog, PDC queue & family groups…</p>}

      {/* SUBTAB 1: CAUTION / SECURITY DEPOSITS */}
      {subTab === "caution" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4">
            <h3 className="text-sm font-bold text-slate-900">Collect Refundable Caution Deposit</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">Held separately as a Liability until refunded or adjusted against dues at TC.</p>
            <div className="mt-3 space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Student *</label>
                <StudentPicker value={cautionStudentId} onChange={setCautionStudentId} placeholder="Search active student…" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Deposit Amount (₹) *</label>
                  <input type="number" min={1} value={cautionAmt} onChange={(e) => setCautionAmt(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Mode *</label>
                  <select value={cautionMethod} onChange={(e) => setCautionMethod(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CHEQUE">Cheque / DD</option>
                  </select>
                </div>
              </div>
              <input value={cautionRef} onChange={(e) => setCautionRef(e.target.value)} placeholder="Reference / Cheque No. (optional for Cash)" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
              <input value={cautionNotes} onChange={(e) => setCautionNotes(e.target.value)} placeholder="Notes (e.g. Admission Security / Lab Caution)" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
              <button
                type="button"
                onClick={() =>
                  void postEnterprise(
                    { action: "collect_caution_deposit", studentId: cautionStudentId, amount: Number(cautionAmt), method: cautionMethod, reference: cautionRef, notes: cautionNotes },
                    "Refundable caution deposit recorded."
                  ).then((r) => { if (r) { setCautionStudentId(""); setCautionRef(""); setCautionNotes(""); } })
                }
                disabled={!cautionStudentId || Number(cautionAmt) <= 0}
                className="w-full rounded-lg bg-[#6d1832] py-2 text-xs font-semibold text-white hover:bg-[#571227] disabled:opacity-40"
              >
                Save Caution Deposit Receipt
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Caution / Security Deposit Liability Register</h3>
              <button
                type="button"
                onClick={() =>
                  downloadPdfTable({
                    filename: "Caution_Deposits_Liability_Register.pdf",
                    schoolName,
                    title: "CAUTION & SECURITY DEPOSIT REGISTER",
                    meta: [`Held Total: Rs.${data?.cautionSummary?.heldTotal || 0} | Refunded: Rs.${data?.cautionSummary?.refundedTotal || 0}`],
                    columns: ["Receipt", "Student", "Class", "Held ₹", "Deducted ₹", "Refunded ₹", "Status", "Date"],
                    rows: deposits.map((d: any) => [
                      d.receiptNo,
                      `${d.student?.user?.name || ""} (${d.student?.admissionNo || ""})`,
                      d.student?.classroom?.name || "—",
                      d.amount,
                      d.deductionAmount || 0,
                      d.refundAmount || 0,
                      d.status,
                      formatDateTime(d.receivedAt),
                    ]),
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Liability PDF
              </button>
            </div>
              <ListSearch
                value={q}
                onChange={setQ}
                placeholder="Search caution receipts by receipt no, student or adm no..."
                count={deposits.filter((d: any) => matchesSearch(d, q)).length}
                total={deposits.length}
                className="mb-2"
              />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-2">Receipt</th>
                    <th className="px-2.5 py-2">Student</th>
                    <th className="px-2.5 py-2 text-right">Amount</th>
                    <th className="px-2.5 py-2">Status</th>
                    <th className="px-2.5 py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deposits.filter((d: any) => matchesSearch(d, q)).map((d: any) => (
                    <tr key={d.id}>
                      <td className="px-2.5 py-2 font-mono font-semibold text-slate-800">{d.receiptNo}<div className="text-[10px] font-normal text-slate-400">{formatDateTime(d.receivedAt)} · {d.method}</div></td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold text-slate-900">{d.student?.user?.name}</div>
                        <div className="text-[11px] text-slate-500">{d.student?.admissionNo} · {d.student?.classroom?.name || "—"}</div>
                      </td>
                      <td className="px-2.5 py-2 text-right font-bold">{formatCurrency(d.amount)}</td>
                      <td className="px-2.5 py-2">
                        <Badge variant={statusVariant(d.status === "HELD" ? "PENDING" : "PAID")}>{d.status}</Badge>
                        {d.status !== "HELD" && (
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {d.deductionAmount > 0 ? `Ded: ${formatCurrency(d.deductionAmount)} · ` : ""}Ref: {formatCurrency(d.refundAmount)}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2">
                        {d.status === "HELD" ? (
                          <button
                            type="button"
                            onClick={() => { setSettleDep(d); setSettleMode("REFUND"); setDeductAmt("0"); setDeductReason(""); setRefundRef(""); }}
                            className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            Settle / Refund
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Settled {d.settledBy || ""}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {deposits.length === 0 && (
                    <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-400">No caution deposits recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: UNIFORM / BOOKS STORE CATALOG & COUNTER SALE */}
      {subTab === "store" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <ShoppingBag className="h-4 w-4 text-[#6d1832]" /> Quick Counter Store Sale (Books / Uniform)
              </h3>
              <div className="mt-3 space-y-2.5">
                <StudentPicker value={saleStudentId} onChange={setSaleStudentId} placeholder="Select student to bill…" />
                <div className="grid grid-cols-3 gap-2">
                  <select value={saleItemId} onChange={(e) => setSaleItemId(e.target.value)} className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                    {catalog.filter((c: any) => c.isActive && c.stockQty > 0).map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (₹{c.unitPrice}{c.gstRate > 0 ? `+${c.gstRate}%GST` : ""} · {c.stockQty} left)
                      </option>
                    ))}
                  </select>
                  <input type="number" min={1} max={100} value={saleQty} onChange={(e) => setSaleQty(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" placeholder="Qty" />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={saleCollectNow} onChange={(e) => setSaleCollectNow(e.target.checked)} />
                  Collect payment immediately & deduct stock
                </label>
                {saleCollectNow && (
                  <div className="grid grid-cols-2 gap-2">
                    <select value={saleMethod} onChange={(e) => setSaleMethod(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                    </select>
                    <input value={saleRef} onChange={(e) => setSaleRef(e.target.value)} placeholder={saleMethod === "CASH" ? "Receipt note (opt)" : "UTR / Ref *"} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                  </div>
                )}
                <button
                  type="button"
                  disabled={!saleStudentId || !saleItemId || !(whole(saleQty) >= 1 && whole(saleQty) <= 100)}
                  onClick={() =>
                    void postEnterprise(
                      {
                        action: "sell_catalog_items",
                        studentId: saleStudentId,
                        items: [{ catalogItemId: saleItemId, qty: whole(saleQty) }],
                        collectNow: saleCollectNow,
                        method: saleMethod,
                        reference: saleRef,
                      },
                      "Store bill raised & inventory stock updated."
                    ).then((r) => { if (r) { setSaleRef(""); } })
                  }
                  className="w-full rounded-lg bg-emerald-700 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
                >
                  Generate Store Invoice {saleCollectNow ? "& Receipt" : ""}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Plus className="h-4 w-4 text-[#6d1832]" /> Add Uniform / Books Catalog Item
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <input value={catForm.sku} onChange={(e) => setCatForm({ ...catForm, sku: e.target.value })} placeholder="SKU (e.g. UNI-BLZ-01)" className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
                <select value={catForm.category} onChange={(e) => setCatForm({ ...catForm, category: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5">
                  <option value="UNIFORM">UNIFORM</option>
                  <option value="BOOKS">BOOKS</option>
                  <option value="OTHER">OTHER</option>
                </select>
                <input value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder="Item Name (e.g. School Blazer)" className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5" />
                <input type="number" min={1} value={catForm.unitPrice} onChange={(e) => setCatForm({ ...catForm, unitPrice: e.target.value })} placeholder="Base Price ₹" className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
                <select value={catForm.gstRate} onChange={(e) => setCatForm({ ...catForm, gstRate: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5">
                  <option value="0">0% GST (Books/Exempt)</option>
                  <option value="5">5% GST</option>
                  <option value="12">12% GST</option>
                  <option value="18">18% GST</option>
                </select>
                <input type="number" min={0} max={100000} required value={catForm.stockQty} onChange={(e) => setCatForm({ ...catForm, stockQty: e.target.value })} placeholder="Opening Stock Qty" className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
                <button
                  type="button"
                  disabled={!(whole(catForm.stockQty) >= 0 && whole(catForm.stockQty) <= 100000 && decimal(catForm.unitPrice) >= 1 && decimal(catForm.unitPrice) <= 10000000)}
                  onClick={() =>
                    void postEnterprise(
                      { action: "add_catalog_item", ...catForm, unitPrice: Number(catForm.unitPrice), gstRate: Number(catForm.gstRate), stockQty: Number(catForm.stockQty) },
                      "Catalog item added."
                    ).then((r) => { if (r) setCatForm({ sku: "", name: "", category: "UNIFORM", unitPrice: "650", gstRate: "5", stockQty: "40" }); })
                  }
                  className="rounded-lg bg-slate-900 py-1.5 font-semibold text-white hover:bg-slate-800"
                >
                  Add to Store
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-7">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Package className="h-4 w-4 text-[#6d1832]" /> Store Inventory & GST Catalog ({catalog.length})
            </h3>
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Search store items by SKU, item name or category..."
              count={catalog.filter((c: any) => matchesSearch(c, q)).length}
              total={catalog.length}
              className="mb-2"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-2">SKU</th>
                    <th className="px-2.5 py-2">Item</th>
                    <th className="px-2.5 py-2 text-right">Price</th>
                    <th className="px-2.5 py-2 text-right">GST</th>
                    <th className="px-2.5 py-2 text-right">Stock</th>
                    {userRole === "ADMIN" && <th className="px-2.5 py-2" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {catalog.filter((c: any) => matchesSearch(c, q)).map((c: any) => (
                    <tr key={c.id}>
                      <td className="px-2.5 py-2 font-mono font-semibold text-slate-700">{c.sku}</td>
                      <td className="px-2.5 py-2 font-semibold text-slate-900">{c.name}<div className="text-[10px] font-normal text-slate-400">{c.category}</div></td>
                      <td className="px-2.5 py-2 text-right">{formatCurrency(c.unitPrice)}</td>
                      <td className="px-2.5 py-2 text-right">{c.gstRate}%</td>
                      <td className="px-2.5 py-2 text-right font-bold">
                        <span className={c.stockQty <= 5 ? "text-rose-600" : "text-emerald-700"}>{c.stockQty}</span>
                      </td>
                      {userRole === "ADMIN" && (
                        <td className="px-2.5 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void postEnterprise({ action: "delete_catalog_item", id: c.id }, "Catalog item removed.")}
                            className="text-xs font-semibold text-rose-600 hover:underline"
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {catalog.length === 0 && (
                    <tr><td colSpan={6} className="py-8 text-center text-xs text-slate-400">No Uniform / Books items added yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: PDC & CHEQUE CLEARING QUEUE */}
      {subTab === "pdc" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Pending Cheques & Post-Dated Cheques (PDC Maturity Queue)</h3>
                <p className="text-xs text-slate-500">Cheques with future PDC dates are automatically excluded from Bank Deposit Slips until maturity date arrives.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadCSV(
                    `PDC_Cheque_Queue_${todayISO()}.csv`,
                    ["Receipt", "Student", "Class", "Cheque No", "Bank", "PDC Date", "Matured", "Amount"],
                    pdcs.map((p: any) => [
                      p.receiptNo,
                      p.invoice?.student?.user?.name || "",
                      p.invoice?.student?.classroom?.name || "",
                      p.chequeNo || "",
                      p.bankName || "",
                      p.pdcDate || "Current",
                      p.isMatured ? "READY" : "FUTURE_PDC",
                      p.amount,
                    ])
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>
            <div className="mb-2">
              <ListSearch
                value={q}
                onChange={setQ}
                placeholder="Search cheques by receipt no, student, cheque no or bank..."
                count={pdcs.filter((p: any) => matchesSearch(p, q)).length}
                total={pdcs.length}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-2">Receipt</th>
                    <th className="px-2.5 py-2">Student</th>
                    <th className="px-2.5 py-2">Cheque / Bank</th>
                    <th className="px-2.5 py-2">Maturity / PDC Date</th>
                    <th className="px-2.5 py-2 text-right">Amount</th>
                    <th className="px-2.5 py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pdcs.filter((p: any) => matchesSearch(p, q)).map((p: any) => (
                    <tr key={p.id}>
                      <td className="px-2.5 py-2 font-mono font-semibold text-slate-800">{p.receiptNo}</td>
                      <td className="px-2.5 py-2">{p.invoice?.student?.user?.name}<div className="text-[10px] text-slate-400">{p.invoice?.student?.admissionNo} · {p.invoice?.invoiceNo}</div></td>
                      <td className="px-2.5 py-2 font-mono">{p.chequeNo || "—"}{p.bankName ? <div className="font-sans text-[10px] text-slate-500">{p.bankName}</div> : null}</td>
                      <td className="px-2.5 py-2">
                        {p.pdcDate ? (
                          <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${p.isMatured ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                            {p.isMatured ? `Matured (${p.pdcDate})` : `PDC Future (${p.pdcDate})`}
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">Current Cheque</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-right font-bold">{formatCurrency(p.amount)}</td>
                      <td className="px-2.5 py-2">
                        <div className="flex gap-1.5">
                          <button type="button" onClick={() => void chequeAction(p.id, "clear_cheque")} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700">
                            <Check className="h-3 w-3" /> Clear
                          </button>
                          <button type="button" onClick={() => void chequeAction(p.id, "bounce_cheque")} className="rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100">
                            Bounce
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {pdcs.length === 0 && (
                    <tr><td colSpan={6} className="py-8 text-center text-xs text-slate-400">No pending cheques or PDCs right now.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {chequeHist.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Recently Cleared / Bounced Cheques</h4>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                {chequeHist.map((h: any) => (
                  <div key={h.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <div>
                      <div className="font-semibold text-slate-800">{h.invoice?.student?.user?.name}</div>
                      <div className="text-[11px] text-slate-500">{h.chequeNo} · {h.receiptNo}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{formatCurrency(h.amount)}</div>
                      <Badge variant={statusVariant(h.chequeStatus)}>{h.chequeStatus}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: SIBLING / FAMILY GROUPS */}
      {subTab === "family" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Auto-Link Household Siblings</h3>
              <p className="mt-1 text-xs text-slate-600">
                Matches active students sharing the exact same <strong>Father Name + Guardian Mobile</strong> into Family Groups so Counter collects all siblings on one Family Receipt.
              </p>
              <button
                type="button"
                onClick={() =>
                  void postEnterprise({ action: "auto_link_siblings" }, "Sibling family groups updated.")
                }
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#6d1832] py-2 text-xs font-semibold text-white hover:bg-[#571227]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Auto-Link All Matching Siblings ({suggestedPairs.length} households ready)
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Link Two Siblings Manually</h3>
              <div className="mt-3 space-y-2.5">
                <StudentPicker value={famStu1} onChange={setFamStu1} placeholder="First sibling…" />
                <StudentPicker value={famStu2} onChange={setFamStu2} placeholder="Second sibling…" />
                <input value={famCode} onChange={(e) => setFamCode(e.target.value)} placeholder="Family Code (leave blank to auto-generate e.g. FAM-0001)" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                <button
                  type="button"
                  disabled={!famStu1 || !famStu2 || famStu1 === famStu2}
                  onClick={() =>
                    void postEnterprise(
                      { action: "link_family_group", studentIds: [famStu1, famStu2], familyGroupId: famCode || undefined },
                      "Students linked into Family Group."
                    ).then((r) => { if (r) { setFamStu1(""); setFamStu2(""); setFamCode(""); } })
                  }
                  className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  Link Into One Family
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Linked Family Households ({families.filter((f: any) => matchesSearch(f, q)).length})
              </h3>
              <ListSearch
                value={q}
                onChange={setQ}
                placeholder="Search family ID, student name, father..."
                count={families.filter((f: any) => matchesSearch(f, q)).length}
                total={families.length}
                className="w-full sm:w-64"
              />
            </div>
            <div className="space-y-2.5">
              {families.filter((f: any) => matchesSearch(f, q)).map((f: any) => (
                <div key={f.familyGroupId} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#6d1832]">{f.familyGroupId}</span>
                    <span className="text-[11px] text-slate-500">{f.members.length} siblings · Father: {f.members[0]?.fatherName || "—"}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {f.members.map((m: any) => (
                      <span key={m.id} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800">
                        {m.user?.name} ({m.admissionNo}, {m.classroom?.name || "—"})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              {families.length === 0 && <p className="py-8 text-center text-xs text-slate-400">No linked family groups yet. Click Auto-Link Siblings on the left.</p>}
            </div>
          </div>
        </div>
      )}

      {/* CAUTION SETTLE / REFUND MODAL */}
      {settleDep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Settle Caution Deposit · {settleDep.receiptNo}</h3>
              <button type="button" onClick={() => setSettleDep(null)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <p className="text-xs text-slate-600">{settleDep.student?.user?.name} · Original Held: <strong>{formatCurrency(settleDep.amount)}</strong></p>
            <div className="mt-3 space-y-2.5 text-xs">
              <select value={settleMode} onChange={(e) => setSettleMode(e.target.value as any)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                <option value="REFUND">Full Refund to Parent (₹{settleDep.amount})</option>
                <option value="PARTIAL_REFUND">Partial Deduction (Damage / Dues) + Refund Balance</option>
                <option value="ADJUST_FEES">100% Adjust Against Pending School Fees</option>
              </select>
              {settleMode === "PARTIAL_REFUND" && (
                <div>
                  <label className="mb-1 block font-medium">Deduction Amount (₹)</label>
                  <input type="number" min={0} max={settleDep.amount} value={deductAmt} onChange={(e) => setDeductAmt(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5" />
                </div>
              )}
              {settleMode !== "REFUND" && (
                <input value={deductReason} onChange={(e) => setDeductReason(e.target.value)} placeholder="Deduction / adjustment reason (e.g. TC Dues / Lab Breakage)" className="w-full rounded-lg border border-slate-300 px-3 py-1.5" />
              )}
              {settleMode !== "ADJUST_FEES" && (
                <div className="grid grid-cols-2 gap-2">
                  <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5">
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                  <input value={refundRef} onChange={(e) => setRefundRef(e.target.value)} placeholder="Refund Ref / Voucher No." className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  void postEnterprise(
                    {
                      action: "settle_caution_deposit",
                      depositId: settleDep.id,
                      mode: settleMode,
                      deductionAmount: settleMode === "REFUND" ? 0 : settleMode === "ADJUST_FEES" ? settleDep.amount : Number(deductAmt) || 0,
                      deductionReason: deductReason,
                      refundMethod,
                      refundRef,
                      applyDeductionToDues: settleMode !== "REFUND",
                    },
                    "Caution deposit settled cleanly."
                  ).then((r) => { if (r) setSettleDep(null); })
                }
                className="w-full rounded-lg bg-[#6d1832] py-2 font-semibold text-white hover:bg-[#571227]"
              >
                Confirm Caution Deposit Settlement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
