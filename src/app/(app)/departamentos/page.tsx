import type { Metadata } from "next";
import Link from "next/link";
import { requireActor } from "@/server/auth/guard";
import { departmentOverview } from "@/server/modules/departments/service";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Departamentos" };
const RUN_TONE: Record<string, Tone> = { COMPLETED: "ok", FAILED: "danger", BLOCKED: "warn", RUNNING: "info" };

export default async function DepartmentsPage() {
  const actor = await requireActor();
  const { t, locale } = await getT();
  const loc = locale === "es" ? "es-MX" : "en-US";
  const depts = await departmentOverview(actor);
  const canUsers = actor.permissions.has("users:read");
  return (
    <div className="space-y-6">
      <PageHeader title={t("dept.title")} subtitle={t("dept.subtitle")} />
      <div className="grid gap-4 xl:grid-cols-2">
        {depts.map((d) => (
          <Card key={d.id}>
            <CardHeader><CardTitle>{d.name}</CardTitle>
              <div className="flex gap-2 text-xs">
                <Link href={`/tareas?depto=${d.id}`} className="rounded-full border border-border px-2 py-0.5 hover:bg-surface-2">{t("dept.open")}: <b>{d.tasks.open}</b></Link>
                <span className={`rounded-full border px-2 py-0.5 ${d.tasks.overdue ? "border-danger/40 text-danger" : "border-border text-muted"}`}>{t("dash.overdue")}: <b>{d.tasks.overdue}</b></span>
                <span className="rounded-full border border-border px-2 py-0.5 text-muted">{t("dept.done")}: <b>{d.tasks.done}</b></span>
              </div>
            </CardHeader>
            <CardBody className="space-y-4 text-sm">
              <section>
                <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{t("dept.agents")}</h3>
                {d.agents.length === 0 ? <p className="text-muted">—</p> : d.agents.map((a) => (
                  <div key={a.key} className="mb-2">
                    <p className="font-medium">{a.name} {a.isPaused ? <Badge tone="warn">{t("agents.paused")}</Badge> : null}</p>
                    <p className="mt-1 flex flex-wrap gap-1">{a.skills.map((s) => <Badge key={s.key}>{s.name}</Badge>)}</p>
                  </div>
                ))}
              </section>
              {canUsers ? (
                <section>
                  <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{t("dept.team")}</h3>
                  {d.team.length === 0 ? <p className="text-muted">{t("dept.noTeam")}</p> : <p>{d.team.map((u) => u.name).join(" · ")}</p>}
                </section>
              ) : null}
              <section>
                <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{t("dept.recent")}</h3>
                {d.recentRuns.length === 0 ? <p className="text-muted">{t("dept.noRuns")}</p> : (
                  <ul className="space-y-1.5">
                    {d.recentRuns.map((r) => (
                      <li key={r.id} className="flex items-start justify-between gap-3">
                        <Link href={`/comando/${r.id}`} className="min-w-0 hover:underline"><span className="line-clamp-1">{r.instruction}</span><span className="text-xs text-muted">{r.client?.tradeName ?? "—"} · {formatDate(r.createdAt, loc)}</span></Link>
                        <Badge tone={RUN_TONE[r.status] ?? "neutral"}>{r.status}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
