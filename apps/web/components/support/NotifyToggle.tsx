"use client";

import { useState, useTransition } from "react";
import { Bell, BellOff } from "lucide-react";
import { setTicketNotifications } from "@/actions/tickets";
import { Button } from "@/components/ui/button";

/** Follow a ticket a teammate raised, or mute one you started. Optimistic: flips at once and flips back if the save fails. */
export function NotifyToggle({ id, following }: { id: string; following: boolean }) {
  const [on, setOn] = useState(following);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const flip = () => {
    const next = !on;
    setOn(next);
    setError(null);
    startTransition(async () => {
      const r = await setTicketNotifications(id, next).catch(() => ({ ok: false as const, error: "Could not save. Try again." }));
      if (!r.ok) { setOn(!next); setError(r.error); }
    });
  };
  return (
    <div className="space-y-2.5">
      <p className="text-sm text-muted-foreground">{on ? "You're emailed when the Veenix team replies or closes this ticket." : "You won't be emailed about this ticket."}</p>
      <Button type="button" variant="outline" size="sm" onClick={flip} disabled={pending} aria-pressed={on} className="gap-1.5">
        {on ? <BellOff aria-hidden className="size-4" /> : <Bell aria-hidden className="size-4" />}
        {on ? "Mute notifications" : "Follow updates"}
      </Button>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
