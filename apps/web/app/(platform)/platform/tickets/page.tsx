import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import type { PlatformTicketSummaryDto } from "@veenix/shared";
import { TicketStatusBadge } from "@/components/support/TicketStatusBadge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PlatformTicketsPage() {
  const tickets = await platformApi<PlatformTicketSummaryDto[]>("/tickets");
  const open = tickets.filter((t) => t.status === "open").length;
  return (
    <section className="grid gap-4">
      <div className="flex items-center gap-3">
        <LifeBuoy className="h-5 w-5 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">Tickets</h1>
        <span className="text-sm text-muted-foreground">{open} open of {tickets.length}</span>
      </div>
      {tickets.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No firm has reported a problem yet.</p>
      ) : (
        <div className="rounded-xl border bg-card shadow-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ticket</TableHead>
                <TableHead>Firm</TableHead>
                <TableHead>Problem</TableHead>
                <TableHead>Raised by</TableHead>
                <TableHead>Last activity</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.map((t) => (
                <TableRow key={`${t.orgId}/${t.id}`}>
                  <TableCell className="tabular-nums">
                    <Link href={`/platform/tickets/${t.orgId}/${t.id}`} className="font-medium text-primary hover:underline">{t.number}</Link>
                  </TableCell>
                  <TableCell>{t.companyName}</TableCell>
                  <TableCell className="max-w-md truncate">{t.title}</TableCell>
                  <TableCell>{t.raisedByName || "A member"}{t.source === "veenbot" && <span className="text-xs text-muted-foreground"> via VeenBot</span>}</TableCell>
                  <TableCell>{formatDateTime(t.lastMessageAt)}</TableCell>
                  <TableCell><TicketStatusBadge status={t.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
