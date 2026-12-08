import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PENDING_COOKIE, readPending } from "@/server/auth/pending";
import { getT } from "@/lib/i18n/server";
import { VerifyForm } from "./verify-form";
import { LanguageToggle, ThemeToggle } from "@/components/layout/toggles";

export default async function VerifyPage() {
  // Sin un pase temporal válido (contraseña ya aceptada hace menos de 5 minutos) no hay nada que verificar.
  if (!readPending((await cookies()).get(PENDING_COOKIE)?.value)) redirect("/login");
  const { t } = await getT();
  return (
    <main className="relative grid min-h-dvh place-items-center px-4">
      <div className="absolute right-4 top-4 flex items-center gap-2"><LanguageToggle /><ThemeToggle /></div>
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-accent text-lg font-black text-accent-fg">F</div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("sec.verifyTitle")}</h1>
          <p className="text-sm text-muted">{t("sec.verifyBody")}</p>
        </div>
        <VerifyForm />
      </div>
    </main>
  );
}
