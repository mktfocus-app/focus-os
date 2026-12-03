import { notFound } from "next/navigation";
import Link from "next/link";
import { requireActor } from "@/server/auth/guard";
import { NotFoundError } from "@/server/auth/actor";
import { getTask, listTasks } from "@/server/modules/tasks/service";
import { listClients } from "@/server/modules/clients/service";
import { listProjects } from "@/server/modules/projects/service";
import { listAssignable } from "@/server/modules/users/service";
import { prisma } from "@/server/db/client";
import { getT } from "@/lib/i18n/server";
import { formatDate, taskCode } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { ModalButton } from "@/components/ui/modal";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Select, Textarea } from "@/components/ui/form";
import { PriorityBadge } from "@/components/layout/status-badges";
import { addDependencyAction, commentAction, removeDependencyAction } from "@/app/actions/work";
import { MoveButtons, TaskForm } from "../task-ui";
import { RemoveDependency } from "./remove-dependency";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const { id } = await params;
  const task = await getTask(actor, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const canWrite = actor.permissions.has("tasks:write");
  const [clients, departments, users, projects, siblings] = await Promise.all([
    listClients(actor), prisma.department.findMany(), listAssignable(actor, task.clientId), listProjects(actor, { clientId: task.clientId }), listTasks(actor, { clientId: task.clientId }),
  ]);
  const candidates = siblings.filter((s) => s.id !== task.id && !task.blockedBy.some((d) => d.dependsOnId === s.id));
  return (
    <div className="space-y-6">
      <PageHeader title={`${taskCode(task.number)} · ${task.title}`} subtitle={`${task.client.tradeName}${task.project ? ` · ${task.project.name}` : ""}`}
        actions={<><PriorityBadge priority={task.priority} />
          {canWrite ? <ModalButton variant="secondary" size="sm" label={t("common.edit")} title={t("common.edit")}>
            <TaskForm clients={clients} departments={departments.map((d) => ({ id: d.id, name: d.name }))} users={users} projects={projects.map((p) => ({ id: p.id, name: p.name, clientId: p.clientId }))} initial={task} />
          </ModalButton> : null}</>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{td(`tstatus.${task.status}`)}</CardTitle>{canWrite ? <MoveButtons id={task.id} status={task.status} /> : null}</CardHeader>
          <CardBody className="space-y-4 text-sm">
            <p className="whitespace-pre-line">{task.description ?? "—"}</p>
            <dl className="grid gap-3 sm:grid-cols-3">
              {[[t("tasks.owner"), task.assignee?.name ?? t("tasks.unassigned")], [t("tasks.department"), task.department?.name ?? "—"], [t("tasks.start"), formatDate(task.startDate)], [t("tasks.due"), formatDate(task.dueDate)]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("tasks.dependencies")}</CardTitle></CardHeader>
          <CardBody className="space-y-3 text-sm">
            {task.blockedBy.length === 0 ? <p className="text-muted">—</p> : null}
            {task.blockedBy.map((d) => (
              <div key={d.dependsOnId} className="flex items-center justify-between gap-2">
                <Link href={`/tareas/${d.dependsOn.id}`} className="hover:text-accent">{taskCode(d.dependsOn.number)} {d.dependsOn.title}<span className="block text-xs text-muted">{td(`tstatus.${d.dependsOn.status}`)}</span></Link>
                {canWrite ? <RemoveDependency action={removeDependencyAction.bind(null, task.id, d.dependsOnId)} /> : null}
              </div>
            ))}
            {canWrite && candidates.length ? (
              <ActionForm action={addDependencyAction.bind(null, task.id)} submitLabel="+">
                <Field label={t("tasks.blocked")}><Select name="dependsOnId" required defaultValue="">{<option value="" disabled>—</option>}{candidates.map((c) => <option key={c.id} value={c.id}>{taskCode(c.number)} {c.title}</option>)}</Select></Field>
              </ActionForm>
            ) : null}
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{t("tasks.history")}</CardTitle></CardHeader>
        <CardBody className="space-y-3 text-sm">
          {canWrite ? <ActionForm action={commentAction.bind(null, task.id)} submitLabel={t("tasks.comment")}><Textarea name="note" required maxLength={2000} /></ActionForm> : null}
          {task.events.map((e) => (
            <div key={e.id} className="flex flex-wrap justify-between gap-2 border-b border-border/50 pb-2 last:border-0">
              <span>
                <code className="text-xs text-accent">{e.type}</code>{" "}
                {e.type === "STATUS_CHANGED" ? `${td(`tstatus.${e.fromValue}`)} → ${td(`tstatus.${e.toValue}`)}` : null}
                {e.note ? <span className="text-muted"> {e.note}</span> : null}
              </span>
              <span className="text-xs text-muted">{formatDate(e.createdAt)}</span>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
