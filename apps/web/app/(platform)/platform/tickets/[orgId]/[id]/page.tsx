import Link from "next/link";
import { Bot, Building2, CircleCheck, ChevronDown, Clock, User } from "lucide-react";
import { ticketAge, type PlatformTicketDto } from "@veenix/shared";
import { PageHeader } from "@/components/platform/PageHeader";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { TicketComposer } from "@/components/platform/TicketComposer";
import { TicketStatusMenu } from "@/components/platform/TicketStatusMenu";
import { TicketStatusBadge } from "@/components/support/TicketStatusBadge";
import { platformApi } from "@/lib/api";
import { cn, formatDateTime, initials } from "@/lib/utils";

export const dynamic = "force-dynamic";

const chip = "inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground/80";
const code = "break-all rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground";

/** A collapsible group in the docked sidebar. Native details: no script, keyboard and screen readers for free. */
function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <details open className="group border-b">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3.5 text-sm font-semibold outline-none focus-visible:bg-muted/60 [&::-webkit-details-marker]:hidden">
        {title}
        {count !== undefined && <span className="text-xs font-medium tabular-nums text-muted-foreground">{count}</span>}
        <ChevronDown aria-hidden className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-4">{children}</div>
    </details>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

export default async function PlatformTicketPage(props: { params: Promise<{ orgId: string; id: string }> }) {
  const { orgId, id } = await props.params;
  const t = await platformApi<PlatformTicketDto>(`/firms/${orgId}/tickets/${id}`);
  const raiser = t.raisedByName || "the member";
  const viaBot = t.source === "veenbot";
  const age = t.status === "open" ? ticketAge(t.lastMessageAt) : null;

  return (
    <div className="-mx-8 -mb-10 -mt-6 grid min-h-screen grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <PageHeader
          title={t.title || t.number}
          crumbs={[{ label: "Tickets", href: "/platform/tickets" }, { label: t.number }]}
          className="mx-0 mb-0 mt-0 border-b"
          subtitle={
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Link href={`/platform/firms/${t.orgId}`} className={cn(chip, "hover:bg-muted/70 hover:text-foreground")}><Building2 aria-hidden className="h-3.5 w-3.5" />{t.companyName}</Link>
              <span className={chip}><User aria-hidden className="h-3.5 w-3.5" />{t.raisedByName || "A member"}</span>
              {viaBot && <span className={cn(chip, "bg-indigo-50 text-indigo-800")}><Bot aria-hidden className="h-3.5 w-3.5" />via VeenBot</span>}
              <span className={chip}><Clock aria-hidden className="h-3.5 w-3.5" />Opened <RelativeTime value={t.createdAt} /></span>
            </div>
          }
        >
          <TicketStatusMenu orgId={t.orgId} id={t.id} status={t.status} raiser={raiser} />
        </PageHeader>

        <div className="max-w-3xl px-8 py-6">
          <ol className="grid gap-5">
            {t.messages.map((m, i) => {
              const agent = m.side === "platform";
              const name = (agent ? m.authorName || "Veenix team" : m.authorName || "Member");
              return (
                <li key={i} className="flex gap-3">
                  <span
                    aria-hidden
                    className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold", agent ? "bg-primary text-primary-foreground" : "bg-slate-200 text-slate-700")}
                  >
                    {initials(name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-[13px]">
                      <span className="font-semibold">{name}</span>
                      <span className={cn("text-xs", agent ? "font-medium text-primary" : "text-muted-foreground")}>{agent ? "Veenix team" : "Member"}</span>
                      {i === 0 && viaBot && <span className="inline-flex items-center gap-1 text-xs text-indigo-800"><Bot aria-hidden className="h-3 w-3" />via VeenBot</span>}
                      <RelativeTime value={m.at} className="ml-auto text-xs text-muted-foreground" />
                    </div>
                    <p className={cn("whitespace-pre-wrap break-words rounded-xl border px-4 py-3 text-sm leading-relaxed", agent ? "border-indigo-100 bg-indigo-50/60" : "bg-card")}>{m.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-7">
            <TicketComposer orgId={t.orgId} id={t.id} raiser={raiser} />
          </div>
        </div>
      </div>

      <aside aria-label="Ticket details" className="border-l bg-card">
        <Section title="Ticket">
          <dl>
            <Row label="Status"><TicketStatusBadge status={t.status} platform /></Row>
            <Row label="Firm"><Link href={`/platform/firms/${t.orgId}`} className="font-medium hover:text-primary hover:underline">{t.companyName}</Link></Row>
            <Row label="Raised by">{t.raisedByName || "A member"}</Row>
            <Row label="Channel">{viaBot ? "VeenBot" : "In-app form"}</Row>
            <Row label="Opened"><time dateTime={new Date(t.createdAt).toISOString()}>{formatDateTime(t.createdAt)}</time></Row>
            <Row label="Last message"><RelativeTime value={t.lastMessageAt} /></Row>
            {age && (
              <Row label="No reply for">
                <span className={cn("font-medium tabular-nums", age.overdue && "text-amber-800")}>{age.label}</span>
              </Row>
            )}
          </dl>
        </Section>

        <Section title="Technical context">
          <dl>
            <Row label="Page">{t.context.page ? <code className={code}>{t.context.page}</code> : <span className="text-muted-foreground">Not recorded</span>}</Row>
            <Row label="App version">{t.context.appVersion ? <code className={code}>{t.context.appVersion}</code> : <span className="text-muted-foreground">Not recorded</span>}</Row>
          </dl>
        </Section>

        <Section title="Failed jobs, last 24 hours" count={t.context.failedJobs.length}>
          {t.context.failedJobs.length === 0 ? (
            <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><CircleCheck aria-hidden className="h-4 w-4 text-emerald-600" />None when this was raised</p>
          ) : (
            <ul className="grid gap-3">
              {t.context.failedJobs.map((j, i) => (
                <li key={i} className="grid gap-1">
                  <div className="flex items-center gap-2"><code className={code}>{j.type}</code><RelativeTime value={j.at} className="ml-auto text-xs text-muted-foreground" /></div>
                  <p className="line-clamp-3 break-words font-mono text-xs text-muted-foreground">{j.lastError || "No error recorded"}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </aside>
    </div>
  );
}
