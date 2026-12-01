import type { TicketStatus } from "@veenix/shared";
import { Badge } from "@/components/ui/badge";

const STATUS: Record<TicketStatus, { label: string; variant: "warning" | "secondary" | "success" }> = {
  open: { label: "Open", variant: "secondary" },
  waiting: { label: "Waiting on you", variant: "warning" },
  resolved: { label: "Resolved", variant: "success" },
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>;
}
