import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import type { ServiceHealthDto } from "@veenix/shared";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/platform/PageHeader";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { platformApi } from "@/lib/api";
import { DOT, SERVICE_NAME } from "@/lib/platform";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const name = (s: ServiceHealthDto) => SERVICE_NAME[s.service] ?? s.service;
const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export default async function PlatformHealthPage() {
  const services = await platformApi<ServiceHealthDto[]>("/health");
  const at = new Date();
  const down = services.filter((s) => !s.up);
  const requiredDown = down.filter((s) => s.required);
  // Down tiles first, required before optional; the rest keep the API's order.
  const rank = (s: ServiceHealthDto) => (s.up ? 2 : s.required ? 0 : 1);
  const tiles = [...services].sort((a, b) => rank(a) - rank(b));

  const banner = down.length === 0
    ? { tone: "border-emerald-200 bg-emerald-50 text-emerald-900", icon: CircleCheck, text: "All systems operational" }
    : requiredDown.length
      ? { tone: "border-red-200 bg-red-50 text-red-900", icon: TriangleAlert, text: `${n(requiredDown.length, "required service")} down: ${requiredDown.map(name).join(", ")}` }
      : { tone: "border-amber-200 bg-amber-50 text-amber-900", icon: TriangleAlert, text: `${n(down.length, "optional service")} down: ${down.map(name).join(", ")}` };
  const Icon = banner.icon;

  return (
    <section className="grid gap-4">
      <PageHeader title="Health" meta={<>Checked <RelativeTime value={at} /></>}>
        <Button asChild size="sm" variant="outline"><Link href="/platform/health" prefetch={false}>Check again</Link></Button>
      </PageHeader>

      <p role="status" className={cn("flex items-center gap-2.5 rounded-xl border px-4 py-3 text-[15px] font-semibold", banner.tone)}>
        <Icon aria-hidden className="h-5 w-5 shrink-0" />
        {banner.text}
      </p>

      <ul className="grid grid-cols-3 gap-3">
        {tiles.map((s) => (
          <li
            key={s.service}
            className={cn(
              "flex min-w-0 flex-col gap-2 rounded-xl border bg-card px-4 py-3.5",
              !s.up && (s.required ? "border-red-300" : "border-amber-300"),
            )}
          >
            <div className="flex items-center gap-2">
              <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", s.up ? DOT.green : s.required ? DOT.red : DOT.amber)} />
              <span className="truncate text-sm font-semibold">{name(s)}</span>
              {s.required && <span title="Required: decides what public /v1/health answers" className="rounded bg-muted px-1.5 py-px text-[10px] font-semibold tracking-wide text-muted-foreground">REQUIRED</span>}
              <span className={cn("ml-auto text-xs font-medium", s.up ? "text-emerald-700" : s.required ? "text-red-700" : "text-amber-800")}>{s.up ? "Up" : "Down"}</span>
            </div>
            <p className="break-words text-[13px] text-muted-foreground">{s.detail || (s.up ? "Working" : "Not responding")}</p>
          </li>
        ))}
      </ul>

      <p className="text-xs text-muted-foreground">
        Required services decide what public /v1/health answers: an uptime monitor watching it emails you when one goes down and when it recovers.
      </p>
    </section>
  );
}
