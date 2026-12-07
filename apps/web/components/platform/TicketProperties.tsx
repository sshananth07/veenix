"use client";

import { useState, useTransition } from "react";
import { TICKET_PRIORITIES, type OperatorDto, type TicketPriority } from "@veenix/shared";
import { setTicketProperties } from "@/actions/platform";

export const PRIORITY_LABEL: Record<TicketPriority, string> = { low: "Low", normal: "Normal", high: "High", urgent: "Urgent" };

const select = "h-8 max-w-44 rounded-md border border-input bg-background px-2 text-[13px] shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60";

/** Who owns the ticket and how urgent it is. A change saves as soon as it is picked and lands in the ticket's history. */
export function TicketProperties({ orgId, id, priority, assigneeId, operators }: {
  orgId: string; id: string; priority: TicketPriority; assigneeId: string | null; operators: OperatorDto[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const save = (input: { assigneeId?: string; priority?: string }) =>
    startTransition(async () => {
      setError(null);
      const result = await setTicketProperties(orgId, id, input);
      if (!result.ok) setError(result.error);
    });

  return (
    <>
      <div className="flex items-center justify-between gap-4 py-1.5 text-[13px]">
        <label htmlFor="ticket-assignee" className="text-muted-foreground">Assignee</label>
        <select id="ticket-assignee" className={select} value={assigneeId ?? ""} disabled={pending} onChange={(e) => save({ assigneeId: e.target.value })}>
          <option value="">Unassigned</option>
          {operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </div>
      <div className="flex items-center justify-between gap-4 py-1.5 text-[13px]">
        <label htmlFor="ticket-priority" className="text-muted-foreground">Priority</label>
        <select id="ticket-priority" className={select} value={priority} disabled={pending} onChange={(e) => save({ priority: e.target.value })}>
          {TICKET_PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="py-1 text-xs text-red-700">{error}</p>}
    </>
  );
}
