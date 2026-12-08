import type { Metadata } from "next";
import { requireActor } from "@/server/auth/guard";
import { getT } from "@/lib/i18n/server";
import { NAV } from "@/components/layout/nav";
import { HELP } from "@/lib/help-content";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Ayuda" };

export default async function HelpPage() {
  const actor = await requireActor();
  const { t } = await getT();
  const perms = actor.permissions as ReadonlySet<string>;
  // Solo se muestran las secciones a las que el usuario puede entrar.
  const visible = HELP.filter((h) => { const n = NAV.find((x) => x.key === h.key); return !n || !n.permission || perms.has(n.permission); });
  return (
    <div className="space-y-6">
      <PageHeader title={t("help.title")} subtitle={t("help.subtitle")} />
      <nav aria-label={t("help.title")} className="flex flex-wrap gap-2">
        {visible.map((h) => <a key={h.key} href={`#${h.key}`} className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:border-accent/60 hover:text-foreground">{h.title}</a>)}
      </nav>
      <div className="grid gap-4 lg:grid-cols-2">
        {visible.map((h) => (
          <Card key={h.key} id={h.key} className="scroll-mt-20">
            <CardHeader><CardTitle>{h.title}</CardTitle></CardHeader>
            <CardBody className="space-y-3 text-sm">
              <p><span className="font-medium">{t("help.what")}: </span><span className="text-muted">{h.what}</span></p>
              <div><p className="mb-1 font-medium">{t("help.how")}</p><ul className="list-disc space-y-1 pl-5 text-muted">{h.how.map((x) => <li key={x}>{x}</li>)}</ul></div>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
