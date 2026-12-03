"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useT } from "@/lib/i18n/client";

type Results = {
  clients: { slug: string; tradeName: string }[];
  projects: { id: string; name: string; client: { slug: string; tradeName: string } }[];
  tasks: { id: string; number: number; title: string; client: { tradeName: string } }[];
};

export function GlobalSearch() {
  const { t } = useT();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Results | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const ctl = new AbortController();
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal });
        if (r.ok) setRes(await r.json());
      } catch {}
    }, 250);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [q]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const shown = q.trim().length >= 2 ? res : null;
  const empty = shown && !shown.clients.length && !shown.projects.length && !shown.tasks.length;
  const close = () => { setOpen(false); setQ(""); };
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={t("search.placeholder")}
        aria-label={t("common.search")} className="h-10 w-full rounded-lg border border-border bg-surface-2 pl-9 pr-3 text-sm placeholder:text-muted/70" />
      {open && shown ? (
        <div className="absolute left-0 right-0 top-12 z-50 max-h-96 overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-2xl">
          {empty ? <p className="px-3 py-2 text-sm text-muted">{t("search.noResults")}</p> : null}
          {shown.clients.map((c) => <Link key={c.slug} href={`/clientes/${c.slug}`} onClick={close} className="block rounded-lg px-3 py-2 text-sm hover:bg-surface-2">🏢 {c.tradeName}</Link>)}
          {shown.projects.map((p) => <Link key={p.id} href={`/clientes/${p.client.slug}?tab=proyectos`} onClick={close} className="block rounded-lg px-3 py-2 text-sm hover:bg-surface-2">📁 {p.name} <span className="text-muted">· {p.client.tradeName}</span></Link>)}
          {shown.tasks.map((x) => <Link key={x.id} href={`/tareas?q=${encodeURIComponent(x.title)}`} onClick={close} className="block rounded-lg px-3 py-2 text-sm hover:bg-surface-2">✅ T-{String(x.number).padStart(4, "0")} {x.title} <span className="text-muted">· {x.client.tradeName}</span></Link>)}
        </div>
      ) : null}
    </div>
  );
}
