"use client";
import { ActionForm } from "@/components/ui/action-form";
import { setContentStatusAction } from "@/app/actions/ai";
import { useT } from "@/lib/i18n/client";

export function ContentActions({ id, approved }: { id: string; approved: boolean }) {
  const { t } = useT();
  return <ActionForm action={setContentStatusAction.bind(null, id, approved ? "BORRADOR" : "APROBADO")} submitLabel={approved ? t("content.revert") : t("content.approve")} variant={approved ? "secondary" : "primary"} resetOnSuccess={false}><span /></ActionForm>;
}
