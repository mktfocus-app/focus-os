"use client";
import { useActionState, startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { Field, Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toaster";
import { beginTwoFactorAction, confirmTwoFactorAction, disableTwoFactorAction, logoutEverywhereAction, regenerateCodesAction, setRequireTwoFactorAction } from "@/app/actions/security";
import type { DataState } from "@/server/action";
import { useT } from "@/lib/i18n/client";

/** Códigos de respaldo: se muestran una sola vez. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone?: () => void }) {
  const { t } = useT();
  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">{t("sec.codesWarn")}</p>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-3 font-mono text-sm">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => { void navigator.clipboard.writeText(codes.join("\n")); toast(t("sec.copied")); }}>{t("sec.copy")}</Button>
        {onDone ? <Button type="button" onClick={onDone}>{t("sec.savedThem")}</Button> : null}
      </div>
    </div>
  );
}

function ConfirmSetup() {
  const { t } = useT();
  const [state, action, pendingAction] = useActionState<DataState<string[]>, FormData>(confirmTwoFactorAction, null);
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  if (state?.ok && !saved) return <RecoveryCodes codes={state.data} onDone={() => { setSaved(true); router.refresh(); }} />;
  if (saved) return <p className="text-sm text-ok">{t("sec.enabledMsg")}</p>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="space-y-3">
      <Field label={t("sec.code")}><Input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={7} placeholder="123456" className="max-w-40 text-center text-lg tracking-widest" /></Field>
      {state && !state.ok ? <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{state.error}</p> : null}
      <Button type="submit" disabled={pendingAction}>{pendingAction ? t("common.loading") : t("sec.confirm")}</Button>
    </form>
  );
}

function RegenerateCodes() {
  const { t } = useT();
  const [state, action, pendingAction] = useActionState<DataState<string[]>, FormData>(regenerateCodesAction, null);
  return (
    <ModalButton label={t("sec.regenerate")} title={t("sec.regenerate")} variant="secondary">
      {() => state?.ok ? <RecoveryCodes codes={state.data} /> : (
        <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="space-y-3">
          <p className="text-sm text-muted">{t("sec.regenerateBody")}</p>
          <Field label={t("settings.currentPassword")}><Input name="password" type="password" required autoComplete="current-password" /></Field>
          {state && !state.ok ? <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{state.error}</p> : null}
          <Button type="submit" disabled={pendingAction}>{t("sec.regenerate")}</Button>
        </form>
      )}
    </ModalButton>
  );
}

export function TwoFactorCard({ enabledAt, remainingCodes, pending, required, mustSetup, canManagePolicy }: {
  enabledAt: string | null; remainingCodes: number; pending: { secret: string; qr: string } | null; required: boolean; mustSetup: boolean; canManagePolicy: boolean;
}) {
  const { t, locale } = useT();
  const on = !!enabledAt;
  return (
    <Card className="lg:col-span-2">
      <CardHeader><CardTitle>{t("sec.title")}</CardTitle><Badge tone={on ? "ok" : "warn"}>{on ? t("sec.on") : t("sec.off")}</Badge></CardHeader>
      <CardBody className="space-y-4 text-sm">
        {mustSetup && !on ? <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">{t("sec.mustSetup")}</p> : null}
        <p className="text-muted">{t("sec.intro")}</p>
        {!on && !pending ? <ActionForm className="inline" action={beginTwoFactorAction} submitLabel={t("sec.enable")} resetOnSuccess={false}><span /></ActionForm> : null}
        {!on && pending ? (
          <div className="grid gap-5 md:grid-cols-[auto_1fr]">
            {/* eslint-disable-next-line @next/next/no-img-element -- código QR generado en el servidor (data URL) */}
            <img src={pending.qr} alt="QR" width={220} height={220} className="rounded-lg border border-border bg-white p-1" />
            <div className="space-y-3">
              <ol className="list-decimal space-y-1 pl-5 text-muted"><li>{t("sec.step1")}</li><li>{t("sec.step2")}</li><li>{t("sec.step3")}</li></ol>
              <p className="text-xs text-muted">{t("sec.manual")}: <code className="select-all break-all rounded bg-surface-2 px-1.5 py-0.5">{pending.secret}</code></p>
              <ConfirmSetup />
            </div>
          </div>
        ) : null}
        {on ? (
          <div className="space-y-3">
            <p className="text-muted">{t("sec.enabledSince")} {new Intl.DateTimeFormat(locale === "es" ? "es-MX" : "en-US", { dateStyle: "medium" }).format(new Date(enabledAt!))} · {remainingCodes} {t("sec.codesLeft")}</p>
            <div className="flex flex-wrap gap-2">
              <RegenerateCodes />
              <ModalButton label={t("sec.disable")} title={t("sec.disable")} variant="danger">
                <ActionForm action={disableTwoFactorAction} submitLabel={t("sec.disable")} variant="danger">
                  <p className="text-sm text-muted">{t("sec.disableBody")}</p>
                  <Field label={t("settings.currentPassword")}><Input name="password" type="password" required autoComplete="current-password" /></Field>
                  <Field label={t("sec.code")} hint={t("sec.codeHint")}><Input name="code" required maxLength={20} autoComplete="one-time-code" /></Field>
                </ActionForm>
              </ModalButton>
            </div>
            {canManagePolicy ? (
              <div className="rounded-lg border border-border p-3">
                <p className="font-medium">{t("sec.policy")} <Badge tone={required ? "ok" : "neutral"}>{required ? t("sec.policyOn") : t("sec.policyOff")}</Badge></p>
                <p className="mb-2 mt-1 text-xs text-muted">{t("sec.policyBody")}</p>
                <ActionForm className="inline" action={setRequireTwoFactorAction.bind(null, !required)} submitLabel={required ? t("sec.policyTurnOff") : t("sec.policyTurnOn")} variant="secondary" resetOnSuccess={false}><span /></ActionForm>
              </div>
            ) : null}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function LogoutEverywhere() {
  const { t } = useT();
  return <form action={logoutEverywhereAction}><Button type="submit" variant="secondary">{t("sec.logoutAll")}</Button></form>;
}
