"use client";
import { ActionForm } from "@/components/ui/action-form";
import { setAgentPauseAction, setGlobalPauseAction } from "@/app/actions/ai";
import { useT } from "@/lib/i18n/client";

export function PauseButton({ scope, paused }: { scope: string; paused: boolean }) {
  const { t } = useT();
  const action = scope === "global" ? setGlobalPauseAction.bind(null, !paused) : setAgentPauseAction.bind(null, scope, !paused);
  const label = scope === "global" ? (paused ? t("agents.resumeAll") : t("agents.pauseAll")) : (paused ? t("agents.resume") : t("agents.pause"));
  return <ActionForm action={action} submitLabel={label} variant={paused ? "primary" : "secondary"} resetOnSuccess={false}><span /></ActionForm>;
}
