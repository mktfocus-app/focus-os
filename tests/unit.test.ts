import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { canTransition, createsCycle } from "@/server/modules/tasks/domain";
import { isUsableAsFact } from "@/server/modules/kb/domain";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { SEED_CLIENTS } from "../prisma/seed-data";

describe("contraseñas", () => {
  it("verifica correctas e incorrectas, y no repite hash", async () => {
    const h1 = await hashPassword("una-clave-larga-123");
    const h2 = await hashPassword("una-clave-larga-123");
    expect(h1).not.toBe(h2);
    expect(await verifyPassword("una-clave-larga-123", h1)).toBe(true);
    expect(await verifyPassword("otra", h1)).toBe(false);
  });
});

describe("tareas", () => {
  it("solo permite transiciones válidas", () => {
    expect(canTransition("PENDIENTE", "EN_PROCESO")).toBe(true);
    expect(canTransition("PENDIENTE", "COMPLETADA")).toBe(false);
    expect(canTransition("EN_REVISION", "APROBADA")).toBe(true);
  });
  it("detecta ciclos de dependencias", () => {
    const edges: Array<[string, string]> = [["B", "A"], ["C", "B"]]; // C→B→A
    expect(createsCycle(edges, "A", "C")).toBe(true);
    expect(createsCycle(edges, "A", "A")).toBe(true);
    expect(createsCycle(edges, "D", "C")).toBe(false);
  });
});

describe("base de conocimiento", () => {
  it("solo estados confirmados son afirmables", () => {
    expect(isUsableAsFact("PENDIENTE_APROBACION")).toBe(false);
    expect(isUsableAsFact("RECHAZADO")).toBe(false);
    expect(isUsableAsFact("DESACTUALIZADO")).toBe(false);
    expect(isUsableAsFact("PROPORCIONADO_POR_FOCUS")).toBe(true);
    expect(isUsableAsFact("CONFIRMADO_OFICIAL")).toBe(true);
  });
});

describe("idiomas", () => {
  it("inglés y español tienen las mismas claves sin vacíos", () => {
    expect(Object.keys(dictionaries.en).sort()).toEqual(Object.keys(dictionaries.es).sort());
    for (const d of Object.values(dictionaries)) for (const v of Object.values(d)) expect(v.length).toBeGreaterThan(0);
  });
});

describe("datos precargados", () => {
  it("son 8 clientes con slugs únicos", () => {
    expect(SEED_CLIENTS).toHaveLength(8);
    expect(new Set(SEED_CLIENTS.map((c) => c.slug)).size).toBe(8);
  });
  it("todo dato sin valor está pendiente de aprobación", () => {
    for (const c of SEED_CLIENTS) for (const e of c.entries) if (e.value === null) expect(e.status).toBe("PENDIENTE_APROBACION");
  });
  it("ningún dato pendiente o sensible se marca como confirmado", () => {
    for (const c of SEED_CLIENTS) for (const e of c.entries) {
      if (e.isSensitive && e.value === null) expect(e.status).toBe("PENDIENTE_APROBACION");
    }
  });
  it("los clientes de salud exigen revisión profesional", () => {
    for (const c of SEED_CLIENTS.filter((x) => x.sector === "HEALTH")) expect(c.requiresProfessionalReview).toBe(true);
  });
  it("Power Flag Elite tiene dos unidades de marca", () => {
    expect(SEED_CLIENTS.find((c) => c.slug === "power-flag-elite")!.brands.map((b) => b.name)).toEqual(["Power Flag Elite", "Super Star Elite"]);
  });
});
