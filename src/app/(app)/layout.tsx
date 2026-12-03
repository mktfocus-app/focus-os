import { requireActor } from "@/server/auth/guard";
import { pendingApprovalsCount } from "@/server/modules/approvals/service";
import { Sidebar } from "@/components/layout/sidebar";
import { GlobalSearch } from "@/components/layout/global-search";
import { LanguageToggle, ThemeToggle } from "@/components/layout/toggles";
import { logoutAction } from "@/app/actions/auth";
import { getT } from "@/lib/i18n/server";
import { LogOut } from "lucide-react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const { t } = await getT();
  const approvals = actor.permissions.has("approvals:read") ? await pendingApprovalsCount(actor) : 0;
  return (
    <div className="flex min-h-dvh">
      <Sidebar permissions={[...actor.permissions]} badges={{ approvals }} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 pl-14 backdrop-blur lg:px-8 lg:pl-8">
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1.5">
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
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
