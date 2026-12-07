"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import type { PlatformFirmDto } from "@veenix/shared";
import { FirmActionButtons, useFirmActions } from "@/components/platform/firm-actions";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { Sparkline } from "@/components/platform/Sparkline";
import { StatePill } from "@/components/platform/StatePill";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DOT, FIRM_STATE, SETUP_STEPS, usd } from "@/lib/platform";
import { cn, formatDate, initials } from "@/lib/utils";

export type FirmRow = PlatformFirmDto & { spendMicros: number; series: number[] };

type State = PlatformFirmDto["state"];
const CHIPS: { key: State | "all"; label: string; dot?: string }[] = [
  { key: "all", label: "All" },
  ...(["active", "invited", "suspended", "deleting"] as const).map((key) => ({ key, label: FIRM_STATE[key].label, dot: FIRM_STATE[key].dot })),
];

function Sub({ f }: { f: FirmRow }) {
  if (f.deleteAt) return <span className="text-xs font-medium text-red-700">Deletes on {formatDate(f.deleteAt)}</span>;
  return <span className="text-xs text-muted-foreground">{f.state === "invited" && f.ownerInvite ? `Invite sent to ${f.ownerInvite}` : `Since ${formatDate(f.createdAt)}`}</span>;
}

function Setup({ setup }: { setup: PlatformFirmDto["setup"] }) {
  const missing = SETUP_STEPS.filter(([k]) => !setup[k]).map(([, label]) => label);
  const done = SETUP_STEPS.length - missing.length;
  return (
    <div className="flex items-center gap-2.5" title={missing.length ? `Missing: ${missing.join(", ")}` : "All set up"}>
      <span aria-hidden className="flex gap-[3px]">
        {SETUP_STEPS.map(([k]) => <span key={k} className={cn("h-1.5 w-3.5 rounded-sm", setup[k] ? "bg-primary" : "bg-border")} />)}
      </span>
      <span className="text-xs text-muted-foreground">{done} of {SETUP_STEPS.length}</span>
    </div>
  );
}

export function FirmsTable({ firms }: { firms: FirmRow[] }) {
  const [filter, setFilter] = useState<State | "all">("all");
  const [query, setQuery] = useState("");
  const actions = useFirmActions();

  const q = query.trim().toLowerCase();
  const shown = firms.filter((f) => (filter === "all" || f.state === filter) && (!q || f.companyName.toLowerCase().includes(q)));
  const count = (key: State | "all") => (key === "all" ? firms.length : firms.filter((f) => f.state === key).length);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {CHIPS.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={filter === c.key}
            onClick={() => setFilter(c.key)}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              filter === c.key ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-ring/40",
            )}
          >
            {c.dot && <span aria-hidden className={cn("h-[7px] w-[7px] rounded-full", c.dot)} />}
            {c.label}
            <span className="opacity-70">{count(c.key)}</span>
          </button>
        ))}
        <label className="relative ml-auto flex items-center">
          <span className="sr-only">Search firms</span>
          <Search aria-hidden className="absolute left-2.5 h-4 w-4 text-muted-foreground" />
          <Input type="search" placeholder="Search firms" value={query} onChange={(e) => setQuery(e.target.value)} className="h-[34px] w-60 pl-8" />
        </label>
      </div>

      {actions.alert}

      <div className="rounded-xl border bg-card shadow-xs">
        <Table className="min-w-[980px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4 text-xs">Firm</TableHead>
              <TableHead className="px-4 text-xs">State</TableHead>
              <TableHead className="px-4 text-right text-xs">Members</TableHead>
              <TableHead className="px-4 text-xs">Last activity</TableHead>
              <TableHead className="px-4 text-xs">Setup</TableHead>
              <TableHead className="px-4 text-xs">AI spend this month</TableHead>
              <TableHead className="px-4"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((f) => (
                <TableRow key={f.id}>
                  <TableCell className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-semibold text-primary">{initials(f.companyName)}</span>
                      <div className="flex min-w-0 flex-col gap-px">
                        <Link href={`/platform/firms/${f.id}`} className="whitespace-nowrap rounded-sm font-semibold outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring">{f.companyName}</Link>
                        <Sub f={f} />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <StatePill state={f.state} />
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right tabular-nums">{f.members}</TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3">
                    {f.lastActivityAt ? <RelativeTime value={f.lastActivityAt} /> : <span className="text-muted-foreground">None yet</span>}
                  </TableCell>
                  <TableCell className="px-4 py-3"><Setup setup={f.setup} /></TableCell>
                  <TableCell className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Sparkline values={f.series} label={`Daily AI spend this month for ${f.companyName}`} />
                      <span className="whitespace-nowrap tabular-nums">{f.spendMicros ? usd(f.spendMicros) : "—"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <FirmActionButtons firm={f} actions={actions} />
                  </TableCell>
                </TableRow>
            ))}
          </TableBody>
        </Table>
        {shown.length === 0 && <p className="p-8 text-center text-[13px] text-muted-foreground">No firms match.</p>}
      </div>

      {actions.dialogs}
    </div>
  );
}
