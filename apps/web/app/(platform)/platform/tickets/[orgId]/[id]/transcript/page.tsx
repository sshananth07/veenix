import { Bot, User } from "lucide-react";
import type { PlatformTicketDto, TicketTranscriptDto } from "@veenix/shared";
import { PageHeader } from "@/components/platform/PageHeader";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { platformApi } from "@/lib/api";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** The VeenBot chat a ticket was raised from, text only. Opening it is a platform request, so it lands in the audit log. */
export default async function TranscriptPage(props: { params: Promise<{ orgId: string; id: string }> }) {
  const { orgId, id } = await props.params;
  const [t, chat] = await Promise.all([
    platformApi<PlatformTicketDto>(`/firms/${orgId}/tickets/${id}`),
    platformApi<TicketTranscriptDto>(`/firms/${orgId}/tickets/${id}/transcript`),
  ]);
  return (
    <div>
      <PageHeader
        title="VeenBot chat"
        crumbs={[{ label: "Tickets", href: "/platform/tickets" }, { label: t.number, href: `/platform/tickets/${orgId}/${id}` }, { label: "VeenBot chat" }]}
        subtitle={`${t.companyName} · ${t.raisedByName || "a member"}`}
      />
      <div className="max-w-3xl py-6">
        {chat.messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">There are no messages left in this chat.</p>
        ) : (
          <ol className="grid gap-4">
            {chat.messages.map((m, i) => {
              const bot = m.role === "assistant";
              return (
                <li key={i} className="flex gap-3">
                  <span aria-hidden className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", bot ? "bg-indigo-100 text-indigo-800" : "bg-slate-200 text-slate-700")}>
                    {bot ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex items-baseline gap-2 text-[13px]">
                      <span className="font-semibold">{bot ? "VeenBot" : t.raisedByName || "Member"}</span>
                      <RelativeTime value={m.at} className="ml-auto text-xs text-muted-foreground" />
                    </div>
                    <p className={cn("whitespace-pre-wrap break-words rounded-xl border px-4 py-3 text-sm leading-relaxed", bot ? "border-indigo-100 bg-indigo-50/60" : "bg-card")}>{m.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p className="mt-6 text-xs text-muted-foreground">Latest 200 messages, text only. Viewing this is recorded in the audit log.</p>
      </div>
    </div>
  );
}
