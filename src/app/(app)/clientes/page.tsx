import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { listClients } from "@/server/modules/clients/service";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { ModalButton } from "@/components/ui/modal";
import { ClientStatusBadge } from "@/components/layout/status-badges";
import { Badge } from "@/components/ui/badge";
import { ClientForm } from "./client-form";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; estado?: string }> }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const sp = await searchParams;
  const clients = await listClients(actor, { q: sp.q, status: sp.estado });
  return (
    <div className="space-y-6">
      <PageHeader title={t("clients.title")} subtitle={`${clients.length}`}
        actions={actor.permissions.has("clients:write") ? <ModalButton label={t("clients.new")} title={t("clients.new")} icon={<Plus size={16} />}><ClientForm /></ModalButton> : null} />
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <tr><th className="px-5 py-3">{t("clients.tradeName")}</th><th className="px-3">{t("clients.sector")}</th><th className="px-3">{t("clients.brands")}</th><th className="px-3">{t("common.status")}</th></tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id} className="border-b border-border/60 last:border-0 hover:bg-surface-2/60">
                <td className="px-5 py-3"><Link href={`/clientes/${c.slug}`} className="font-medium hover:text-accent">{c.tradeName}</Link>{c.groupName ? <span className="ml-2 text-xs text-muted">{c.groupName}</span> : null}</td>
                <td className="px-3">{td(`sector.${c.sector}`)}{c.requiresProfessionalReview ? <Badge tone="warn" className="ml-2">⚕</Badge> : null}</td>
                <td className="px-3 text-muted">{c.brands.map((b) => b.name).join(", ")}</td>
                <td className="px-3"><ClientStatusBadge status={c.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
