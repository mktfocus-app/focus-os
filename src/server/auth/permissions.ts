/** Catálogo de permisos y roles del sistema. Fuente única para el seed y las comprobaciones. */
export const PERMISSIONS = {
  "app:access": "Acceder a la aplicación interna",
  "portal:access": "Acceder al portal de clientes",
  "dashboard:read": "Ver el dashboard",
  "clients:read": "Ver clientes",
  "clients:write": "Crear y editar clientes",
  "kb:read": "Consultar la base de conocimiento",
  "kb:write": "Proponer datos en la base de conocimiento",
  "kb:approve": "Aprobar/rechazar datos de la base de conocimiento",
  "projects:read": "Ver proyectos",
  "projects:write": "Crear y editar proyectos",
  "tasks:read": "Ver tareas",
  "tasks:write": "Crear y editar tareas",
  "users:read": "Ver usuarios",
  "users:write": "Administrar usuarios y permisos",
  "audit:read": "Consultar el registro de actividad",
  "agents:run": "Ejecutar instrucciones en el Centro de Comando IA",
  "agents:manage": "Pausar/reanudar agentes y la IA global",
  "content:read": "Ver contenidos generados",
  "content:write": "Crear y editar contenidos",
  "approvals:read": "Ver solicitudes de aprobación",
  "approvals:decide": "Aprobar o rechazar solicitudes (acción humana obligatoria)",
  "calendar:read": "Ver el calendario editorial",
  "calendar:write": "Planear y programar en el calendario editorial",
  "social:read": "Ver las cuentas sociales de los clientes",
  "social:write": "Registrar y editar cuentas sociales (sin aprobar)",
  "social:approve": "Confirmar o rechazar cuentas sociales propuestas",
  "library:read": "Ver y descargar archivos de la biblioteca digital",
  "library:write": "Subir archivos y enlaces a la biblioteca digital",
  "library:delete": "Eliminar archivos de la biblioteca digital",
  "reports:read": "Ver reportes internos por cliente y mes",
  "services:read": "Ver los servicios contratados por cliente",
  "services:write": "Definir y editar los servicios contratados por cliente",
  "import:run": "Importar datos de clientes desde una hoja de cálculo",
  "automations:read": "Ver automatizaciones y su historial",
  "automations:write": "Crear, pausar y borrar automatizaciones",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

const staffBase: PermissionKey[] = [
  "app:access", "dashboard:read", "clients:read", "kb:read", "kb:write",
  "projects:read", "tasks:read", "tasks:write", "agents:run", "content:read", "content:write",
  "approvals:read", "calendar:read", "calendar:write", "social:read", "social:write", "library:read", "library:write", "reports:read", "services:read",
];

export const ROLES: Record<string, { name: string; allClients: boolean; permissions: PermissionKey[] }> = {
  ADMIN: { name: "Administrador", allClients: true, permissions: Object.keys(PERMISSIONS) as PermissionKey[] },
  CREATIVO: { name: "Creativo", allClients: false, permissions: staffBase },
  PRODUCCION: { name: "Producción", allClients: false, permissions: staffBase },
  COMMUNITY: { name: "Community Manager", allClients: false, permissions: staffBase },
  ADMINISTRATIVO: {
    name: "Administrativo",
    allClients: false,
    permissions: [...staffBase, "projects:write", "users:read", "services:write"],
  },
  CLIENTE: { name: "Cliente (portal)", allClients: false, permissions: ["portal:access"] },
};
