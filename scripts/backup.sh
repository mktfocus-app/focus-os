#!/usr/bin/env bash
# Respaldo lógico de la base de datos (usa DIRECT_URL). Programar con cron/CI y copiar a almacenamiento externo cifrado.
set -euo pipefail
: "${DIRECT_URL:?Define DIRECT_URL}"
mkdir -p backups
OUT="backups/focusos-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner "${DIRECT_URL%%\?*}" -f "$OUT"
echo "Respaldo creado: $OUT"
