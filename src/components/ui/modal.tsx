"use client";
import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./button";
import { useT } from "@/lib/i18n/client";

/** Botón que abre un modal (<dialog> nativo: accesible, cierra con Esc). Los hijos reciben `onDone` para cerrarlo. */
export function ModalButton({
  label, title, children, variant = "primary", size = "md", icon,
}: {
  label: string; title: string; children: ReactNode | ((close: () => void) => ReactNode);
  variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; icon?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const content = typeof children === "function" ? children(close) : isValidElement(children) ? cloneElement(children as ReactElement<{ onSuccess?: () => void }>, { onSuccess: close }) : children;
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>{icon}{label}</Button>
      <dialog ref={ref} onClose={() => setOpen(false)} className="m-auto w-[min(92vw,34rem)] rounded-xl border border-border bg-surface p-0 text-foreground shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" aria-label={t("common.close")} onClick={close} className="rounded p-1 text-muted hover:bg-surface-2"><X size={18} /></button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto p-5">{content}</div>
      </dialog>
    </>
  );
}
