"use client";
import { createContext, useContext, type ReactNode } from "react";
import { dictionaries, type DictKey, type Locale } from "./dictionaries";

const Ctx = createContext<Locale>("es");

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <Ctx.Provider value={locale}>{children}</Ctx.Provider>;
}

export function useT() {
  const locale = useContext(Ctx);
  const d = dictionaries[locale];
  return {
    locale,
    t: (key: DictKey) => d[key],
    td: (key: string, fallback?: string) => (d as Record<string, string>)[key] ?? fallback ?? key,
  };
}
