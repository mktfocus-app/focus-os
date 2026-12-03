#!/usr/bin/env bash
# Crea (si no existen) los roles y la base de desarrollo. Ejecutar con un superusuario de Postgres.
# Uso: PGHOST=localhost PGUSER=postgres ./scripts/dev-db-setup.sh
set -euo pipefail
OWNER_PWD="${FOCUS_OWNER_PASSWORD:-focus_owner_dev}"
APP_PWD="${FOCUS_APP_PASSWORD:-focus_app_dev}"
psql -v ON_ERROR_STOP=1 -d postgres <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='focus_owner') THEN
    CREATE ROLE focus_owner LOGIN PASSWORD '${OWNER_PWD}' CREATEDB;
  END IF;
  -- Rol de aplicación: NO superusuario, NO BYPASSRLS => siempre sujeto a Row Level Security.
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='focus_app') THEN
    CREATE ROLE focus_app LOGIN PASSWORD '${APP_PWD}' NOSUPERUSER NOBYPASSRLS;
  END IF;
END \$\$;
SQL
psql -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='focusos'" | grep -q 1 || \
  psql -d postgres -c "CREATE DATABASE focusos OWNER focus_owner"
echo "OK: base focusos lista (owner=focus_owner, app=focus_app)"
