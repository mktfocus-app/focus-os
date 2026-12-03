"use client";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { Field, Input, Textarea } from "@/components/ui/form";
import { requestApprovalAction, revertContentAction, updateContentAction } from "@/app/actions/approvals";
import { useT } from "@/lib/i18n/client";

type Props = { id: string; title: string; body: string; status: string; hasPending: boolean; canWrite: boolean; canRevert: boolean };

export function ContentActions({ id, title, body, status, hasPending, canWrite, canRevert }: Props) {
  const { t } = useT();
  const approved = status === "APROBADO";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canWrite && !approved && !hasPending ? <ActionForm className="inline" action={requestApprovalAction.bind(null, id)} submitLabel={t("content.requestApproval")} resetOnSuccess={false}><span /></ActionForm> : null}
      {hasPending ? <span className="text-xs text-warn">{t("content.pendingApproval")}</span> : null}
      {canWrite ? (
        <ModalButton label={t("common.edit")} title={t("content.editTitle")} variant="secondary">
          <ActionForm action={updateContentAction.bind(null, id)} resetOnSuccess={false}>
            <Field label={t("content.titleField")}><Input name="title" defaultValue={title} required minLength={3} /></Field>
            <Field label={t("content.bodyField")} hint={approved ? t("content.editWarn") : undefined}><Textarea name="body" defaultValue={body} className="min-h-56" required /></Field>
          </ActionForm>
        </ModalButton>
      ) : null}
      {canRevert && (approved || status !== "BORRADOR") ? <ActionForm className="inline" action={revertContentAction.bind(null, id)} submitLabel={t("content.revert")} variant="secondary" resetOnSuccess={false}><span /></ActionForm> : null}
    </div>
  );
}
