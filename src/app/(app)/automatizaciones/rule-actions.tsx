"use client";
import { ActionForm } from "@/components/ui/action-form";
import { createFromTemplateAction, deleteRuleAction, pauseAllAction, runChecksAction, toggleRuleAction } from "@/app/actions/automations";
import { useT } from "@/lib/i18n/client";

export function RuleActions({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-1.5">
      <ActionForm className="inline" action={toggleRuleAction.bind(null, id, !active)} submitLabel={active ? t("auto.pause") : t("auto.enable")} variant="secondary" resetOnSuccess={false}><span /></ActionForm>
      <ActionForm className="inline" action={deleteRuleAction.bind(null, id)} submitLabel={t("social.delete")} variant="ghost" resetOnSuccess={false}><span /></ActionForm>
    </div>
  );
}
export function TemplateButton({ k }: { k: string }) {
  const { t } = useT();
  return <ActionForm className="inline" action={createFromTemplateAction.bind(null, k)} submitLabel={t("auto.activate")} resetOnSuccess={false}><span /></ActionForm>;
}
export function GlobalControls({ paused }: { paused: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-2">
      <ActionForm className="inline" action={runChecksAction} submitLabel={t("auto.runNow")} variant="secondary" resetOnSuccess={false}><span /></ActionForm>
      <ActionForm className="inline" action={pauseAllAction.bind(null, !paused)} submitLabel={paused ? t("auto.resumeAll") : t("auto.pauseAll")} variant={paused ? "primary" : "secondary"} resetOnSuccess={false}><span /></ActionForm>
    </div>
  );
}
