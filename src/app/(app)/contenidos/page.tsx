import type { Metadata } from "next";
import { requireActor } from "@/server/auth/guard";
import { CONTENT_KINDS, listContent } from "@/server/modules/content/service";
import { listClients } from "@/server/modules/clients/service";
import { listApprovals } from "@/server/modules/approvals/service";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { Field, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { ContentActions } from "./content-actions";

export const metadata: Metadata = { title: "Producción de Contenidos" };
const TONE: Record<string, Tone> = { BORRADOR: "neutral", REQUIERE_REVISION_PROFESIONAL: "warn", APROBADO: "ok" };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ cliente?: string; tipo?: string; estado?: string }> }) {
  const actor = await requireActor();
  const { t, locale } = await getT();
  const sp = await searchParams;
  const [items, clients, pending] = await Promise.all([
    listContent(actor, { clientId: sp.cliente || undefined, kind: sp.tipo || undefined, status: sp.estado || undefined }), listClients(actor),
    actor.permissions.has("approvals:read") ? listApprovals(actor, { status: "PENDIENTE" }) : Promise.resolve([]),
  ]);
  const pendingIds = new Set(pending.map((p) => p.contentItem?.id));
  const canWrite = actor.permissions.has("content:write");
  const canRevert = actor.permissions.has("kb:approve");
  return (
    <div className="space-y-6">
      <PageHeader title={t("content.title")} subtitle={t("content.subtitle")} />
      <Card><CardBody>
        <form className="grid gap-3 sm:grid-cols-4">
          <Field label={t("common.client")}><Select name="cliente" defaultValue={sp.cliente ?? ""}><option value="">{t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
          <Field label={t("content.kind")}><Select name="tipo" defaultValue={sp.tipo ?? ""}><option value="">{t("common.all")}</option>{CONTENT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</Select></Field>
          <Field label={t("common.status")}><Select name="estado" defaultValue={sp.estado ?? ""}><option value="">{t("common.all")}</option>{Object.keys(TONE).map((k) => <option key={k} value={k}>{k}</option>)}</Select></Field>
          <div className="flex items-end"><Button type="submit" variant="secondary">{t("dash.apply")}</Button></div>
        </form>
      </CardBody></Card>
      {items.length === 0 ? <p className="text-sm text-muted">{t("content.none")}</p> : (
        <div className="space-y-3">
          {items.map((i) => (
            <Card key={i.id}><CardBody className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="font-semibold">{i.title}</h3><p className="text-xs text-muted">{i.client.tradeName} · {i.kind} · {t("content.origin")}: {i.agentKey ?? t("content.manual")} · {formatDate(i.createdAt, locale === "es" ? "es-MX" : "en-US")}</p></div>
                <Badge tone={TONE[i.status] ?? "neutral"}>{i.status}</Badge>
              </div>
              {i.status === "REQUIERE_REVISION_PROFESIONAL" ? <p className="text-xs text-warn">{t("content.needsReview")}</p> : null}
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-sm font-sans">{i.body}</pre>
              <ContentActions id={i.id} title={i.title} body={i.body ?? ""} status={i.status} hasPending={pendingIds.has(i.id)} canWrite={canWrite} canRevert={canRevert} />
            </CardBody></Card>
          ))}
        </div>
      )}
    </div>
  );
}
