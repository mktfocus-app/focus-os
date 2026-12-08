import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireActor } from "@/server/auth/guard";
import { listRoles, listUsers } from "@/server/modules/users/service";
import { listClients } from "@/server/modules/clients/service";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ModalButton } from "@/components/ui/modal";
import { EditUserForm, NewUserForm } from "./user-forms";
import { ResetTwoFactorButton } from "./reset-2fa";

export const metadata: Metadata = { title: "Usuarios y Permisos" };

export default async function UsersPage() {
  const actor = await requireActor();
  const { t } = await getT();
  const [users, roles, clients] = await Promise.all([listUsers(actor), listRoles(actor), listClients(actor)]);
  const canWrite = actor.permissions.has("users:write");
  const roleOpts = roles.map((r) => ({ id: r.id, key: r.key, name: r.name, allClients: r.allClients }));
  const clientOpts = clients.map((c) => ({ id: c.id, tradeName: c.tradeName }));
  return (
    <div className="space-y-6">
      <PageHeader title={t("users.title")} subtitle={String(users.length)}
        actions={canWrite ? <ModalButton label={t("users.new")} title={t("users.new")} icon={<Plus size={16} />}><NewUserForm roles={roleOpts} clients={clientOpts} /></ModalButton> : null} />
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-3">{t("users.name")}</th><th className="px-3">{t("users.role")}</th><th className="px-3">{t("users.clientAccess")}</th><th className="px-3">{t("users.lastLogin")}</th><th className="px-3">{t("common.status")}</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-border/60 last:border-0">
                <td className="px-5 py-3 font-medium">{u.name}<span className="block text-xs font-normal text-muted">{u.email}</span></td>
                <td className="px-3">{u.role.name}</td>
                <td className="px-3 text-muted">{u.role.allClients ? t("users.allClients") : u.clientAccess.length}</td>
                <td className="px-3 text-muted">{formatDate(u.lastLoginAt)}</td>
                <td className="px-3 space-x-1"><Badge tone={u.isActive ? "ok" : "neutral"}>{u.isActive ? t("users.active") : t("users.deactivate")}</Badge><Badge tone={u.totpEnabledAt ? "ok" : "warn"}>{u.totpEnabledAt ? "2FA" : t("sec.no2fa")}</Badge></td>
                <td className="px-3 text-right space-x-1">{canWrite && u.totpEnabledAt && u.id !== actor.userId ? <ResetTwoFactorButton id={u.id} /> : null}{canWrite ? <ModalButton size="sm" variant="ghost" label={t("common.edit")} title={u.name}><EditUserForm user={{ id: u.id, roleId: u.role.id, isActive: u.isActive, clientIds: u.clientAccess.map((a) => a.clientId) }} roles={roleOpts} clients={clientOpts} /></ModalButton> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => (
          <Card key={r.id}>
            <CardHeader><CardTitle>{r.name}</CardTitle><Badge>{r.allClients ? t("users.allClients") : "—"}</Badge></CardHeader>
            <CardBody><p className="mb-2 text-xs text-muted">{t("users.permissions")}</p><div className="flex flex-wrap gap-1">{r.permissions.map((p) => <code key={p.permissionId} className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">{p.permission.key}</code>)}</div></CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
