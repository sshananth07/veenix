"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertCircle, Eye, MoreHorizontal, Search } from "lucide-react";
import type { PlatformFirmDto } from "@veenix/shared";
import { deleteFirm, reactivateFirm, resendOwnerInvite, restoreFirm, startViewAs, suspendFirm } from "@/actions/platform";
import { FormDialog } from "@/components/FormDialog";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { Sparkline } from "@/components/platform/Sparkline";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ActionResult } from "@/lib/actionResult";
import { DOT, FIRM_STATE, SETUP_STEPS, usd } from "@/lib/platform";
import { cn, formatDate } from "@/lib/utils";

export type FirmRow = PlatformFirmDto & { spendMicros: number; series: number[] };

type State = PlatformFirmDto["state"];
const CHIPS: { key: State | "all"; label: string; dot?: string }[] = [
  { key: "all", label: "All" },
  ...(["active", "invited", "suspended", "deleting"] as const).map((key) => ({ key, label: FIRM_STATE[key].label, dot: FIRM_STATE[key].dot })),
];

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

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
  const [dialog, setDialog] = useState<{ kind: "suspend" | "delete"; firm: FirmRow } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // One place for every non-dialog action, so a refusal shows above the table whichever control raised it.
  const run = (key: string, action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      setError(null);
      setBusy(key);
      const result = await action();
      if (!result.ok) setError(result.error);
      setBusy(null);
    });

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

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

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
            {shown.map((f) => {
              const state = FIRM_STATE[f.state];
              return (
                <TableRow key={f.id}>
                  <TableCell className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-semibold text-primary">{initials(f.companyName)}</span>
                      <div className="flex min-w-0 flex-col gap-px">
                        <span className="whitespace-nowrap font-semibold">{f.companyName}</span>
                        <Sub f={f} />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-xs font-medium", state.pill)}>
                      <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", state.dot)} />{state.label}
                    </span>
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
                    <div className="flex items-center justify-end gap-1.5">
                      {f.state === "deleting" ? (
                        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(`${f.id}:undo`, () => restoreFirm(f.id))}>
                          {busy === `${f.id}:undo` ? "Restoring..." : "Undo deletion"}
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(`${f.id}:view`, () => startViewAs(f.id))}>
                          <Eye aria-hidden />{busy === `${f.id}:view` ? "Opening..." : "View as"}
                        </Button>
                      )}
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`More actions for ${f.companyName}`}><MoreHorizontal aria-hidden /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem asChild><Link href={`/platform/firms/${f.id}/export`}>Export data</Link></DropdownMenuItem>
                          {f.state === "invited" && <DropdownMenuItem onSelect={() => run(`${f.id}:resend`, () => resendOwnerInvite(f.id))}>Resend invite</DropdownMenuItem>}
                          {(f.state === "active" || f.state === "invited") && <DropdownMenuItem onSelect={() => setDialog({ kind: "suspend", firm: f })}>Suspend…</DropdownMenuItem>}
                          {f.state === "suspended" && <DropdownMenuItem onSelect={() => run(`${f.id}:reactivate`, () => reactivateFirm(f.id))}>Reactivate</DropdownMenuItem>}
                          {f.state !== "deleting" && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-red-700 focus:bg-red-50 focus:text-red-700" onSelect={() => setDialog({ kind: "delete", firm: f })}>Delete…</DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {shown.length === 0 && <p className="p-8 text-center text-[13px] text-muted-foreground">No firms match.</p>}
      </div>

      {/* Rendered outside the menus: a dialog opened from a menu item would unmount with the menu. */}
      {dialog?.kind === "suspend" && (
        <FormDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title={`Suspend ${dialog.firm.companyName}?`}
          description="Its members are locked out of Veenix, VeenBot and WhatsApp until you reactivate it. Nothing is deleted."
          submitLabel="Suspend"
          pendingLabel="Suspending..."
          destructive
          action={suspendFirm.bind(null, dialog.firm.id)}
        />
      )}
      {dialog?.kind === "delete" && (
        <FormDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title={`Delete ${dialog.firm.companyName}?`}
          description="Its members are locked out now. In 30 days every record, file and setting of this firm is removed for good. You can undo until then. Export its data first if it may want it."
          submitLabel="Delete in 30 days"
          pendingLabel="Marking..."
          destructive
          action={deleteFirm.bind(null, dialog.firm.id)}
        />
      )}
    </div>
  );
}
