import type { Metadata } from "next";
import { requireActor } from "@/server/auth/guard";
import { assertCan } from "@/server/auth/actor";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Importar datos" };

export default async function ImportPage() {
  const actor = await requireActor();
  assertCan(actor, "import:run");
  const { t } = await getT();
  return (
    <div className="space-y-6">
      <PageHeader title={t("imp.title")} subtitle={t("imp.subtitle")} />
      <Card><CardHeader><CardTitle>{t("imp.step1")}</CardTitle></CardHeader><CardBody className="space-y-3 text-sm">
        <p className="text-muted">{t("imp.step1Body")}</p>
        <a href="/api/importar/plantilla" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:opacity-90">{t("imp.download")}</a>
      </CardBody></Card>
      <Card><CardHeader><CardTitle>{t("imp.step2")}</CardTitle></CardHeader><CardBody><ImportForm /></CardBody></Card>
      <Card><CardHeader><CardTitle>{t("imp.rulesTitle")}</CardTitle></CardHeader><CardBody>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">{["imp.rule1", "imp.rule2", "imp.rule3", "imp.rule4", "imp.rule5"].map((k) => <li key={k}>{t(k as never)}</li>)}</ul>
      </CardBody></Card>
    </div>
  );
}
