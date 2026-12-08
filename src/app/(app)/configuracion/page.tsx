import type { Metadata } from "next";
import QRCode from "qrcode";
import { requireActor } from "@/server/auth/guard";
import { prisma } from "@/server/db/client";
import { isTwoFactorRequired, pendingTwoFactorSetup } from "@/server/auth/two-factor";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { LocalePicker, PasswordForm, ThemePicker } from "./settings-ui";
import { LogoutEverywhere, TwoFactorCard } from "./security-ui";

export const metadata: Metadata = { title: "Configuración" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ seguridad?: string }> }) {
  const actor = await requireActor({ allowSetup: true });
  const { t } = await getT();
  const sp = await searchParams;
  const [user, required, pending] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { totpEnabledAt: true, recoveryCodeHashes: true } }),
    isTwoFactorRequired(), pendingTwoFactorSetup(actor.userId),
  ]);
  const qr = pending ? await QRCode.toDataURL(pending.otpauth, { margin: 1, width: 220 }) : null;
  return (
    <div className="space-y-6">
      <PageHeader title={t("settings.title")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>{t("settings.profile")}</CardTitle></CardHeader>
          <CardBody className="text-sm"><p className="font-medium">{actor.name}</p><p className="text-muted">{actor.email}</p><p className="text-xs text-muted">{actor.roleKey}</p></CardBody></Card>
        <Card><CardHeader><CardTitle>{t("settings.appearance")}</CardTitle></CardHeader>
          <CardBody className="space-y-4"><div className="space-y-2"><p className="text-xs text-muted">{t("settings.theme")}</p><ThemePicker /></div><div className="space-y-2"><p className="text-xs text-muted">{t("settings.language")}</p><LocalePicker /></div></CardBody></Card>
        <Card className="lg:col-span-2"><CardHeader><CardTitle>{t("settings.password")}</CardTitle></CardHeader><CardBody className="max-w-md"><PasswordForm /></CardBody></Card>
        <TwoFactorCard enabledAt={user.totpEnabledAt?.toISOString() ?? null} remainingCodes={user.recoveryCodeHashes.length} pending={pending && qr ? { secret: pending.secret, qr } : null}
          required={required} mustSetup={!!actor.needs2faSetup || sp.seguridad === "requerida"} canManagePolicy={actor.permissions.has("users:write")} />
        <Card><CardHeader><CardTitle>{t("sec.sessions")}</CardTitle></CardHeader><CardBody className="space-y-3"><p className="text-sm text-muted">{t("sec.sessionsBody")}</p><LogoutEverywhere /></CardBody></Card>
      </div>
    </div>
  );
}
