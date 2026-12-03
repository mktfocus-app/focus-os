import type { Metadata } from "next";
import { requireActor } from "@/server/auth/guard";
import { listApprovals } from "@/server/modules/approvals/service";
import { listClients } from "@/server/modules/clients/service";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { Field, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { DecideButtons } from "./decide-buttons";

export const metadata: Metadata = { title: "Aprobaciones" };
const TONE: Record<string, Tone> = { PENDIENTE: "warn", APROBADA: "ok", RECHAZADA: "danger", INVALIDADA: "neutral" };
const LEVEL_TONE: Record<string, Tone> = { AUTOMATICO: "neutral", REVISION: "info", OBLIGATORIA: "warn" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ cliente?: string; estado?: string }> }) {
  const actor = await requireActor();
  const { t, locale } = await getT();
  const sp = await searchParams;
  const estado = sp.estado ?? "PENDIENTE";
  const [rows, clients] = await Promise.all([listApprovals(actor, { clientId: sp.cliente || undefined, status: estado === "TODAS" ? undefined : estado }), listClients(actor)]);
  const canDecide = actor.permissions.has("approvals:decide");
  return (
    <div className="space-y-6">
      <PageHeader title={t("approvals.title")} subtitle={t("approvals.subtitle")} />
      <Card><CardBody>
        <form className="grid gap-3 sm:grid-cols-3">
          <Field label={t("common.client")}><Select name="cliente" defaultValue={sp.cliente ?? ""}><option value="">{t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
          <Field label={t("common.status")}><Select name="estado" defaultValue={estado}>
            {["PENDIENTE", "APROBADA", "RECHAZADA", "INVALIDADA"].map((k) => <option key={k} value={k}>{t(`approvals.status.${k}` as never)}</option>)}
            <option value="TODAS">{t("common.all")}</option>
          </Select></Field>
          <div className="flex items-end"><Button type="submit" variant="secondary">{t("dash.apply")}</Button></div>
        </form>
      </CardBody></Card>
      {rows.length === 0 ? <p className="text-sm text-muted">{t("approvals.none")}</p> : (
        <div className="space-y-3">
          {rows.map((a) => (
            <Card key={a.id}><CardBody className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{a.contentItem?.title ?? "—"}</h3>
                  <p className="text-xs text-muted">{a.client.tradeName} · {a.contentItem?.kind} · {t("content.origin")}: {a.contentItem?.agentKey ?? t("content.manual")} · {formatDate(a.createdAt, locale === "es" ? "es-MX" : "en-US")} · {t("approvals.version")} {a.actionHash.slice(0, 8)}</p>
                </div>
                <div className="flex gap-2">
                  <Badge tone={LEVEL_TONE[a.level] ?? "neutral"}>{t(`approvals.level.${a.level}` as never)}</Badge>
                  <Badge tone={TONE[a.status] ?? "neutral"}>{t(`approvals.status.${a.status}` as never)}</Badge>
                </div>
              </div>
              {a.level === "OBLIGATORIA" && a.status === "PENDIENTE" ? <p className="text-xs text-warn">{t("approvals.proNotice")}</p> : null}
              {a.contentItem?.body ? <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-sm font-sans">{a.contentItem.body}</pre> : null}
              {a.decisionNote ? <p className="text-xs text-muted">{t("approvals.note")}: {a.decisionNote}</p> : null}
              {canDecide && a.status === "PENDIENTE" ? <DecideButtons id={a.id} mandatoryNote={a.level === "OBLIGATORIA"} /> : null}
            </CardBody></Card>
          ))}
        </div>
      )}
    </div>
  );
}
