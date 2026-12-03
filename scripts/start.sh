#!/usr/bin/env bash
# Arranque de producción: rol de BD → migraciones → semilla (idempotente) → servidor.
set -euo pipefail
for v in DIRECT_URL FOCUS_APP_PASSWORD SESSION_SECRET SEED_ADMIN_EMAIL SEED_ADMIN_PASSWORD; do
  [ -n "${!v:-}" ] || { echo "Falta la variable $v (ver docs/DEPLOY.md)"; exit 1; }
done
# DATABASE_URL (rol de aplicación) se deriva de DIRECT_URL si no se define.
if [ -z "${DATABASE_URL:-}" ]; then
  DATABASE_URL="$(node -e 'const u=new URL(process.env.DIRECT_URL);u.username="focus_app";u.password=process.env.FOCUS_APP_PASSWORD;u.search="";console.log(u.toString())')"
  export DATABASE_URL
fi
npx tsx scripts/deploy-init.ts
npx prisma migrate deploy
npx tsx prisma/seed.ts
exec npx next start -p "${PORT:-3000}"
