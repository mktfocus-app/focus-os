import { readFileSync } from "node:fs";
// Carga .env para pruebas (no sobrescribe variables ya definidas).
try {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!;
  }
} catch {}
// Valores solo para pruebas (no son secretos reales): permiten correr la suite sin configurar el entorno completo.
process.env.SESSION_SECRET ??= "secreto-de-sesion-solo-para-pruebas-0123456789";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
