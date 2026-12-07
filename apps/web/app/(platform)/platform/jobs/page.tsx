import type { FailedJobDto } from "@veenix/shared";
import { retryJob } from "@/actions/platform";
import { ActionButton } from "@/components/ActionButton";
import { ClampedError } from "@/components/platform/ClampedError";
import { PageHeader } from "@/components/platform/PageHeader";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { platformApi } from "@/lib/api";

export const dynamic = "force-dynamic";

const cols = "grid grid-cols-[minmax(150px,200px)_80px_120px_minmax(0,1fr)_auto] items-start gap-x-4 px-5";

export default async function PlatformJobsPage() {
  const jobs = await platformApi<FailedJobDto[]>("/jobs");
  // One group per job type, the type with most failures first: eleven of one job are one problem to fix.
  const byType = new Map<string, FailedJobDto[]>();
  for (const j of jobs) byType.set(j.type, [...(byType.get(j.type) ?? []), j]);
  const groups = [...byType].sort((a, b) => b[1].length - a[1].length);

  return (
    <section className="grid gap-4">
      <PageHeader title="Failed jobs" count={jobs.length} />
      <p className="text-xs text-muted-foreground">Background work that gave up after its retries. Retry runs a job once more; if it fails again it comes back here with the new error.</p>
      {jobs.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No failed jobs.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div className={`${cols} border-b py-2.5 text-xs font-medium text-muted-foreground`}>
            <span>Firm</span><span className="text-right">Attempts</span><span>Failed</span><span>Last error</span><span className="w-[72px]"><span className="sr-only">Actions</span></span>
          </div>
          {groups.map(([type, list]) => (
            <section key={type} aria-label={`${type}, ${list.length} failed`}>
              <h2 className="flex items-center gap-2 border-b bg-muted/50 px-5 py-2">
                <span className="font-mono text-[13px] font-semibold">{type}</span>
                <span className="text-xs font-medium tabular-nums text-muted-foreground">{list.length}</span>
              </h2>
              <ul className="divide-y border-b last:border-b-0">
                {list.map((j) => (
                  <li key={j.id} className={`${cols} py-3 text-[13px]`}>
                    <span className="font-medium">{j.companyName}</span>
                    <span className="text-right tabular-nums">{j.attempts}</span>
                    <RelativeTime value={j.failedAt} className="whitespace-nowrap" />
                    <ClampedError text={j.lastError ?? "No error recorded"} />
                    <ActionButton size="sm" variant="outline" action={retryJob.bind(null, j.orgId, j.id)} pendingLabel="Retrying...">Retry</ActionButton>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
