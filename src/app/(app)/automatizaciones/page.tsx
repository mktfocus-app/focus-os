import type { Metadata } from "next";
import { requireActor } from "@/server/auth/guard";
import { assertCan } from "@/server/auth/actor";
import { ROLES } from "@/server/auth/permissions";
import { listClients } from "@/server/modules/clients/service";
import { CONTENT_KINDS } from "@/server/modules/content/service";
import { PLATFORMS } from "@/server/modules/calendar/service";
import { AGENT_LIST } from "@/server/ai/agents";
import { AUTOMATION_EVENTS, EVENT_LABEL, TEMPLATES } from "@/server/modules/automations/definitions";
import { automationsState, listExecutions, listRules } from "@/server/modules/automations/service";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { RuleForm } from "./rule-form";
import { GlobalControls, RuleActions, TemplateButton } from "./rule-actions";

export const metadata: Metadata = { title: "Automatizaciones" };
const EX_TONE: Record<string, Tone> = { EXITOSA: "ok", FALLIDA: "danger", OMITIDA: "neutral", EN_EJECUCION: "info", PENDIENTE: "warn", PAUSADA: "warn" };
const DEPTS = [["INVESTIGACION", "Investigación"], ["CREATIVO", "Creativo"], ["PRODUCCION", "Producción"], ["COMMUNITY", "Community"], ["ADMINISTRACION", "Administración"]] as const;

const actionText = (a: unknown) => {
  const x = a as { type?: string; target?: string; role?: string; title?: string };
  return x.type === "create_task" ? `Crear tarea «${x.title}»` : `Avisar (${x.target === "role" ? `rol ${x.role}` : x.target}): «${x.title}»`;
};
const COND_LABEL: Record<string, string> = { kinds: "tipo", levels: "nivel", platforms: "plataforma", agents: "agente" };
const condText = (c: unknown) => Object.entries((c ?? {}) as Record<string, string[]>).filter(([, v]) => v?.length).map(([k, v]) => `${COND_LABEL[k] ?? k}: ${v.join(", ")}`).join(" · ");

export default async function AutomationsPage() {
  const actor = await requireActor();
  assertCan(actor, "automations:read");
  const { t, locale } = await getT();
  const canWrite = actor.permissions.has("automations:write");
  const [rules, execs, state, clients] = await Promise.all([listRules(actor), listExecutions(actor, { limit: 30 }), automationsState(actor), listClients(actor)]);
  const created = new Set(rules.map((r) => r.name));
  const fmt = new Intl.DateTimeFormat(locale === "es" ? "es-MX" : "en-US", { timeZone: "America/Monterrey", dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="space-y-6">
      <PageHeader title={t("auto.title")} subtitle={t("auto.subtitle")}
        actions={canWrite ? <><GlobalControls paused={state.paused} /><RuleForm
          events={AUTOMATION_EVENTS.map((e) => ({ key: e, label: EVENT_LABEL[e] }))} clients={clients.map((c) => ({ id: c.id, tradeName: c.tradeName }))}
          kinds={[...CONTENT_KINDS]} levels={["AUTOMATICO", "REVISION", "OBLIGATORIA"]} platforms={[...PLATFORMS]}
          agents={AGENT_LIST.map((a) => ({ key: a.key, label: a.name }))} roles={Object.entries(ROLES).map(([k, v]) => ({ key: k, label: v.name }))} departments={DEPTS.map(([key, label]) => ({ key, label }))} /></> : null} />
      {state.paused ? <p role="status" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">{t("auto.pausedBanner")}</p> : null}
      <p className="text-xs text-muted">{t("auto.safety")}</p>

      <Card><CardHeader><CardTitle>{t("auto.templates")}</CardTitle></CardHeader><CardBody className="divide-y divide-border p-0">
        {TEMPLATES.map((tp) => (
          <div key={tp.key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0"><p className="text-sm font-medium">{tp.name}</p><p className="text-xs text-muted">{tp.description}</p></div>
            {created.has(tp.name) ? <Badge tone="ok">{t("auto.active")}</Badge> : canWrite ? <TemplateButton k={tp.key} /> : null}
          </div>
        ))}
      </CardBody></Card>

      <Card><CardHeader><CardTitle>{t("auto.rules")}</CardTitle></CardHeader><CardBody className="divide-y divide-border p-0">
        {rules.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{t("auto.none")}</p> : rules.map((r) => (
          <div key={r.id} className="space-y-1.5 px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{r.name} <Badge tone={r.isActive ? "ok" : "neutral"}>{r.isActive ? t("auto.active") : t("auto.paused")}</Badge></p>
              {canWrite ? <RuleActions id={r.id} active={r.isActive} /> : null}
            </div>
            <p className="text-xs text-muted">{t("auto.when")}: {EVENT_LABEL[r.event as keyof typeof EVENT_LABEL] ?? r.event} · {r.client?.tradeName ?? t("auto.allClients")}{condText(r.condition) ? ` · ${condText(r.condition)}` : ""}</p>
            <p className="text-xs text-muted">{t("auto.then")}: {actionText(r.action)}</p>
            <p className="text-xs text-muted/80">{t("auto.last24")}: <span className="text-ok">{r.last24h.ok} {t("auto.ex.ok")}</span> · <span className={r.last24h.failed ? "text-danger" : ""}>{r.last24h.failed} {t("auto.ex.failed")}</span> · {r.last24h.skipped} {t("auto.ex.skipped")}</p>
          </div>
        ))}
      </CardBody></Card>

      <Card><CardHeader><CardTitle>{t("auto.history")}</CardTitle></CardHeader><CardBody className="divide-y divide-border p-0">
        {execs.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{t("auto.noHistory")}</p> : execs.map((e) => (
          <div key={e.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-2.5">
            <div className="min-w-0"><p className="text-sm">{e.rule.name}</p><p className="text-xs text-muted">{fmt.format(e.createdAt)} · {e.logs[0]?.message ?? "—"}</p></div>
            <Badge tone={EX_TONE[e.status] ?? "neutral"}>{e.status}</Badge>
          </div>
        ))}
      </CardBody></Card>
    </div>
  );
}
