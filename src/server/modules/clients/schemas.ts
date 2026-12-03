import { z } from "zod";

const optText = (max = 500) =>
  z.string().trim().max(max).transform((v) => (v === "" ? null : v)).nullable().optional();

export const clientInput = z.object({
  tradeName: z.string().trim().min(2, "El nombre comercial es obligatorio").max(120),
  legalName: optText(200),
  groupName: optText(120),
  sector: z.enum(["HEALTH", "SPORTS", "ENTERTAINMENT", "AUTOMOTIVE", "FINANCIAL_ADVISORY", "OTHER"]),
  status: z.enum(["ACTIVE", "PAUSED", "PROSPECT", "ARCHIVED"]).default("ACTIVE"),
  requiresProfessionalReview: z.coerce.boolean().default(false),
  contactName: optText(120),
  contactPhone: optText(40),
  contactEmail: z.union([z.literal(""), z.email("Correo inválido")]).transform((v) => v || null).nullable().optional(),
  startDate: z.union([z.literal(""), z.coerce.date()]).transform((v) => (v === "" ? null : v)).nullable().optional(),
  summary: optText(2000),
});
export type ClientInput = z.infer<typeof clientInput>;

export const brandInput = z.object({
  name: z.string().trim().min(2).max(100),
  tagline: optText(200),
  description: optText(1000),
});
export type BrandInput = z.infer<typeof brandInput>;

export const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
