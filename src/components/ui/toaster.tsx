"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";

type Toast = { id: number; text: string; kind: "ok" | "error" };

export function toast(text: string, kind: Toast["kind"] = "ok") {
  window.dispatchEvent(new CustomEvent("focus:toast", { detail: { text, kind } }));
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const h = (e: Event) => {
      const { text, kind } = (e as CustomEvent<{ text: string; kind: Toast["kind"] }>).detail;
      const id = Date.now() + Math.random();
      setItems((l) => [...l, { id, text, kind }]);
      setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), 5000);
    };
    window.addEventListener("focus:toast", h);
    return () => window.removeEventListener("focus:toast", h);
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(92vw,22rem)] flex-col gap-2">
      {items.map((t) => (
        <div key={t.id} role="status" className={`pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm shadow-xl bg-surface ${t.kind === "ok" ? "border-ok/40" : "border-danger/40"}`}>
          {t.kind === "ok" ? <CheckCircle2 size={16} className="mt-0.5 text-ok" /> : <XCircle size={16} className="mt-0.5 text-danger" />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
