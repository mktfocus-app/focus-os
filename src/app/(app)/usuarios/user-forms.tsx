"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/form";
import { createUserAction, updateUserAction } from "@/app/actions/work";
import { useT } from "@/lib/i18n/client";

type Role = { id: string; key: string; name: string; allClients: boolean };
type Client = { id: string; tradeName: string };

function ClientChecks({ clients, selected }: { clients: Client[]; selected: string[] }) {
  const { t } = useT();
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-medium text-muted">{t("users.clientAccess")}</legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {clients.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="clientIds" value={c.id} defaultChecked={selected.includes(c.id)} className="h-4 w-4 accent-[var(--accent)]" />{c.tradeName}</label>)}
      </div>
    </fieldset>
  );
}

export function NewUserForm({ roles, clients, onSuccess }: { roles: Role[]; clients: Client[]; onSuccess?: () => void }) {
  const { t } = useT();
  return (
    <ActionForm action={createUserAction} onSuccess={onSuccess} submitLabel={t("common.create")}>
      <Field label={t("users.name")}><Input name="name" required /></Field>
      <Field label={t("auth.email")}><Input name="email" type="email" required autoComplete="off" /></Field>
      <Field label={t("users.role")}><Select name="roleId" required defaultValue="">{<option value="" disabled>—</option>}{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
      <Field label={t("users.tempPassword")}><Input name="password" type="password" required minLength={12} autoComplete="new-password" /></Field>
      <ClientChecks clients={clients} selected={[]} />
    </ActionForm>
  );
}

export function EditUserForm({ user, roles, clients, onSuccess }: { user: { id: string; roleId: string; isActive: boolean; clientIds: string[] }; roles: Role[]; clients: Client[]; onSuccess?: () => void }) {
  const { t } = useT();
  return (
    <ActionForm action={updateUserAction.bind(null, user.id)} onSuccess={onSuccess} resetOnSuccess={false}>
      <Field label={t("users.role")}><Select name="roleId" defaultValue={user.roleId}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
      <Field label={t("users.active")}><Select name="isActive" defaultValue={user.isActive ? "true" : ""}><option value="true">{t("users.active")}</option><option value="">{t("users.deactivate")}</option></Select></Field>
      <ClientChecks clients={clients} selected={user.clientIds} />
    </ActionForm>
  );
}
