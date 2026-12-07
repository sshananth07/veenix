import type { TicketStatus } from "@veenix/shared";
import { Badge } from "@/components/ui/badge";
import { PLATFORM_TICKET } from "@/lib/platform";

const STATUS: Record<TicketStatus, { label: string; variant: "warning" | "secondary" | "success" }> = {
  open: { label: "Open", variant: "secondary" },
  waiting: { label: "Waiting on you", variant: "warning" },
  resolved: { label: "Resolved", variant: "success" },
};

/** Members see their own wording; with `platform`, the operator sees whose turn it is from their side. */
export function TicketStatusBadge({ status, platform = false }: { status: TicketStatus; platform?: boolean }) {
  const s = (platform ? PLATFORM_TICKET : STATUS)[status];
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

