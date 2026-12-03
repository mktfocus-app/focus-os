"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ModalButton } from "@/components/ui/modal";
import { useT } from "@/lib/i18n/client";
import { approveKbAction, attachEvidenceAction, createKbAction, editKbAction, outdatedKbAction, rejectKbAction, requestEvidenceAction } from "@/app/actions/clients";
import { CATEGORIES } from "@/server/modules/kb/schemas";

type Entry = { id: string; field: string; value: string | null; location: string | null; source: string | null; sourceUrl: string | null };

export function AddKbEntry({ clientId, brands }: { clientId: string; brands: { id: string; name: string }[] }) {
  const { t, td } = useT();
  return (
    <ModalButton label={t("kb.add")} title={t("kb.add")}>
      <ActionForm action={createKbAction.bind(null, clientId)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("kb.category")}><Select name="category">{CATEGORIES.map((c) => <option key={c} value={c}>{c.replaceAll("_", " ")}</option>)}</Select></Field>
          <Field label={t("kb.brand")}><Select name="brandId"><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>
        <Field label={t("kb.field")}><Input name="field" required /></Field>
        <Field label={t("kb.value")}><Textarea name="value" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("kb.location")}><Input name="location" /></Field>
          <Field label={t("kb.source")}><Input name="source" /></Field>
        </div>
        <Field label={t("kb.sourceUrl")}><Input name="sourceUrl" type="url" placeholder="https://" /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isSensitive" className="h-4 w-4 accent-[var(--accent)]" />{t("kb.sensitive")}</label>
        <span className="hidden">{td("kb.rule")}</span>
      </ActionForm>
    </ModalButton>
  );
}

/** Acciones de validación sobre un dato pendiente: aprobar (con edición opcional), rechazar, solicitar/adjuntar evidencia. */
export function ValidationActions({ entry, canApprove }: { entry: Entry; canApprove: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-2">
      {canApprove ? (
        <>
          <ModalButton size="sm" label={t("kb.approve")} title={`${t("kb.approve")}: ${entry.field}`}>
            <ActionForm action={approveKbAction.bind(null, entry.id)} submitLabel={t("kb.approve")}>
              <Field label={t("kb.verifyAs")}>
                <Select name="verificationType" defaultValue="FOCUS">
                  <option value="FOCUS">{t("kb.verify.FOCUS")}</option><option value="OFICIAL">{t("kb.verify.OFICIAL")}</option><option value="SECUNDARIA">{t("kb.verify.SECUNDARIA")}</option>
                </Select>
              </Field>
              <Field label={t("kb.value")}><Textarea name="value" defaultValue={entry.value ?? ""} required /></Field>
              <Field label={t("kb.evidenceUrl")}><Input name="evidenceUrl" type="url" defaultValue={entry.sourceUrl ?? ""} placeholder="https://" /></Field>
              <Field label={t("kb.note")}><Textarea name="note" /></Field>
            </ActionForm>
          </ModalButton>
          <ModalButton size="sm" variant="danger" label={t("kb.reject")} title={`${t("kb.reject")}: ${entry.field}`}>
            <ActionForm action={rejectKbAction.bind(null, entry.id)} variant="danger" submitLabel={t("kb.reject")}>
              <Field label={t("kb.note")}><Textarea name="note" required /></Field>
            </ActionForm>
          </ModalButton>
          <ModalButton size="sm" variant="secondary" label={t("kb.requestEvidence")} title={t("kb.requestEvidence")}>
            <ActionForm action={requestEvidenceAction.bind(null, entry.id)} submitLabel={t("kb.requestEvidence")}>
              <Field label={t("kb.note")}><Textarea name="note" required /></Field>
            </ActionForm>
          </ModalButton>
        </>
      ) : null}
      <ModalButton size="sm" variant="secondary" label={t("kb.attachEvidence")} title={t("kb.attachEvidence")}>
        <ActionForm action={attachEvidenceAction.bind(null, entry.id)} submitLabel={t("kb.attachEvidence")}>
          <Field label={t("kb.evidenceUrl")}><Input name="evidenceUrl" type="url" required placeholder="https://" /></Field>
          <Field label={t("kb.note")}><Textarea name="note" /></Field>
        </ActionForm>
      </ModalButton>
    </div>
  );
}

export function EditKbEntry({ entry }: { entry: Entry }) {
  const { t } = useT();
  return (
    <ModalButton size="sm" variant="ghost" label={t("common.edit")} title={`${t("common.edit")}: ${entry.field}`}>
      <ActionForm action={editKbAction.bind(null, entry.id)}>
        <Field label={t("kb.field")}><Input name="field" required defaultValue={entry.field} /></Field>
        <Field label={t("kb.value")}><Textarea name="value" defaultValue={entry.value ?? ""} /></Field>
        <Field label={t("kb.location")}><Input name="location" defaultValue={entry.location ?? ""} /></Field>
        <Field label={t("kb.source")}><Input name="source" defaultValue={entry.source ?? ""} /></Field>
        <Field label={t("kb.sourceUrl")}><Input name="sourceUrl" type="url" defaultValue={entry.sourceUrl ?? ""} /></Field>
      </ActionForm>
    </ModalButton>
  );
}

export function MarkOutdated({ id, label }: { id: string; label: string }) {
  return (
    <ModalButton size="sm" variant="ghost" label={label} title={label}>
      <ActionForm action={outdatedKbAction.bind(null, id)} submitLabel={label}><p className="text-sm text-muted">¿Marcar este dato como desactualizado? Dejará de usarse como afirmación.</p></ActionForm>
    </ModalButton>
  );
}
