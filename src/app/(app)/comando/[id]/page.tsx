import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/server/auth/guard";
import { getRun } from "@/server/ai/orchestrator";
import { NotFoundError } from "@/server/auth/actor";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RUN_TONE } from "../run-tone";

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const { t } = await getT();
  const run = await getRun(actor, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  return (
    <div className="space-y-6">
      <Link href="/comando" className="text-sm text-muted hover:text-accent">← {t("cmd.back")}</Link>
      <PageHeader title={run.instruction} subtitle={`${run.client?.tradeName ?? "—"} · ${run.agentKey ?? "—"} · ${run.model ?? "—"} · ${run.steps} ${t("cmd.steps")} · ${run.inputTokens + run.outputTokens} ${t("cmd.tokens")}`} actions={<Badge tone={RUN_TONE[run.status] ?? "neutral"}>{run.status}</Badge>} />
      <Card><CardBody>
        <h2 className="mb-2 font-semibold">{t("cmd.result")}</h2>
        <p className="whitespace-pre-wrap text-sm">{run.result ?? run.error ?? "—"}</p>
        {run.summary ? <p className="mt-3 border-t border-border pt-3 text-xs text-muted"><span className="font-medium">{t("cmd.memory")}:</span> {run.summary}</p> : null}
      </CardBody></Card>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("cmd.trace")}</h2>
        {run.toolCalls.length === 0 ? <p className="text-sm text-muted">{t("common.none")}</p> : run.toolCalls.map((c) => (
          <div key={c.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
            <div className="flex items-center justify-between"><code className="font-medium">{c.tool}</code><Badge tone={c.ok ? "ok" : "danger"}>{c.ok ? "OK" : "ERROR"}</Badge></div>
            {c.error ? <p className="mt-1 text-xs text-danger">{c.error}</p> : null}
          </div>
        ))}
      </section>
    </div>
  );
}
