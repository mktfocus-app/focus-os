"use client";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { Field, Textarea } from "@/components/ui/form";
import { decideApprovalAction } from "@/app/actions/approvals";
import { useT } from "@/lib/i18n/client";

export function DecideButtons({ id, mandatoryNote }: { id: string; mandatoryNote: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-2">
      <ModalButton label={t("approvals.approve")} title={t("approvals.approve")}>
        <ActionForm action={decideApprovalAction.bind(null, id, "APROBADA")} submitLabel={t("approvals.approve")}>
          <Field label={t("approvals.note")} hint={mandatoryNote ? t("approvals.noteHintPro") : t("approvals.noteHint")}><Textarea name="note" required={mandatoryNote} /></Field>
        </ActionForm>
      </ModalButton>
      <ModalButton label={t("approvals.reject")} title={t("approvals.reject")} variant="danger">
        <ActionForm action={decideApprovalAction.bind(null, id, "RECHAZADA")} submitLabel={t("approvals.reject")} variant="danger">
          <Field label={t("approvals.rejectReason")}><Textarea name="note" required /></Field>
        </ActionForm>
      </ModalButton>
    </div>
  );
}
