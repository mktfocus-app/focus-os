import { redirect } from "next/navigation";
import { getActorRaw } from "@/server/auth/guard";
import { getT } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";
import { LanguageToggle, ThemeToggle } from "@/components/layout/toggles";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const actor = await getActorRaw();
  if (actor?.permissions.has("app:access")) redirect("/dashboard");
  const { t } = await getT();
  const { error } = await searchParams;
  return (
    <main className="relative grid min-h-dvh place-items-center px-4">
      <div className="absolute right-4 top-4 flex items-center gap-2"><LanguageToggle /><ThemeToggle /></div>
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-2 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-accent text-lg font-black text-accent-fg">F</div>
          <h1 className="text-2xl font-semibold tracking-tight">FOCUS OS</h1>
          <p className="text-sm text-muted">{t("auth.welcome")}</p>
        </div>
        {error === "portal" ? <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">{t("auth.portalNotice")}</p> : null}
        <LoginForm />
      </div>
    </main>
  );
}
