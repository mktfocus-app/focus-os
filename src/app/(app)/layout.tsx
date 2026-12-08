import { requireActor } from "@/server/auth/guard";
import { pendingApprovalsCount } from "@/server/modules/approvals/service";
import { unreadCount } from "@/server/modules/notifications/service";
import { Sidebar } from "@/components/layout/sidebar";
import { GlobalSearch } from "@/components/layout/global-search";
import { LanguageToggle, ThemeToggle } from "@/components/layout/toggles";
import { logoutAction } from "@/app/actions/auth";
import { getT } from "@/lib/i18n/server";
import Link from "next/link";
import { Bell, LogOut } from "lucide-react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor({ allowSetup: true }); // cada página vuelve a exigir el acceso completo
  const { t } = await getT();
  const [approvals, unread] = await Promise.all([actor.permissions.has("approvals:read") ? pendingApprovalsCount(actor) : Promise.resolve(0), unreadCount(actor)]);
  return (
    <div className="flex min-h-dvh">
      <Sidebar permissions={[...actor.permissions]} badges={{ approvals }} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 print:hidden items-center gap-3 border-b border-border bg-background/85 px-4 pl-14 backdrop-blur lg:px-8 lg:pl-8">
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1.5">
            <Link href="/notificaciones" aria-label={t("notif.title")} title={t("notif.title")} className="relative rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-foreground">
              <Bell size={18} />
              {unread ? <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-warn px-1 text-[10px] font-bold leading-4 text-black">{unread > 99 ? "99+" : unread}</span> : null}
            </Link>
            <LanguageToggle />
            <ThemeToggle />
            <div className="hidden px-2 text-right leading-tight sm:block">
              <p className="text-sm font-medium">{actor.name}</p>
              <p className="text-xs text-muted">{actor.roleKey}</p>
            </div>
            <form action={logoutAction}>
              <button type="submit" aria-label={t("auth.logout")} title={t("auth.logout")} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-foreground"><LogOut size={18} /></button>
            </form>
          </div>
        </header>
        {actor.needs2faSetup ? <p role="alert" className="border-b border-warn/40 bg-warn/10 px-4 py-2 text-center text-sm text-warn lg:px-8 print:hidden">{t("sec.mustSetup")} <Link href="/configuracion" className="font-medium underline">{t("sec.goSetup")}</Link></p> : null}
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
