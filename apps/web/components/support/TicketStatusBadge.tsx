import type { TicketStatus } from "@veenix/shared";
import { Badge } from "@/components/ui/badge";
import { PLATFORM_TICKET } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { MEMBER_STATUS } from "./ticket-meta";

/** Members see their own wording with a status dot; with `platform`, the operator sees whose turn it is from their side. */
export function TicketStatusBadge({ status, platform = false }: { status: TicketStatus; platform?: boolean }) {
  if (platform) {
    const s = PLATFORM_TICKET[status];
    return <Badge variant={s.variant}>{s.label}</Badge>;
  }
  const s = MEMBER_STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium", s.text)}>
      <span aria-hidden className={cn("size-2 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}
