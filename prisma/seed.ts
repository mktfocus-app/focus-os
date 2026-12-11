import { PrismaClient } from "@prisma/client";
import { PERMISSIONS, ROLES } from "../src/server/auth/permissions";
import { hashPassword, MIN_PASSWORD_LENGTH } from "../src/server/auth/password";
import { SEED_CLIENTS } from "./seed-data";
import { SEED_SOCIAL, SOCIAL_SOURCE } from "./seed-data/social";
import { AGENT_LIST } from "../src/server/ai/agents";

// El seed usa el rol propietario (DIRECT_URL) y fija contexto no restringido en cada transacción.
const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL });

async function main() {
  // 1) Permisos y roles (idempotente)
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await db.permission.upsert({ where: { key }, update: { description }, create: { key, description } });
  }
  for (const [key, def] of Object.entries(ROLES)) {
    const role = await db.role.upsert({ where: { key }, update: { name: def.name, allClients: def.allClients }, create: { key, name: def.name, allClients: def.allClients } });
    const perms = await db.permission.findMany({ where: { key: { in: def.permissions } } });
    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    await db.rolePermission.createMany({ data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })) });
  }

  // 2) Departamentos
  const depts = [["INVESTIGACION", "Investigación y Conocimiento de Marca"], ["CREATIVO", "Creativo"], ["PRODUCCION", "Edición y Diseño"], ["COMMUNITY", "Community Management"], ["ADMINISTRACION", "Administración"]] as const;
  for (const [key, name] of depts) await db.department.upsert({ where: { key }, update: { name }, create: { key, name } });

  // 2b) Agentes y sus especialidades (no cambia el estado de pausa si ya existen)
  for (const a of AGENT_LIST) {
    const dept = await db.department.findUniqueOrThrow({ where: { key: a.department } });
    const agent = await db.agent.upsert({
      where: { key: a.key }, update: { name: a.name, description: a.description, departmentId: dept.id },
      create: { key: a.key, name: a.name, description: a.description, departmentId: dept.id },
    });
    for (const sk of a.skills) {
      await db.agentSkill.upsert({ where: { agentId_key: { agentId: agent.id, key: sk.key } }, update: { name: sk.name, description: sk.description }, create: { agentId: agent.id, key: sk.key, name: sk.name, description: sk.description } });
    }
  }

  // 3) Administrador inicial (sin contraseña por defecto)
  const email = (process.env.SEED_ADMIN_EMAIL ?? "").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "";
  if (!email || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Define SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD (mínimo ${MIN_PASSWORD_LENGTH} caracteres) en .env`);
  }
  const adminRole = await db.role.findUniqueOrThrow({ where: { key: "ADMIN" } });
  const existing = await db.user.findUnique({ where: { email } });
  if (!existing) {
    await db.user.create({ data: { email, name: process.env.SEED_ADMIN_NAME ?? "Administrador", roleId: adminRole.id, passwordHash: await hashPassword(password) } });
    console.log(`Administrador creado: ${email}`);
  } else console.log(`Administrador ya existía: ${email} (contraseña sin cambios)`);

  // 4) Ocho expedientes con su base de conocimiento. No sobrescribe expedientes existentes.
  for (const c of SEED_CLIENTS) {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
      const found = await tx.client.findUnique({ where: { slug: c.slug } });
      if (found) { console.log(`= ${c.tradeName}: ya existe, sin cambios`); return; }
      const client = await tx.client.create({
        data: {
          slug: c.slug, tradeName: c.tradeName, groupName: c.groupName ?? null, sector: c.sector, status: "ACTIVE",
          requiresProfessionalReview: c.requiresProfessionalReview, summary: c.summary,
          brands: { create: c.brands.map((b) => ({ name: b.name, slug: b.slug, tagline: b.tagline ?? null, description: b.description ?? null, isPrimary: b.isPrimary ?? false })) },
        },
        include: { brands: true },
      });
      const brandId = (name?: string) => client.brands.find((b) => b.name === name)?.id ?? null;
      for (const e of c.entries) {
        const entry = await tx.kbEntry.create({
          data: {
            clientId: client.id, brandId: brandId(e.brand), category: e.category, field: e.field, value: e.value, location: e.location ?? null,
            source: e.source, sourceUrl: e.sourceUrl ?? null, verificationType: e.verificationType, status: e.status, isSensitive: e.isSensitive ?? false,
            validationNote: e.status === "PENDIENTE_APROBACION" ? (e.note ?? "Pendiente de validación.") : (e.note ?? null),
            approvedAt: e.status === "PENDIENTE_APROBACION" ? null : new Date(),
          },
        });
        await tx.kbEntryEvent.create({ data: { entryId: entry.id, clientId: client.id, action: "CREADO", note: "Precarga inicial (seed) desde el anexo maestro de FOCUS.", after: { status: e.status } } });
      }
      const pend = c.entries.filter((e) => e.status === "PENDIENTE_APROBACION").length;
      console.log(`+ ${c.tradeName}: ${c.entries.length} datos (${pend} pendientes de validación)`);
    }, { timeout: 60000 });
  }

  // 5) Cuentas sociales proporcionadas por FOCUS (idempotente: solo crea las que faltan, no pisa ediciones)
  for (const a of SEED_SOCIAL) {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
      const client = await tx.client.findUnique({ where: { slug: a.client } });
      if (!client) { console.log(`! Cuenta ${a.platform} ${a.handle}: no existe el cliente ${a.client}`); return; }
      const handle = a.handle.toLowerCase();
      const found = await tx.socialAccount.findUnique({ where: { clientId_platform_handle: { clientId: client.id, platform: a.platform, handle } } });
      if (found) return;
      await tx.socialAccount.create({
        data: {
          clientId: client.id, platform: a.platform, handle, label: a.label, notes: a.notes ?? null, source: SOCIAL_SOURCE, status: "CONFIRMADA", approvedAt: new Date(),
          url: a.platform === "INSTAGRAM" ? `https://www.instagram.com/${handle}/` : a.platform === "TIKTOK" ? `https://www.tiktok.com/@${handle}` : null,
        },
      });
      console.log(`+ Cuenta ${a.platform} @${handle} → ${client.tradeName}`);
    });
  }
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
