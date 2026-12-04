import type { Metadata } from "next";
import Link from "next/link";
import { requireActor } from "@/server/auth/guard";
import { listMyNotifications } from "@/server/modules/notifications/service";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm } from "@/components/ui/action-form";
import { markAllReadAction, markReadAction } from "@/app/actions/automations";

export const metadata: Metadata = { title: "Notificaciones" };

export default async function NotificationsPage() {
  const actor = await requireActor();
  const { t, locale } = await getT();
  const rows = await listMyNotifications(actor);
  const unread = rows.filter((r) => !r.readAt).length;
  const fmt = new Intl.DateTimeFormat(locale === "es" ? "es-MX" : "en-US", { timeZone: "America/Monterrey", dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="space-y-6">
      <PageHeader title={t("notif.title")} subtitle={t("notif.subtitle")}
        actions={unread ? <ActionForm className="inline" action={markAllReadAction} submitLabel={t("notif.markAll")} variant="secondary" resetOnSuccess={false}><span /></ActionForm> : null} />
      {rows.length === 0 ? <p className="text-sm text-muted">{t("notif.none")}</p> : (
        <div className="space-y-2">
          {rows.map((n) => (
            <Card key={n.id} className={n.readAt ? "opacity-70" : "border-accent/40"}>
              <CardBody className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{n.href ? <Link href={n.href} className="hover:underline">{n.title}</Link> : n.title}{!n.readAt ? <Badge tone="accent" className="ml-2">{t("notif.new")}</Badge> : null}</p>
                  {n.body ? <p className="text-xs text-muted">{n.body}</p> : null}
                  <p className="text-xs text-muted/70">{fmt.format(n.createdAt)}</p>
                </div>
                {!n.readAt ? <ActionForm className="inline" action={markReadAction.bind(null, n.id)} submitLabel={t("notif.markRead")} variant="ghost" resetOnSuccess={false}><span /></ActionForm> : null}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
