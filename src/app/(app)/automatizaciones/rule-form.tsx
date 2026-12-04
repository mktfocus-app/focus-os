"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { ModalButton } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { createRuleAction } from "@/app/actions/automations";
import { useT } from "@/lib/i18n/client";

type Opt = { key: string; label: string };
type Props = { events: Opt[]; clients: { id: string; tradeName: string }[]; kinds: string[]; levels: string[]; platforms: string[]; agents: Opt[]; roles: Opt[]; departments: Opt[] };

export function RuleForm(p: Props) {
  const { t } = useT();
  const [type, setType] = useState("notify");
  const [target, setTarget] = useState("admins");
  const multi = "h-28";
  return (
    <ModalButton label={t("auto.new")} title={t("auto.new")}>
      <ActionForm action={createRuleAction}>
        <Field label={t("auto.name")}><Input name="name" required minLength={3} maxLength={120} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("auto.when")}><Select name="event" required>{p.events.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}</Select></Field>
          <Field label={t("auto.scope")}><Select name="clientId" defaultValue=""><option value="">{t("auto.allClients")}</option>{p.clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
        </div>
        <details className="rounded-lg border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">{t("auto.filters")}</summary>
          <p className="my-2 text-xs text-muted">{t("auto.filtersHelp")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("auto.kinds")}><Select multiple name="kinds[]" className={multi}>{p.kinds.map((k) => <option key={k} value={k}>{k}</option>)}</Select></Field>
            <Field label={t("auto.levels")}><Select multiple name="levels[]" className={multi}>{p.levels.map((k) => <option key={k} value={k}>{k}</option>)}</Select></Field>
            <Field label={t("auto.platforms")}><Select multiple name="platforms[]" className={multi}>{p.platforms.map((k) => <option key={k} value={k}>{k}</option>)}</Select></Field>
            <Field label={t("auto.agents")}><Select multiple name="agents[]" className={multi}>{p.agents.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</Select></Field>
          </div>
        </details>
        <Field label={t("auto.then")}>
          <Select name="actionType" value={type} onChange={(e) => setType(e.target.value)}><option value="notify">{t("auto.notify")}</option><option value="create_task">{t("auto.createTask")}</option></Select>
        </Field>
        {type === "notify" ? (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("auto.target")}>
                <Select name="target" value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="admins">{t("auto.target.admins")}</option><option value="requester">{t("auto.target.requester")}</option>
                  <option value="assignee">{t("auto.target.assignee")}</option><option value="role">{t("auto.target.role")}</option>
                </Select>
              </Field>
              {target === "role" ? <Field label={t("auto.role")}><Select name="role">{p.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</Select></Field> : <div />}
            </div>
            <Field label={t("auto.noticeTitle")}><Input name="notifyTitle" required minLength={3} maxLength={200} placeholder="Aprobación pendiente: {{titulo}}" /></Field>
            <Field label={t("auto.noticeBody")}><Textarea name="notifyBody" maxLength={1000} placeholder="{{cliente}} · {{tipo}}" /></Field>
            <Field label={t("auto.link")}><Input name="href" maxLength={200} placeholder="/aprobaciones" /></Field>
          </div>
        ) : (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <Field label={t("auto.taskTitle")}><Input name="taskTitle" required minLength={3} maxLength={200} placeholder="Programar en el calendario: {{titulo}}" /></Field>
            <Field label={t("auto.taskDescription")}><Textarea name="taskDescription" maxLength={2000} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("auto.priority")}><Select name="priority" defaultValue="MEDIA"><option>BAJA</option><option>MEDIA</option><option>ALTA</option><option>URGENTE</option></Select></Field>
              <Field label={t("auto.dueIn")}><Input name="dueInDays" type="number" min={0} max={90} placeholder="2" /></Field>
              <Field label={t("auto.department")}><Select name="departmentKey" defaultValue=""><option value="">—</option>{p.departments.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</Select></Field>
              <Field label={t("auto.assignee")}><Select name="assignee" defaultValue="none"><option value="none">{t("auto.assignee.none")}</option><option value="requester">{t("auto.target.requester")}</option><option value="assignee">{t("auto.target.assignee")}</option></Select></Field>
            </div>
          </div>
        )}
        <p className="text-xs text-muted">{t("auto.vars")} <code>{"{{cliente}} {{titulo}} {{tipo}} {{plataforma}} {{fecha}} {{nota}} {{agente}} {{nivel}}"}</code></p>
      </ActionForm>
    </ModalButton>
  );
}
