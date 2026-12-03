import type { KbStatus, VerificationType } from "@prisma/client";

/**
 * Regla central de FOCUS OS: solo estos estados pueden usarse como AFIRMACIÓN CONFIRMADA
 * en materiales publicitarios. PENDIENTE_APROBACION se puede consultar, nunca afirmar.
 */
const USABLE: ReadonlySet<KbStatus> = new Set(["CONFIRMADO_OFICIAL", "CONFIRMADO_SECUNDARIO", "PROPORCIONADO_POR_FOCUS"]);

export const isUsableAsFact = (status: KbStatus): boolean => USABLE.has(status);

export const STATUS_FOR_VERIFICATION: Record<Exclude<VerificationType, "NINGUNA">, KbStatus> = {
  OFICIAL: "CONFIRMADO_OFICIAL",
  SECUNDARIA: "CONFIRMADO_SECUNDARIO",
  FOCUS: "PROPORCIONADO_POR_FOCUS",
};
