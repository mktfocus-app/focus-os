export * from "./types";
import { balanc, perfilatKids, perfilatMexico, perfilatMonterrey } from "./perfilat";
import { cintya, focusEntertainment, powerFlag, revolution } from "./others";
import type { SeedClient } from "./types";

/** Orden del anexo: 8 expedientes independientes. */
export const SEED_CLIENTS: SeedClient[] = [perfilatMonterrey, perfilatMexico, powerFlag, focusEntertainment, perfilatKids, balanc, revolution, cintya];
