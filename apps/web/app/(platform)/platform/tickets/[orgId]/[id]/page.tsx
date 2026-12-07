import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { PlatformTicketDto } from "@veenix/shared";
import { replyAsPlatform } from "@/actions/platform";
import { FormDialog } from "@/components/FormDialog";
import { TicketStatusBadge } from "@/components/support/TicketStatusBadge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { platformApi } from "@/lib/api";
import { cn, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PlatformTicketPage(props: { params: Promise<{ orgId: string; id: string }> }) {
  const { orgId, id } = await props.params;
  const t = await platformApi<PlatformTicketDto>(`/firms/${orgId}/tickets/${id}`);
  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_280px]">
      <div className="space-y-6">
        <div>
          <Link href="/platform/tickets" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" />
            Tickets
          </Link>
          <div className="mt-2 flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{t.number}</h1>
            <TicketStatusBadge status={t.status} platform />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.companyName}, raised by {t.raisedByName || "a member"}{t.source === "veenbot" ? " through VeenBot" : ""} on {formatDateTime(t.createdAt)}
          </p>
        </div>
        <ol className="space-y-3">
          {t.messages.map((m, i) => (
            <li key={i} className={cn("rounded-xl border p-4", m.side === "platform" ? "border-primary/30 bg-primary/5" : "bg-card")}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{m.side === "platform" ? `${m.authorName || "Veenix team"} (Veenix)` : m.authorName || "Member"}</span>
                <span>{formatDateTime(m.at)}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm">{m.body}</p>
            </li>
          ))}
        </ol>
        <FormDialog
          trigger={<Button>Reply</Button>}
          title={`Reply on ${t.number}`}
          description={`${t.raisedByName || "The member"} is emailed and sees it in the app. Leave the message empty to change only the status.`}
          submitLabel="Send"
          pendingLabel="Sending..."
          action={replyAsPlatform.bind(null, t.orgId, t.id)}
        >
          <Field label="Message" htmlFor="body">
            <Textarea id="body" name="body" rows={5} maxLength={4000} />
          </Field>
          <Field label="Status" htmlFor="status" required>
            <select id="status" name="status" defaultValue="waiting" className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="waiting">Waiting on firm</option>
              <option value="resolved">Resolved</option>
            </select>
          </Field>
        </FormDialog>
      </div>
      <aside className="h-fit space-y-3 rounded-xl border bg-card p-4 text-sm">
        <h2 className="font-semibold">Context when raised</h2>
        <dl className="grid gap-2">
          <div><dt className="text-xs text-muted-foreground">Page</dt><dd className="break-all font-mono text-xs">{t.context.page || "Not recorded"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">App version</dt><dd className="font-mono text-xs">{t.context.appVersion || "Not recorded"}</dd></div>
          <div>
            <dt className="text-xs text-muted-foreground">Failed jobs, last 24 hours</dt>
            <dd>
              {t.context.failedJobs.length === 0 ? "None" : (
                <ul className="mt-1 space-y-2">
                  {t.context.failedJobs.map((j, i) => (
                    <li key={i}>
                      <div className="font-mono text-xs">{j.type}</div>
                      <div className="text-xs text-muted-foreground">{formatDateTime(j.at)}: {j.lastError || "no error recorded"}</div>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
