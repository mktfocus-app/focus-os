"use client";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { adminResetTwoFactorAction } from "@/app/actions/security";
import { useT } from "@/lib/i18n/client";

export function ResetTwoFactorButton({ id }: { id: string }) {
  const { t } = useT();
  return (
    <ModalButton size="sm" variant="ghost" label={t("sec.reset")} title={t("sec.reset")}>
      <ActionForm action={adminResetTwoFactorAction.bind(null, id)} submitLabel={t("sec.reset")} variant="danger" resetOnSuccess={false}>
        <p className="text-sm text-muted">{t("sec.resetBody")}</p>
      </ActionForm>
    </ModalButton>
  );
}
