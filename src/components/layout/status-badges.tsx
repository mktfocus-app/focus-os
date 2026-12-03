import { Badge, KB_TONE, PRIORITY_TONE, STATUS_TONE } from "@/components/ui/badge";
import { getT } from "@/lib/i18n/server";

export async function ClientStatusBadge({ status }: { status: string }) {
  const { td } = await getT();
  return <Badge tone={STATUS_TONE[status]}>{td(`status.${status}`)}</Badge>;
}
export async function KbStatusBadge({ status }: { status: string }) {
  const { td } = await getT();
  return <Badge tone={KB_TONE[status]}>{td(`kb.status.${status}`)}</Badge>;
}
export async function PriorityBadge({ priority }: { priority: string }) {
  const { td } = await getT();
  return <Badge tone={PRIORITY_TONE[priority]}>{td(`priority.${priority}`)}</Badge>;
}
