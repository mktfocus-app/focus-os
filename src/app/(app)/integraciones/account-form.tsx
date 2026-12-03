"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { createSocialAccountAction } from "@/app/actions/social";
import { useT } from "@/lib/i18n/client";

type Client = { id: string; tradeName: string; brands: { id: string; name: string }[] };

export function AccountForm({ clients, platforms }: { clients: Client[]; platforms: readonly string[] }) {
  const { t } = useT();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const brands = clients.find((c) => c.id === clientId)?.brands ?? [];
  return (
    <ModalButton label={t("social.add")} title={t("social.add")}>
      <ActionForm action={createSocialAccountAction}>
        <Field label={t("common.client")}><Select name="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)} required>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("social.platform")}><Select name="platform" required>{platforms.map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
          <Field label={t("social.handle")} hint={t("social.handleHint")}><Input name="handle" required minLength={2} placeholder="perfilat.mty" /></Field>
        </div>
        <Field label={t("social.url")}><Input name="url" type="url" placeholder="https://www.instagram.com/…" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("social.label")}><Input name="label" placeholder={t("social.labelHint")} /></Field>
          <Field label={t("social.brand")}><Select name="brandId" defaultValue=""><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>
        <Field label={t("social.managedBy")}><Input name="managedBy" placeholder="FOCUS / el cliente / un tercero" /></Field>
        <Field label={t("calendar.notes")}><Textarea name="notes" maxLength={1000} /></Field>
      </ActionForm>
    </ModalButton>
  );
}
