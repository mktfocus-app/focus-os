/**
 * Cuentas sociales que el equipo de FOCUS proporcionó (03/12/2026). Se cargan CONFIRMADAS porque la fuente es FOCUS.
 * El seed solo las CREA si no existen: nunca pisa ediciones hechas desde la aplicación.
 * En Facebook, FOCUS dio el nombre de la página (no el enlace): el enlace queda pendiente.
 */
export type SeedSocial = { client: string; platform: "INSTAGRAM" | "FACEBOOK" | "TIKTOK"; handle: string; label: string; notes?: string };

export const SOCIAL_SOURCE = "Proporcionada por FOCUS (equipo, 03/12/2026)";
const IG = (client: string, handle: string, label: string, notes?: string): SeedSocial => ({ client, platform: "INSTAGRAM", handle, label, notes });
const TT = (client: string, handle: string, label: string, notes?: string): SeedSocial => ({ client, platform: "TIKTOK", handle, label, notes });
const FB = (client: string, pageName: string, notes = "FOCUS dio el nombre de la página; falta el enlace."): SeedSocial => ({ client, platform: "FACEBOOK", handle: pageName.toLowerCase(), label: `Página: ${pageName}`, notes });

export const SEED_SOCIAL: SeedSocial[] = [
  IG("perfilat-monterrey", "perfilat_mty", "Cuenta principal", "Cuenta compartida con PerfilAT México: ahí se sube el contenido de ambos expedientes."),
  IG("perfilat-mexico", "perfilat_mty", "Cuenta compartida con PerfilAT Monterrey", "El contenido de CDMX, Estado de México y Puerto Vallarta se sube en la misma cuenta de Instagram que Monterrey."),
  IG("perfilat-kids", "perfilat.kids", "Cuenta principal"),
  FB("perfilat-kids", "PerfilAT Kids"),
  IG("balanc", "balanc.mx", "Cuenta principal"),
  FB("balanc", "BalanC.mx"),
  IG("focus-entertainment", "focus.entmt", "Cuenta principal"),
  FB("focus-entertainment", "FOCUS entertainment"),
  IG("power-flag-elite", "power.flag", "Cuenta principal"),
  FB("power-flag-elite", "Power Flag Elite"),
  FB("power-flag-elite", "Power Flag"),
  TT("power-flag-elite", "power.flag4", "Cuenta principal", "Cuenta pública que FOCUS indicó el 11/12/2026."),
  IG("revolution-detailing-monterrey", "rd_monterrey", "Cuenta principal"),
];
