"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toaster";
import { applyImportAction, previewImportAction, type Preview } from "@/app/actions/import";
import type { ApplyResult } from "@/server/modules/import/plan";
import { useT } from "@/lib/i18n/client";

const LABELS: [string, string][] = [
  ["kb_create", "imp.c.kb_create"], ["kb_fill", "imp.c.kb_fill"], ["kb_confirm", "imp.c.kb_confirm"], ["kb_propose", "imp.c.kb_propose"], ["ficha", "imp.c.ficha"],
  ["social_create", "imp.c.social_create"], ["social_confirm", "imp.c.social_confirm"], ["service", "imp.c.service"],
  ["kb_same", "imp.c.same"], ["social_same", "imp.c.same2"], ["ficha_same", "imp.c.same3"], ["service_same", "imp.c.same4"], ["skip", "imp.c.skip"], ["error", "imp.c.error"],
];

export function ImportForm() {
  const { t } = useT();
  const ref = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "preview" | "apply">("");
  const reset = () => { setPreview(null); setResult(null); setError(""); };

  async function run(kind: "preview" | "apply") {
    if (!ref.current) return;
    setError(""); setBusy(kind);
    try {
      const fd = new FormData(ref.current);
      if (kind === "preview") { const r = await previewImportAction(null, fd); if (r?.ok) { setPreview(r.data); setResult(null); } else setError(r?.error ?? t("common.error")); }
      else { const r = await applyImportAction(null, fd); if (r?.ok) { setResult(r.data); setPreview(null); toast(t("imp.done")); } else setError(r?.error ?? t("common.error")); }
    } catch { setError(t("common.error")); } finally { setBusy(""); }
  }
  const s = preview?.summary;
  return (
    <div className="space-y-5">
      <form ref={ref} onSubmit={(e) => { e.preventDefault(); void run("preview"); }} className="flex flex-wrap items-end gap-3">
        <Field label={t("imp.file")} hint={t("imp.fileHint")}><Input type="file" name="file" accept=".csv,text/csv" required onChange={reset} /></Field>
        <Button type="submit" variant="secondary" disabled={!!busy}>{busy === "preview" ? t("common.loading") : t("imp.review")}</Button>
      </form>
      {error ? <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}

      {s && preview ? (
        <Card>
          <CardHeader><CardTitle>{t("imp.preview")}: {preview.fileName}</CardTitle><Badge tone={s.totalChanges ? "accent" : "neutral"}>{s.totalChanges} {t("imp.changes")}</Badge></CardHeader>
          <CardBody className="space-y-4 text-sm">
            <p className="text-muted">{t("imp.previewNote")}</p>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {LABELS.filter(([k]) => s.counts[k]).map(([k, l]) => <li key={k} className="flex justify-between gap-3 rounded-lg bg-surface-2 px-3 py-1.5"><span className={k === "error" ? "text-danger" : "text-muted"}>{t(l as never)}</span><b className="tabular-nums">{s.counts[k]}</b></li>)}
            </ul>
            {s.perClient.length ? (
              <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">{t("imp.perClient")}</p>
                <ul className="space-y-1">{s.perClient.map((c) => <li key={c.client} className="flex justify-between gap-3"><span>{c.client}</span><span className="text-muted">{c.changes} {t("imp.changes")}{c.pendingApproval ? ` · ${c.pendingApproval} ${t("imp.needApproval")}` : ""}</span></li>)}</ul></div>
            ) : null}
            {Object.keys(s.samples).length ? (
              <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer font-medium">{t("imp.examples")}</summary>
                <div className="mt-2 space-y-3">{Object.entries(s.samples).map(([k, list]) => <div key={k}><p className="text-xs font-medium text-muted">{t((LABELS.find(([x]) => x === k)?.[1] ?? "imp.c.kb_create") as never)}</p><ul className="list-disc pl-5 text-xs text-muted">{list.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}</div>
              </details>
            ) : null}
            {s.errors.length || preview.parseErrors.length ? (
              <div className="rounded-lg border border-danger/40 bg-danger/10 p-3"><p className="mb-1 font-medium text-danger">{t("imp.errorsTitle")}</p>
                <ul className="space-y-0.5 text-xs">{[...preview.parseErrors, ...s.errors].slice(0, 60).map((e, i) => <li key={i}>{e.row ? `${t("imp.row")} ${e.row}: ` : ""}{e.message}</li>)}</ul></div>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" disabled={!s.totalChanges || !!busy} onClick={() => run("apply")}>{busy === "apply" ? t("common.loading") : `${t("imp.apply")} (${s.totalChanges})`}</Button>
              <p className="text-xs text-muted">{t("imp.applyNote")}</p>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {result ? (
        <Card className="border-ok/40"><CardHeader><CardTitle>{t("imp.done")}</CardTitle></CardHeader>
          <CardBody className="space-y-2 text-sm">
            <p>{result.applied} {t("imp.applied")} · {result.unchanged} {t("imp.unchanged")} · {result.skipped} {t("imp.c.skip")} · {result.errors} {t("imp.c.error")}</p>
            {result.failed.length ? <div className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs"><p className="mb-1 font-medium text-danger">{t("imp.failed")}</p><ul>{result.failed.map((f, i) => <li key={i}>{t("imp.row")} {f.row}: {f.message}</li>)}</ul></div> : null}
            <p className="text-muted">{t("imp.afterNote")}</p>
          </CardBody></Card>
      ) : null}
    </div>
  );
}
