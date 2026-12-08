"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { NAV } from "./nav";

export function Sidebar({ permissions, badges = {} }: { permissions: string[]; badges?: Record<string, number> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { t } = useT();
  const items = NAV.filter((n) => !n.permission || permissions.includes(n.permission));
  const nav = (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4" aria-label="Principal">
      {items.map((n) => {
        const active = pathname === n.href || pathname.startsWith(n.href + "/");
        const Icon = n.icon;
        return (
          <Link key={n.key} href={n.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active ? "bg-accent/15 text-accent" : n.phase ? "text-muted/70 hover:bg-surface-2" : "text-muted hover:bg-surface-2 hover:text-foreground")}>
            <Icon size={17} className="shrink-0" />
            <span className="flex-1 truncate">{t(n.label)}</span>
            {n.phase ? <span className="rounded border border-border px-1.5 text-[10px] uppercase text-muted/80">{t("phase")} {n.phase}</span> : null}
            {badges[n.key] ? <span aria-label={`${badges[n.key]} pendientes`} className="rounded-full bg-warn px-1.5 text-[11px] font-semibold leading-5 text-black">{badges[n.key]}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
  const brand = (
    <div className="flex h-16 items-center gap-3 px-5">
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-sm font-black text-accent-fg">F</div>
      <span className="font-semibold tracking-tight">FOCUS OS</span>
    </div>
  );
  return (
    <>
      <button type="button" aria-label="Menú" onClick={() => setOpen(true)} className="fixed left-3 top-3 z-30 rounded-lg border border-border bg-surface p-2 lg:hidden print:hidden"><Menu size={20} /></button>
      <aside className="sticky top-0 hidden h-dvh w-72 print:!hidden shrink-0 flex-col border-r border-border bg-surface lg:flex">{brand}{nav}</aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-surface">
            <button type="button" aria-label="Cerrar" onClick={() => setOpen(false)} className="absolute right-3 top-4 p-1"><X size={18} /></button>
            {brand}{nav}
          </aside>
        </div>
      ) : null}
    </>
  );
}
