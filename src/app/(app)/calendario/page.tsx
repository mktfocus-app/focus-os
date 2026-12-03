import type { Metadata } from "next";
import Link from "next/link";
import { requireActor } from "@/server/auth/guard";
import { listClients } from "@/server/modules/clients/service";
import { listContent } from "@/server/modules/content/service";
import { PLATFORMS, listCalendar } from "@/server/modules/calendar/service";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { Field, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { EntryForm } from "./entry-form";
import { EntryActions } from "./entry-actions";

export const metadata: Metadata = { title: "Calendario Editorial" };
const TONE: Record<string, Tone> = { PLANEADO: "neutral", PROGRAMADO: "info", PUBLICADO: "ok", CANCELADO: "danger" };
const TZ = "America/Monterrey";
const dayKey = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d); // AAAA-MM-DD
const timeOf = (d: Date, loc: string) => new Intl.DateTimeFormat(loc, { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
const pad = (n: number) => String(n).padStart(2, "0");

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ mes?: string; cliente?: string }> }) {
  const actor = await requireActor();
  const { t, locale } = await getT();
  const loc = locale === "es" ? "es-MX" : "en-US";
  const sp = await searchParams;
  const today = dayKey(new Date());
  const month = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const shift = (d: number) => { const dt = new Date(Date.UTC(y, m - 1 + d, 1)); return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}`; };
  const [entries, clients, contents] = await Promise.all([
    listCalendar(actor, { month, clientId: sp.cliente || undefined }), listClients(actor), listContent(actor, {}),
  ]);
  const canWrite = actor.permissions.has("calendar:write");
  const byDay = new Map<string, typeof entries>();
  for (const e of entries) { const k = dayKey(e.scheduledAt); byDay.set(k, [...(byDay.get(k) ?? []), e]); }

  const first = new Date(Date.UTC(y, m - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // semana inicia en lunes
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  const monthLabel = new Intl.DateTimeFormat(loc, { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(loc, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i))));
  const q = (mes: string) => `/calendario?mes=${mes}${sp.cliente ? `&cliente=${sp.cliente}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader title={t("calendar.title")} subtitle={t("calendar.subtitle")}
        actions={canWrite && clients.length ? <EntryForm clients={clients.map((c) => ({ id: c.id, tradeName: c.tradeName }))} platforms={PLATFORMS} defaultDate={month === today.slice(0, 7) ? today : `${month}-01`}
          contents={contents.map((c) => ({ id: c.id, clientId: c.clientId, label: `${c.title} [${c.status}]` }))} /> : null} />
      <Card><CardBody>
        <form className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="mes" value={month} />
          <Field label={t("common.client")}><Select name="cliente" defaultValue={sp.cliente ?? ""}><option value="">{t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
          <Button type="submit" variant="secondary">{t("dash.apply")}</Button>
          <div className="ml-auto flex items-center gap-2">
            <Link href={q(shift(-1))} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-2">←</Link>
            <span className="min-w-36 text-center text-sm font-semibold first-letter:uppercase">{monthLabel}</span>
            <Link href={q(shift(1))} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-2">→</Link>
          </div>
        </form>
      </CardBody></Card>

      <div className="hidden overflow-hidden rounded-xl border border-border md:block">
        <div className="grid grid-cols-7 border-b border-border bg-surface-2 text-xs font-medium text-muted">{weekdays.map((w) => <div key={w} className="px-2 py-2 capitalize">{w}</div>)}</div>
        <div className="grid grid-cols-7">
          {cells.map((k, i) => (
            <div key={i} className={`min-h-28 border-b border-r border-border p-1.5 text-xs ${k === today ? "bg-accent/5" : ""}`}>
              {k ? <div className="mb-1 font-medium text-muted">{Number(k.slice(8))}</div> : null}
              <div className="space-y-1">
                {(k ? byDay.get(k) ?? [] : []).map((e) => (
                  <div key={e.id} title={`${e.client.tradeName} · ${e.title ?? e.contentItem?.title}`} className="truncate rounded border border-border bg-surface-2 px-1.5 py-1">
                    <Badge tone={TONE[e.status] ?? "neutral"} className="mr-1 px-1.5 py-0 text-[10px]">{e.platform}</Badge>{timeOf(e.scheduledAt, loc)} {e.title ?? e.contentItem?.title}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <h2 className="text-sm font-semibold">{t("calendar.list")}</h2>
      {entries.length === 0 ? <p className="text-sm text-muted">{t("calendar.none")}</p> : (
        <div className="space-y-3">
          {entries.map((e) => (
            <Card key={e.id}><CardBody className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{e.title ?? e.contentItem?.title}</h3>
                  <p className="text-xs text-muted">{e.client.tradeName} · {e.platform} · {new Intl.DateTimeFormat(loc, { timeZone: TZ, dateStyle: "medium", timeStyle: "short" }).format(e.scheduledAt)}{e.contentItem ? ` · ${t("calendar.linked")}: ${e.contentItem.kind}` : ""}</p>
                </div>
                <Badge tone={TONE[e.status] ?? "neutral"}>{t(`calendar.status.${e.status}` as never)}</Badge>
              </div>
              {e.status === "PLANEADO" && e.contentItem ? <p className="text-xs text-warn">{t("calendar.unapprovedHint")}</p> : null}
              {e.notes ? <p className="text-xs text-muted">{e.notes}</p> : null}
              {canWrite ? <EntryActions id={e.id} status={e.status} /> : null}
            </CardBody></Card>
          ))}
        </div>
      )}
      <p className="text-xs text-muted">{t("calendar.manualNote")}</p>
    </div>
  );
}
