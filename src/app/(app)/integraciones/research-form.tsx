"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Select } from "@/components/ui/form";
import { runCommandAction } from "@/app/actions/ai";
import { useT } from "@/lib/i18n/client";

const INSTRUCTION = "Completa el expediente de este cliente con información encontrada en internet, de forma económica (pocas búsquedas). Parte de sus cuentas sociales ya confirmadas (list_social_accounts) y de su sitio oficial si lo hay: busca sucursales, direcciones, teléfonos, horarios y servicios, y regístralos con propose_kb_update, cada uno con su fuente y URL. Si encuentras cuentas sociales adicionales enlazadas desde fuentes oficiales, regístralas con propose_social_account. Precios y promociones solo si los ves publicados, marcados como sensibles. Si algo no lo encuentras, dilo; no inventes nada. No uses datos de otros clientes ni de otras marcas del mismo grupo.";

export function ResearchForm({ clients }: { clients: { id: string; tradeName: string }[] }) {
  const { t } = useT();
  return (
    <ActionForm action={runCommandAction} submitLabel={t("social.research")} resetOnSuccess={false} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="agentKey" value="investigacion" />
      <input type="hidden" name="instruction" value={INSTRUCTION} />
      <Field label={t("common.client")}><Select name="clientId" required>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
    </ActionForm>
  );
}
