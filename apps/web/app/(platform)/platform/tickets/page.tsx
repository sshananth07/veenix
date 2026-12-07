import Link from "next/link";
import { ticketAge, type PlatformTicketSummaryDto, type TicketStatus } from "@veenix/shared";
import { PageHeader } from "@/components/platform/PageHeader";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformApi } from "@/lib/api";
import { PLATFORM_TICKET } from "@/lib/platform";

export const dynamic = "force-dynamic";

const TABS: { status: TicketStatus; empty: string }[] = [
  { status: "open", empty: "Nothing needs a reply." },
  { status: "waiting", empty: "Nothing waiting on a firm." },
  { status: "resolved", empty: "No resolved tickets." },
];

function TicketRows({ tickets, empty }: { tickets: PlatformTicketSummaryDto[]; empty: string }) {
  if (tickets.length === 0) return <p className="rounded-xl border bg-card p-6 text-[13px] text-muted-foreground">{empty}</p>;
  const now = new Date();
  return (
    <div className="rounded-xl border bg-card shadow-xs">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Ticket</TableHead>
            <TableHead>Firm</TableHead>
            <TableHead>Problem</TableHead>
            <TableHead>Raised by</TableHead>
            <TableHead>Last activity</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tickets.map((t) => {
            const age = t.status === "open" ? ticketAge(t.lastMessageAt, now) : null;
            return (
              <TableRow key={`${t.orgId}/${t.id}`}>
                <TableCell className="tabular-nums">
                  <Link href={`/platform/tickets/${t.orgId}/${t.id}`} className="font-medium text-primary hover:underline">{t.number}</Link>
                </TableCell>
                <TableCell><Link href={`/platform/firms/${t.orgId}`} className="hover:text-primary hover:underline">{t.companyName}</Link></TableCell>
                <TableCell className="max-w-md truncate">{t.title}</TableCell>
                <TableCell>{t.raisedByName || "A member"}{t.source === "veenbot" && <span className="text-xs text-muted-foreground"> via VeenBot</span>}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <RelativeTime value={t.lastMessageAt} />
                  {age?.overdue && (
                    <span title={`No reply for ${age.label}`} className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium tabular-nums text-amber-800">
                      <span className="sr-only">No reply for </span>{age.label}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default async function PlatformTicketsPage() {
  const tickets = await platformApi<PlatformTicketSummaryDto[]>("/tickets");
  return (
    <section className="grid gap-4">
      <PageHeader title="Tickets" count={tickets.length} />
      {tickets.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No firm has reported a problem yet.</p>
      ) : (
        <Tabs defaultValue="open">
          <TabsList>
            {TABS.map(({ status }) => (
              <TabsTrigger key={status} value={status} className="gap-2">
                {PLATFORM_TICKET[status].label}
                <span className="text-xs tabular-nums opacity-70">{tickets.filter((t) => t.status === status).length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          {TABS.map(({ status, empty }) => (
            <TabsContent key={status} value={status}>
              <TicketRows tickets={tickets.filter((t) => t.status === status)} empty={empty} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </section>
  );
}
