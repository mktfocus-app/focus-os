"use client";
import { useActionState } from "react";
import type { ActionState } from "@/server/action";

export function RemoveDependency({ action }: { action: (p: ActionState, fd: FormData) => Promise<ActionState> }) {
  const [, formAction, pending] = useActionState(action, null);
  return <form action={formAction}><button disabled={pending} aria-label="Quitar dependencia" className="rounded px-2 py-1 text-xs text-danger hover:bg-danger/10">✕</button></form>;
}
