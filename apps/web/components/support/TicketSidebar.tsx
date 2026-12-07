import { Eye } from "lucide-react";
import type { TicketDto } from "@veenix/shared";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { Avatar } from "@/components/ui/avatar";
import { formatDateTime } from "@/lib/utils";
import { NotifyToggle } from "./NotifyToggle";
import { TicketStatusBadge } from "./TicketStatusBadge";
import { CATEGORY_LABEL } from "./ticket-meta";

/** Everyone who has written on the ticket, once each, in order of first appearance. */
function participants(t: TicketDto) {
  const seen = new Map<string, { name: string; role: string; team: boolean }>();
  for (const m of t.messages) {
    const team = m.side === "platform", name = m.authorName || (team ? "Veenix support" : "Member");
    if (!seen.has(name)) seen.set(name, { name, team, role: team ? "Veenix team" : name === t.raisedByName ? "Raised this" : "Replied" });
  }
  return [...seen.values()];
}

/** One panel, plain rows: the facts that used to crowd the header, who is in the conversation, and who can see it. */
export function TicketSidebar({ t, companyName }: { t: TicketDto; companyName: string }) {
  const rows: [string, React.ReactNode][] = [
    ["Status", <TicketStatusBadge key="s" status={t.status} />],
    ["Area", CATEGORY_LABEL[t.category]],
    ["Ticket", <span key="n" className="tabular-nums">{t.number}</span>],
    ["Raised", <time key="r" dateTime={new Date(t.createdAt).toISOString()}>{formatDateTime(t.createdAt)}</time>],
    ["Updated", <RelativeTime key="u" value={t.lastMessageAt} />],
  ];
  return (
    <aside aria-label="Ticket details" className="divide-y rounded-xl border bg-card shadow-xs">
      <section className="p-4">
        <h2 className="mb-3 text-sm font-semibold">Details</h2>
        <dl className="grid grid-cols-[5rem_1fr] items-center gap-x-3 gap-y-2.5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="p-4">
        <h2 className="mb-3 text-sm font-semibold">People</h2>
        <ul className="space-y-2.5">
          {participants(t).map((p) => (
            <li key={p.name} className="flex items-center gap-2.5">
              <Avatar name={p.team ? "Veenix" : p.name} className={p.team ? undefined : "bg-muted text-muted-foreground"} />
              <div className="min-w-0 text-sm leading-tight">
                <p className="truncate font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">{p.role}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3.5 flex items-start gap-2 text-xs text-muted-foreground">
          <Eye aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>Visible to {companyName}. Anyone in your company can read and reply.</span>
        </p>
      </section>
      <section className="p-4">
        <h2 className="mb-3 text-sm font-semibold">Notifications</h2>
        <NotifyToggle id={t.id} following={t.following} />
      </section>
    </aside>
  );
}
