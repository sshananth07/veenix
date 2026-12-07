"use client";

import { useState, useTransition } from "react";
import { AlertCircle } from "lucide-react";
import { replyAsPlatform } from "@/actions/platform";
import { Button } from "@/components/ui/button";

const MAX = 4000;

/** The reply box under the thread. Send hands the ticket to the firm; Send and resolve closes it. */
export function TicketComposer({ orgId, id, raiser }: { orgId: string; id: string; raiser: string }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<"waiting" | "resolved" | null>(null);
  const [pending, startTransition] = useTransition();
  const empty = body.trim() === "";

  const send = (status: "waiting" | "resolved") =>
    startTransition(async () => {
      setError(null);
      setSending(status);
      const form = new FormData();
      form.set("body", body);
      form.set("status", status);
      const result = await replyAsPlatform(orgId, id, form);
      if (result.ok) setBody("");
      else setError(result.error);
      setSending(null);
    });

  return (
    <form
      aria-label="Reply to the firm"
      onSubmit={(e) => { e.preventDefault(); if (!empty && !pending) send("waiting"); }}
      className="rounded-xl border bg-card shadow-xs focus-within:border-ring/50 focus-within:ring-2 focus-within:ring-ring/15"
    >
      <div className="flex items-center gap-2 border-b px-4 py-2.5 text-[13px]">
        <span className="font-medium">Reply to {raiser}</span>
        <span className="text-muted-foreground">Public: emailed to them and shown on their Support page</span>
      </div>
      <label className="sr-only" htmlFor="ticket-reply">Message</label>
      <textarea
        id="ticket-reply"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !empty && !pending) send("waiting"); }}
        maxLength={MAX}
        rows={5}
        placeholder="Write a reply…"
        className="block min-h-32 w-full resize-y bg-transparent px-4 py-3 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
      />
      {error && (
        <p role="alert" className="mx-4 mb-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex items-center gap-3 border-t px-4 py-2.5">
        <span className="text-xs text-muted-foreground">
          {body.length > MAX - 500 ? <span className="tabular-nums">{MAX - body.length} characters left</span> : "Ctrl or ⌘ + Enter to send"}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={empty || pending} onClick={() => send("resolved")}>
            {sending === "resolved" ? "Sending..." : "Send and resolve"}
          </Button>
          <Button type="submit" size="sm" disabled={empty || pending}>
            {sending === "waiting" ? "Sending..." : "Send reply"}
          </Button>
        </div>
      </div>
    </form>
  );
}
