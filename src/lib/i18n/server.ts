import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, dictionaries, LOCALE_COOKIE, LOCALES, type DictKey, type Locale } from "./dictionaries";

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return (LOCALES as readonly string[]).includes(v ?? "") ? (v as Locale) : DEFAULT_LOCALE;
}

/** Traductor para Server Components. */
export async function getT() {
  const locale = await getLocale();
  const d = dictionaries[locale];
  const t = (key: DictKey) => d[key];
  /** Traduce claves dinámicas (p. ej. `status.${valor}`); si falta, devuelve el valor original. */
  const td = (key: string, fallback?: string) => (d as Record<string, string>)[key] ?? fallback ?? key;
  return { t, td, locale };
}
