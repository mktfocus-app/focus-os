"use client";
import { ActionForm } from "@/components/ui/action-form";
import { deleteAssetAction } from "@/app/actions/library";
import { useT } from "@/lib/i18n/client";

export function DeleteButton({ id }: { id: string }) {
  const { t } = useT();
  return <ActionForm className="inline" action={deleteAssetAction.bind(null, id)} submitLabel={t("social.delete")} variant="ghost" resetOnSuccess={false}><span /></ActionForm>;
}
