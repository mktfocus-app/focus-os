import { Prisma } from "@prisma/client";
import { withTenant } from "../../db/tenant";
import { assertCan, DomainError, NotFoundError, type Actor } from "../../auth/actor";
import { recordActivity } from "../audit/service";
import { brandInput, clientInput, slugify, type BrandInput, type ClientInput } from "./schemas";

export async function listClients(actor: Actor, filters: { status?: string; q?: string } = {}) {
  assertCan(actor, "clients:read");
  return withTenant(actor.tenant, (tx) =>
    tx.client.findMany({
      where: {
        ...(filters.status ? { status: filters.status as never } : {}),
        ...(filters.q ? { tradeName: { contains: filters.q, mode: "insensitive" } } : {}),
      },
      include: { brands: { orderBy: { name: "asc" } } },
      orderBy: [{ groupName: "asc" }, { tradeName: "asc" }],
    }),
  );
}

/** Conteos para la lista de clientes: redes registradas, datos por validar y servicios contratados. */
export async function clientListCounts(actor: Actor, ids: string[]) {
  assertCan(actor, "clients:read");
  if (!ids.length) return new Map<string, { networks: number; pending: number; services: number }>();
  return withTenant(actor.tenant, async (tx) => {
    const [soc, kb, svc] = await Promise.all([
      tx.socialAccount.groupBy({ by: ["clientId"], where: { clientId: { in: ids } }, _count: true }),
      tx.kbEntry.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: "PENDIENTE_APROBACION" }, _count: true }),
      tx.clientService.groupBy({ by: ["clientId"], where: { clientId: { in: ids } }, _count: true }),
    ]);
    const m = <T extends { clientId: string; _count: number }>(rows: T[]) => new Map(rows.map((r) => [r.clientId, r._count]));
    const [a, b, c] = [m(soc), m(kb), m(svc)];
    return new Map(ids.map((id) => [id, { networks: a.get(id) ?? 0, pending: b.get(id) ?? 0, services: c.get(id) ?? 0 }]));
  });
}

export async function getClientBySlug(actor: Actor, slug: string) {
  assertCan(actor, "clients:read");
  const client = await withTenant(actor.tenant, (tx) =>
    tx.client.findUnique({ where: { slug }, include: { brands: { orderBy: { name: "asc" } } } }),
  );
  if (!client) throw new NotFoundError("Cliente no encontrado.");
  return client;
}

export async function createClient(actor: Actor, raw: unknown) {
  assertCan(actor, "clients:write");
  const input: ClientInput = clientInput.parse(raw);
  const slug = slugify(input.tradeName);
  try {
    return await withTenant(actor.tenant, async (tx) => {
      const client = await tx.client.create({
        data: {
          ...input,
          slug,
          contactName: input.contactName ?? null,
          legalName: input.legalName ?? null,
          groupName: input.groupName ?? null,
          contactPhone: input.contactPhone ?? null,
          contactEmail: input.contactEmail ?? null,
          startDate: input.startDate ?? null,
          summary: input.summary ?? null,
          brands: { create: { name: input.tradeName, slug, isPrimary: true } },
        },
      });
      await recordActivity(tx, {
        actorId: actor.userId, clientId: client.id, action: "client.created",
        entityType: "client", entityId: client.id, ip: actor.ip,
      });
      return client;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new DomainError("Ya existe un cliente con ese nombre comercial.");
    }
    throw e;
  }
}

export async function updateClient(actor: Actor, id: string, raw: unknown) {
  assertCan(actor, "clients:write");
  const input = clientInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const before = await tx.client.findUnique({ where: { id } });
    if (!before) throw new NotFoundError("Cliente no encontrado.");
    const { tradeName, ...rest } = input;
    const client = await tx.client.update({
      where: { id },
      data: {
        tradeName, // el slug NO cambia: las URLs y referencias se mantienen estables
        ...rest,
        legalName: rest.legalName ?? null, groupName: rest.groupName ?? null,
        contactName: rest.contactName ?? null, contactPhone: rest.contactPhone ?? null,
        contactEmail: rest.contactEmail ?? null, startDate: rest.startDate ?? null, summary: rest.summary ?? null,
      },
    });
    await recordActivity(tx, {
      actorId: actor.userId, clientId: id, action: "client.updated", entityType: "client", entityId: id,
      metadata: { fromStatus: before.status, toStatus: client.status }, ip: actor.ip,
    });
    return client;
  });
}

export async function addBrand(actor: Actor, clientId: string, raw: unknown) {
  assertCan(actor, "clients:write");
  const input: BrandInput = brandInput.parse(raw);
  return withTenant(actor.tenant, async (tx) => {
    const brand = await tx.brand.create({
      data: { clientId, name: input.name, slug: slugify(input.name), tagline: input.tagline ?? null, description: input.description ?? null },
    }).catch((e) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new DomainError("Ya existe una unidad de marca con ese nombre.");
      throw e;
    });
    await recordActivity(tx, { actorId: actor.userId, clientId, action: "brand.created", entityType: "brand", entityId: brand.id, ip: actor.ip });
    return brand;
  });
}

export async function clientActivity(actor: Actor, clientId: string, take = 40) {
  assertCan(actor, "clients:read");
  return withTenant(actor.tenant, (tx) =>
    tx.activityLog.findMany({ where: { clientId }, orderBy: { createdAt: "desc" }, take, include: { actor: { select: { name: true } } } }),
  );
}
