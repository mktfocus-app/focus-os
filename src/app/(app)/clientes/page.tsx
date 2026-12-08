import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { clientListCounts, listClients } from "@/server/modules/clients/service";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { ModalButton } from "@/components/ui/modal";
import { ClientStatusBadge } from "@/components/layout/status-badges";
import { Badge } from "@/components/ui/badge";
import { ClientForm } from "./client-form";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; estado?: string }> }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const sp = await searchParams;
  const clients = await listClients(actor, { q: sp.q?.trim() || undefined, status: sp.estado || undefined });
  const counts = await clientListCounts(actor, clients.map((c) => c.id));
  const filtered = !!(sp.q || sp.estado);
  return (
    <div className="space-y-6">
      <PageHeader title={t("clients.title")} subtitle={`${clients.length} ${t("clients.count")}`}
        actions={actor.permissions.has("clients:write") ? <ModalButton label={t("clients.new")} title={t("clients.new")} icon={<Plus size={16} />}><ClientForm /></ModalButton> : null} />
      <form className="flex flex-wrap items-center gap-2" role="search">
        <Input name="q" defaultValue={sp.q ?? ""} placeholder={t("clients.searchPh")} aria-label={t("common.search")} className="max-w-xs" />
        <Select name="estado" defaultValue={sp.estado ?? ""} aria-label={t("common.status")} className="w-auto">
          <option value="">{t("common.all")}</option>
          {["ACTIVE", "PAUSED", "PROSPECT", "ARCHIVED"].map((s) => <option key={s} value={s}>{td(`status.${s}`)}</option>)}
        </Select>
        <Button type="submit" size="sm">{t("clients.filter")}</Button>
        {filtered ? <Link href="/clientes" className="inline-flex h-8 items-center rounded-lg px-3 text-sm text-muted hover:bg-surface-2">{t("clients.clear")}</Link> : null}
      </form>
      <Card className="overflow-x-auto">
        {clients.length === 0 ? <p className="px-5 py-10 text-center text-sm text-muted">{filtered ? t("clients.emptyFiltered") : t("clients.empty")}</p> : (
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-5 py-3">{t("clients.tradeName")}</th>
              <th className="hidden px-3 md:table-cell">{t("clients.sector")}</th>
              <th className="hidden px-3 lg:table-cell">{t("clients.brands")}</th>
              <th className="hidden px-3 sm:table-cell">{t("clients.networks")}</th>
              <th className="px-3">{t("clients.pendingData")}</th>
              <th className="hidden px-3 sm:table-cell">{t("clients.servicesCol")}</th>
              <th className="px-3">{t("common.status")}</th>
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => {
              const k = counts.get(c.id) ?? { networks: 0, pending: 0, services: 0 };
              return (
                <tr key={c.id} className="border-b border-border/60 last:border-0 hover:bg-surface-2/60">
                  <td className="px-5 py-3"><Link href={`/clientes/${c.slug}`} className="font-medium hover:text-accent">{c.tradeName}</Link>{c.groupName ? <span className="ml-2 text-xs text-muted">{c.groupName}</span> : null}</td>
                  <td className="hidden px-3 md:table-cell">{td(`sector.${c.sector}`)}{c.requiresProfessionalReview ? <Badge tone="warn" className="ml-2">⚕</Badge> : null}</td>
                  <td className="hidden px-3 text-muted lg:table-cell">{c.brands.map((b) => b.name).join(", ")}</td>
                  <td className="hidden px-3 tabular-nums sm:table-cell">{k.networks || <span className="text-warn">{t("clients.none")}</span>}</td>
                  <td className="px-3"><Badge tone={k.pending ? "warn" : "ok"}>{k.pending}</Badge></td>
                  <td className="hidden px-3 tabular-nums sm:table-cell">{k.services || <span className="text-warn">{t("clients.none")}</span>}</td>
                  <td className="px-3"><ClientStatusBadge status={c.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        )}
      </Card>
    </div>
  );
}
