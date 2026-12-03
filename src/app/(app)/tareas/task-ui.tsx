"use client";
import { useActionState, useEffect } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { changeStatusAction, createTaskAction, updateTaskAction } from "@/app/actions/work";
import { useT } from "@/lib/i18n/client";
import { toDateInput } from "@/lib/utils";
import { toast } from "@/components/ui/toaster";
import { TRANSITIONS } from "@/server/modules/tasks/domain";
import type { TaskStatus } from "@prisma/client";

/** Botones de movimiento: solo las transiciones permitidas desde el estado actual. */
export function MoveButtons({ id, status }: { id: string; status: TaskStatus }) {
  const { t, td } = useT();
  return (
    <div className="flex flex-wrap gap-1">
      {TRANSITIONS[status].map((to) => <MoveButton key={to} id={id} from={status} to={to} label={`→ ${td(`tstatus.${to}`)}`} title={`${t("tasks.moveTo")} ${td(`tstatus.${to}`)}`} />)}
    </div>
  );
}
function MoveButton({ id, from, to, label, title }: { id: string; from: TaskStatus; to: TaskStatus; label: string; title: string }) {
  const [state, action, pending] = useActionState(changeStatusAction.bind(null, id, from, to), null);
  useEffect(() => { if (state && !state.ok && state.error) toast(state.error, "error"); }, [state?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  return <form action={action}><button disabled={pending} title={title} className="rounded-md border border-border bg-surface-2 px-2 py-1 text-[11px] hover:border-accent hover:text-accent disabled:opacity-50">{pending ? "…" : label}</button></form>;
}

type Opt = { id: string; name: string };
export type TaskFormProps = {
  clients: { id: string; tradeName: string; brands: Opt[] }[];
  departments: Opt[]; users: Opt[]; projects: { id: string; name: string; clientId: string }[];
  initial?: { id: string; clientId: string; projectId: string | null; brandId: string | null; departmentId: string | null; assigneeId: string | null; title: string; description: string | null; priority: string; startDate: Date | null; dueDate: Date | null };
  onSuccess?: () => void;
};
export function TaskForm({ clients, departments, users, projects, initial, onSuccess }: TaskFormProps) {
  const { t, td } = useT();
  const action = initial ? updateTaskAction.bind(null, initial.id) : createTaskAction;
  return (
    <ActionForm action={action} onSuccess={onSuccess} resetOnSuccess={!initial}>
      <Field label={t("common.client")}>
        {initial ? <><input type="hidden" name="clientId" value={initial.clientId} /><p className="text-sm">{clients.find((c) => c.id === initial.clientId)?.tradeName}</p></> :
          <Select name="clientId" required defaultValue=""><option value="" disabled>—</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select>}
      </Field>
      <Field label={t("tasks.titleField")}><Input name="title" required defaultValue={initial?.title} /></Field>
      <Field label={t("tasks.description")}><Textarea name="description" defaultValue={initial?.description ?? ""} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("tasks.project")}><Select name="projectId" defaultValue={initial?.projectId ?? ""}><option value="">—</option>{projects.filter((p) => !initial || p.clientId === initial.clientId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label={t("kb.brand")}><Select name="brandId" defaultValue={initial?.brandId ?? ""}><option value="">—</option>{clients.filter((c) => !initial || c.id === initial.clientId).flatMap((c) => c.brands.map((b) => <option key={b.id} value={b.id}>{c.tradeName} · {b.name}</option>))}</Select></Field>
        <Field label={t("tasks.department")}><Select name="departmentId" defaultValue={initial?.departmentId ?? ""}><option value="">—</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label={t("tasks.owner")}><Select name="assigneeId" defaultValue={initial?.assigneeId ?? ""}><option value="">{t("tasks.unassigned")}</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label={t("tasks.priority")}><Select name="priority" defaultValue={initial?.priority ?? "MEDIA"}>{["BAJA", "MEDIA", "ALTA", "URGENTE"].map((p) => <option key={p} value={p}>{td(`priority.${p}`)}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("tasks.start")}><Input type="date" name="startDate" defaultValue={toDateInput(initial?.startDate)} /></Field>
          <Field label={t("tasks.due")}><Input type="date" name="dueDate" defaultValue={toDateInput(initial?.dueDate)} /></Field>
        </div>
      </div>
    </ActionForm>
  );
}
