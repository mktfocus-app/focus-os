"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { deleteServiceAction, upsertServiceAction } from "@/app/actions/services";
import { useT } from "@/lib/i18n/client";

type Opt = { key: string; label: string };
export function ServiceForm({ clients, services, preset }: { clients: { id: string; tradeName: string }[]; services: Opt[]; preset?: { clientId: string; serviceKey: string; label: string; qty: number | null; notes: string | null; isExtra: boolean; clientName: string; serviceName: string } }) {
  const { t } = useT();
  const [key, setKey] = useState(preset?.serviceKey ?? services[0]?.key ?? "");
  return (
    <ModalButton label={preset ? t("common.edit") : t("svc.add")} title={preset ? `${preset.clientName} · ${preset.serviceName}` : t("svc.add")} variant={preset ? "ghost" : "primary"} size={preset ? "sm" : "md"}>
      <ActionForm action={upsertServiceAction} resetOnSuccess={false}>
        <Field label={t("common.client")}><Select name="clientId" defaultValue={preset?.clientId} required disabled={!!preset}>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
        {preset ? <input type="hidden" name="clientId" value={preset.clientId} /> : null}
        <Field label={t("svc.service")}><Select name="serviceKey" value={key} onChange={(e) => setKey(e.target.value)} disabled={!!preset}>{services.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select></Field>
        {preset ? <input type="hidden" name="serviceKey" value={preset.serviceKey} /> : null}
        {key === "OTRO" ? <Field label={t("svc.otherName")}><Input name="label" defaultValue={preset?.label} required minLength={3} maxLength={120} readOnly={!!preset} /></Field> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("svc.qty")} hint={t("svc.qtyHint")}><Input name="monthlyQty" type="number" min={0} max={10000} defaultValue={preset?.qty ?? ""} /></Field>
          <Field label={t("svc.extra")}><Select name="isExtra" defaultValue={preset?.isExtra ? "true" : ""}><option value="">{t("svc.included")}</option><option value="true">{t("svc.extraYes")}</option></Select></Field>
        </div>
        <Field label={t("calendar.notes")}><Textarea name="notes" maxLength={500} defaultValue={preset?.notes ?? ""} /></Field>
      </ActionForm>
    </ModalButton>
  );
}

export function DeleteService({ id }: { id: string }) {
  const { t } = useT();
  return <ActionForm className="inline" action={deleteServiceAction.bind(null, id)} submitLabel={t("social.delete")} variant="ghost" resetOnSuccess={false}><span /></ActionForm>;
}
