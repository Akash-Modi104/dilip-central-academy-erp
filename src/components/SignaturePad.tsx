"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eraser, PenTool, Upload, Check, Trash2 } from "lucide-react";

interface SignaturePadProps {
  label: string;
  helper: string;
  value: string;
  saving?: boolean;
  onSave: (dataUrl: string) => Promise<void> | void;
}

/**
 * Interactive mouse/touch signature drawing pad + PNG/JPG image uploader.
 * Outputs a crisp compact PNG data URL suitable for A4 PDFs.
 */
export function SignaturePad({
  label,
  helper,
  value,
  saving = false,
  onSave,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#1e1b4b";
  }, []);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setDrawing(true);
    setHasInk(true);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function onPointerUp() {
    setDrawing(false);
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  }

  async function saveDrawn() {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk) return;
    const dataUrl = canvas.toDataURL("image/png");
    await onSave(dataUrl);
    clearCanvas();
  }

  function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = async () => {
      const maxW = 360;
      const maxH = 120;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const ctx = off.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const png = off.toDataURL("image/png");
        await onSave(png);
      }
      URL.revokeObjectURL(objectUrl);
    };
    img.onerror = () => URL.revokeObjectURL(objectUrl);
    img.src = objectUrl;
    e.target.value = "";
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-slate-900">{label}</div>
          <p className="text-[11px] text-slate-500">{helper}</p>
        </div>
        {value && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSave("")}
            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" /> Remove
          </button>
        )}
      </div>

      {/* Currently Saved Signature Preview */}
      <div className="mt-3 flex h-16 items-center justify-center rounded-lg border border-slate-200 bg-white px-3">
        {value ? (
          <img
            src={value}
            alt={label}
            className="max-h-14 max-w-full object-contain"
          />
        ) : (
          <span className="text-[11px] text-slate-400">
            No digital signature saved yet
          </span>
        )}
      </div>

      {/* Draw Pad */}
      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1 font-medium">
            <PenTool className="h-3 w-3 text-[#6d1832]" />
            Draw with finger or mouse:
          </span>
          <button
            type="button"
            onClick={clearCanvas}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
          >
            <Eraser className="h-3 w-3" /> Clear Pad
          </button>
        </div>
        <canvas
          ref={canvasRef}
          width={360}
          height={110}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="h-28 w-full touch-none rounded-lg border border-dashed border-slate-300 bg-white cursor-crosshair"
        />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          <Upload className="h-3.5 w-3.5" />
          Upload Image
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleUpload}
            className="hidden"
          />
        </label>
        <button
          type="button"
          disabled={!hasInk || saving}
          onClick={() => void saveDrawn()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#6d1832] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c0f22] disabled:opacity-45"
        >
          <Check className="h-3.5 w-3.5" />
          {saving ? "Saving…" : "Save Drawn Signature"}
        </button>
      </div>
    </div>
  );
}
