import Link from "next/link";
import { ArrowLeft, Paperclip } from "lucide-react";
import type { TicketDto } from "@veenix/shared";
import { replyToTicket } from "@/actions/tickets";
import { FormDialog } from "@/components/FormDialog";
import { LiveRefresh } from "@/components/LiveRefresh";
import { TicketStatusBadge } from "@/components/support/TicketStatusBadge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { cn, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function TicketPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const t = await api<TicketDto>(`/tickets/${id}`);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <LiveRefresh />
      <div>
        <Link href="/support" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Help
        </Link>
        <div className="mt-2 flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{t.number}</h1>
          <TicketStatusBadge status={t.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Raised by {t.raisedByName || "a member"} on {formatDateTime(t.createdAt)}</p>
      </div>
      <ol className="space-y-3">
        {t.messages.map((m, i) => (
          <li key={i} className={cn("rounded-xl border p-4", m.side === "platform" ? "border-primary/30 bg-primary/5" : "bg-card")}>
            <div className="mb-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{m.side === "platform" ? "Veenix team" : m.authorName || "Member"}</span>
              <span>{formatDateTime(m.at)}</span>
            </div>
            <p className="whitespace-pre-wrap text-sm">{m.body}</p>
            {m.attachments.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {m.attachments.map((f) => (
                  <li key={f.url}>
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs hover:border-primary/40 hover:text-primary">
                      <Paperclip aria-hidden className="h-3 w-3 shrink-0" /><span className="truncate">{f.name}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <FormDialog trigger={<Button>Reply</Button>} title={`Reply on ${t.number}`} submitLabel="Send" pendingLabel="Sending..." uploadPurpose="files" action={replyToTicket.bind(null, t.id)}>
        <Field label="Your reply" htmlFor="body" required>
          <Textarea id="body" name="body" rows={5} required maxLength={4000} />
        </Field>
        <Field label="Attach files (optional)" htmlFor="files">
          <input id="files" name="files" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium" />
        </Field>
      </FormDialog>
    </div>
  );
}
