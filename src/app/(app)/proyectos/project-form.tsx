"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { createProjectAction, updateProjectAction } from "@/app/actions/work";
import { useT } from "@/lib/i18n/client";
import { toDateInput } from "@/lib/utils";

type P = { id: string; clientId: string; brandId: string | null; name: string; description: string | null; status: string; startDate: Date | null; dueDate: Date | null };
export function ProjectForm({ clients, initial, onSuccess }: { clients: { id: string; tradeName: string; brands: { id: string; name: string }[] }[]; initial?: P; onSuccess?: () => void }) {
  const { t, td } = useT();
  const action = initial ? updateProjectAction.bind(null, initial.id) : createProjectAction;
  return (
    <ActionForm action={action} onSuccess={onSuccess} resetOnSuccess={!initial}>
      <Field label={t("common.client")}>
        {initial ? <><input type="hidden" name="clientId" value={initial.clientId} /><p className="text-sm">{clients.find((c) => c.id === initial.clientId)?.tradeName}</p></> :
          <Select name="clientId" required defaultValue=""><option value="" disabled>—</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select>}
      </Field>
      <Field label={t("kb.brand")}>
        <Select name="brandId" defaultValue={initial?.brandId ?? ""}><option value="">—</option>
          {clients.filter((c) => !initial || c.id === initial.clientId).flatMap((c) => c.brands.map((b) => <option key={b.id} value={b.id}>{c.tradeName} · {b.name}</option>))}
        </Select>
      </Field>
      <Field label={t("projects.name")}><Input name="name" required defaultValue={initial?.name} /></Field>
      <Field label={t("projects.description")}><Textarea name="description" defaultValue={initial?.description ?? ""} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("common.status")}><Select name="status" defaultValue={initial?.status ?? "PLANEADO"}>{["PLANEADO", "ACTIVO", "PAUSADO", "COMPLETADO", "CANCELADO"].map((s) => <option key={s} value={s}>{td(`pstatus.${s}`)}</option>)}</Select></Field>
        <Field label={t("projects.start")}><Input type="date" name="startDate" defaultValue={toDateInput(initial?.startDate)} /></Field>
        <Field label={t("projects.due")}><Input type="date" name="dueDate" defaultValue={toDateInput(initial?.dueDate)} /></Field>
      </div>
    </ActionForm>
  );
}
