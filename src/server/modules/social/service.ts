import { z } from "zod";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";

export const SOCIAL_PLATFORMS = ["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "LINKEDIN", "X", "WHATSAPP", "OTRO"] as const;
export const SOCIAL_STATUSES = ["PENDIENTE", "CONFIRMADA", "RECHAZADA"] as const;

/** Usuario sin @, sin espacios y en minúsculas para comparar duplicados. Acepta que peguen la URL completa. */
export function normalizeHandle(raw: string) {
  let h = raw.trim();
  try {
    if (/^https?:\/\//i.test(h)) {
      const parts = new URL(h).pathname.split("/").filter(Boolean);
      h = parts.find((p) => !["in", "company", "channel", "user", "c", "pages", "profile.php"].includes(p.toLowerCase())) ?? parts.at(-1) ?? h;
    }
  } catch { /* se valida abajo */ }
  return h.replace(/^@+/, "").replace(/[/?#].*$/, "").trim().toLowerCase();
}

const httpUrl = z.string().trim().max(500).refine((v) => /^https?:\/\/\S+$/i.test(v), "El enlace debe empezar con http:// o https://");
const accountInput = z.object({
  clientId: z.uuid(),
  brandId: z.uuid().nullish().or(z.literal("")),
  platform: z.enum(SOCIAL_PLATFORMS),
  handle: z.string().trim().min(2, "Escribe el usuario de la cuenta").max(120),
  url: httpUrl.optional().or(z.literal("")),
  label: z.string().trim().max(120).optional(),
  managedBy: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});

/**
 * Registra una cuenta social. Quien puede aprobar (`social:approve`) la deja CONFIRMADA; los demás y los agentes
 * (`forcePending`) la dejan PENDIENTE: ningún hallazgo de un agente se vuelve dato confirmado sin una decisión humana.
 */
export async function createSocialAccount(actor: Actor, raw: unknown, opts: { forcePending?: boolean; source?: string; sourceUrl?: string } = {}) {
  assertCan(actor, "social:write");
  const i = accountInput.parse(raw);
  const handle = normalizeHandle(i.handle);
  if (handle.length < 2) throw new DomainError("Usuario inválido.");
  const confirmed = !opts.forcePending && actor.permissions.has("social:approve");
  return withTenant(actor.tenant, async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: i.clientId } }))) throw new NotFoundError("Cliente no encontrado.");
    if (i.brandId && !(await tx.brand.findFirst({ where: { id: i.brandId, clientId: i.clientId } }))) throw new DomainError("La unidad de marca no pertenece al cliente.");
    const dup = await tx.socialAccount.findUnique({ where: { clientId_platform_handle: { clientId: i.clientId, platform: i.platform, handle } } });
    if (dup) throw new DomainError(`Esta cuenta ya está registrada (${dup.status.toLowerCase()}).`);
    const a = await tx.socialAccount.create({
      data: {
        clientId: i.clientId, brandId: i.brandId || null, platform: i.platform, handle, url: i.url || null, label: i.label || null,
        managedBy: i.managedBy || null, notes: i.notes || null, source: opts.source ?? (confirmed ? "Proporcionada por FOCUS" : null), sourceUrl: opts.sourceUrl ?? null,
        status: confirmed ? "CONFIRMADA" : "PENDIENTE", ...(confirmed ? { approvedById: actor.userId, approvedAt: new Date() } : {}),
      },
    });
    await recordActivity(tx, { actorId: actor.userId, clientId: i.clientId, action: "social.created", entityType: "social_account", entityId: a.id, metadata: { platform: i.platform, status: a.status }, ip: actor.ip });
    return a;
  });
}

export async function decideSocialAccount(actor: Actor, id: string, decision: "CONFIRMADA" | "RECHAZADA") {
  assertCan(actor, "social:approve");
  return withTenant(actor.tenant, async (tx) => {
    const a = await tx.socialAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundError("Cuenta no encontrada.");
    await tx.socialAccount.update({ where: { id }, data: { status: decision, approvedById: actor.userId, approvedAt: new Date() } });
    await recordActivity(tx, { actorId: actor.userId, clientId: a.clientId, action: `social.${decision.toLowerCase()}`, entityType: "social_account", entityId: id, ip: actor.ip });
  });
}

export async function deleteSocialAccount(actor: Actor, id: string) {
  assertCan(actor, "social:approve"); // borrar un registro es decisión de quien aprueba
  return withTenant(actor.tenant, async (tx) => {
    const a = await tx.socialAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundError("Cuenta no encontrada.");
    await tx.socialAccount.delete({ where: { id } });
    await recordActivity(tx, { actorId: actor.userId, clientId: a.clientId, action: "social.deleted", entityType: "social_account", entityId: id, metadata: { platform: a.platform, handle: a.handle }, ip: actor.ip });
  });
}

export async function listSocialAccounts(actor: Actor, f: { clientId?: string; status?: string } = {}) {
  assertCan(actor, "social:read");
  return withTenant(actor.tenant, (tx) =>
    tx.socialAccount.findMany({
      where: { ...(f.clientId ? { clientId: f.clientId } : {}), ...(f.status ? { status: f.status } : {}) },
      include: { client: { select: { tradeName: true, slug: true } }, brand: { select: { name: true } } },
      orderBy: [{ client: { tradeName: "asc" } }, { platform: "asc" }, { handle: "asc" }], take: 500,
    }),
  );
}

export async function pendingSocialCount(actor: Actor) {
  assertCan(actor, "social:read");
  return withTenant(actor.tenant, (tx) => tx.socialAccount.count({ where: { status: "PENDIENTE" } }));
}
