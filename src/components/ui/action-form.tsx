"use client";
import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Button } from "./button";
import type { ActionState } from "@/server/action";
import { useT } from "@/lib/i18n/client";
import { toast } from "./toaster";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** Formulario con estados de envío, error y confirmación. Cierra el modal contenedor al tener éxito. */
export function ActionForm({
  action, children, submitLabel, onSuccess, resetOnSuccess = true, variant = "primary", className,
}: {
  action: Action; children: ReactNode; submitLabel?: string; onSuccess?: () => void; resetOnSuccess?: boolean;
  variant?: "primary" | "secondary" | "danger" | "ghost"; className?: string;
}) {
  const { t } = useT();
  const [state, formAction, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const res = await action(prev, fd);
    // El aviso se emite aquí (no en un efecto): al revalidar, este componente puede desmontarse antes de que corra.
    if (res?.ok && res.message) toast(res.message);
    return res;
  }, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.();
    }
  }, [state?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  // Se envía con onSubmit (no con <form action>) para que React NO borre lo escrito cuando hay un error.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  };
  return (
    <form ref={ref} onSubmit={submit} className={className ?? "space-y-4"}>
      {children}
      {state?.error ? <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{state.error}</p> : null}
      <Button type="submit" variant={variant} disabled={pending}>{pending ? t("common.loading") : (submitLabel ?? t("common.save"))}</Button>
    </form>
  );
}
