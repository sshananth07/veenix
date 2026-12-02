import { ListRestart } from "lucide-react";
import type { FailedJobDto } from "@veenix/shared";
import { retryJob } from "@/actions/platform";
import { ActionButton } from "@/components/ActionButton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PlatformJobsPage() {
  const jobs = await platformApi<FailedJobDto[]>("/jobs");
  return (
    <section className="grid gap-4">
      <div className="flex items-center gap-3">
        <ListRestart className="h-5 w-5 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">Failed jobs</h1>
        <span className="text-sm text-muted-foreground">{jobs.length}</span>
      </div>
      <p className="text-xs text-muted-foreground">Background work that gave up after its retries. Retry runs a job once more; if it fails again it comes back here with the new error.</p>
      {jobs.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No failed jobs.</p>
      ) : (
        <div className="rounded-xl border bg-card shadow-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Firm</TableHead>
                <TableHead>Job</TableHead>
                <TableHead className="text-right">Attempts</TableHead>
                <TableHead>Last error</TableHead>
                <TableHead>Failed</TableHead>
                <TableHead className="text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((j) => (
                <TableRow key={j.id} className="align-top">
                  <TableCell className="font-medium">{j.companyName}</TableCell>
                  <TableCell className="font-mono text-xs">{j.type}</TableCell>
                  <TableCell className="text-right tabular-nums">{j.attempts}</TableCell>
                  <TableCell className="max-w-lg break-words text-xs text-muted-foreground">{j.lastError ?? "No error recorded"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{formatDateTime(j.failedAt)}</TableCell>
                  <TableCell className="text-right">
                    <ActionButton size="sm" variant="outline" action={retryJob.bind(null, j.orgId, j.id)} pendingLabel="Retrying...">Retry</ActionButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
