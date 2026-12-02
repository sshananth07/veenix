import Link from "next/link";
import { Activity } from "lucide-react";
import type { ServiceHealthDto } from "@veenix/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const NAME: Record<string, string> = {
  mongo: "Database (MongoDB)", valkey: "Cache and queue (Valkey)", storage: "File storage", mail: "Mail", jobs: "Job queue",
  cron: "Daily cron", search: "Search index", openai: "OpenAI", whatsapp: "WhatsApp",
};

export default async function PlatformHealthPage() {
  const [services, at] = [await platformApi<ServiceHealthDto[]>("/health"), new Date()];
  const down = services.filter((s) => !s.up);
  return (
    <section className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Activity className="h-5 w-5 text-primary" />
          <h1 className="text-2xl font-semibold tracking-tight">Service health</h1>
          <span className="text-sm text-muted-foreground">{down.length ? `${down.length} down` : "All up"}, checked {formatDateTime(at)}</span>
        </div>
        <Button asChild size="sm" variant="outline"><Link href="/platform/health" prefetch={false}>Check again</Link></Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Required services decide what public /v1/health answers: an uptime monitor watching it emails you when one goes down and when it recovers.
      </p>
      <div className="rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {services.map((s) => (
              <TableRow key={s.service}>
                <TableCell>
                  <span className="font-medium">{NAME[s.service] ?? s.service}</span>
                  {s.required && <span className="ml-2 text-xs text-muted-foreground">Required</span>}
                </TableCell>
                <TableCell><Badge variant={s.up ? "success" : s.required ? "destructive" : "warning"}>{s.up ? "Up" : "Down"}</Badge></TableCell>
                <TableCell className="text-sm text-muted-foreground">{s.detail}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
