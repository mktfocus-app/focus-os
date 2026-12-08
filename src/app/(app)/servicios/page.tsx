import type { Metadata } from "next";
import Link from "next/link";
import { requireActor } from "@/server/auth/guard";
import { listClients } from "@/server/modules/clients/service";
import { SERVICE_CATALOG, serviceLabel } from "@/server/modules/services/catalog";
import { deliveredByService, listServices } from "@/server/modules/services/service";
import { monthLabel, monthRange, shiftMonth } from "@/server/modules/reports/service";
import { withTenant } from "@/server/db/tenant";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ServiceForm, DeleteService } from "./service-form";

export const metadata: Metadata = { title: "Servicios contratados" };
const monthNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Monterrey", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);

export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const actor = await requireActor();
  const { t } = await getT();
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes ?? "") ? sp.mes! : monthNow();
  const [rows, clients] = await Promise.all([listServices(actor), listClients(actor)]);
  const canWrite = actor.permissions.has("services:write");
  const range = monthRange(month);
  const delivered = new Map<string, Awaited<ReturnType<typeof deliveredByService>>>();
  await withTenant(actor.tenant, async (tx) => { for (const c of clients) delivered.set(c.id, await deliveredByService(tx, c.id, range)); });
  const catalog = SERVICE_CATALOG.map((s) => ({ key: s.key, label: s.label }));
  const clientOpts = clients.map((c) => ({ id: c.id, tradeName: c.tradeName }));
  return (
    <div className="space-y-6">
      <PageHeader title={t("svc.title")} subtitle={t("svc.subtitle")} actions={canWrite && clients.length ? <ServiceForm clients={clientOpts} services={catalog} /> : null} />
      <div className="flex items-center justify-end gap-2">
        <Link href={`/servicios?mes=${shiftMonth(month, -1)}`} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-2">←</Link>
        <span className="min-w-36 text-center text-sm font-semibold">{monthLabel(month)}</span>
        <Link href={`/servicios?mes=${shiftMonth(month, 1)}`} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-2">→</Link>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {clients.map((c) => {
          const mine = rows.filter((r) => r.clientId === c.id);
          const del = delivered.get(c.id);
          return (
            <Card key={c.id}>
              <CardHeader><CardTitle>{c.tradeName}</CardTitle><span className="text-xs text-muted">{mine.length ? `${mine.length} ${t("svc.count")}` : t("svc.none")}</span></CardHeader>
              <CardBody className="p-0">
                {mine.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{t("svc.noneHint")}</p> : (
                  <table className="w-full text-sm">
                    <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-2">{t("svc.service")}</th><th className="px-2 text-right">{t("svc.contracted")}</th><th className="px-2 text-right">{t("svc.delivered")}</th><th /></tr></thead>
                    <tbody>
                      {mine.map((s) => {
                        const d = del?.[s.serviceKey as keyof typeof del] ?? null;
                        const over = s.monthlyQty != null && d != null && d >= s.monthlyQty;
                        return (
                          <tr key={s.id} className="border-b border-border/60 last:border-0">
                            <td className="px-5 py-2">{s.label || serviceLabel(s.serviceKey)} {s.isExtra ? <Badge tone="info">{t("svc.extraYes")}</Badge> : null}{s.notes ? <span className="block text-xs text-muted">{s.notes}</span> : null}</td>
                            <td className="px-2 text-right tabular-nums">{s.monthlyQty ?? "—"}</td>
                            <td className="px-2 text-right tabular-nums">{d == null ? <span className="text-muted" title={t("svc.notMeasured")}>—</span> : <span className={over ? "text-ok" : ""}>{d}</span>}</td>
                            <td className="px-3 text-right whitespace-nowrap">{canWrite ? <><ServiceForm clients={clientOpts} services={catalog} preset={{ clientId: c.id, serviceKey: s.serviceKey, label: s.label, qty: s.monthlyQty, notes: s.notes, isExtra: s.isExtra, clientName: c.tradeName, serviceName: s.label || serviceLabel(s.serviceKey) }} /><DeleteService id={s.id} /></> : null}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
      <p className="text-xs text-muted">{t("svc.measureNote")}</p>
    </div>
  );
}
