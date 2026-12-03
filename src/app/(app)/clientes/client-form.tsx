"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { createClientAction, updateClientAction } from "@/app/actions/clients";
import { useT } from "@/lib/i18n/client";
import { toDateInput } from "@/lib/utils";

type Initial = { id: string; tradeName: string; legalName: string | null; groupName: string | null; sector: string; status: string; requiresProfessionalReview: boolean; contactName: string | null; contactPhone: string | null; contactEmail: string | null; startDate: Date | null; summary: string | null };

export function ClientForm({ initial, onSuccess }: { initial?: Initial; onSuccess?: () => void }) {
  const { t, td } = useT();
  const action = initial ? updateClientAction.bind(null, initial.id) : createClientAction;
  return (
    <ActionForm action={action} onSuccess={onSuccess} resetOnSuccess={!initial} submitLabel={initial ? t("common.save") : t("common.create")}>
      <Field label={t("clients.tradeName")}><Input name="tradeName" required defaultValue={initial?.tradeName} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("clients.legalName")}><Input name="legalName" defaultValue={initial?.legalName ?? ""} /></Field>
        <Field label={t("clients.group")}><Input name="groupName" defaultValue={initial?.groupName ?? ""} /></Field>
        <Field label={t("clients.sector")}>
          <Select name="sector" defaultValue={initial?.sector ?? "OTHER"}>{["HEALTH", "SPORTS", "ENTERTAINMENT", "AUTOMOTIVE", "FINANCIAL_ADVISORY", "OTHER"].map((s) => <option key={s} value={s}>{td(`sector.${s}`)}</option>)}</Select>
        </Field>
        <Field label={t("common.status")}>
          <Select name="status" defaultValue={initial?.status ?? "ACTIVE"}>{["ACTIVE", "PAUSED", "PROSPECT", "ARCHIVED"].map((s) => <option key={s} value={s}>{td(`status.${s}`)}</option>)}</Select>
        </Field>
        <Field label={t("clients.contact")}><Input name="contactName" defaultValue={initial?.contactName ?? ""} /></Field>
        <Field label={t("clients.phone")}><Input name="contactPhone" defaultValue={initial?.contactPhone ?? ""} /></Field>
        <Field label={t("clients.email")}><Input name="contactEmail" type="email" defaultValue={initial?.contactEmail ?? ""} /></Field>
        <Field label={t("clients.startDate")}><Input name="startDate" type="date" defaultValue={toDateInput(initial?.startDate)} /></Field>
      </div>
      <Field label={t("clients.summary")}><Textarea name="summary" defaultValue={initial?.summary ?? ""} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresProfessionalReview" defaultChecked={initial?.requiresProfessionalReview} className="h-4 w-4 accent-[var(--accent)]" />{t("clients.health")}</label>
    </ActionForm>
  );
}
