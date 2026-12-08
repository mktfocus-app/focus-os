import { BarChart3, BookOpen, Bot, Boxes, Building2, Calendar, CheckSquare, Clapperboard, FileBarChart, FileUp, FolderKanban, Handshake, Layers, LayoutDashboard, LifeBuoy, Megaphone, Plug, Settings, ShieldCheck, Sparkles, Users, Wallet, Workflow, type LucideIcon } from "lucide-react";
import type { DictKey } from "@/lib/i18n/dictionaries";
import type { PermissionKey } from "@/server/auth/permissions";

export type NavItem = { key: string; label: DictKey; href: string; icon: LucideIcon; phase?: 2 | 3 | 4 | 5; permission?: PermissionKey };

/** 19 secciones del menú. Las de fases futuras llevan `phase` y abren una página honesta de "módulo programado". */
export const NAV: NavItem[] = [
  { key: "dashboard", label: "nav.dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard:read" },
  { key: "command", label: "nav.command", href: "/comando", icon: Sparkles, permission: "agents:run" },
  { key: "clients", label: "nav.clients", href: "/clientes", icon: Building2, permission: "clients:read" },
  { key: "services", label: "nav.services", href: "/servicios", icon: Boxes, permission: "services:read" },
  { key: "projects", label: "nav.projects", href: "/proyectos", icon: FolderKanban, permission: "projects:read" },
  { key: "departments", label: "nav.departments", href: "/departamentos", icon: Layers, permission: "dashboard:read" },
  { key: "agents", label: "nav.agents", href: "/agentes", icon: Bot, permission: "agents:run" },
  { key: "tasks", label: "nav.tasks", href: "/tareas", icon: CheckSquare, permission: "tasks:read" },
  { key: "content", label: "nav.content", href: "/contenidos", icon: Clapperboard, permission: "content:read" },
  { key: "calendar", label: "nav.calendar", href: "/calendario", icon: Calendar, permission: "calendar:read" },
  { key: "approvals", label: "nav.approvals", href: "/aprobaciones", icon: ShieldCheck, permission: "approvals:read" },
  { key: "ads", label: "nav.ads", href: "/m/ads", icon: Megaphone, phase: 3 },
  { key: "reports", label: "nav.reports", href: "/reportes", icon: FileBarChart, permission: "reports:read" },
  { key: "finance", label: "nav.finance", href: "/m/finance", icon: Wallet, phase: 4 },
  { key: "crm", label: "nav.crm", href: "/m/crm", icon: Handshake, phase: 4 },
  { key: "library", label: "nav.library", href: "/biblioteca", icon: BookOpen, permission: "library:read" },
  { key: "integrations", label: "nav.integrations", href: "/integraciones", icon: Plug, permission: "social:read" },
  { key: "automations", label: "nav.automations", href: "/automatizaciones", icon: Workflow, permission: "automations:read" },
  { key: "users", label: "nav.users", href: "/usuarios", icon: Users, permission: "users:read" },
  { key: "import", label: "nav.import", href: "/importar", icon: FileUp, permission: "import:run" },
  { key: "settings", label: "nav.settings", href: "/configuracion", icon: Settings },
  { key: "help", label: "nav.help", href: "/ayuda", icon: LifeBuoy },
];
export const PLACEHOLDERS = Object.fromEntries(NAV.filter((n) => n.phase).map((n) => [n.key, n]));
export { BarChart3 };
