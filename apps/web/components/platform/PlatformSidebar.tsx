"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ArrowLeft, Building2, Gauge, LayoutDashboard, LifeBuoy, Megaphone, RotateCcw, type LucideIcon } from "lucide-react";
import type { PlatformSummaryDto } from "@veenix/shared";
import { cn, initials } from "@/lib/utils";

type Item = { href: string; label: string; icon: LucideIcon; badge?: React.ReactNode };

const pill = "ml-auto min-w-5 rounded-full px-1.5 py-px text-center text-[11px] font-semibold tabular-nums";

function healthDot({ required, optional }: PlatformSummaryDto["servicesDown"]) {
  const [color, label] = required ? ["bg-red-500", `${required} required service${required === 1 ? "" : "s"} down`]
    : optional ? ["bg-amber-400", `${optional} service${optional === 1 ? "" : "s"} down`] : ["bg-emerald-500", "All services up"];
  return <span className={cn("ml-auto h-2 w-2 rounded-full", color)}><span className="sr-only">{label}</span></span>;
}

function aiBadge(p: number | null) {
  if (p === null) return null;
  return <span className={cn("ml-auto text-[11px] font-semibold tabular-nums", p >= 100 ? "text-red-400" : p >= 80 ? "text-amber-300" : "text-[#B9BEDA]")} title="Projected share of the OpenAI budget by month-end">{p}%</span>;
}

/** The operator's own surface: dark, so operator mode never looks like a firm's app. */
export function PlatformSidebar({ name, canGoBack, summary }: { name: string; canGoBack: boolean; summary: PlatformSummaryDto }) {
  const path = usePathname();
  const groups: [string, Item[]][] = [
    ["Monitor", [
      { href: "/platform", label: "Overview", icon: LayoutDashboard },
      { href: "/platform/health", label: "Health", icon: Activity, badge: healthDot(summary.servicesDown) },
      { href: "/platform/usage", label: "AI usage", icon: Gauge, badge: aiBadge(summary.projectedPct) },
      { href: "/platform/jobs", label: "Failed jobs", icon: RotateCcw, badge: summary.failedJobs > 0 && <span className={cn(pill, "bg-red-600 text-white")}>{summary.failedJobs}</span> },
    ]],
    ["Manage", [
      { href: "/platform/firms", label: "Firms", icon: Building2, badge: <span className="ml-auto text-xs tabular-nums text-[#8F95BC] group-aria-[current=page]:text-[#B9BEDA]">{summary.firms}</span> },
      { href: "/platform/tickets", label: "Tickets", icon: LifeBuoy, badge: summary.openTickets > 0 && <span className={cn(pill, "bg-amber-300 text-[#0E1330]")}>{summary.openTickets}</span> },
      { href: "/platform/announcements", label: "Announcements", icon: Megaphone },
    ]],
  ];
  const isActive = (href: string) => (href === "/platform" ? path === href : path === href || path.startsWith(`${href}/`));
  const link = "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium outline-none transition-colors hover:bg-[#171D42] hover:text-white focus-visible:ring-2 focus-visible:ring-[#A9B1E3]";

  return (
    <nav aria-label="Platform" className="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col gap-1 overflow-y-auto bg-[#0E1330] px-3 py-5 text-[#B9BEDA]">
      <div className="flex items-center gap-2.5 px-2 pb-5 pt-1">
        <span aria-hidden className="flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-[#3B4BC4] text-[15px] font-bold text-white">V</span>
        <span className="text-[15px] font-semibold text-white">Veenix</span>
        <span className="ml-auto rounded-full bg-[#2A2A2E] px-[7px] py-[3px] text-[10px] font-semibold tracking-[.08em] text-amber-300">OPERATOR</span>
      </div>
      {groups.map(([group, items], i) => (
        <div key={group} className="flex flex-col gap-1">
          <div className={cn("px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[.06em] text-[#8F95BC]", i ? "pt-4" : "pt-2")}>{group}</div>
          {items.map(({ href, label, icon: Icon, badge }) => {
            const active = isActive(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(link, active && "bg-[#1F2757] text-white")}>
                <Icon className="h-[17px] w-[17px] shrink-0" aria-hidden />
                {label}
                {badge}
              </Link>
            );
          })}
        </div>
      ))}
      <div className="min-h-6 grow" />
      {canGoBack && (
        <Link href="/" className={cn(link, "text-[13px] font-normal")}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to Veenix
        </Link>
      )}
      <div className="mt-2 flex items-center gap-2.5 border-t border-[#1F2757] px-2.5 pt-3">
        <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1F2757] text-xs font-semibold text-white">{initials(name)}</span>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-[13px] font-medium text-white">{name}</span>
          <span className="text-xs text-[#8F95BC]">Superadmin</span>
        </div>
      </div>
    </nav>
  );
}
