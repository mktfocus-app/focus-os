import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-surface-2 text-muted border-border",
  ok: "bg-ok/15 text-ok border-ok/30",
  warn: "bg-warn/15 text-warn border-warn/30",
  danger: "bg-danger/15 text-danger border-danger/30",
  info: "bg-info/15 text-info border-info/30",
  accent: "bg-accent/15 text-accent border-accent/30",
};
export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", tones[tone], className)}>{children}</span>;
}

export const KB_TONE: Record<string, Tone> = {
  CONFIRMADO_OFICIAL: "ok", CONFIRMADO_SECUNDARIO: "info", PROPORCIONADO_POR_FOCUS: "accent",
  PENDIENTE_APROBACION: "warn", RECHAZADO: "danger", DESACTUALIZADO: "neutral",
};
export const STATUS_TONE: Record<string, Tone> = { ACTIVE: "ok", PAUSED: "warn", PROSPECT: "info", ARCHIVED: "neutral" };
export const PRIORITY_TONE: Record<string, Tone> = { BAJA: "neutral", MEDIA: "info", ALTA: "warn", URGENTE: "danger" };
