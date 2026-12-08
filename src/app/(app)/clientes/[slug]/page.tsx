import Link from "next/link";
import { notFound } from "next/navigation";
import type { KbCategory, KbStatus } from "@prisma/client";
import { ExternalLink, ShieldAlert, Stethoscope } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { NotFoundError } from "@/server/auth/actor";
import { clientActivity, getClientBySlug } from "@/server/modules/clients/service";
import { listKb, pendingValidation } from "@/server/modules/kb/service";
import { listProjects } from "@/server/modules/projects/service";
import { listTasks } from "@/server/modules/tasks/service";
import { getT } from "@/lib/i18n/server";
import { cn, formatDate, taskCode } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ModalButton } from "@/components/ui/modal";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ClientStatusBadge, KbStatusBadge, PriorityBadge } from "@/components/layout/status-badges";
import { ClientForm } from "../client-form";
import { AddKbEntry, EditKbEntry, MarkOutdated, ValidationActions } from "./kb-actions";
import { addBrandAction } from "@/app/actions/clients";
import { CATEGORIES } from "@/server/modules/kb/schemas";

type SP = { tab?: string; status?: string; cat?: string; brand?: string; q?: string };
const TABS = ["resumen", "kb", "pendientes", "proyectos", "tareas", "actividad"] as const;

export default async function ClientPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const { slug } = await params;
  const sp = await searchParams;
  const client = await getClientBySlug(actor, slug).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "resumen";
  const pend = await pendingValidation(actor, client.id);
  const canApprove = actor.permissions.has("kb:approve");

  const tabLabel: Record<string, string> = {
    resumen: t("clients.tab.summary"), kb: t("clients.tab.kb"), pendientes: `${t("clients.tab.pending")} (${pend.length})`,
    proyectos: t("clients.tab.projects"), tareas: t("clients.tab.tasks"), actividad: t("clients.tab.activity"),
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={client.tradeName}
        subtitle={[client.groupName, td(`sector.${client.sector}`)].filter(Boolean).join(" · ")}
        actions={<>
          <ClientStatusBadge status={client.status} />
          {client.requiresProfessionalReview ? <Badge tone="warn"><Stethoscope size={12} className="mr-1" />Revisión profesional</Badge> : null}
          {actor.permissions.has("clients:write") ? <ModalButton variant="secondary" size="sm" label={t("common.edit")} title={t("common.edit")}><ClientForm initial={client} /></ModalButton> : null}
        </>}
      />
      <p className="flex items-center gap-2 text-xs text-muted"><ShieldAlert size={14} />{t("clients.isolation")}</p>

      <nav className="flex gap-1 overflow-x-auto border-b border-border" aria-label="Secciones del expediente">
        {TABS.map((k) => (
          <Link key={k} href={`/clientes/${slug}?tab=${k}`} aria-current={tab === k ? "page" : undefined}
            className={cn("whitespace-nowrap border-b-2 px-4 py-2.5 text-sm", tab === k ? "border-accent text-accent" : "border-transparent text-muted hover:text-foreground")}>{tabLabel[k]}</Link>
        ))}
      </nav>

      {tab === "resumen" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>{t("clients.tab.summary")}</CardTitle></CardHeader>
            <CardBody className="space-y-3 text-sm">
              <p className="whitespace-pre-line">{client.summary ?? "—"}</p>
              <dl className="grid gap-3 sm:grid-cols-2">
                {[[t("clients.legalName"), client.legalName], [t("clients.contact"), client.contactName], [t("clients.phone"), client.contactPhone], [t("clients.email"), client.contactEmail], [t("clients.startDate"), client.startDate ? formatDate(client.startDate) : null]].map(([k, v]) => (
                  <div key={k as string}><dt className="text-xs text-muted">{k}</dt><dd>{v || <span className="text-warn">—</span>}</dd></div>
                ))}
              </dl>
              <p className="text-xs text-muted">{pend.length} {t("kb.pendingCount")} · <Link className="text-accent" href={`/clientes/${slug}?tab=pendientes`}>{t("clients.tab.pending")}</Link></p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("clients.brands")}</CardTitle>
              {actor.permissions.has("clients:write") ? (
                <ModalButton size="sm" variant="secondary" label="+" title={t("clients.addBrand")}>
                  <ActionForm action={addBrandAction.bind(null, client.id)}>
                    <Field label={t("projects.name")}><Input name="name" required /></Field>
                    <Field label="Tagline"><Input name="tagline" /></Field>
                    <Field label={t("projects.description")}><Textarea name="description" /></Field>
                  </ActionForm>
                </ModalButton>
              ) : null}
            </CardHeader>
            <CardBody className="space-y-3 text-sm">
              {client.brands.map((b) => (
                <div key={b.id}><p className="font-medium">{b.name}</p>{b.tagline ? <p className="text-xs text-muted">“{b.tagline}”</p> : null}{b.description ? <p className="text-xs text-muted">{b.description}</p> : null}</div>
              ))}
            </CardBody>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>{t("clients.shortcuts")}</CardTitle></CardHeader>
            <CardBody className="flex flex-wrap gap-2 text-sm">
              {([
                ["social:read", `/integraciones?cliente=${client.id}`, t("nav.integrations")],
                ["calendar:read", `/calendario?cliente=${client.id}`, t("nav.calendar")],
                ["library:read", `/biblioteca?cliente=${client.id}`, t("nav.library")],
                ["reports:read", `/reportes?cliente=${client.id}`, t("nav.reports")],
              ] as const).filter(([perm]) => actor.permissions.has(perm)).map(([, href, label]) => (
                <Link key={href} href={href} className="rounded-lg border border-border px-3 py-1.5 text-muted transition-colors hover:border-accent/60 hover:text-foreground">{label} →</Link>
              ))}
            </CardBody>
          </Card>
        </div>
      ) : null}

      {tab === "kb" ? <KbTab clientId={client.id} brands={client.brands} sp={sp} canWrite={actor.permissions.has("kb:write")} canApprove={canApprove} /> : null}

      {tab === "pendientes" ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">{t("kb.rule")}</p>
          {pend.length === 0 ? <Card><CardBody className="text-sm text-muted">{t("kb.noPending")}</CardBody></Card> : null}
          {pend.map((e) => (
            <Card key={e.id}>
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{e.field}{e.isSensitive ? <Badge tone="danger" className="ml-2">$</Badge> : null}</p>
                    <p className="text-xs text-muted">{e.category.replaceAll("_", " ")}{e.brand ? ` · ${e.brand.name}` : ""}{e.location ? ` · ${e.location}` : ""}</p>
                  </div>
                  <KbStatusBadge status={e.status} />
                </div>
                <p className={cn("text-sm", !e.value && "italic text-warn")}>{e.value ?? t("kb.empty")}</p>
                {e.validationNote ? <p className="text-xs text-muted">{e.validationNote}</p> : null}
                <p className="text-xs text-muted">{e.source}{e.sourceUrl ? <> · <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent">URL <ExternalLink size={11} /></a></> : null}</p>
                {e.events.length ? <p className="text-xs text-muted/80">{t("kb.history")}: {e.events.map((ev) => `${ev.action}${ev.actor ? ` (${ev.actor.name})` : ""}`).join(" → ")}</p> : null}
                <ValidationActions entry={e} canApprove={canApprove} />
              </CardBody>
            </Card>
          ))}
        </div>
      ) : null}

      {tab === "proyectos" ? <ProjectsTab clientId={client.id} /> : null}
      {tab === "tareas" ? <TasksTab clientId={client.id} /> : null}
      {tab === "actividad" ? <ActivityTab clientId={client.id} /> : null}
    </div>
  );
}

async function KbTab({ clientId, brands, sp, canWrite, canApprove }: { clientId: string; brands: { id: string; name: string }[]; sp: SP; canWrite: boolean; canApprove: boolean }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const entries = await listKb(actor, clientId, { status: (sp.status as KbStatus) || undefined, category: (sp.cat as KbCategory) || undefined, brandId: sp.brand || undefined, q: sp.q || undefined });
  const statuses: KbStatus[] = ["CONFIRMADO_OFICIAL", "CONFIRMADO_SECUNDARIO", "PROPORCIONADO_POR_FOCUS", "PENDIENTE_APROBACION", "RECHAZADO", "DESACTUALIZADO"];
  return (
    <div className="space-y-4">
      <Card><CardBody>
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input type="hidden" name="tab" value="kb" />
          <Field label={t("common.search")}><Input name="q" defaultValue={sp.q ?? ""} /></Field>
          <Field label={t("common.status")}><Select name="status" defaultValue={sp.status ?? ""}><option value="">{t("common.all")}</option>{statuses.map((s) => <option key={s} value={s}>{td(`kb.status.${s}`)}</option>)}</Select></Field>
          <Field label={t("kb.category")}><Select name="cat" defaultValue={sp.cat ?? ""}><option value="">{t("common.all")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c.replaceAll("_", " ")}</option>)}</Select></Field>
          <Field label={t("kb.brand")}><Select name="brand" defaultValue={sp.brand ?? ""}><option value="">{t("common.all")}</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
          <div className="flex items-end gap-2">
            <button className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg" type="submit">{t("common.search").replace("…", "")}</button>
          </div>
        </form>
        {canWrite ? <div className="mt-4 border-t border-border pt-4"><AddKbEntry clientId={clientId} brands={brands} /></div> : null}
      </CardBody></Card>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[60rem] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <tr><th className="px-5 py-3">{t("kb.category")}</th><th className="px-3">{t("kb.field")}</th><th className="px-3">{t("kb.value")}</th><th className="px-3">{t("kb.source")}</th><th className="px-3">{t("common.status")}</th><th className="px-3">{t("kb.approvedBy")}</th><th className="px-3" /></tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-b border-border/60 align-top last:border-0">
                <td className="px-5 py-3 text-xs text-muted">{e.category.replaceAll("_", " ")}</td>
                <td className="px-3 py-3 font-medium">{e.field}{e.brand ? <span className="block text-xs font-normal text-muted">{e.brand.name}</span> : null}{e.location ? <span className="block text-xs font-normal text-muted">{e.location}</span> : null}</td>
                <td className={cn("max-w-md px-3 py-3", !e.value && "italic text-warn")}>{e.value ?? t("kb.empty")}</td>
                <td className="px-3 py-3 text-xs text-muted">{e.source}{e.sourceUrl ? <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer" className="ml-1 text-accent">↗</a> : null}</td>
                <td className="px-3 py-3"><KbStatusBadge status={e.status} /></td>
                <td className="px-3 py-3 text-xs text-muted">{e.approvedAt ? formatDate(e.approvedAt) : "—"}</td>
                <td className="px-3 py-3"><div className="flex gap-1">{canWrite ? <EditKbEntry entry={e} /> : null}{canApprove && !["PENDIENTE_APROBACION", "RECHAZADO", "DESACTUALIZADO"].includes(e.status) ? <MarkOutdated id={e.id} label="Desactualizado" /> : null}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

async function ProjectsTab({ clientId }: { clientId: string }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const projects = await listProjects(actor, { clientId });
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-sm"><tbody>
        {projects.length === 0 ? <tr><td className="p-5 text-muted">{t("common.none")}</td></tr> : null}
        {projects.map((p) => <tr key={p.id} className="border-b border-border/60 last:border-0"><td className="px-5 py-3 font-medium">{p.name}</td><td className="px-3 text-muted">{p.brand?.name ?? ""}</td><td className="px-3">{td(`pstatus.${p.status}`)}</td><td className="px-3 text-muted">{formatDate(p.dueDate)}</td><td className="px-3 text-muted">{p._count.tasks} {t("projects.tasks").toLowerCase()}</td></tr>)}
      </tbody></table>
    </Card>
  );
}

async function TasksTab({ clientId }: { clientId: string }) {
  const actor = await requireActor();
  const { t, td } = await getT();
  const tasks = await listTasks(actor, { clientId });
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm"><tbody>
        {tasks.length === 0 ? <tr><td className="p-5 text-muted">{t("tasks.empty")}</td></tr> : null}
        {tasks.map((x) => <tr key={x.id} className="border-b border-border/60 last:border-0"><td className="px-5 py-3 text-xs text-muted">{taskCode(x.number)}</td><td className="px-3 font-medium">{x.title}</td><td className="px-3">{td(`tstatus.${x.status}`)}</td><td className="px-3"><PriorityBadge priority={x.priority} /></td><td className="px-3 text-muted">{x.assignee?.name ?? t("tasks.unassigned")}</td><td className="px-3 text-muted">{formatDate(x.dueDate)}</td></tr>)}
      </tbody></table>
    </Card>
  );
}

async function ActivityTab({ clientId }: { clientId: string }) {
  const actor = await requireActor();
  const { t } = await getT();
  const logs = await clientActivity(actor, clientId);
  return (
    <Card><CardBody className="space-y-2 text-sm">
      {logs.length === 0 ? <p className="text-muted">{t("common.none")}</p> : null}
      {logs.map((l) => <div key={l.id} className="flex flex-wrap justify-between gap-2 border-b border-border/50 pb-2 last:border-0"><span><code className="text-xs text-accent">{l.action}</code> <span className="text-muted">{l.actor?.name ?? "—"}</span></span><span className="text-xs text-muted">{formatDate(l.createdAt)}</span></div>)}
    </CardBody></Card>
  );
}
