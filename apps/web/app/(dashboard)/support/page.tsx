import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import type { TicketSummaryDto } from "@veenix/shared";
import { raiseTicket } from "@/actions/tickets";
import { FormDialog } from "@/components/FormDialog";
import { LiveRefresh } from "@/components/LiveRefresh";
import { TicketStatusBadge } from "@/components/support/TicketStatusBadge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function SupportPage(props: { searchParams: Promise<{ from?: string }> }) {
  const [{ from }, tickets] = await Promise.all([props.searchParams, api<TicketSummaryDto[]>("/tickets")]);
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Help</h1>
          <p className="mt-1 text-muted-foreground">Report a problem to the Veenix team and follow the replies here. Everyone in your company can see these.</p>
        </div>
        <FormDialog
          trigger={<Button><LifeBuoy className="h-4 w-4" />Report a problem</Button>}
          title="Report a problem"
          description="Say what you were doing and what went wrong. The page you came from is attached for the Veenix team."
          submitLabel="Send"
          pendingLabel="Sending..."
          defaultOpen={from !== undefined}
          action={raiseTicket}
        >
          <input type="hidden" name="page" value={from ?? ""} />
          <Field label="What went wrong?" htmlFor="description" required>
            <Textarea id="description" name="description" rows={6} required maxLength={4000} />
          </Field>
        </FormDialog>
      </div>
      {tickets.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No problems reported yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card shadow-xs">
          {tickets.map((t) => (
            <li key={t.id}>
              <Link href={`/support/${t.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-muted/50">
                <span className="w-20 shrink-0 text-sm font-medium tabular-nums text-muted-foreground">{t.number}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(t.lastMessageAt)}</span>
                <TicketStatusBadge status={t.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
