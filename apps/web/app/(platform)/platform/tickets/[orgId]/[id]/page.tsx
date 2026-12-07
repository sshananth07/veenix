import Link from "next/link";
import { ArrowRightLeft, Bot, Building2, CircleCheck, ChevronDown, Clock, Flag, Lock, MessageSquareText, Paperclip, Ticket, User, UserRoundCheck } from "lucide-react";
import { ticketSla, type OperatorDto, type PlatformTicketDto, type TicketAttachmentDto, type TicketEventDto, type TicketStatus } from "@veenix/shared";
import { OpenInFirm } from "@/components/platform/OpenInFirm";
import { PageHeader } from "@/components/platform/PageHeader";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { TicketComposer } from "@/components/platform/TicketComposer";
import { TicketProperties } from "@/components/platform/TicketProperties";
import { TicketStatusMenu } from "@/components/platform/TicketStatusMenu";
import { platformApi } from "@/lib/api";
import { PLATFORM_TICKET, PRIORITY_LABEL } from "@/lib/platform";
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

const statusName = (s: string | null) => PLATFORM_TICKET[s as TicketStatus]?.label ?? s ?? "";

/** One line of history, in the operator's words. */
function eventText(e: TicketEventDto, viaBot: boolean): { icon: React.ReactNode; text: React.ReactNode } {
  const who = <span className="font-medium text-foreground">{e.actorName || "Someone"}</span>;
  const icon = "h-3.5 w-3.5";
  switch (e.type) {
    case "raised": return { icon: <Ticket aria-hidden className={icon} />, text: <>{who} raised this ticket {viaBot ? "through VeenBot" : "from the app"}</> };
    case "status": return { icon: <ArrowRightLeft aria-hidden className={icon} />, text: <>{who} changed the status from {statusName(e.from)} to <span className="font-medium text-foreground">{statusName(e.to)}</span></> };
    case "assigned": return {
      icon: <UserRoundCheck aria-hidden className={icon} />,
      text: e.to ? <>{who} assigned this to <span className="font-medium text-foreground">{e.to}</span></> : <>{who} unassigned {e.from}</>,
    };
    case "priority": return { icon: <Flag aria-hidden className={icon} />, text: <>{who} set the priority from {PRIORITY_LABEL[e.from as keyof typeof PRIORITY_LABEL] ?? e.from} to <span className="font-medium text-foreground">{PRIORITY_LABEL[e.to as keyof typeof PRIORITY_LABEL] ?? e.to}</span></> };
  }
}

function Files({ files }: { files: TicketAttachmentDto[] }) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.url}>
          <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs hover:border-primary/40 hover:text-primary">
            <Paperclip aria-hidden className="h-3 w-3 shrink-0" /><span className="truncate">{f.name}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

type Item =
  | { kind: "message"; at: Date; m: PlatformTicketDto["messages"][number]; first: boolean }
  | { kind: "event"; at: Date; e: TicketEventDto }
  | { kind: "note"; at: Date; n: PlatformTicketDto["notes"][number] };
const ORDER = { message: 0, event: 1, note: 2 };

export default async function PlatformTicketPage(props: { params: Promise<{ orgId: string; id: string }> }) {
  const { orgId, id } = await props.params;
  const [t, operators] = await Promise.all([platformApi<PlatformTicketDto>(`/firms/${orgId}/tickets/${id}`), platformApi<OperatorDto[]>("/operators")]);
  const raiser = t.raisedByName || "the member";
  const viaBot = t.source === "veenbot";
  const sla = ticketSla(t.status, t.lastMessageAt);
  const raised = t.events.find((e) => e.type === "raised");
  const items: Item[] = [
    ...t.messages.map((m, i): Item => ({ kind: "message", at: m.at, m, first: i === 0 })),
    ...t.notes.map((n): Item => ({ kind: "note", at: n.at, n })),
    ...t.events.filter((e) => e.type !== "raised").map((e): Item => ({ kind: "event", at: e.at, e })),
  ].sort((a, b) => +new Date(a.at) - +new Date(b.at) || ORDER[a.kind] - ORDER[b.kind]);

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
            {raised && (
              <li className="flex items-center gap-3 text-[13px] text-muted-foreground">
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center">{eventText(raised, viaBot).icon}</span>
                <span className="min-w-0 flex-1">{eventText(raised, viaBot).text}</span>
                <RelativeTime value={raised.at} className="text-xs" />
              </li>
            )}
            {items.map((item, i) => {
              if (item.kind === "event") {
                const { icon, text } = eventText(item.e, viaBot);
                return (
                  <li key={i} className="flex items-center gap-3 text-[13px] text-muted-foreground">
                    <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center">{icon}</span>
                    <span className="min-w-0 flex-1">{text}</span>
                    <RelativeTime value={item.at} className="text-xs" />
                  </li>
                );
              }
              const note = item.kind === "note";
              const agent = note || item.m.side === "platform";
              const author = note ? item.n.authorName : item.m.authorName;
              const name = agent ? author || "Veenix team" : author || "Member";
              const body = note ? item.n.body : item.m.body;
              const files = note ? item.n.attachments : item.m.attachments;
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
                      {note ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800"><Lock aria-hidden className="h-3 w-3" />Internal note</span>
                      ) : (
                        <span className={cn("text-xs", agent ? "font-medium text-primary" : "text-muted-foreground")}>{agent ? "Veenix team" : "Member"}</span>
                      )}
                      {!note && item.first && viaBot && <span className="inline-flex items-center gap-1 text-xs text-indigo-800"><Bot aria-hidden className="h-3 w-3" />via VeenBot</span>}
                      <RelativeTime value={item.at} className="ml-auto text-xs text-muted-foreground" />
                    </div>
                    <div className={cn("rounded-xl border px-4 py-3", note ? "border-amber-200 bg-amber-50/60" : agent ? "border-indigo-100 bg-indigo-50/60" : "bg-card")}>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{body}</p>
                      <Files files={files} />
                    </div>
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
            <TicketProperties orgId={t.orgId} id={t.id} priority={t.priority} assigneeId={t.assignee?.id ?? null} operators={operators} />
            {sla && (
              <Row label="Reply clock">
                <span className={cn("font-medium tabular-nums", sla.overdue && "text-amber-800")}>{sla.label}</span>
              </Row>
            )}
            <Row label="Firm"><Link href={`/platform/firms/${t.orgId}`} className="font-medium hover:text-primary hover:underline">{t.companyName}</Link></Row>
            <Row label="Raised by">{t.raisedByName || "A member"}</Row>
            <Row label="Channel">{viaBot ? "VeenBot" : "In-app form"}</Row>
            <Row label="Opened"><time dateTime={new Date(t.createdAt).toISOString()}>{formatDateTime(t.createdAt)}</time></Row>
          </dl>
        </Section>

        <Section title="Technical context">
          <dl>
            <Row label="Page">{t.context.page ? <OpenInFirm orgId={t.orgId} path={t.context.page} /> : <span className="text-muted-foreground">Not recorded</span>}</Row>
            <Row label="App version">{t.context.appVersion ? <code className={code}>{t.context.appVersion}</code> : <span className="text-muted-foreground">Not recorded</span>}</Row>
            <Row label="Browser">{t.context.browser ? <code className={code}>{t.context.browser}</code> : <span className="text-muted-foreground">Not recorded</span>}</Row>
            <Row label="System">{t.context.os ? <code className={code}>{t.context.os}</code> : <span className="text-muted-foreground">Not recorded</span>}</Row>
          </dl>
        </Section>

        <Section title="System health" count={t.context.failedJobs.length}>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Failed jobs, last 24 hours</p>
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
          {t.conversationId && (
            <Link href={`/platform/tickets/${t.orgId}/${t.id}/transcript`} className="mt-4 flex items-center gap-2 rounded-md border px-3 py-2 text-[13px] font-medium hover:border-primary/40 hover:text-primary">
              <MessageSquareText aria-hidden className="h-4 w-4" />VeenBot chat transcript
            </Link>
          )}
        </Section>
      </aside>
    </div>
  );
}
