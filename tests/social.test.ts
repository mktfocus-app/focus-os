import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { createSocialAccount, decideSocialAccount, listSocialAccounts, normalizeHandle } from "@/server/modules/social/service";
import { buildClientContext } from "@/server/ai/context";
import { runCommand, getRun } from "@/server/ai/orchestrator";
import type { LlmClient, LlmRequest, LlmResponse } from "@/server/ai/llm";
import { ForbiddenError, NotFoundError } from "@/server/auth/actor";
import { actorFor, adminUserId, clientId } from "./helpers";

const admin = async () => actorFor("ADMIN", [], await adminUserId());
async function cleanup() {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'on', true)`;
    await tx.socialAccount.deleteMany({});
    await tx.agentRun.deleteMany({});
    await tx.activityLog.deleteMany({ where: { action: { not: { startsWith: "auth." } } } });
  });
}
beforeEach(cleanup);
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

function scripted(replies: LlmResponse[]) {
  let i = 0;
  const llm: LlmClient = { async complete(_req: LlmRequest) { return replies[Math.min(i++, replies.length - 1)]!; } };
  return llm;
}
const res = (content: LlmResponse["content"], stopReason: string): LlmResponse => ({ content, stopReason, model: "test-model", inputTokens: 10, outputTokens: 5 });
const use = (id: string, name: string, input: unknown) => res([{ type: "tool_use", id, name, input }], "tool_use");
const done = (t: string) => res([{ type: "text", text: t }], "end_turn");

describe("cuentas sociales", () => {
  it("normaliza usuarios: @, mayúsculas y enlaces completos", () => {
    expect(normalizeHandle("@PerfilAT.MTY")).toBe("perfilat.mty");
    expect(normalizeHandle("https://www.instagram.com/perfilat.mty/?hl=es")).toBe("perfilat.mty");
    expect(normalizeHandle("https://www.linkedin.com/company/perfilat")).toBe("perfilat");
  });

  it("un cliente puede tener muchas cuentas; el duplicado se rechaza aunque cambie @ o mayúsculas", async () => {
    const a = await admin();
    const cid = await clientId("perfilat-monterrey");
    await createSocialAccount(a, { clientId: cid, platform: "INSTAGRAM", handle: "perfilat.mty", label: "Cuenta principal" });
    await createSocialAccount(a, { clientId: cid, platform: "INSTAGRAM", handle: "perfilat.saltillo", label: "Sucursal Saltillo" });
    await createSocialAccount(a, { clientId: cid, platform: "FACEBOOK", handle: "perfilat.mty" }); // misma usuaria, otra red: permitido
    await expect(createSocialAccount(a, { clientId: cid, platform: "INSTAGRAM", handle: "@PerfilAT.MTY" })).rejects.toThrow(/ya está registrada/);
    await expect(createSocialAccount(a, { clientId: cid, platform: "INSTAGRAM", handle: "https://instagram.com/perfilat.mty" })).rejects.toThrow(/ya está registrada/);
    expect(await listSocialAccounts(a, { clientId: cid })).toHaveLength(3);
  });

  it("quien no puede aprobar solo propone (PENDIENTE); quien aprueba la deja CONFIRMADA; confirmar exige permiso", async () => {
    const a = await admin();
    const cid = await clientId("power-flag-elite");
    const community = actorFor("COMMUNITY", [cid], await adminUserId());
    const mine = await createSocialAccount(community, { clientId: cid, platform: "TIKTOK", handle: "powerflag" });
    expect(mine.status).toBe("PENDIENTE");
    const adm = await createSocialAccount(a, { clientId: cid, platform: "INSTAGRAM", handle: "powerflagelite" });
    expect(adm.status).toBe("CONFIRMADA");
    await expect(decideSocialAccount(community, mine.id, "CONFIRMADA")).rejects.toBeInstanceOf(ForbiddenError);
    await decideSocialAccount(a, mine.id, "CONFIRMADA");
    expect((await listSocialAccounts(a, { clientId: cid, status: "CONFIRMADA" }))).toHaveLength(2);
  });

  it("aislamiento: un usuario sin acceso al cliente no ve ni registra sus cuentas", async () => {
    const a = await admin();
    const cid = await clientId("power-flag-elite");
    await createSocialAccount(a, { clientId: cid, platform: "INSTAGRAM", handle: "powerflagelite" });
    const other = actorFor("COMMUNITY", [await clientId("balanc")], await adminUserId());
    expect(await listSocialAccounts(other)).toHaveLength(0);
    await expect(createSocialAccount(other, { clientId: cid, platform: "X", handle: "intruso" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("el Agente 0 propone cuentas que SIEMPRE quedan PENDIENTES (aunque el usuario sea admin) y otros agentes no tienen la herramienta", async () => {
    const a = await admin();
    const cid = await clientId("perfilat-kids");
    const llm = scripted([
      use("t1", "list_social_accounts", {}),
      use("t2", "propose_social_account", { platform: "INSTAGRAM", handle: "@perfilatkids", url: "https://www.instagram.com/perfilatkids", source: "Enlace en el sitio oficial", source_url: "https://example.com/kids", label: "Cuenta principal" }),
      done("Propuse 1 cuenta."),
    ]);
    const r = await runCommand(a, { instruction: "Busca las redes sociales del cliente", clientId: cid, agentKey: "investigacion" }, { llm });
    expect(r.status).toBe("COMPLETED");
    const rows = await listSocialAccounts(a, { clientId: cid });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "PENDIENTE", handle: "perfilatkids", approvedById: null });
    expect(rows[0]!.source).toMatch(/^Propuesta de Agente 0/);
    expect(rows[0]!.sourceUrl).toBe("https://example.com/kids");

    const llm2 = scripted([use("t1", "propose_social_account", { platform: "X", handle: "x", url: "https://x.com/xx", source: "s" }), done("ok")]);
    const r2 = await runCommand(a, { instruction: "Registra una cuenta de X", clientId: cid, agentKey: "creativo" }, { llm: llm2 });
    expect((await getRun(a, r2.runId)).toolCalls[0]!.error).toMatch(/no está disponible/);
  });

  it("el contexto de los agentes distingue cuentas confirmadas de las propuestas sin confirmar", async () => {
    const a = await admin();
    const cid = await clientId("power-flag-elite");
    await createSocialAccount(a, { clientId: cid, platform: "INSTAGRAM", handle: "powerflagelite", label: "Cuenta principal" });
    await createSocialAccount(a, { clientId: cid, platform: "TIKTOK", handle: "dudosa" }, { forcePending: true });
    const ctx = (await buildClientContext(a, cid))!.text;
    expect(ctx).toMatch(/CUENTAS SOCIALES CONFIRMADAS[\s\S]*INSTAGRAM: @powerflagelite \(Cuenta principal\)/);
    expect(ctx).toMatch(/SIN CONFIRMAR[^\n]*TIKTOK @dudosa/);
    expect(ctx.split("CUENTAS SOCIALES CONFIRMADAS")[1]!.split("DATOS NO CONFIRMADOS")[0]).not.toMatch(/- TIKTOK/);
  });
});
