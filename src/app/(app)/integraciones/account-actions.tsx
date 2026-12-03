"use client";
import { ActionForm } from "@/components/ui/action-form";
import { decideSocialAccountAction, deleteSocialAccountAction } from "@/app/actions/social";
import { useT } from "@/lib/i18n/client";

export function AccountActions({ id, status, canApprove }: { id: string; status: string; canApprove: boolean }) {
  const { t } = useT();
  if (!canApprove) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {status !== "CONFIRMADA" ? <ActionForm className="inline" action={decideSocialAccountAction.bind(null, id, "CONFIRMADA")} submitLabel={t("social.confirm")} resetOnSuccess={false}><span /></ActionForm> : null}
      {status === "PENDIENTE" ? <ActionForm className="inline" action={decideSocialAccountAction.bind(null, id, "RECHAZADA")} submitLabel={t("social.reject")} variant="secondary" resetOnSuccess={false}><span /></ActionForm> : null}
      <ActionForm className="inline" action={deleteSocialAccountAction.bind(null, id)} submitLabel={t("social.delete")} variant="ghost" resetOnSuccess={false}><span /></ActionForm>
    </div>
  );
}
