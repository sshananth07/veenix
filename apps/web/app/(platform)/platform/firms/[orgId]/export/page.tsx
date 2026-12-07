import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import type { FirmExportDto, PlatformFirmDto } from "@veenix/shared";
import { startFirmExport } from "@/actions/platform";
import { ActionButton } from "@/components/ActionButton";
import { Badge } from "@/components/ui/badge";
import { platformApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATE: Record<FirmExportDto["state"], { label: string; variant: "secondary" | "warning" | "success" | "destructive" }> = {
  none: { label: "Not exported", variant: "secondary" },
  running: { label: "Exporting", variant: "warning" },
  ready: { label: "Ready", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
};

export default async function FirmExportPage(props: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await props.params;
  const [x, firms] = await Promise.all([platformApi<FirmExportDto>(`/firms/${orgId}/export`), platformApi<PlatformFirmDto[]>("/firms")]);
  const firm = firms.find((f) => f.id === orgId);
  return (
    <section className="grid max-w-3xl gap-4">
      <Link href={`/platform/firms/${orgId}`} className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" />
        {firm?.companyName ?? "Firm"}
      </Link>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Export {firm?.companyName ?? "firm"}</h1>
          <Badge variant={STATE[x.state].variant}>{STATE[x.state].label}</Badge>
        </div>
        {firm?.state !== "deleting" && x.state !== "running" && (
          <ActionButton size="sm" action={startFirmExport.bind(null, orgId)} pendingLabel="Starting...">{x.state === "none" ? "Export data" : "Export again"}</ActionButton>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Every record the firm has, as gzipped JSON, plus a copy of every file it uploaded or generated. Links work for an hour; reload the page for fresh ones.
      </p>
      {x.requestedAt && <p className="text-sm">Requested {formatDateTime(x.requestedAt)}{x.state === "running" && ". Reload in a minute."}</p>}
      {x.state === "failed" && <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{x.error ?? "The export failed."}</p>}
      {x.records && (
        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <a href={x.records.url} className="inline-flex items-center gap-2 font-medium text-primary hover:underline">
            <Download className="h-4 w-4" />
            Records (records.json.gz)
          </a>
          <h2 className="mb-1 mt-4 text-sm font-medium text-muted-foreground">Files ({x.files.length})</h2>
          {x.files.length === 0 ? (
            <p className="text-sm text-muted-foreground">No files.</p>
          ) : (
            <ul className="max-h-96 space-y-0.5 overflow-auto text-sm">
              {x.files.map((f) => <li key={f.name}><a href={f.url} className="font-mono text-xs text-primary hover:underline">{f.name}</a></li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
