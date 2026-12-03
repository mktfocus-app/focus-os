import { notFound } from "next/navigation";
import { Construction } from "lucide-react";
import { PLACEHOLDERS } from "@/components/layout/nav";
import { getT } from "@/lib/i18n/server";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";

export default async function Placeholder({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const item = PLACEHOLDERS[key];
  if (!item) notFound();
  const { t } = await getT();
  return (
    <div className="space-y-6">
      <PageHeader title={t(item.label)} />
      <Card><CardBody className="flex flex-col items-center gap-3 py-16 text-center">
        <Construction className="text-muted" size={32} />
        <p className="font-medium">{t("placeholder.title")} · {t("phase")} {item.phase}</p>
        <p className="max-w-md text-sm text-muted">{t("placeholder.body")}</p>
      </CardBody></Card>
    </div>
  );
}
