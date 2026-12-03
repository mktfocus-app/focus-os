import type { Metadata } from "next";
import Link from "next/link";
import { requireActor } from "@/server/auth/guard";
import { assertCan } from "@/server/auth/actor";
import { listClients } from "@/server/modules/clients/service";
import { listRuns } from "@/server/ai/orchestrator";
import { AGENT_LIST } from "@/server/ai/agents";
import { isAiConfigured } from "@/server/ai/llm";
import { isAiPaused } from "@/server/ai/settings";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RUN_TONE } from "./run-tone";
import { CommandForm } from "./command-form";

export const metadata: Metadata = { title: "Centro de Comando IA" };

export default async function CommandPage() {
  const actor = await requireActor();
  assertCan(actor, "agents:run");
  const { t, locale } = await getT();
  const [clients, runs, paused] = await Promise.all([listClients(actor), listRuns(actor), isAiPaused()]);
  const configured = isAiConfigured();
  return (
    <div className="space-y-6">
      <PageHeader title={t("cmd.title")} subtitle={t("cmd.subtitle")} />
      {!configured ? <p role="status" className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">{t("cmd.notConfigured")}</p> : null}
      {paused ? <p role="status" className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">{t("cmd.paused")}</p> : null}
      <Card><CardBody>
        <CommandForm clients={clients.map((c) => ({ id: c.id, name: c.tradeName }))} agents={AGENT_LIST.map((a) => ({ key: a.key, name: a.name }))} />
      </CardBody></Card>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("cmd.history")}</h2>
        {runs.length === 0 ? <p className="text-sm text-muted">{t("cmd.noRuns")}</p> : (
          <div className="space-y-2">
            {runs.map((r) => (
              <Link key={r.id} href={`/comando/${r.id}`} className="block rounded-lg border border-border bg-surface p-3 text-sm hover:border-accent">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium line-clamp-1">{r.instruction}</span>
                  <Badge tone={RUN_TONE[r.status] ?? "neutral"}>{r.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">{r.client?.tradeName ?? "—"} · {r.agentKey ?? "—"} · {r.steps} {t("cmd.steps")} · {formatDate(r.createdAt, locale === "es" ? "es-MX" : "en-US")}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
