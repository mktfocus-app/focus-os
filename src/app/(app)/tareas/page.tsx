import type { Metadata } from "next";
import Link from "next/link";
import type { TaskStatus } from "@prisma/client";
import { Plus } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { listTasks } from "@/server/modules/tasks/service";
import { listClients } from "@/server/modules/clients/service";
import { listProjects } from "@/server/modules/projects/service";
import { listAssignable } from "@/server/modules/users/service";
import { prisma } from "@/server/db/client";
import { getT } from "@/lib/i18n/server";
import { cn, formatDate, taskCode } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { ModalButton } from "@/components/ui/modal";
import { Field, Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { PriorityBadge } from "@/components/layout/status-badges";
import { MoveButtons, TaskForm } from "./task-ui";

export const metadata: Metadata = { title: "Tareas" };
const STATUSES: TaskStatus[] = ["PENDIENTE", "EN_PROCESO", "EN_REVISION", "CORRECCIONES", "APROBADA", "COMPLETADA"];
const isOverdue = (due: Date | null, status: string) => !!due && due.getTime() < Date.now() && !["COMPLETADA", "APROBADA"].includes(status);
type SP = { vista?: string; agrupar?: string; cliente?: string; depto?: string; responsable?: string; estado?: string; q?: string; mes?: string };

export default async function TasksPage({ searchParams }: { searchParams: Promise<SP> }) {
  const actor = await requireActor();
  const { t, td, locale } = await getT();
  const sp = await searchParams;
  const vista = sp.vista ?? "kanban";
  const [tasks, clients, departments, users, projects] = await Promise.all([
    listTasks(actor, { clientId: sp.cliente || undefined, departmentId: sp.depto || undefined, assigneeId: sp.responsable || undefined, status: (sp.estado as TaskStatus) || undefined, q: sp.q || undefined }),
    listClients(actor), prisma.department.findMany({ orderBy: { name: "asc" } }), listAssignable(actor), listProjects(actor),
  ]);
  const canWrite = actor.permissions.has("tasks:write");
  const form = <TaskForm clients={clients} departments={departments.map((d) => ({ id: d.id, name: d.name }))} users={users} projects={projects.map((p) => ({ id: p.id, name: p.name, clientId: p.clientId }))} />;
  const qs = (patch: Record<string, string>) => { const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]); return `/tareas?${p}`; };

  const Item = ({ x }: { x: (typeof tasks)[number] }) => {
    const overdue = isOverdue(x.dueDate, x.status);
    return (
      <div className="space-y-2 rounded-lg border border-border bg-surface p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/tareas/${x.id}`} className="font-medium hover:text-accent">{x.title}</Link>
          <PriorityBadge priority={x.priority} />
        </div>
        <p className="text-xs text-muted">{taskCode(x.number)} · {x.client.tradeName}{x.department ? ` · ${x.department.name}` : ""}</p>
        <p className={cn("text-xs", overdue ? "font-medium text-danger" : "text-muted")}>{x.assignee?.name ?? t("tasks.unassigned")} · {formatDate(x.dueDate, locale === "es" ? "es-MX" : "en-US")}{x.blockedBy.length ? ` · 🔒 ${t("tasks.blocked")}` : ""}</p>
        {canWrite ? <MoveButtons id={x.id} status={x.status} /> : null}
      </div>
    );
  };

  const groupKey = (x: (typeof tasks)[number]) => sp.agrupar === "depto" ? (x.department?.name ?? "—") : sp.agrupar === "responsable" ? (x.assignee?.name ?? t("tasks.unassigned")) : sp.agrupar === "cliente" ? x.client.tradeName : "";
  const groups = new Map<string, typeof tasks>();
  for (const x of tasks) groups.set(groupKey(x), [...(groups.get(groupKey(x)) ?? []), x]);

  // Calendario mensual
  const base = sp.mes ? new Date(`${sp.mes}-01T12:00:00`) : new Date();
  const y = base.getFullYear(), m = base.getMonth();
  const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const shift = (d: number) => { const n = new Date(y, m + d, 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`; };

  return (
    <div className="space-y-6">
      <PageHeader title={t("tasks.title")} subtitle={String(tasks.length)} actions={canWrite ? <ModalButton label={t("tasks.new")} title={t("tasks.new")} icon={<Plus size={16} />}>{form}</ModalButton> : null} />
      <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1 w-fit">
        {(["kanban", "lista", "calendario"] as const).map((v) => (
          <Link key={v} href={qs({ vista: v })} className={cn("rounded-md px-3 py-1.5 text-sm", vista === v ? "bg-accent text-accent-fg" : "text-muted hover:text-foreground")}>{t(`tasks.view.${v === "lista" ? "list" : v === "calendario" ? "calendar" : "kanban"}`)}</Link>
        ))}
      </div>
      <Card><CardBody>
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input type="hidden" name="vista" value={vista} />
          <Field label={t("common.search")}><Input name="q" defaultValue={sp.q ?? ""} /></Field>
          <Field label={t("common.client")}><Select name="cliente" defaultValue={sp.cliente ?? ""}><option value="">{t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
          <Field label={t("tasks.department")}><Select name="depto" defaultValue={sp.depto ?? ""}><option value="">{t("common.all")}</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
          <Field label={t("tasks.owner")}><Select name="responsable" defaultValue={sp.responsable ?? ""}><option value="">{t("common.all")}</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          <Field label={t("common.status")}><Select name="estado" defaultValue={sp.estado ?? ""}><option value="">{t("common.all")}</option>{STATUSES.map((s) => <option key={s} value={s}>{td(`tstatus.${s}`)}</option>)}</Select></Field>
          {vista === "lista" ? <Field label="Agrupar"><Select name="agrupar" defaultValue={sp.agrupar ?? ""}><option value="">—</option><option value="cliente">{t("tasks.group.client")}</option><option value="depto">{t("tasks.group.department")}</option><option value="responsable">{t("tasks.group.owner")}</option></Select></Field> : <div />}
          <div className="sm:col-span-2 lg:col-span-6"><Button type="submit" size="sm">{t("dash.apply")}</Button></div>
        </form>
      </CardBody></Card>

      {vista === "kanban" ? (
        <div className="flex gap-4 overflow-x-auto pb-2">
          {STATUSES.map((s) => {
            const col = tasks.filter((x) => x.status === s);
            return (
              <section key={s} className="w-72 shrink-0 rounded-xl bg-surface-2/60 p-3" aria-label={td(`tstatus.${s}`)}>
                <h2 className="mb-3 flex items-center justify-between text-sm font-semibold">{td(`tstatus.${s}`)}<span className="rounded-full bg-surface px-2 text-xs text-muted">{col.length}</span></h2>
                <div className="space-y-2">{col.map((x) => <Item key={x.id} x={x} />)}{col.length === 0 ? <p className="py-4 text-center text-xs text-muted">{t("tasks.empty")}</p> : null}</div>
              </section>
            );
          })}
        </div>
      ) : null}

      {vista === "lista" ? (
        <div className="space-y-6">
          {tasks.length === 0 ? <Card><CardBody className="text-sm text-muted">{t("tasks.empty")}</CardBody></Card> : null}
          {[...groups.entries()].map(([g, list]) => (
            <div key={g} className="space-y-2">
              {g ? <h2 className="text-sm font-semibold text-muted">{g} ({list.length})</h2> : null}
              <Card className="overflow-x-auto"><table className="w-full min-w-[56rem] text-sm"><tbody>
                {list.map((x) => (
                  <tr key={x.id} className="border-b border-border/60 last:border-0">
                    <td className="px-5 py-3 text-xs text-muted">{taskCode(x.number)}</td>
                    <td className="px-3 font-medium"><Link href={`/tareas/${x.id}`} className="hover:text-accent">{x.title}</Link><span className="block text-xs font-normal text-muted">{x.client.tradeName}</span></td>
                    <td className="px-3">{td(`tstatus.${x.status}`)}</td><td className="px-3"><PriorityBadge priority={x.priority} /></td>
                    <td className="px-3 text-muted">{x.assignee?.name ?? t("tasks.unassigned")}</td><td className="px-3 text-muted">{formatDate(x.dueDate)}</td>
                    <td className="px-3">{canWrite ? <MoveButtons id={x.id} status={x.status} /> : null}</td>
                  </tr>
                ))}
              </tbody></table></Card>
            </div>
          ))}
        </div>
      ) : null}

      {vista === "calendario" ? (
        <Card><CardBody className="space-y-3">
          <div className="flex items-center justify-between">
            <Link href={qs({ mes: shift(-1) })} className="rounded-lg px-3 py-1 hover:bg-surface-2">←</Link>
            <p className="font-medium capitalize">{new Intl.DateTimeFormat(locale === "es" ? "es-MX" : "en-US", { month: "long", year: "numeric" }).format(first)}</p>
            <Link href={qs({ mes: shift(1) })} className="rounded-lg px-3 py-1 hover:bg-surface-2">→</Link>
          </div>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-xs">
            {Array.from({ length: lead + days }, (_, i) => {
              const d = i - lead + 1;
              const dayTasks = d > 0 ? tasks.filter((x) => x.dueDate && x.dueDate.getFullYear() === y && x.dueDate.getMonth() === m && x.dueDate.getDate() === d) : [];
              return (
                <div key={i} className="min-h-24 bg-surface p-1.5">
                  {d > 0 ? <p className="mb-1 text-muted">{d}</p> : null}
                  {dayTasks.map((x) => <Link key={x.id} href={`/tareas/${x.id}`} className="mb-0.5 block truncate rounded bg-accent/15 px-1 py-0.5 text-accent" title={`${x.title} · ${x.client.tradeName}`}>{x.title}</Link>)}
                </div>
              );
            })}
          </div>
        </CardBody></Card>
      ) : null}
    </div>
  );
}
