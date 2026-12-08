"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ModalButton } from "@/components/ui/modal";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { addLinkAction } from "@/app/actions/library";
import { useT } from "@/lib/i18n/client";

type Client = { id: string; tradeName: string; brands: { id: string; name: string }[] };
const MAX = 10 * 1024 * 1024;

/** Subida con fetch a /api/biblioteca (no usa Server Actions, que limitan el tamaño del cuerpo). */
export function UploadForm({ clients, kinds }: { clients: Client[]; kinds: string[] }) {
  const { t } = useT();
  const router = useRouter();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const brands = clients.find((c) => c.id === clientId)?.brands ?? [];

  async function submit(e: React.FormEvent<HTMLFormElement>, close: () => void) {
    e.preventDefault(); setError("");
    const fd = new FormData(e.currentTarget);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return setError(t("lib.pickFile"));
    if (file.size > MAX) return setError(t("lib.tooBig"));
    setBusy(true);
    try {
      const res = await fetch("/api/biblioteca", { method: "POST", body: fd });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body.error ?? t("common.error")); return; }
      toast(t("lib.uploaded")); close(); router.refresh();
    } catch { setError(t("common.error")); } finally { setBusy(false); }
  }

  return (
    <>
      <ModalButton label={t("lib.upload")} title={t("lib.upload")}>
        {(close) => (
          <form onSubmit={(e) => submit(e, close)} className="space-y-4">
            <Field label={t("common.client")}><Select name="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)} required>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("lib.kind")}><Select name="kind" defaultValue="DOCUMENTO">{kinds.filter((k) => k !== "VIDEO").map((k) => <option key={k} value={k}>{t(`lib.kind.${k}` as never)}</option>)}</Select></Field>
              <Field label={t("social.brand")}><Select name="brandId" defaultValue=""><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            </div>
            <Field label={t("lib.file")} hint={t("lib.fileHint")}><Input type="file" name="file" required accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.docx,.xlsx,.pptx,.txt,.csv" /></Field>
            <Field label={t("lib.description")}><Textarea name="description" maxLength={500} /></Field>
            {error ? <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
            <Button type="submit" disabled={busy}>{busy ? t("common.loading") : t("lib.upload")}</Button>
          </form>
        )}
      </ModalButton>
      <ModalButton label={t("lib.addLink")} title={t("lib.addLink")} variant="secondary">
        <ActionForm action={addLinkAction}>
          <Field label={t("common.client")}><Select name="clientId" required>{clients.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}</Select></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("lib.kind")}><Select name="kind" defaultValue="VIDEO">{kinds.map((k) => <option key={k} value={k}>{t(`lib.kind.${k}` as never)}</option>)}</Select></Field>
            <Field label={t("lib.name")}><Input name="name" required minLength={2} maxLength={120} /></Field>
          </div>
          <Field label={t("lib.url")} hint={t("lib.urlHint")}><Input name="url" type="url" required placeholder="https://" /></Field>
          <Field label={t("lib.description")}><Textarea name="description" maxLength={500} /></Field>
        </ActionForm>
      </ModalButton>
    </>
  );
}
