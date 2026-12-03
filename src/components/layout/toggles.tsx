"use client";
import { useTheme } from "next-themes";
import { useSyncExternalStore, useTransition } from "react";
import { Languages, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setLocaleAction } from "@/app/actions/preferences";
import { useT } from "@/lib/i18n/client";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { t } = useT();
  const dark = mounted && resolvedTheme === "dark";
  return (
    <Button variant="ghost" size="icon" aria-label={`${t("settings.theme")}: ${dark ? t("settings.light") : t("settings.dark")}`} onClick={() => setTheme(dark ? "light" : "dark")}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </Button>
  );
}

/** Botón ES ⇄ EN. Guarda la preferencia en una cookie y vuelve a renderizar el servidor. */
export function LanguageToggle() {
  const { locale, t } = useT();
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" size="sm" disabled={pending} aria-label={t("settings.language")}
      onClick={() => start(() => setLocaleAction(locale === "es" ? "en" : "es"))}>
      <Languages size={16} />{locale === "es" ? "ES · EN" : "EN · ES"}
    </Button>
  );
}
