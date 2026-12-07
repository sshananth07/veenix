import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock, Paperclip, RotateCcw } from "lucide-react";
import type { TicketActivityDto, TicketDto } from "@veenix/shared";
import { resolveTicket } from "@/actions/tickets";
import { ActionButton } from "@/components/ActionButton";
import { LiveRefresh } from "@/components/LiveRefresh";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { ReplyComposer } from "@/components/support/ReplyComposer";
import { TechDetails } from "@/components/support/TechDetails";
import { TicketMarkdown } from "@/components/support/TicketMarkdown";
import { TicketSidebar } from "@/components/support/TicketSidebar";
import { Avatar } from "@/components/ui/avatar";
import { api } from "@/lib/api";
import { requireOrg, requireSession } from "@/lib/session";
import { cn, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Entry = { kind: "message"; at: Date; m: TicketDto["messages"][number]; first: boolean } | { kind: "activity"; at: Date; a: TicketActivityDto };

const ACTIVITY = {
  resolved: { icon: CheckCircle2, tone: "text-emerald-600", text: (a: TicketActivityDto) => (a.side === "platform" ? "Veenix team marked this resolved" : `${a.by} resolved this ticket`) },
  reopened: { icon: RotateCcw, tone: "text-sky-600", text: (a: TicketActivityDto) => `${a.by} reopened this ticket` },
  waiting: { icon: Clock, tone: "text-amber-600", text: () => "Veenix team is waiting for your reply" },
};

export default async function TicketPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const [t, { user }, { me, orgId }] = await Promise.all([api<TicketDto>(`/tickets/${id}`), requireSession(), requireOrg()]);
  const company = me.memberships.find((m) => m.orgId === orgId)?.companyName ?? me.viewAs?.companyName ?? "your company";
  const resolved = t.status === "resolved";

  // Messages and status changes in the order they happened. A reopening comes just before the reply that caused it.
  const entries: Entry[] = [
    ...t.messages.map((m, i): Entry => ({ kind: "message", at: m.at, m, first: i === 0 })),
    ...t.activity.map((a): Entry => ({ kind: "activity", at: a.at, a })),
  ].sort((x, y) => +new Date(x.at) - +new Date(y.at) || Number(y.kind === "activity" && y.a.kind === "reopened") - Number(x.kind === "activity" && x.a.kind === "reopened") || (x.kind === "message" ? -1 : 1));

  // The line runs down the avatar column, from the first post to the reply box. Avatars carry a ring in the page colour so it passes behind them.
  const line = (first: boolean, last: boolean) => <span aria-hidden className={cn("absolute left-4 w-px -translate-x-1/2 bg-border", first ? "top-9" : "top-0", last ? "h-3" : "bottom-0")} />;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <LiveRefresh />
      <header className="space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link href="/support" className="inline-flex items-center gap-1 font-medium hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" />Help
          </Link>
          <span aria-hidden>/</span>
          <span className="tabular-nums" aria-current="page">{t.number}</span>
        </nav>
        <div className="flex items-start justify-between gap-4">
          <h1 className="min-w-0 text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">{t.title}</h1>
          {!resolved && (
            <div className="shrink-0">
              <ActionButton variant="outline" size="sm" action={resolveTicket.bind(null, t.id)} pendingLabel="Resolving...">
                <CheckCircle2 aria-hidden className="size-4" />Mark as resolved
              </ActionButton>
            </div>
          )}
        </div>
      </header>

      <div className="grid items-start gap-8 @4xl:grid-cols-[minmax(0,7fr)_minmax(16rem,3fr)]">
        <div className="min-w-0">
          <ol>
            {entries.map((e, i) => {
              if (e.kind === "activity") {
                const a = ACTIVITY[e.a.kind], Icon = a.icon;
                return (
                  <li key={i} className="relative flex items-center gap-3 pb-6">
                    {line(i === 0, false)}
                    <span className="relative flex size-8 shrink-0 items-center justify-center"><span className="rounded-full bg-background py-1"><Icon aria-hidden className={cn("size-4", a.tone)} /></span></span>
                    <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">{a.text(e.a)} · <RelativeTime value={e.at} /></p>
                  </li>
                );
              }
              const { m } = e, team = m.side === "platform";
              return (
                <li key={i} className="relative flex gap-3 pb-6">
                  {line(i === 0, false)}
                  <Avatar name={team ? "Veenix" : m.authorName || "Member"} className={cn("relative mt-0.5 ring-4 ring-background", !team && "bg-muted text-muted-foreground")} />
                  <div className={cn("min-w-0 flex-1 rounded-xl border p-4", team ? "border-primary/30 bg-primary/5" : "bg-card")}>
                    <div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="text-sm font-semibold text-foreground">{m.authorName || (team ? "Veenix support" : "Member")}</span>
                      {team && <span className="rounded bg-primary px-1.5 py-0.5 text-[11px] font-medium text-primary-foreground">Veenix team</span>}
                      <span className="ml-auto">{formatDateTime(m.at)}</span>
                    </div>
                    <TicketMarkdown>{m.body}</TicketMarkdown>
                    {m.attachments.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {m.attachments.map((f) => (
                          <li key={f.url}>
                            <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs hover:border-primary/40 hover:text-primary">
                              <Paperclip aria-hidden className="size-3 shrink-0" /><span className="truncate">{f.name}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    {e.first && <TechDetails context={t.context} />}
                  </div>
                </li>
              );
            })}
            <li className="relative flex gap-3">
              {line(false, true)}
              <Avatar name={user.name} src={me.user.avatarUrl} className="relative mt-0.5 ring-4 ring-background" />
              <div className="min-w-0 flex-1">
                {resolved && <p className="mb-2 flex items-center gap-2 text-sm text-emerald-800"><CheckCircle2 aria-hidden className="size-4" />This ticket is resolved. Replying reopens it.</p>}
                <ReplyComposer id={t.id} resolved={resolved} />
              </div>
            </li>
          </ol>
        </div>
        <div className="@4xl:sticky @4xl:top-6"><TicketSidebar t={t} companyName={company} /></div>
      </div>
    </div>
  );
}
