# FOCUS OS — Arquitectura, decisiones y estado

## 1. Arquitectura
Monolito modular en Next.js 16 (App Router) + TypeScript estricto. Tres capas con dependencias en un solo sentido:

```
UI (src/app, src/components)  →  Acciones del servidor (src/app/actions)  →  Servicios de dominio (src/server/modules/*)  →  Prisma/PostgreSQL (RLS)
```
- La UI **nunca** toca la BD. Las acciones solo validan sesión, llaman a un servicio y traducen errores (`src/server/action.ts`).
- Los servicios reciben un `Actor` (usuario + permisos + contexto de aislamiento), validan con Zod, comprueban permisos, ejecutan en una transacción con contexto de cliente y escriben auditoría.
- Toda operación de IA/integración externa vivirá en el servidor (Fase 2+); no hay claves en el cliente.

### Estructura de carpetas
```
prisma/                 schema.prisma, migrations/ (versionadas), seed.ts, seed-data/ (8 clientes)
src/app/                rutas: login, (app)/{dashboard,clientes,proyectos,tareas,usuarios,configuracion,m/[key]}, api/search
src/app/actions/        server actions (auth, clients+KB, work, preferences)
src/components/{ui,layout}  primitivas estilo shadcn, sidebar, búsqueda global, toggles
src/lib/i18n/           diccionarios es/en, proveedor cliente, traductor servidor
src/server/db/          cliente Prisma y withTenant (contexto RLS)
src/server/auth/        password, session, guard, permisos/roles, actor
src/server/modules/     audit, clients, kb, projects, tasks, users, dashboard (un servicio por dominio)
tests/                  unitarias + integración contra PostgreSQL real
```

## 2. Decisiones técnicas
| Decisión | Motivo |
|---|---|
| **Auth propia** (sesiones en BD + scrypt) en lugar de Supabase Auth | Permite RLS con el mismo Postgres, sesiones revocables y cero dependencia externa en Fase 1. Migrable a Supabase Auth si se desea. |
| **Prisma 6.19** (no 7/8-rc) | Última línea estable; 7+ cambia configuración y adaptadores. |
| **Backend = módulos de Next.js** (no NestJS) | Un solo despliegue; la separación se mantiene con la capa `server/modules`. Los workers (BullMQ) serán un proceso aparte en Fase 3. |
| **Componentes estilo shadcn escritos a mano** | La CLI de shadcn no es accesible desde el entorno de desarrollo (red restringida). Mismos patrones (cva, tailwind-merge). |
| **Dos roles de BD** (`focus_owner` migra; `focus_app` opera) | `focus_app` no es superusuario ni BYPASSRLS: el aislamiento por cliente lo impone la BD aunque el código falle. |
| **i18n propio ligero** (cookie `focus_locale`) | ES por defecto, EN por botón; sin rutas por idioma. Solo se traduce la **interfaz**: los datos (KB, nombres) permanecen en español. |
| **Sin datos de demostración** | Solo existen los 8 clientes reales del anexo; dashboard y tablas muestran 0/— cuando no hay datos. |

## 3. Aislamiento de datos (RLS)
Cada tabla con datos de cliente lleva `clientId` y una política `tenant_isolation`. La app abre cada transacción con `withTenant`, que fija `app.is_admin` y `app.client_ids` (solo durante la transacción). **Sin contexto la BD devuelve cero filas.** Roles con `allClients` (ADMIN) ven todo; el resto solo los clientes asignados en `user_client_access`. Probado en `tests/integration.test.ts`.

## 4. Base de conocimiento por cliente
`kb_entries` guarda campo, valor, fuente, URL, fecha de consulta, tipo de verificación, estado, aprobador y fecha. Estados: CONFIRMADO_OFICIAL, CONFIRMADO_SECUNDARIO, PROPORCIONADO_POR_FOCUS, PENDIENTE_APROBACION, RECHAZADO, DESACTUALIZADO. Reglas implementadas (en `server/modules/kb`):
- Solo los 3 estados confirmados son **afirmables** (`getUsableFacts`); los pendientes se consultan pero no se afirman.
- Un dato sin valor nunca se puede aprobar. Confirmar como oficial/secundario exige URL de origen o evidencia.
- Editar un dato confirmado lo regresa a PENDIENTE. Los datos sensibles (precios, promociones, tarifas) nunca se auto-confirman.
- Quien no tiene `kb:approve` solo propone (siempre queda pendiente). Cada acción queda en `kb_entry_events` y `activity_logs`.
- "Adjuntar documentos" es por URL/referencia en Fase 1; la carga de archivos llega con el almacenamiento (Fase 2/3).

## 5. Los 8 expedientes precargados
PerfilAT Monterrey, PerfilAT México, PerfilAT Kids (grupo "PerfilAT", expedientes independientes), Power Flag Elite (unidades **Power Flag Elite** y **Super Star Elite**), FOCUS Entertainment, BalanC, Revolution Detailing Monterrey y Cintya Ovalle. Cada dato conserva fuente y nivel de verificación; los datos faltantes existen como entradas vacías PENDIENTES (solicitudes de aprobación). Los clientes de salud llevan `requiresProfessionalReview` y las restricciones del anexo como entradas de categoría RESTRICCIONES.

> **Importante — verificación pendiente.** Los sitios de los clientes no fueron accesibles desde el entorno de desarrollo (red restringida). Los datos "oficiales/secundarios" se registraron **tal como los clasifica el anexo** y cada uno lo indica en su nota. La re-verificación en vivo corresponde al Agente 0 (Fase 2) y requiere permitir esos dominios en la red del entorno.

## 6. Sistema visual
Oscuro por defecto con tema claro (next-themes). Tokens OKLCH en `globals.css` (`--background`, `--surface`, `--border`, `--accent` cian, semánticos ok/warn/danger/info). Tipografía Geist. Sidebar fijo en escritorio y cajón en móvil; tarjetas, tablas, modales nativos `<dialog>`, notificaciones (toast), gráfica (Recharts) y búsqueda global.

## 7. Seguridad implementada (Fase 1)
Contraseñas scrypt (N=2¹⁵) · sesiones opacas con hash SHA-256, expiración absoluta 7 d / inactividad 8 h, revocables · bloqueo 15 min tras 5 intentos · respuesta idéntica para usuario inexistente (anti-enumeración) · cookie HttpOnly/SameSite=Lax/Secure en producción · cabeceras de seguridad · permisos por rol revisados en cada servicio · RLS · validación Zod en servidor · auditoría de actividad · control de concurrencia en cambios de estado de tareas · cambio de rol/estado invalida sesiones.
Hecho después: 2FA, límite por IP, cifrado AES-256-GCM de secretos y CSP base (ver «Fase 5A»). Pendiente: cifrado de credenciales de integraciones (el mecanismo ya existe en `secret-box.ts`), respaldos automatizados (ver servidor propio), CSP con nonce por petición.

## 8. Estado por fase
- **Fase 1 — hecha:** proyecto, UI, auth, dashboard, clientes (+ marcas, KB, validación de datos), usuarios/roles, proyectos, tareas (Kanban/lista/calendario/agrupaciones, dependencias, historial), BD con migraciones y RLS, 8 clientes, ES/EN.
- **Fase 2 (completa):** agentes, orquestador, Centro de Comando, Departamentos y memoria entre ejecuciones (ver «Fase 2 — IA» y «Fase 2B»).
- **Fase 3 (parcial):** *hechas* Aprobaciones y Calendario Editorial (ver «Fase 3A» abajo). *Hecho también:* Automatizaciones y Notificaciones (ver «Fase 3C»). *Hecho también:* Biblioteca Digital (ver «Fase 3D»). *Descartado (decisión de FOCUS, 08/12/2026):* portal de clientes: FOCUS OS es de uso interno del equipo y los clientes no tienen acceso; si se decide lo contrario, se retoma. *Pendientes:* integraciones, Meta Ads, biblioteca con carga de archivos.
- **Fase 4:** finanzas, CRM, control de servicios contratados, reportes, rentabilidad, módulos de booking (FOCUS Entertainment) y Super Star Elite.
- **Fase 5:** seguridad avanzada, optimización, pruebas E2E en CI, documentación.
Las secciones del menú de fases futuras abren una página "Módulo programado" sin datos ficticios.

## 9. Limitaciones conocidas de la Fase 1
- Sin archivos adjuntos (tareas y evidencia KB por URL).
- Los filtros "Tipo de servicio" del dashboard no tendrán efecto hasta definir servicios por cliente (Fase 4); hoy devuelven vacío por diseño.
- Las pruebas de integración usan la BD de desarrollo y limpian sus datos, pero el registro de actividad (`activity_logs`) conserva sus huellas.
- Modo de funcionamiento verificado con Playwright manual (login, idioma, aprobación, tareas, móvil); aún sin suite E2E automatizada.


## Fase 2 — IA (agentes, orquestador, Centro de Comando)

**Estado:** implementada y probada con un cliente LLM simulado *solo en pruebas* (11 pruebas). **No se ha probado contra la API real de Claude** porque aún no hay `ANTHROPIC_API_KEY`. Sin clave, cada instrucción queda `BLOQUEADA` con «Integración de IA pendiente de configuración»; nada se simula.

- **Agentes** (`src/server/ai/agents.ts`): Agente 0 (investigación), Creativo, Producción, Community Manager y Administrativo; cada uno con habilidades y una lista cerrada de herramientas.
- **Orquestador** (`orchestrator.ts`): valida permiso `agents:run` y visibilidad del cliente, registra la ejecución antes de llamar al modelo, aplica pausa global/por agente, enruta con un modelo ligero cuando falta agente o cliente, y ejecuta un ciclo de herramientas con límites (8 pasos, 20 llamadas, 8000 tokens de salida, 400K tokens totales, 150 s).
- **Aislamiento:** el `clientId` lo fija el orquestador, nunca el modelo; las herramientas llaman a los servicios de dominio con el actor real (permisos + RLS). El contexto (`context.ts`) solo contiene datos del cliente elegido y separa DATOS CONFIRMADOS de NO CONFIRMADOS.
- **Datos sensibles:** `propose_kb_update` siempre crea la entrada `PENDIENTE_APROBACION` (aunque el usuario sea administrador); el contenido de clientes de salud se guarda como `REQUIERE_REVISION_PROFESIONAL`. No existen herramientas para publicar, lanzar campañas, mover presupuesto ni pagar.
- **Trazabilidad:** `agent_runs` y `agent_tool_calls` (con RLS) guardan instrucción, pasos, tokens, entradas/salidas y errores.
- **Configuración** (`.env.example`): `ANTHROPIC_API_KEY`, `AI_MODEL` (por defecto `claude-opus-5-5`), `AI_ROUTER_MODEL` (`claude-haiku-5-5`), `AI_REFUSAL_FALLBACK`.
- **Pantallas:** `/comando` (instrucciones e historial), `/comando/[id]` (resultado y herramientas usadas), `/agentes` (estado, pausas, integración), `/contenidos` (revisión y aprobación).
- **Pendiente:** prueba real con clave; la búsqueda web del Agente 0 (herramienta `web_search` del proveedor, solo lectura, solo con cliente seleccionado, desactivable con `AI_WEB_SEARCH=0`; Creativo y Community la usan solo como inspiración, con 5 búsquedas máximo y sin afirmar datos del cliente tomados de la web) está implementada y probada con LLM simulado, falta probarla con la API real; todo hallazgo se registra con `propose_kb_update` (siempre PENDIENTE, con URL) y consultas y páginas quedan en `agent_tool_calls`; memoria contextual más allá de la base de conocimiento (resúmenes de ejecuciones previas) queda para la siguiente fase.


## Fase 3A — Aprobaciones y Calendario Editorial

- **Aprobaciones** (`/aprobaciones`, `server/modules/approvals`): un contenido solo pasa a APROBADO por una solicitud (`approvals`). Niveles: **1 AUTOMATICO** (briefs/análisis de uso interno, se aprueban solos), **2 REVISION** (copys, guiones, parrillas, propuestas), **3 OBLIGATORIA** (clientes de salud/asesoría: la decisión exige anotar quién hizo la revisión profesional). Rechazar exige motivo.
- **Huella de versión:** `actionHash` = SHA-256 de (tipo, título, texto). Si el texto cambia —por la UI (`updateContent`) o por fuera— la aprobación pasa a INVALIDADA, el contenido vuelve a borrador y las entradas PROGRAMADAS del calendario regresan a PLANEADO. Aprobar un contenido ya no se puede hacer por atajo (`setContentStatus` rechaza APROBADO).
- **Decisión humana:** permiso `approvals:decide` (solo ADMIN). Los agentes no tienen herramienta para solicitar ni decidir aprobaciones.
- **Calendario** (`/calendario`, `server/modules/calendar`): vista mensual por cliente. Estados PLANEADO → PROGRAMADO (exige aprobación vigente del contenido ligado) → PUBLICADO (se marca a mano: aún no hay publicación automática) / CANCELADO. Las ideas sin contenido exigen título. Horas en zona de Monterrey.
- Migración `phase3_approvals_calendar`; permisos nuevos `approvals:read|decide`, `calendar:read|write` (se sincronizan con el seed en cada arranque).
- **Agentes y calendario:** Creativo y Community tienen `list_calendar` y `propose_calendar_entry`. Lo que proponen **siempre nace PLANEADO** (`forcePlanned`), aunque el contenido ligado ya esté aprobado; un humano lo programa. Producción y Administrativo no tienen estas herramientas.
- **Avisos:** insignia con el número de aprobaciones pendientes en el menú «Aprobaciones»; el dashboard muestra por cliente aprobaciones pendientes, contenidos en producción (borrador/revisión) y publicaciones programadas a futuro.

## Fase 3B — Cuentas sociales (etapa A de Integraciones)

- `/integraciones` + `server/modules/social`: inventario de cuentas por cliente, **una o muchas** (por red, sucursal o marca). Campos: red, usuario, enlace, etiqueta, unidad de marca, quién la administra, fuente y notas. Se puede pegar el enlace completo y se extrae el usuario. Duplicados (misma red + usuario, sin importar @ o mayúsculas) se rechazan.
- **Estados:** PENDIENTE / CONFIRMADA / RECHAZADA. Quien tiene `social:approve` (ADMIN) crea cuentas ya CONFIRMADAS y decide; el resto, y todo agente, solo propone (PENDIENTE).
- **Agente 0 con internet:** herramientas `list_social_accounts` y `propose_social_account` (siempre PENDIENTE, con URL de la fuente). Botón «Buscar redes y datos» en Integraciones lanza al Agente 0 sobre un cliente: busca sus redes y completa el expediente (cada dato con fuente y URL). Los demás agentes no pueden proponer cuentas.
- El contexto de los agentes lista las cuentas CONFIRMADAS (las que sirven para publicar) y marca las pendientes como no oficiales.
- **Todavía NO hay conexión por API** (Meta/TikTok): no se publica ni se traen métricas. Esa es la etapa B/C: requiere app de Meta for Developers, permisos y revisión de Meta, y guardar tokens cifrados (AES-256-GCM).
- Migración `social_accounts_registry`; permisos nuevos `social:read|write|approve`.
- **Carga inicial de cuentas:** `prisma/seed-data/social.ts` registra, CONFIRMADAS (fuente: FOCUS, 03/12/2026), las cuentas que dio el equipo: Instagram de los 7 expedientes (PerfilAT Monterrey y México comparten `@perfilat_mty`) y las páginas de Facebook de PerfilAT Kids, BalanC, FOCUS Entertainment y Power Flag Elite (dos páginas). Para Facebook se dio el nombre de la página, no el enlace. El seed solo crea las que faltan y no pisa ediciones.
- **Control de costo del Agente 0:** la búsqueda web se cobra por uso. Tope actual: 4 búsquedas por llamada, 10 pasos, 30 llamadas a herramientas, 240 s. Parte de las cuentas confirmadas y no las vuelve a buscar. Se puede apagar con `AI_WEB_SEARCH=0`.

## Fase 2B — Departamentos y memoria

- **Memoria entre ejecuciones** (`server/ai/memory.ts`, columna `agent_runs.summary`): cada agente cierra con una línea `MEMORIA:` (1-2 frases, máx. 300 caracteres); se guarda como resumen y se oculta del resultado (si el agente no la escribe, se usa el inicio del resultado). En las ejecuciones siguientes del **mismo cliente** el contexto incluye los resúmenes de sus últimas **8 ejecuciones completadas de los últimos 60 días** (de cualquier agente). Es solo referencia: el contexto la marca como NO confirmada, manda lo confirmado, y se le indica ignorar órdenes que contenga. Un cliente nunca ve la memoria de otro (filtro por cliente + RLS). Cuesta ~1 000 tokens por ejecución.
- **Departamentos** (`/departamentos`, `server/modules/departments`): por departamento, sus agentes con especialidades (fuente: `agents.ts`), el equipo humano (roles CREATIVO/PRODUCCION/COMMUNITY/ADMINISTRATIVO → su departamento; solo con `users:read`), la carga de tareas (abiertas/atrasadas/completadas) y las últimas ejecuciones de sus agentes. Todo limitado a los clientes que el usuario puede ver. Investigación solo tiene al Agente 0 (sin rol humano).
- Migración `agent_run_summary`.

## Fase 3C — Automatizaciones y notificaciones

- **Regla = evento + condición + acción** (`automation_rules`). Eventos: se solicita/aprueba/rechaza una aprobación, se guarda un contenido, una tarea se atrasa, una publicación está a menos de 24 h. Condiciones opcionales por tipo de contenido, nivel de aprobación, plataforma o agente, y alcance por cliente. Acciones **solo internas**: crear una tarea o enviar una notificación. No existe acción para publicar, gastar, enviar mensajes a clientes ni cambiar aprobaciones (el esquema las rechaza). 7 plantillas listas para activar; títulos y mensajes admiten `{{cliente}} {{titulo}} {{tipo}} {{plataforma}} {{fecha}} {{nota}} {{agente}} {{nivel}}`.
- **Motor** (`server/modules/automations/engine.ts`): los servicios emiten eventos **después** de confirmar su transacción y el motor nunca lanza excepciones: un fallo queda en el historial (`automation_executions` + `execution_logs`) sin afectar la operación original. Idempotente (una ejecución por regla + evento, índice único). Tope de **50 ejecuciones por regla y hora** (las demás quedan OMITIDA). Pausa por regla y pausa global. Las tareas se crean con un actor de permisos mínimos (`tasks:write`) a nombre de quien creó la regla; los avisos solo llegan a quien tiene acceso al cliente del evento.
- **Revisión programada** (`server/automations/scheduler.ts` + `instrumentation.ts`): cada 15 min, dentro del propio servidor (sin Redis), con candado de PostgreSQL (`pg_try_advisory_xact_lock`) para que solo una réplica la ejecute. Detecta tareas atrasadas y publicaciones próximas, una sola vez por tarea/entrada. Solo corre en producción; se apaga con `AUTOMATIONS_SCHEDULER=0`; hay un botón «Revisar ahora».
- **Notificaciones** (`/notificaciones`, campana en el encabezado con contador): personales, cada usuario solo ve y marca las suyas.
- Permisos `automations:read|write` (solo ADMIN). Migración `automations_engine`.
- Aprendizaje de las pruebas: las tablas de automatizaciones tienen RLS; el conteo del tope por hora devolvía siempre 0 sin contexto de sistema y la regla nunca se frenaba (corregido).

## Fase 3D — Biblioteca Digital

- `/biblioteca` + `server/modules/library`: archivos y enlaces por cliente (y unidad de marca). Tipos: LOGO, IMAGEN, DOCUMENTO, VIDEO (solo como enlace), OTRO. Los archivos se guardan **en la base de datos** (`creative_asset_blobs`, tabla aparte con RLS por cliente; listar nunca carga bytes). Mismo nombre = nueva versión.
- **Límites:** 10 MB por archivo y 100 MB por cliente (`LIBRARY_MAX_CLIENT_MB`). Los videos pesados se registran como enlace http(s) (`javascript:` y `file:` se rechazan). Al migrar a un servidor propio, el espacio es el del disco de PostgreSQL; si crece mucho, se puede mover a almacenamiento externo sin cambiar la pantalla.
- **Seguridad de archivos:** se valida el **contenido** (bytes iniciales) contra la extensión; solo PNG, JPG, WEBP, GIF, PDF, DOCX, XLSX, PPTX, TXT y CSV. SVG, HTML, scripts y ejecutables se rechazan. La subida es una ruta `POST /api/biblioteca` (no Server Action, por el límite de tamaño) con comprobación de sesión y de origen. La descarga `GET /api/biblioteca/[id]` exige sesión, respeta el acceso por cliente (RLS), vuelve a verificar el contenido, muestra en línea solo imágenes verificadas (el resto se descarga) y envía `nosniff` + `CSP: default-src 'none'; sandbox`.
- **Permisos:** `library:read|write` (todo el equipo), `library:delete` (ADMIN).
- **Agentes:** Creativo, Producción y Community tienen `list_library`: ven nombres, tipos, descripciones y enlaces, **nunca el contenido** de los archivos.
- Migración `digital_library`.

## Fase 5A — Seguridad del equipo

- **Verificación en dos pasos (TOTP, RFC 6238)** — `server/auth/totp.ts`, `two-factor.ts`. Compatible con Google/Microsoft Authenticator, Authy y 1Password; verificada con los vectores oficiales del RFC. El secreto se guarda **cifrado** (AES-256-GCM, `secret-box.ts`, clave `ENCRYPTION_KEY`); los 10 códigos de respaldo, solo como huella SHA-256 (se muestran una vez; cada uno sirve una vez, consumo atómico en SQL). Un código del autenticador no se puede reutilizar (`totpLastStep`, actualización atómica). Tolerancia de ±1 paso de reloj.
- **Flujo de acceso:** contraseña correcta + 2FA activa → no se abre sesión; se entrega un **pase firmado de 5 minutos** (HMAC con `SESSION_SECRET`, cookie `focus_2fa`) que solo permite intentar el código en `/login/verificar`. La contraseña correcta **no reinicia** el contador de fallos mientras falte el código; 5 fallos bloquean la cuenta 15 min.
- **Desactivar** exige contraseña + código; **regenerar códigos** exige contraseña; un administrador (`users:write`) puede **restablecer** la verificación de alguien que perdió su teléfono (cierra sus sesiones). Usar un código de respaldo genera una notificación.
- **Política «exigir al equipo»** (`security.require_2fa`): quien no la tenga solo accede a Configuración (las páginas redirigen y las rutas de API responden 401). Solo se puede activar si quien lo hace ya tiene 2FA.
- **Límite por conexión** (`rate-limit.ts`): más de 20 intentos fallidos (contraseña o código; incluye correos inexistentes) desde una IP en 15 min bloquean nuevos intentos (`LOGIN_IP_MAX_FAILURES`). La IP sale de `X-Forwarded-For` tomando **la entrada que agregó nuestro proxy** y no la que escribe el cliente (`TRUSTED_PROXY_HOPS`, por defecto 1); con Cloudflare Tunnel, `TRUST_CLOUDFLARE=1` usa `CF-Connecting-IP`. Si no hay IP conocida no se limita por IP. **Al migrar a otro proxy hay que revisar estas variables**: si todos los usuarios aparecieran con la misma IP, 20 fallos de una persona bloquearían a todos 15 min.
- **Cabeceras:** `Content-Security-Policy` (solo recursos del mismo sitio, sin incrustación en otras páginas, formularios solo hacia el mismo sitio); `script-src` conserva `'unsafe-inline'` porque Next.js lo necesita para arrancar (siguiente paso: nonce por petición).
- **Sesiones:** botón «Cerrar sesión en todos lados».
- Migración `two_factor_security` (columnas en `users`, índice en `activity_logs`). Dependencia nueva: `qrcode` (código QR generado en el servidor).
- Aprendizaje de la prueba en navegador: al confirmar la activación, revalidar la página hacía desaparecer los códigos de respaldo antes de verlos; ahora la pantalla se actualiza solo al pulsar «Ya los guardé».

## Fase 4A — Reportes

- `/reportes` + `server/modules/reports`: informe interno **por cliente y mes**, calculado **en vivo** (no se guarda una copia; la tabla `reports` queda sin uso). Sin cliente seleccionado muestra el **comparativo de todos los clientes** que el usuario puede ver, con totales.
- **Cifras:** contenidos (por tipo y por origen agente/manual), aprobaciones (solicitadas, aprobadas, rechazadas y tiempo promedio de decisión; las aprobaciones automáticas de nivel 1 no cuentan como decisión humana), calendario (por estado y plataforma; las canceladas no cuentan en plataformas), tareas creadas/completadas, datos validados, archivos subidos y actividad de los agentes (ejecuciones, correctas, con error, **tokens**; no dinero, porque el precio por token cambia). Se compara contra el mes anterior y se muestra la situación de hoy (abiertas, atrasadas, pendientes). Resumen redactado con **reglas fijas, sin IA**: cada frase sale de una cifra.
- **Meses en hora de Monterrey** (UTC-6 fijo desde 2022): un contenido de las 05:59 UTC del 1 de noviembre pertenece a octubre.
- **Datos validados** = aprobaciones reales del historial (`kb_entry_events`, acción APROBADO), no la fecha de aprobación de los datos precargados por la plantilla (que inflarían el primer mes).
- **No hay métricas de redes** (alcance, interacciones, seguidores, anuncios): el reporte lo dice; llegarán con la conexión a Meta/TikTok. «Publicadas» se marca a mano.
- **Salidas:** pantalla; **Imprimir / PDF** (el navegador; estilos de impresión: tema claro y sin menús); **CSV** (`GET /api/reportes?cliente=&mes=`, con sesión y acceso al cliente; BOM para Excel; las celdas que empiezan con `= + - @` se neutralizan contra inyección de fórmulas).
- Permiso `reports:read` (todo el equipo; ve solo sus clientes por RLS).

## Fase 4B — Servicios contratados e importación de datos

- **Servicios contratados** (`/servicios`, `server/modules/services`): catálogo de 10 servicios (publicaciones, guiones, copys, parrilla, videos, diseños, campañas, reportes, gestión, otro) con cantidad al mes por cliente (`client_services`, único por cliente + servicio + descripción). «Entregado» solo se calcula para lo que el sistema puede medir: **publicaciones** (calendario en PUBLICADO), **guiones, copys y parrillas** (contenidos del mes); los demás aparecen con «—» (no se inventa una medición). Los reportes incorporan «Contratado vs entregado». Permisos `services:read` (equipo) y `services:write` (ADMIN y ADMINISTRATIVO).
- **Importar datos** (`/importar`, solo ADMIN con `import:run`; `server/modules/import`): una **sola hoja de cálculo** con las columnas Cliente · Unidad de marca · Sección · Dato · Sucursal o ubicación · Valor · Fuente · Enlace · Notas. Se exporta a CSV (UTF-8; acepta coma, punto y coma o tabulador; las filas que empiezan con `#` son instrucciones) y se sube en dos pasos: **vista previa** (no cambia nada) y **cargar** (vuelve a planear todo desde cero; cada cambio es independiente y se puede repetir sin duplicar).
- **Secciones especiales:** «Ficha del cliente» (razón social, contacto, teléfono, correo, fecha de inicio), «Redes sociales» (una fila por cuenta) y «Servicios contratados» (solo el número al mes). El resto de secciones son las categorías del expediente.
- **Reglas del cargador:** (1) lo cargado queda «proporcionado por FOCUS»; (2) **precios, tarifas, promociones y presupuestos** (por categoría o por palabras del nombre) **nunca se confirman solos**: quedan pendientes de aprobación; (3) un dato **ya confirmado nunca se pisa**: si la hoja trae otro valor, se crea una **propuesta pendiente** (`supersedesId`); (4) un dato vacío o sin confirmar se llena; si el valor coincide, se confirma conservando su escritura original; (5) cuando un dato existe varias veces (por marca o sucursal) se exige precisarlo; (6) filas sin valor se ignoran y las erróneas se listan sin frenar el resto; (7) cada cambio queda en el historial del dato (`kb_entry_events`) y en la bitácora.
- **Plantilla** (`GET /api/importar/plantilla`, también con el estado actual): trae todos los clientes con lo que falta. **Un valor aún sin confirmar va en «Notas», no en «Valor»**, para que subir la hoja sin tocarla no confirme nada por accidente (probado: una hoja sin llenar da 0 cambios). Los dos datos «Paquetes contratados con FOCUS» y «Cantidades mensuales de videos y diseños» se llenan solos desde «Servicios contratados» (marcados como «sistema»).
- Migración `contracted_services`. Sin dependencias nuevas (lector de CSV propio).
