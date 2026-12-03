"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { createCalendarEntryAction } from "@/app/actions/approvals";
import { useT } from "@/lib/i18n/client";

type Opt = { id: string; clientId: string; label: string };

export function EntryForm({ clients, contents, platforms, defaultDate }: { clients: { id: string; tradeName: string }[]; contents: Opt[]; platforms: readonly string[]; defaultDate: string }) {
  const { t } = useT();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  return (
    <ModalButton label={t("calendar.new")} title={t("calendar.new")}>
      <ActionForm action={createCalendarEntryAction}>
        <Field label={t("common.client")}><Select name="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)} required>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("calendar.platform")}><Select name="platform" required>{platforms.map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
          <Field label={t("calendar.when")} hint={t("calendar.tz")}><Input type="datetime-local" name="scheduledAt" defaultValue={`${defaultDate}T10:00`} required /></Field>
        </div>
        <Field label={t("calendar.content")} hint={t("calendar.contentHint")}>
          <Select name="contentItemId" defaultValue=""><option value="">{t("calendar.noContent")}</option>{contents.filter((c) => c.clientId === clientId).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select>
        </Field>
        <Field label={t("calendar.titleField")}><Input name="title" maxLength={200} /></Field>
        <Field label={t("calendar.notes")}><Textarea name="notes" maxLength={2000} /></Field>
      </ActionForm>
    </ModalButton>
  );
}
