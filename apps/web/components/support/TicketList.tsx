"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bot, Search, X } from "lucide-react";
import { formatDateTime, formatRelative, type TicketStatus, type TicketSummaryDto } from "@veenix/shared";
import { useAssistantPanel } from "@/components/assistant/AssistantPanel";
import { cn } from "@/lib/utils";
import { TicketStatusBadge } from "./TicketStatusBadge";
import { CATEGORY_LABEL } from "./ticket-meta";

type Tab = "all" | TicketStatus;
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "waiting", label: "Needs your reply" },
  { id: "resolved", label: "Resolved" },
];

/** The company's tickets, searchable on this page so a teammate's report is found before a new one is raised. */
export function TicketList({ tickets }: { tickets: TicketSummaryDto[] }) {
  const router = useRouter();
  const assistant = useAssistantPanel();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");

  const count = (t: Tab) => (t === "all" ? tickets.length : tickets.filter((x) => x.status === t).length);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return tickets
      .filter((t) => tab === "all" || t.status === tab)
      .filter((t) => {
        const hay = `${t.number} ${t.title} ${t.raisedByName} ${CATEGORY_LABEL[t.category]}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => +new Date(b.lastMessageAt) - +new Date(a.lastMessageAt));
  }, [tickets, tab, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card px-4 py-2.5 text-sm shadow-xs">
        <Bot aria-hidden className="size-4 text-primary" />
        <span className="font-medium">Need a quick answer?</span>
        <span className="text-muted-foreground">VeenBot can explain how things work, instantly.</span>
        <button type="button" onClick={() => assistant.setOpen(true)} className="ml-auto font-medium text-primary hover:underline">Ask VeenBot</button>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div role="tablist" aria-label="Filter tickets" className="flex gap-1 border-b">
          {TABS.map((t) => {
            const n = count(t.id), active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  "-mb-px inline-flex items-center gap-2 border-b-2 px-3 pb-2.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
                  active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                <span className={cn("rounded-full px-1.5 text-xs tabular-nums", t.id === "waiting" && n > 0 ? "bg-amber-100 text-amber-900" : "bg-muted text-muted-foreground")}>{n}</span>
              </button>
            );
          })}
        </div>
        <label className="relative block w-72">
          <span className="sr-only">Search tickets</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by subject, number or person"
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring"
          />
        </label>
      </div>

      {tickets.length === 0 ? (
        <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">Nothing reported yet. If something isn&apos;t working, use Report a problem and the Veenix team will pick it up.</p>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
          No tickets match{q ? <> &ldquo;{q}&rdquo;</> : null}.
          <button type="button" onClick={() => { setQ(""); setTab("all"); }} className="ml-2 inline-flex items-center gap-1 font-medium text-primary hover:underline"><X aria-hidden className="size-3" />Clear filters</button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                <th scope="col" className="w-28 px-5 py-2.5">Ticket</th>
                <th scope="col" className="px-3 py-2.5">Subject</th>
                <th scope="col" className="w-44 px-3 py-2.5">Status</th>
                <th scope="col" className="w-40 px-3 py-2.5">Raised by</th>
                <th scope="col" className="w-48 px-5 py-2.5">Last updated</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((t) => (
                <tr key={t.id} onClick={() => router.push(`/support/${t.id}`)} className="cursor-pointer hover:bg-muted/50">
                  <td className="px-5 py-3.5 font-medium tabular-nums text-muted-foreground">{t.number}</td>
                  <td className="max-w-0 px-3 py-3.5">
                    <Link href={`/support/${t.id}`} onClick={(e) => e.stopPropagation()} className={cn("block truncate hover:underline", t.status === "waiting" ? "font-semibold" : "font-medium")}>{t.title}</Link>
                    <span className="text-xs text-muted-foreground">{CATEGORY_LABEL[t.category]}</span>
                  </td>
                  <td className="px-3 py-3.5"><TicketStatusBadge status={t.status} /></td>
                  <td className="truncate px-3 py-3.5">{t.raisedByName || "A member"}</td>
                  <td className="px-5 py-3.5">
                    <time dateTime={new Date(t.lastMessageAt).toISOString()} title={formatDateTime(t.lastMessageAt)} suppressHydrationWarning>{formatRelative(t.lastMessageAt)}</time>
                    <span className="block truncate text-xs text-muted-foreground">by {t.lastReply.side === "platform" ? "Veenix team" : t.lastReply.name || "a member"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
