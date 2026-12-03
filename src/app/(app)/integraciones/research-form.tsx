"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Select } from "@/components/ui/form";
import { runCommandAction } from "@/app/actions/ai";
import { useT } from "@/lib/i18n/client";

const INSTRUCTION = "Busca en internet las redes sociales oficiales de este cliente (Instagram, Facebook, TikTok, YouTube, LinkedIn, X, WhatsApp) y regístralas con propose_social_account, con su URL y la fuente donde las viste; un cliente puede tener varias cuentas. Después completa con propose_kb_update los datos que faltan del expediente (sucursales, direcciones, teléfonos, horarios y servicios), cada uno con su fuente y URL. Precios y promociones solo si los ves publicados y márcalos como sensibles. Si algo no lo encuentras, dilo; no inventes nada. No uses datos de otros clientes ni de otras marcas del mismo grupo.";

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
