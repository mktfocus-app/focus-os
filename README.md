# FOCUS OS

Sistema operativo de la agencia FOCUS: una sola plataforma que administra clientes independientes, con base de conocimiento por cliente y (en fases siguientes) agentes de IA coordinados.
Interfaz en **español (México)** con botón **ES · EN**.

> Estado: **Fase 1 completada** (ver `docs/ARCHITECTURE.md`, sección "Estado por fase").

## Requisitos
Node 22+, PostgreSQL 16+ (Redis desde la Fase 2).

## Puesta en marcha
```bash
cp .env.example .env            # completa las variables (ver comentarios en el archivo)
npm install
PGHOST=localhost PGUSER=postgres ./scripts/dev-db-setup.sh   # crea roles focus_owner / focus_app y la BD
npm run db:migrate              # aplica migraciones (usa DIRECT_URL)
npm run db:seed                 # roles, departamentos, administrador y los 8 expedientes
npm run dev
```
El administrador inicial usa `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. No existe contraseña por defecto.

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run typecheck` / `npm run lint` | Tipos estrictos / ESLint |
| `npm test` | Pruebas unitarias e integración (requieren BD migrada y sembrada) |
| `npm run build` | Compilación de producción |
| `./scripts/backup.sh` | Respaldo `pg_dump` |

## Seguridad en una línea
Sesiones opacas en BD (revocables), contraseñas scrypt, RBAC por permisos, bloqueo por intentos fallidos, y **aislamiento por cliente con Row Level Security** en PostgreSQL (el rol de la app no puede saltarlo).
