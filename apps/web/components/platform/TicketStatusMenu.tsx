"use client";

import { useState, useTransition } from "react";
import { AlertCircle, Check, ChevronDown } from "lucide-react";
import type { TicketStatus } from "@veenix/shared";
import { replyAsPlatform } from "@/actions/platform";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DOT, PLATFORM_TICKET } from "@/lib/platform";
import { cn } from "@/lib/utils";

const DOT_OF: Record<TicketStatus, string> = { open: DOT.amber, waiting: DOT.indigo, resolved: DOT.green };

/**
 * The ticket's status as a control. The platform can only hand a ticket to the firm (waiting) or close it:
 * "Needs reply" is the firm's doing, so it is shown but never offered.
 */
export function TicketStatusMenu({ orgId, id, status, raiser }: { orgId: string; id: string; status: TicketStatus; raiser: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (next: "waiting" | "resolved") =>
    startTransition(async () => {
      setError(null);
      const form = new FormData();
      form.set("body", "");
      form.set("status", next);
      const result = await replyAsPlatform(orgId, id, form);
      if (!result.ok) setError(result.error);
    });

  const item = (s: TicketStatus, choose?: "waiting" | "resolved") => (
    <DropdownMenuItem key={s} disabled={!choose || status === s} onSelect={() => choose && set(choose)} className="gap-2">
      <span aria-hidden className={cn("h-2 w-2 rounded-full", DOT_OF[s])} />
      {PLATFORM_TICKET[s].label}
      {status === s && <Check aria-hidden className="ml-auto h-4 w-4" />}
    </DropdownMenuItem>
  );

  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={pending} aria-label={`Ticket status: ${PLATFORM_TICKET[status].label}. Change status`} className="gap-2">
            <span aria-hidden className={cn("h-2 w-2 rounded-full", DOT_OF[status])} />
            {pending ? "Saving..." : PLATFORM_TICKET[status].label}
            <ChevronDown aria-hidden className="h-4 w-4 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {status === "open" && item("open")}
          {item("waiting", "waiting")}
          {item("resolved", "resolved")}
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Changing the status emails {raiser}.</DropdownMenuLabel>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && (
        <p role="alert" className="absolute right-0 top-full z-20 mt-2 flex w-80 items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
