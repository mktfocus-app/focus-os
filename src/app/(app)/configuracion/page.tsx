import type { Metadata } from "next";
import { requireActor } from "@/server/auth/guard";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { LocalePicker, PasswordForm, ThemePicker } from "./settings-ui";

export const metadata: Metadata = { title: "Configuración" };

export default async function SettingsPage() {
  const actor = await requireActor();
  const { t } = await getT();
  return (
    <div className="space-y-6">
      <PageHeader title={t("settings.title")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>{t("settings.profile")}</CardTitle></CardHeader>
          <CardBody className="text-sm"><p className="font-medium">{actor.name}</p><p className="text-muted">{actor.email}</p><p className="text-xs text-muted">{actor.roleKey}</p></CardBody></Card>
        <Card><CardHeader><CardTitle>{t("settings.appearance")}</CardTitle></CardHeader>
          <CardBody className="space-y-4"><div className="space-y-2"><p className="text-xs text-muted">{t("settings.theme")}</p><ThemePicker /></div><div className="space-y-2"><p className="text-xs text-muted">{t("settings.language")}</p><LocalePicker /></div></CardBody></Card>
        <Card className="lg:col-span-2"><CardHeader><CardTitle>{t("settings.password")}</CardTitle></CardHeader><CardBody className="max-w-md"><PasswordForm /></CardBody></Card>
      </div>
    </div>
  );
}
