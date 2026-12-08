"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { cancelTwoFactorAction, verifyTwoFactorAction } from "@/app/actions/auth";
import { useT } from "@/lib/i18n/client";

export function VerifyForm() {
  const { t } = useT();
  return (
    <div className="space-y-4">
      <ActionForm action={verifyTwoFactorAction} submitLabel={t("sec.verify")} resetOnSuccess={false}>
        <Field label={t("sec.code")} hint={t("sec.codeHint")}><Input name="code" autoComplete="one-time-code" autoFocus required maxLength={20} placeholder="123456" className="text-center text-lg tracking-widest" /></Field>
      </ActionForm>
      <form action={cancelTwoFactorAction}><Button type="submit" variant="ghost" size="sm" className="w-full">{t("sec.cancel")}</Button></form>
    </div>
  );
}
