import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...i: ClassValue[]) => twMerge(clsx(i));

export function formatDate(d: Date | string | null | undefined, locale = "es-MX"): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Monterrey" }).format(new Date(d));
}
export const toDateInput = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
export const taskCode = (n: number) => `T-${String(n).padStart(4, "0")}`;
