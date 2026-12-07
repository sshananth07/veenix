import type { TicketSummaryDto } from "@veenix/shared";
import { LiveRefresh } from "@/components/LiveRefresh";
import { ReportProblem } from "@/components/support/ReportProblem";
import { TicketList } from "@/components/support/TicketList";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function SupportPage(props: { searchParams: Promise<{ from?: string }> }) {
  const [{ from }, tickets] = await Promise.all([props.searchParams, api<TicketSummaryDto[]>("/tickets")]);
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Help</h1>
          <p className="mt-1 text-muted-foreground">Report a problem to the Veenix team and follow the replies here. Everyone in your company can see these, so search before you report.</p>
        </div>
        <ReportProblem from={from} />
      </div>
      <TicketList tickets={tickets} />
    </div>
  );
}
