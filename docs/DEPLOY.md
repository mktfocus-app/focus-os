# Despliegue en la nube (Railway) — guía para la prueba de agentes

Probado: la secuencia de arranque (`scripts/start.sh`: rol de BD → migraciones → semilla → servidor) corre completa sobre una base vacía. **No** se ha probado el build de Docker ni Railway en sí (no hay Docker en el entorno de desarrollo); si algo falla en el primer despliegue, comparte el log.

## Pasos (≈15 min)
1. Crea cuenta en railway.com e inicia sesión con GitHub (autoriza el repositorio `mktfocus-app/focus-os`).
2. **New Project → Deploy from GitHub repo → focus-os.** Railway detecta el `Dockerfile`.
3. En el mismo proyecto: **+ New → Database → PostgreSQL**.
4. En el servicio de la app → **Variables** (usa «Raw Editor»). Genera los secretos en tu computadora con `openssl rand -base64 32` / `openssl rand -hex 24`:

```
DIRECT_URL=${{Postgres.DATABASE_URL}}
FOCUS_APP_PASSWORD=<openssl rand -hex 24>
SESSION_SECRET=<openssl rand -base64 32>
ENCRYPTION_KEY=<openssl rand -base64 32>
SEED_ADMIN_EMAIL=<tu correo>
SEED_ADMIN_NAME=<tu nombre>
SEED_ADMIN_PASSWORD=<mínimo 12 caracteres, única>
ANTHROPIC_API_KEY=<tu clave de console.anthropic.com>
```
5. **Settings → Networking → Generate Domain.** Ese es el enlace (HTTPS) de tu FOCUS OS.
6. Entra con `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` y prueba `/comando`.

## Seguridad mínima antes de compartir el enlace
- La base contiene datos de tus clientes: contraseña de administrador larga y única; no compartas el enlace con quien no deba verlo.
- En console.anthropic.com → Limits, fija un **límite de gasto mensual** para la clave.
- La clave solo vive en las variables del servicio; nunca en el repositorio.
- Si la contraseña del administrador cambia en las variables, **no** cambia la ya creada: edítala desde Usuarios.
- Respaldos: activa los backups del servicio PostgreSQL en Railway antes de cargar datos reales.

## Qué hace el arranque
`scripts/deploy-init.ts` crea el rol `focus_app` (sin superusuario, sin BYPASSRLS → siempre sujeto a Row Level Security); `prisma migrate deploy` aplica el esquema; `prisma/seed.ts` crea al administrador y los 8 clientes (no duplica si ya existen); luego arranca Next.js en `$PORT`.
