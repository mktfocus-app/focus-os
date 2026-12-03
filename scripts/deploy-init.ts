/**
 * Arranque en la nube (idempotente): crea/actualiza el rol de aplicación `focus_app`
 * (sin superusuario y sin BYPASSRLS, por lo que SIEMPRE queda sujeto a Row Level Security).
 * Debe correr con DIRECT_URL (propietario/superusuario) ANTES de `prisma migrate deploy`.
 */
import { PrismaClient } from "@prisma/client";

async function main() {
  const url = process.env.DIRECT_URL;
  const pwd = process.env.FOCUS_APP_PASSWORD;
  if (!url || !pwd) throw new Error("Faltan DIRECT_URL y/o FOCUS_APP_PASSWORD.");
  if (!/^[A-Za-z0-9_-]{16,}$/.test(pwd)) throw new Error("FOCUS_APP_PASSWORD debe tener 16+ caracteres alfanuméricos (usa: openssl rand -hex 24).");
  const db = new PrismaClient({ datasourceUrl: url });
  const exists = await db.$queryRaw<{ n: number }[]>`SELECT 1 AS n FROM pg_roles WHERE rolname = 'focus_app'`;
  const verb = exists.length ? "ALTER" : "CREATE";
  await db.$executeRawUnsafe(`${verb} ROLE focus_app LOGIN PASSWORD '${pwd}' NOSUPERUSER NOBYPASSRLS`);
  const dbRows = await db.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  const current_database = dbRows[0]?.current_database;
  if (!current_database) throw new Error("No se pudo determinar la base de datos actual.");
  await db.$executeRawUnsafe(`GRANT CONNECT ON DATABASE "${current_database}" TO focus_app`);
  await db.$disconnect();
  console.log(`[deploy-init] rol focus_app ${exists.length ? "actualizado" : "creado"} en ${current_database}`);
}
main().catch((e) => { console.error("[deploy-init] error:", e.message); process.exit(1); });
