import type { Metadata } from "next";
import { requireActor } from "@/server/auth/guard";
import { assertCan } from "@/server/auth/actor";
import { prisma } from "@/server/db/client";
import { AGENT_LIST } from "@/server/ai/agents";
import { isAiConfigured, MODELS } from "@/server/ai/llm";
import { isAiPaused } from "@/server/ai/settings";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PauseButton } from "./pause-button";

export const metadata: Metadata = { title: "Agentes IA" };

export default async function AgentsPage() {
  const actor = await requireActor();
  assertCan(actor, "agents:run");
  const { t } = await getT();
  const [rows, paused] = await Promise.all([prisma.agent.findMany(), isAiPaused()]);
  const state = new Map(rows.map((r) => [r.key, r.isPaused]));
  const canManage = actor.permissions.has("agents:manage");
  const configured = isAiConfigured();
  return (
    <div className="space-y-6">
      <PageHeader title={t("agents.title")} subtitle={t("agents.subtitle")} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardBody className="space-y-2">
          <div className="flex items-center justify-between"><h2 className="font-semibold">{t("agents.integration")}</h2><Badge tone={configured ? "ok" : "warn"}>{configured ? t("agents.configured") : t("agents.pendingConfig")}</Badge></div>
          <p className="text-xs text-muted">{t("agents.models")}: {MODELS.agent()} · {MODELS.router()}</p>
        </CardBody></Card>
        <Card><CardBody className="space-y-2">
          <div className="flex items-center justify-between"><h2 className="font-semibold">{t("agents.globalPause")}</h2><Badge tone={paused ? "warn" : "ok"}>{paused ? t("agents.paused") : t("agents.active")}</Badge></div>
          <p className="text-xs text-muted">{t("agents.globalPauseHelp")}</p>
          {canManage ? <PauseButton scope="global" paused={paused} /> : null}
        </CardBody></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {AGENT_LIST.map((a) => {
          const p = state.get(a.key) ?? false;
          return (
            <Card key={a.key}><CardBody className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div><h3 className="font-semibold">{a.name}</h3><p className="text-sm text-muted">{a.description}</p></div>
                <Badge tone={p ? "warn" : "ok"}>{p ? t("agents.paused") : t("agents.active")}</Badge>
              </div>
              <div><p className="text-xs font-medium text-muted">{t("agents.skills")}</p><ul className="mt-1 list-disc pl-5 text-sm">{a.skills.map((s) => <li key={s.key}>{s.name}</li>)}</ul></div>
              <div><p className="text-xs font-medium text-muted">{t("agents.tools")}</p><div className="mt-1 flex flex-wrap gap-1">{a.tools.map((x) => <Badge key={x}>{x}</Badge>)}</div></div>
              {canManage ? <PauseButton scope={a.key} paused={p} /> : null}
            </CardBody></Card>
          );
        })}
      </div>
    </div>
  );
}
