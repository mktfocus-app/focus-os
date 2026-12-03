"use client";
import { useTheme } from "next-themes";
import { useTransition } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { changePasswordAction } from "@/app/actions/auth";
import { setLocaleAction } from "@/app/actions/preferences";
import { useT } from "@/lib/i18n/client";

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const { t } = useT();
  return <div className="flex gap-2">{(["dark", "light"] as const).map((k) => <Button key={k} variant={theme === k ? "primary" : "secondary"} size="sm" onClick={() => setTheme(k)}>{t(k === "dark" ? "settings.dark" : "settings.light")}</Button>)}</div>;
}
export function LocalePicker() {
  const { locale } = useT();
  const [pending, start] = useTransition();
  return <div className="flex gap-2">{([["es", "Español (México)"], ["en", "English"]] as const).map(([k, label]) => <Button key={k} variant={locale === k ? "primary" : "secondary"} size="sm" disabled={pending} onClick={() => start(() => setLocaleAction(k))}>{label}</Button>)}</div>;
}
export function PasswordForm() {
  const { t } = useT();
  return (
    <ActionForm action={changePasswordAction} submitLabel={t("settings.password")}>
      <Field label={t("settings.currentPassword")}><Input name="current" type="password" required autoComplete="current-password" /></Field>
      <Field label={t("settings.newPassword")}><Input name="next" type="password" required minLength={12} autoComplete="new-password" /></Field>
    </ActionForm>
  );
}
