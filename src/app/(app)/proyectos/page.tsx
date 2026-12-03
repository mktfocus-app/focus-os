import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { listProjects } from "@/server/modules/projects/service";
import { listClients } from "@/server/modules/clients/service";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { ModalButton } from "@/components/ui/modal";
import { Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { ProjectForm } from "./project-form";

export const metadata: Metadata = { title: "Proyectos" };
const TONE: Record<string, Tone> = { PLANEADO: "info", ACTIVO: "ok", PAUSADO: "warn", COMPLETADO: "neutral", CANCELADO: "danger" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ cliente?: string; estado?: string }> }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const sp = await searchParams;
  const [projects, clients] = await Promise.all([listProjects(actor, { clientId: sp.cliente || undefined, status: sp.estado || undefined }), listClients(actor)]);
  const canWrite = actor.permissions.has("projects:write");
  return (
    <div className="space-y-6">
      <PageHeader title={t("projects.title")} subtitle={String(projects.length)}
        actions={canWrite ? <ModalButton label={t("projects.new")} title={t("projects.new")} icon={<Plus size={16} />}><ProjectForm clients={clients} /></ModalButton> : null} />
      <form className="flex flex-wrap gap-3">
        <Select name="cliente" defaultValue={sp.cliente ?? ""} className="max-w-56"><option value="">{t("common.client")}: {t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select>
        <Select name="estado" defaultValue={sp.estado ?? ""} className="max-w-48"><option value="">{t("common.status")}: {t("common.all")}</option>{Object.keys(TONE).map((s) => <option key={s} value={s}>{td(`pstatus.${s}`)}</option>)}</Select>
        <Button type="submit" variant="secondary">{t("dash.apply")}</Button>
      </form>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-3">{t("projects.name")}</th><th className="px-3">{t("common.client")}</th><th className="px-3">{t("common.status")}</th><th className="px-3">{t("projects.due")}</th><th className="px-3">{t("projects.tasks")}</th><th /></tr></thead>
          <tbody>
            {projects.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-muted">{t("common.none")}</td></tr> : null}
            {projects.map((p) => (
              <tr key={p.id} className="border-b border-border/60 last:border-0">
                <td className="px-5 py-3 font-medium">{p.name}{p.brand ? <span className="block text-xs font-normal text-muted">{p.brand.name}</span> : null}</td>
                <td className="px-3"><Link className="hover:text-accent" href={`/clientes/${p.client.slug}`}>{p.client.tradeName}</Link></td>
                <td className="px-3"><Badge tone={TONE[p.status]}>{td(`pstatus.${p.status}`)}</Badge></td>
                <td className="px-3 text-muted">{formatDate(p.dueDate)}</td>
                <td className="px-3 text-muted">{p._count.tasks}</td>
                <td className="px-3 text-right">{canWrite ? <ModalButton size="sm" variant="ghost" label={t("common.edit")} title={p.name}><ProjectForm clients={clients} initial={p} /></ModalButton> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
