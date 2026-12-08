import type { TenantContext } from "../db/tenant";
import type { PermissionKey } from "./permissions";

/** Quién ejecuta una operación. Todo servicio recibe un Actor; nunca consulta cookies directamente. */
export type Actor = {
  userId: string;
  name: string;
  email: string;
  roleKey: string;
  permissions: ReadonlySet<string>;
  tenant: TenantContext;
  ip?: string | null;
  /** true = el equipo debe tener verificación en dos pasos y este usuario aún no la configura: solo puede entrar a Configuración. */
  needs2faSetup?: boolean;
};

export class ForbiddenError extends Error {
  constructor(message = "No tienes permiso para realizar esta acción.") {
    super(message);
    this.name = "ForbiddenError";
  }
}
export class NotFoundError extends Error {
  constructor(message = "Registro no encontrado.") {
    super(message);
    this.name = "NotFoundError";
  }
}
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

export function can(actor: Actor, key: PermissionKey): boolean {
  return actor.permissions.has(key);
}
export function assertCan(actor: Actor, key: PermissionKey): void {
  if (!can(actor, key)) throw new ForbiddenError();
}
