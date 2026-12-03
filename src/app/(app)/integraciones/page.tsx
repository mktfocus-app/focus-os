import type { Metadata } from "next";
import { Plug } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { SOCIAL_PLATFORMS, listSocialAccounts } from "@/server/modules/social/service";
import { listClients } from "@/server/modules/clients/service";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { Field, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { withTenant } from "@/server/db/tenant";
import { AccountForm } from "./account-form";
import { AccountActions } from "./account-actions";
import { ResearchForm } from "./research-form";

export const metadata: Metadata = { title: "Integraciones" };
const TONE: Record<string, Tone> = { PENDIENTE: "warn", CONFIRMADA: "ok", RECHAZADA: "danger" };

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ cliente?: string; estado?: string }> }) {
  const actor = await requireActor();
  const { t } = await getT();
  const sp = await searchParams;
  const [rows, clients] = await Promise.all([listSocialAccounts(actor, { clientId: sp.cliente || undefined, status: sp.estado || undefined }), listClients(actor)]);
  const brandsByClient = await withTenant(actor.tenant, (tx) => tx.brand.findMany({ select: { id: true, name: true, clientId: true }, orderBy: { name: "asc" } }));
  const canWrite = actor.permissions.has("social:write");
  const canApprove = actor.permissions.has("social:approve");
  const canRun = actor.permissions.has("agents:run");
  const byClient = new Map<string, typeof rows>();
  for (const r of rows) byClient.set(r.client.tradeName, [...(byClient.get(r.client.tradeName) ?? []), r]);
  const formClients = clients.map((c) => ({ id: c.id, tradeName: c.tradeName, brands: brandsByClient.filter((b) => b.clientId === c.id).map((b) => ({ id: b.id, name: b.name })) }));

  return (
    <div className="space-y-6">
      <PageHeader title={t("social.title")} subtitle={t("social.subtitle")} actions={canWrite && clients.length ? <AccountForm clients={formClients} platforms={SOCIAL_PLATFORMS} /> : null} />

      {canRun && canWrite && clients.length ? (
        <Card><CardHeader><CardTitle>{t("social.researchTitle")}</CardTitle></CardHeader><CardBody className="space-y-3">
          <p className="text-sm text-muted">{t("social.researchBody")}</p>
          <ResearchForm clients={clients.map((c) => ({ id: c.id, tradeName: c.tradeName }))} />
        </CardBody></Card>
      ) : null}

      <Card><CardBody>
        <form className="grid gap-3 sm:grid-cols-3">
          <Field label={t("common.client")}><Select name="cliente" defaultValue={sp.cliente ?? ""}><option value="">{t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
          <Field label={t("common.status")}><Select name="estado" defaultValue={sp.estado ?? ""}><option value="">{t("common.all")}</option>{["PENDIENTE", "CONFIRMADA", "RECHAZADA"].map((k) => <option key={k} value={k}>{t(`social.status.${k}` as never)}</option>)}</Select></Field>
          <div className="flex items-end"><Button type="submit" variant="secondary">{t("dash.apply")}</Button></div>
        </form>
      </CardBody></Card>

      {rows.length === 0 ? <p className="text-sm text-muted">{t("social.none")}</p> : (
        <div className="space-y-4">
          {[...byClient.entries()].map(([name, list]) => (
            <Card key={name}>
              <CardHeader><CardTitle>{name}</CardTitle><span className="text-xs text-muted">{list.length} {t("social.accounts")}</span></CardHeader>
              <CardBody className="divide-y divide-border p-0">
                {list.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium"><Badge className="mr-2">{a.platform}</Badge>{a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer" className="hover:underline">@{a.handle}</a> : `@${a.handle}`}</p>
                      <p className="text-xs text-muted">{[a.label, a.brand?.name, a.managedBy ? `${t("social.managedBy")}: ${a.managedBy}` : null].filter(Boolean).join(" · ") || "—"}</p>
                      {a.source ? <p className="text-xs text-muted/80">{t("social.source")}: {a.source}{a.sourceUrl ? <> · <a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{t("social.view")}</a></> : null}</p> : null}
                      {a.notes ? <p className="text-xs text-muted/80">{a.notes}</p> : null}
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <Badge tone={TONE[a.status] ?? "neutral"}>{t(`social.status.${a.status}` as never)}</Badge>
                      <AccountActions id={a.id} status={a.status} canApprove={canApprove} />
                    </div>
                  </div>
                ))}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Card><CardBody className="flex items-start gap-3">
        <Plug className="mt-0.5 shrink-0 text-muted" size={20} />
        <div><p className="text-sm font-medium">{t("social.connectTitle")}</p><p className="mt-1 text-sm text-muted">{t("social.connectBody")}</p></div>
      </CardBody></Card>
    </div>
  );
}
