import type { Metadata } from "next";
import { FileText, Image as ImageIcon, Link2, File } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { listClients } from "@/server/modules/clients/service";
import { ASSET_KINDS, libraryUsage, listAssets } from "@/server/modules/library/service";
import { humanSize, maxClientBytes } from "@/server/modules/library/files";
import { withTenant } from "@/server/db/tenant";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { UploadForm } from "./upload-form";
import { DeleteButton } from "./delete-button";

export const metadata: Metadata = { title: "Biblioteca Digital" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ cliente?: string; tipo?: string }> }) {
  const actor = await requireActor();
  const { t, locale } = await getT();
  const sp = await searchParams;
  const [assets, clients, usage] = await Promise.all([listAssets(actor, { clientId: sp.cliente || undefined, kind: sp.tipo || undefined }), listClients(actor), libraryUsage(actor)]);
  const brands = await withTenant(actor.tenant, (tx) => tx.brand.findMany({ select: { id: true, name: true, clientId: true }, orderBy: { name: "asc" } }));
  const canWrite = actor.permissions.has("library:write"), canDelete = actor.permissions.has("library:delete");
  const loc = locale === "es" ? "es-MX" : "en-US";
  const u = sp.cliente ? usage.get(sp.cliente) : undefined;
  return (
    <div className="space-y-6">
      <PageHeader title={t("lib.title")} subtitle={t("lib.subtitle")}
        actions={canWrite && clients.length ? <UploadForm kinds={[...ASSET_KINDS]} clients={clients.map((c) => ({ id: c.id, tradeName: c.tradeName, brands: brands.filter((b) => b.clientId === c.id).map((b) => ({ id: b.id, name: b.name })) }))} /> : null} />
      <Card><CardBody>
        <form className="grid gap-3 sm:grid-cols-3">
          <Field label={t("common.client")}><Select name="cliente" defaultValue={sp.cliente ?? ""}><option value="">{t("common.all")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
          <Field label={t("lib.kind")}><Select name="tipo" defaultValue={sp.tipo ?? ""}><option value="">{t("common.all")}</option>{ASSET_KINDS.map((k) => <option key={k} value={k}>{t(`lib.kind.${k}` as never)}</option>)}</Select></Field>
          <div className="flex items-end"><Button type="submit" variant="secondary">{t("dash.apply")}</Button></div>
        </form>
        {sp.cliente ? <p className="mt-3 text-xs text-muted">{t("lib.usage")}: {humanSize(u?.bytes ?? 0)} / {humanSize(maxClientBytes())} · {u?.files ?? 0} {t("lib.files")}</p> : null}
      </CardBody></Card>
      {assets.length === 0 ? <p className="text-sm text-muted">{t("lib.none")}</p> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {assets.map((a) => {
            const isLink = a.storagePath === "link", isImage = !!a.mimeType?.startsWith("image/");
            const Icon = isLink ? Link2 : isImage ? ImageIcon : a.mimeType === "application/pdf" ? FileText : File;
            return (
              <Card key={a.id}><CardBody className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- la imagen sale de una ruta autenticada; el optimizador de Next no enviaría la sesión */}
                {isImage ? <a href={`/api/biblioteca/${a.id}`} target="_blank" rel="noopener noreferrer"><img src={`/api/biblioteca/${a.id}`} alt={a.name} loading="lazy" className="h-36 w-full rounded-lg border border-border bg-surface-2 object-contain" /></a>
                  : <div className="grid h-36 place-items-center rounded-lg border border-border bg-surface-2 text-muted"><Icon size={36} /></div>}
                <p className="truncate text-sm font-medium" title={a.name}>{a.name}{a.version > 1 ? <span className="ml-1 text-xs text-muted">v{a.version}</span> : null}</p>
                <p className="text-xs text-muted">{a.client.tradeName}{a.brand ? ` · ${a.brand.name}` : ""} · <Badge>{t(`lib.kind.${a.kind}` as never)}</Badge></p>
                {a.description ? <p className="line-clamp-2 text-xs text-muted/80">{a.description}</p> : null}
                <p className="text-xs text-muted/70">{isLink ? t("lib.link") : humanSize(a.sizeBytes)} · {formatDate(a.createdAt, loc)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {isLink ? <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-surface-2">{t("lib.open")}</a>
                    : <a href={`/api/biblioteca/${a.id}`} {...(isImage ? { target: "_blank", rel: "noopener noreferrer" } : { download: a.name })} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-surface-2">{isImage ? t("lib.view") : t("lib.download")}</a>}
                  {canDelete ? <DeleteButton id={a.id} /> : null}
                </div>
              </CardBody></Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
