"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Select, Textarea } from "@/components/ui/form";
import { runCommandAction } from "@/app/actions/ai";
import { useT } from "@/lib/i18n/client";

export function CommandForm({ clients, agents }: { clients: { id: string; name: string }[]; agents: { key: string; name: string }[] }) {
  const { t } = useT();
  return (
    <ActionForm action={runCommandAction} submitLabel={t("cmd.run")} resetOnSuccess={false}>
      <Field label={t("cmd.instruction")}><Textarea name="instruction" rows={4} required minLength={5} maxLength={4000} placeholder="Ej. Genera la parrilla mensual de Power Flag Elite" /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("cmd.client")}><Select name="clientId" defaultValue=""><option value="">{t("cmd.clientAuto")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label={t("cmd.agent")}><Select name="agentKey" defaultValue=""><option value="">{t("cmd.agentAuto")}</option>{agents.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}</Select></Field>
      </div>
    </ActionForm>
  );
}
