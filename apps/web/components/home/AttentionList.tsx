import Link from "next/link";
import { CircleAlert } from "lucide-react";
import type { DashboardRowDto } from "@veenix/shared";
import type { Priority } from "@/lib/attention";
import { cn } from "@/lib/utils";

const PRIORITY_STYLE: Record<Priority, { label: string; dot: string; pill: string }> = {
  high: { label: "High", dot: "bg-red-100 text-red-600", pill: "bg-red-100 text-red-800" },
  medium: { label: "Medium", dot: "bg-amber-100 text-amber-600", pill: "bg-amber-100 text-amber-800" },
  low: { label: "Low", dot: "bg-blue-100 text-blue-600", pill: "bg-blue-100 text-blue-800" },
};

const hrefOf = (r: DashboardRowDto) => (r.target.kind === "lead" ? `/leads/${r.target.id}` : `/projects/${r.target.id}?tab=${r.target.tab}`);

/** The Home "Needs your attention" table: Home shows the first few rows, See all shows every one. */
export function AttentionList({ rows, footer }: { rows: DashboardRowDto[]; footer?: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="hidden grid-cols-[90px_1.1fr_1.5fr_130px_84px] gap-4 bg-muted/40 px-4 py-2.5 text-xs font-medium text-muted-foreground @3xl:grid">
        <span>Priority</span>
        <span>Project / Lead</span>
        <span>Issue / Task</span>
        <span>Status</span>
        <span className="text-right">Action</span>
      </div>
      <ul className="divide-y">
        {rows.map((r) => {
          const p = PRIORITY_STYLE[r.priority];
          return (
            <li key={r.key} className="grid items-center gap-x-4 gap-y-2 px-4 py-3.5 @3xl:grid-cols-[90px_1.1fr_1.5fr_130px_84px]">
              <span className="flex items-center gap-2 text-sm font-medium">
                <span className={cn("flex h-7 w-7 items-center justify-center rounded-full", p.dot)}>
                  <CircleAlert className="h-4 w-4" />
                </span>
                <span className="text-xs">{p.label}</span>
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-snug">{r.name}</div>
                <div className="text-xs text-muted-foreground">
                  {r.sub}
                  {r.place ? ` · ${r.place}` : ""}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium">{r.title}</div>
                <div className="text-xs text-muted-foreground">{r.text}</div>
              </div>
              <span className={cn("w-fit rounded-full px-2.5 py-0.5 text-xs font-medium", p.pill)}>{r.status}</span>
              <Link
                href={hrefOf(r)}
                className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 @3xl:justify-self-end"
              >
                View
              </Link>
            </li>
          );
        })}
      </ul>
      {footer}
    </div>
  );
}
