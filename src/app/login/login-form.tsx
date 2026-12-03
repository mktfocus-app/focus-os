"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { loginAction } from "@/app/actions/auth";
import { useT } from "@/lib/i18n/client";

export function LoginForm() {
  const { t } = useT();
  return (
    <ActionForm action={loginAction} submitLabel={t("auth.login")} resetOnSuccess={false}>
      <Field label={t("auth.email")}><Input name="email" type="email" autoComplete="username" required autoFocus /></Field>
      <Field label={t("auth.password")}><Input name="password" type="password" autoComplete="current-password" required /></Field>
    </ActionForm>
  );
}
