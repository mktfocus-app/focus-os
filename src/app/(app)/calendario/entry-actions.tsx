"use client";
import { ActionForm } from "@/components/ui/action-form";
import { setCalendarStatusAction } from "@/app/actions/approvals";
import { useT } from "@/lib/i18n/client";

const NEXT: Record<string, { to: "PLANEADO" | "PROGRAMADO" | "PUBLICADO" | "CANCELADO"; key: string; variant: "primary" | "secondary" | "danger" }[]> = {
  PLANEADO: [{ to: "PROGRAMADO", key: "calendar.schedule", variant: "primary" }, { to: "CANCELADO", key: "calendar.cancel", variant: "secondary" }],
  PROGRAMADO: [{ to: "PUBLICADO", key: "calendar.markPublished", variant: "primary" }, { to: "PLANEADO", key: "calendar.unschedule", variant: "secondary" }, { to: "CANCELADO", key: "calendar.cancel", variant: "secondary" }],
  PUBLICADO: [],
  CANCELADO: [{ to: "PLANEADO", key: "calendar.reopen", variant: "secondary" }],
};

export function EntryActions({ id, status }: { id: string; status: string }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-1.5">
      {(NEXT[status] ?? []).map((n) => (
        <ActionForm key={n.to} className="inline" action={setCalendarStatusAction.bind(null, id, n.to)} submitLabel={t(n.key as never)} variant={n.variant} resetOnSuccess={false}><span /></ActionForm>
      ))}
    </div>
  );
}
