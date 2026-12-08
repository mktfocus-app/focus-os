import Link from "next/link";
import type { Metadata } from "next";
import { AlertTriangle, Bell, CalendarClock, CheckCircle2, FolderKanban, ListChecks, ShieldCheck, ShieldQuestion } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { dashboardCards, taskStatusBreakdown } from "@/server/modules/dashboard/service";
import { prisma } from "@/server/db/client";
import { listClients } from "@/server/modules/clients/service";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Select, Input } from "@/components/ui/form";
import { ClientStatusBadge } from "@/components/layout/status-badges";
import { Badge } from "@/components/ui/badge";
import { todayPanel } from "@/server/modules/dashboard/today";
import { StatusChart } from "./status-chart";

export const metadata: Metadata = { title: "Dashboard" };
type SP = Record<string, string | undefined>;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SP> }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const sp = await searchParams;
  const [today, cards, breakdown, clients, departments, owners] = await Promise.all([
    todayPanel(actor),
    dashboardCards(actor, {
      clientId: sp.cliente || undefined, status: sp.estado || undefined, departmentId: sp.depto || undefined, assigneeId: sp.responsable || undefined,
      from: sp.desde ? new Date(sp.desde) : undefined, to: sp.hasta ? new Date(sp.hasta) : undefined, serviceKey: sp.servicio || undefined,
    }),
    taskStatusBreakdown(actor),
    listClients(actor),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { isActive: true, role: { permissions: { some: { permission: { key: "app:access" } } } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const totals = cards.reduce((a, c) => ({ open: a.open + c.openTasks, pend: a.pend + c.pendingValidations, over: a.over + c.overdueTasks }), { open: 0, pend: 0, over: 0 });
  const chartData = breakdown.map((b) => ({ name: td(`tstatus.${b.status}`), value: b.count }));

  const stat = (label: string, value: number, Icon: typeof ListChecks, tone = "text-accent") => (
    <Card><CardBody className="flex items-center gap-4">
      <div className={`grid h-11 w-11 place-items-center rounded-xl bg-surface-2 ${tone}`}><Icon size={20} /></div>
      <div><p className="text-2xl font-semibold tabular-nums">{value}</p><p className="text-xs text-muted">{label}</p></div>
    </CardBody></Card>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={t("dash.title")} subtitle={t("dash.subtitle")} />
      <Card>
        <CardHeader><CardTitle>{t("today.title")}</CardTitle></CardHeader>
        <CardBody className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-2">
            {today.approvals != null ? <TodayRow href="/aprobaciones" Icon={ShieldCheck} label={t("today.approvals")} n={today.approvals} go={t("today.go")} clear={t("today.clear")} /> : null}
            <TodayRow href="/tareas" Icon={AlertTriangle} label={t("today.overdue")} n={totals.over} go={t("today.go")} clear={t("today.clear")} danger />
            <TodayRow href="/notificaciones" Icon={Bell} label={t("today.unread")} n={today.unread} go={t("today.go")} clear={t("today.clear")} />
          </div>
          {today.posts ? (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{t("today.posts")}</p>
              {today.posts.length === 0 ? <p className="text-sm text-muted">{t("today.nothing")}</p> : (
                <ul className="divide-y divide-border text-sm">
                  {today.posts.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate"><span className="font-medium">{p.client.tradeName}</span> · {p.title ?? p.contentItem?.title ?? p.platform}</span>
                      <span className="shrink-0 text-xs text-muted">{p.platform} · {p.scheduledAt.toLocaleString("es-MX", { timeZone: "America/Monterrey", weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </CardBody>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stat(t("dash.totalClients"), cards.length, FolderKanban)}
        {stat(t("dash.openTasks"), totals.open, ListChecks)}
        {stat(t("dash.overdue"), totals.over, AlertTriangle, "text-danger")}
        {stat(t("dash.pendingData"), totals.pend, ShieldQuestion, "text-warn")}
      </div>

      <Card>
        <CardBody>
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <Field label={t("dash.filterClient")}>
              <Select name="cliente" defaultValue={sp.cliente ?? ""}><option value="">{t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select>
            </Field>
            <Field label={t("dash.filterStatus")}>
              <Select name="estado" defaultValue={sp.estado ?? ""}><option value="">{t("common.all")}</option>{["ACTIVE", "PAUSED", "PROSPECT", "ARCHIVED"].map((s) => <option key={s} value={s}>{td(`status.${s}`)}</option>)}</Select>
            </Field>
            <Field label={t("dash.filterDept")}>
              <Select name="depto" defaultValue={sp.depto ?? ""}><option value="">{t("common.all")}</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
            </Field>
            <Field label={t("dash.filterOwner")}>
              <Select name="responsable" defaultValue={sp.responsable ?? ""}><option value="">{t("common.all")}</option>{owners.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
            </Field>
            <Field label={t("dash.filterFrom")}><Input type="date" name="desde" defaultValue={sp.desde ?? ""} /></Field>
            <Field label={t("dash.filterTo")}><Input type="date" name="hasta" defaultValue={sp.hasta ?? ""} /></Field>
            <Field label={t("dash.filterService")}>
              <Select name="servicio" defaultValue={sp.servicio ?? ""}>
                <option value="">{t("common.all")}</option>
                {["VIDEO", "DISENO", "REDES", "CAMPANAS", "REPORTE"].map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-7">
              <Button type="submit" size="sm">{t("dash.apply")}</Button>
              <Link href="/dashboard" className="inline-flex h-8 items-center rounded-lg px-3 text-sm text-muted hover:bg-surface-2">{t("dash.clear")}</Link>
            </div>
          </form>
        </CardBody>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {cards.length === 0 ? <p className="col-span-full text-sm text-muted">{t("dash.noClients")}</p> : null}
          {cards.map((c) => (
            <Link key={c.client.id} href={`/clientes/${c.client.slug}`} className="group block">
              <Card className="h-full transition-colors group-hover:border-accent/60">
                <CardHeader>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent/15 text-sm font-bold text-accent">{c.client.tradeName.slice(0, 2).toUpperCase()}</div>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.client.tradeName}</p>
                      <p className="truncate text-xs text-muted">{c.client.groupName ? `${c.client.groupName} · ` : ""}{td(`sector.${c.client.sector}`)}</p>
                    </div>
                  </div>
                  <ClientStatusBadge status={c.client.status} />
                </CardHeader>
                <CardBody className="space-y-3 text-sm">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <Metric label={t("dash.activeProjects")} value={c.activeProjects} />
                    <Metric label={t("dash.pendingTasks")} value={c.openTasks} />
                    <Metric label={t("dash.overdue")} value={c.overdueTasks} danger={c.overdueTasks > 0} />
                  </div>
                  <Row label={t("dash.approvals")} value={<Badge tone={c.pendingValidations ? "warn" : "ok"}>{c.pendingValidations}</Badge>} />
                  <Row label={t("dash.nextDeliveries")} value={<span className="inline-flex items-center gap-1"><CalendarClock size={14} className="text-muted" />{c.upcomingDeliveries}</span>} />
                  <Row label={t("dash.services")} value={c.contractedServices ? String(c.contractedServices) : <span className="text-warn">{t("dash.servicesPending")}</span>} />
                  <Row label={t("dash.pendingApprovals")} value={<Badge tone={c.pendingApprovals ? "warn" : "ok"}>{c.pendingApprovals}</Badge>} />
                  <Row label={t("dash.inProduction")} value={c.contentInProduction} />
                  <Row label={t("dash.scheduled")} value={c.scheduledPosts} />
                  <Row label={t("dash.campaigns")} value={<NA />} />
                  <Row label={t("dash.lastReport")} value={<NA />} />
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
        <Card className="h-fit">
          <CardHeader><CardTitle>{t("dash.tasksByStatus")}</CardTitle></CardHeader>
          <CardBody><StatusChart data={chartData} empty={t("tasks.empty")} /></CardBody>
        </Card>
      </div>
    </div>
  );
}

function TodayRow({ href, Icon, label, n, go, clear, danger }: { href: string; Icon: typeof Bell; label: string; n: number; go: string; clear: string; danger?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:border-accent/60 hover:bg-surface-2">
      <Icon size={17} className={n && danger ? "text-danger" : n ? "text-warn" : "text-ok"} />
      <span className="flex-1">{label}</span>
      {n ? <><span className={`font-semibold tabular-nums ${danger ? "text-danger" : ""}`}>{n}</span><span className="text-xs text-accent">{go} →</span></> : <span className="inline-flex items-center gap-1 text-xs text-muted"><CheckCircle2 size={14} />{clear}</span>}
    </Link>
  );
}
async function NA() {
  const { t } = await getT();
  return <span className="text-xs text-muted/70" title={t("dash.notYet")}>—</span>;
}
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-muted">{label}</span><span className="font-medium tabular-nums">{value}</span></div>;
}
function Metric({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return <div className="rounded-lg bg-surface-2 px-2 py-2"><p className={`text-lg font-semibold tabular-nums ${danger ? "text-danger" : ""}`}>{value}</p><p className="truncate text-[11px] text-muted">{label}</p></div>;
}
