import type { Metadata } from "next";
import Link from "next/link";
import { requireActor } from "@/server/auth/guard";
import { listClients } from "@/server/modules/clients/service";
import { agencyReport, clientReport, monthLabel, shiftMonth, summaryLines, type Core } from "@/server/modules/reports/service";
import { AGENTS, isAgentKey } from "@/server/ai/agents";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Reportes" };
const monthNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Monterrey", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const fmtDate = (d: Date | null, loc: string) => (d ? new Intl.DateTimeFormat(loc, { timeZone: "America/Monterrey", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(d) : "—");
const agentName = (k: string) => (isAgentKey(k) ? AGENTS[k].name.replace(/^Agente (0 — )?/, "") : k === "—" ? "Sin agente" : k);

function Kpi({ label, value, prev, unit = "" }: { label: string; value: number | string; prev?: number; unit?: string }) {
  const num = typeof value === "number" ? value : null;
  const diff = num !== null && prev !== undefined ? num - prev : null;
  return (
    <Card><CardBody className="py-4">
      <p className="text-2xl font-semibold tabular-nums">{value}{unit}</p>
      <p className="text-xs text-muted">{label}</p>
      {diff !== null ? <p className={`mt-1 text-xs ${diff > 0 ? "text-ok" : diff < 0 ? "text-warn" : "text-muted"}`}>{diff === 0 ? "= " : diff > 0 ? "▲ +" : "▼ "}{diff !== 0 ? diff : ""} <span className="text-muted">vs {prev}</span></p> : null}
    </CardBody></Card>
  );
}
const Dist = ({ rows }: { rows: [string, number][] }) => rows.length === 0 ? <p className="text-sm text-muted">—</p> : (
  <ul className="space-y-1 text-sm">{rows.map(([k, n]) => <li key={k} className="flex justify-between gap-3"><span className="text-muted">{k}</span><b className="tabular-nums">{n}</b></li>)}</ul>
);
const entries = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]);
const hours = (h: number | null) => (h === null ? "—" : h < 1 ? "< 1 h" : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} d`);

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ cliente?: string; mes?: string }> }) {
  const actor = await requireActor();
  const { t, locale } = await getT();
  const loc = locale === "es" ? "es-MX" : "en-US";
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes ?? "") ? sp.mes! : monthNow();
  const clients = await listClients(actor);
  const clientId = clients.some((c) => c.id === sp.cliente) ? sp.cliente! : "";
  const q = (m: string) => `/reportes?mes=${m}${clientId ? `&cliente=${clientId}` : ""}`;
  const report = clientId ? await clientReport(actor, clientId, month) : null;
  const overview = clientId ? null : await agencyReport(actor, month);
  const c: Core | null = report?.current ?? null, p: Core | null = report?.previous ?? null;

  return (
    <div className="space-y-6">
      <div className="print:hidden"><PageHeader title={t("rep.title")} subtitle={t("rep.subtitle")} actions={report ? <><a href={`/api/reportes?cliente=${clientId}&mes=${month}`} className="inline-flex h-10 items-center rounded-lg border border-border bg-surface-2 px-4 text-sm font-medium hover:bg-border/60">{t("rep.csv")}</a><PrintButton /></> : <PrintButton />} /></div>
      <Card className="print:hidden"><CardBody>
        <form className="flex flex-wrap items-end gap-3">
          <Field label={t("common.client")}><Select name="cliente" defaultValue={clientId}><option value="">{t("rep.allClients")}</option>{clients.map((x) => <option key={x.id} value={x.id}>{x.tradeName}</option>)}</Select></Field>
          <Field label={t("rep.month")}><Input type="month" name="mes" defaultValue={month} /></Field>
          <Button type="submit" variant="secondary">{t("dash.apply")}</Button>
          <div className="ml-auto flex items-center gap-2"><Link href={q(shiftMonth(month, -1))} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-2">←</Link><span className="min-w-36 text-center text-sm font-semibold">{monthLabel(month)}</span><Link href={q(shiftMonth(month, 1))} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-2">→</Link></div>
        </form>
      </CardBody></Card>

      {overview ? (
        <Card className="overflow-x-auto">
          <CardHeader><CardTitle>{t("rep.agency")} · {monthLabel(month)}</CardTitle></CardHeader>
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-3">{t("common.client")}</th><th className="px-2 text-right">{t("rep.contents")}</th><th className="px-2 text-right">{t("rep.decided")}</th><th className="px-2 text-right">{t("rep.scheduled")}</th><th className="px-2 text-right">{t("rep.published")}</th><th className="px-2 text-right">{t("rep.tasksDone")}</th><th className="px-2 text-right">{t("rep.runs")}</th><th className="px-2 text-right">{t("rep.pendingNow")}</th><th className="px-5 text-right">{t("dash.overdue")}</th></tr></thead>
            <tbody>
              {overview.map((r) => (
                <tr key={r.id} className="border-b border-border/60 last:border-0">
                  <td className="px-5 py-2.5 font-medium"><Link href={`/reportes?cliente=${r.id}&mes=${month}`} className="hover:underline">{r.name}</Link></td>
                  {[r.contents, r.decided, r.scheduled, r.published, r.tasksDone, r.agentRuns, r.pendingApprovals].map((n, i) => <td key={i} className="px-2 text-right tabular-nums">{n}</td>)}
                  <td className={`px-5 text-right tabular-nums ${r.overdue ? "text-danger" : ""}`}>{r.overdue}</td>
                </tr>
              ))}
              <tr className="bg-surface-2 font-semibold"><td className="px-5 py-2.5">{t("rep.total")}</td>{[overview.reduce((n, r) => n + r.contents, 0), overview.reduce((n, r) => n + r.decided, 0), overview.reduce((n, r) => n + r.scheduled, 0), overview.reduce((n, r) => n + r.published, 0), overview.reduce((n, r) => n + r.tasksDone, 0), overview.reduce((n, r) => n + r.agentRuns, 0), overview.reduce((n, r) => n + r.pendingApprovals, 0)].map((n, i) => <td key={i} className="px-2 text-right tabular-nums">{n}</td>)}<td className="px-5 text-right tabular-nums">{overview.reduce((n, r) => n + r.overdue, 0)}</td></tr>
            </tbody>
          </table>
        </Card>
      ) : null}

      {report && c && p ? (
        <div className="space-y-6">
          <div><h2 className="text-xl font-semibold">{t("rep.report")}: {report.client.tradeName}</h2><p className="text-sm text-muted">{report.label} · {t("rep.generated")} {fmtDate(report.generatedAt, loc)} · FOCUS OS {report.client.requiresProfessionalReview ? <Badge tone="warn" className="ml-2">{t("rep.pro")}</Badge> : null}</p></div>
          <Card><CardHeader><CardTitle>{t("rep.summary")}</CardTitle></CardHeader><CardBody><ul className="list-disc space-y-1.5 pl-5 text-sm">{summaryLines(report).map((l, i) => <li key={i}>{l}</li>)}</ul></CardBody></Card>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label={t("rep.contents")} value={c.contents.total} prev={p.contents.total} />
            <Kpi label={t("rep.approved")} value={c.approvals.approved} prev={p.approvals.approved} />
            <Kpi label={t("rep.published")} value={c.calendar.published} prev={p.calendar.published} />
            <Kpi label={t("rep.tasksDone")} value={c.tasks.completed} prev={p.tasks.completed} />
            <Kpi label={t("rep.rejected")} value={c.approvals.rejected} prev={p.approvals.rejected} />
            <Kpi label={t("rep.avgDecision")} value={hours(c.approvals.avgHours)} />
            <Kpi label={t("rep.kbApproved")} value={c.kbApproved} prev={p.kbApproved} />
            <Kpi label={t("rep.files")} value={c.files} prev={p.files} />
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card><CardHeader><CardTitle>{t("rep.byKind")}</CardTitle></CardHeader><CardBody><Dist rows={entries(c.contents.byKind)} /></CardBody></Card>
            <Card><CardHeader><CardTitle>{t("rep.origin")}</CardTitle></CardHeader><CardBody><Dist rows={[[t("rep.fromAgents"), c.contents.fromAgents], [t("rep.manual"), c.contents.manual]]} /></CardBody></Card>
            <Card><CardHeader><CardTitle>{t("rep.calendar")}</CardTitle></CardHeader><CardBody className="space-y-3"><Dist rows={entries(c.calendar.byStatus)} /><p className="text-xs text-muted">{t("rep.byPlatform")}</p><Dist rows={entries(c.calendar.byPlatform)} /></CardBody></Card>
            <Card><CardHeader><CardTitle>{t("rep.now")}</CardTitle></CardHeader><CardBody><Dist rows={[[t("rep.openTasks"), report.now.openTasks], [t("dash.overdue"), report.now.overdue], [t("rep.pendingApprovals"), report.now.pendingApprovals], [t("rep.pendingKb"), report.now.pendingKb], [t("rep.inProduction"), report.now.inProduction], [t("rep.accounts"), report.now.accounts]]} /></CardBody></Card>
          </div>
          <Card><CardHeader><CardTitle>{t("rep.contracted")}</CardTitle></CardHeader><CardBody>
            {report.contracted.length === 0 ? <p className="text-sm text-muted">{t("rep.noContracted")}</p> : (
              <table className="w-full text-sm"><thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="py-1">{t("svc.service")}</th><th className="text-right">{t("svc.contracted")}</th><th className="text-right">{t("svc.delivered")}</th><th className="text-right">%</th></tr></thead>
                <tbody>{report.contracted.map((x, i) => <tr key={i} className="border-t border-border/60"><td className="py-1.5">{x.label}</td><td className="text-right tabular-nums">{x.qty ?? "—"}</td><td className="text-right tabular-nums">{x.delivered ?? "—"}</td><td className="text-right tabular-nums">{x.qty && x.delivered != null ? `${Math.round((x.delivered / x.qty) * 100)} %` : "—"}</td></tr>)}</tbody></table>
            )}
          </CardBody></Card>
          <Card><CardHeader><CardTitle>{t("rep.agents")}</CardTitle></CardHeader><CardBody>
            {c.agents.length === 0 ? <p className="text-sm text-muted">{t("rep.noRuns")}</p> : (
              <table className="w-full text-sm"><thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="py-1">{t("rep.agent")}</th><th className="text-right">{t("rep.runs")}</th><th className="text-right">{t("rep.ok")}</th><th className="text-right">{t("rep.failed")}</th><th className="text-right">{t("rep.tokens")}</th></tr></thead>
                <tbody>{c.agents.map((a) => <tr key={a.agentKey} className="border-t border-border/60"><td className="py-1.5">{agentName(a.agentKey)}</td><td className="text-right tabular-nums">{a.runs}</td><td className="text-right tabular-nums">{a.completed}</td><td className="text-right tabular-nums">{a.failed}</td><td className="text-right tabular-nums">{a.tokens.toLocaleString(loc)}</td></tr>)}</tbody></table>
            )}
          </CardBody></Card>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card><CardHeader><CardTitle>{t("rep.contentList")} ({report.lists.contents.length})</CardTitle></CardHeader><CardBody className="space-y-2 text-sm">{report.lists.contents.length === 0 ? <p className="text-muted">—</p> : report.lists.contents.map((x) => <p key={x.id}><b>{x.title}</b><br /><span className="text-xs text-muted">{x.kind} · {x.status} · {fmtDate(x.createdAt, loc)}</span></p>)}</CardBody></Card>
            <Card><CardHeader><CardTitle>{t("rep.entryList")} ({report.lists.entries.length})</CardTitle></CardHeader><CardBody className="space-y-2 text-sm">{report.lists.entries.length === 0 ? <p className="text-muted">—</p> : report.lists.entries.map((x) => <p key={x.id}><b>{x.title ?? x.contentItem?.title}</b><br /><span className="text-xs text-muted">{x.platform} · {x.status} · {fmtDate(x.scheduledAt, loc)}</span></p>)}</CardBody></Card>
            <Card><CardHeader><CardTitle>{t("rep.taskList")} ({report.lists.done.length})</CardTitle></CardHeader><CardBody className="space-y-2 text-sm">{report.lists.done.length === 0 ? <p className="text-muted">—</p> : report.lists.done.map((x) => <p key={x.id}><b>T-{String(x.number).padStart(4, "0")} {x.title}</b><br /><span className="text-xs text-muted">{x.department?.name ?? "—"} · {fmtDate(x.completedAt, loc)}</span></p>)}</CardBody></Card>
          </div>
          <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs text-muted">{t("rep.noMetrics")}</p>
        </div>
      ) : null}
    </div>
  );
}
