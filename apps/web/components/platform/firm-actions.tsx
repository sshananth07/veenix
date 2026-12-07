"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertCircle, Eye, MoreHorizontal } from "lucide-react";
import type { PlatformFirmDto } from "@veenix/shared";
import { deleteFirm, reactivateFirm, resendOwnerInvite, restoreFirm, startViewAs, suspendFirm } from "@/actions/platform";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ActionResult } from "@/lib/actionResult";

type Firm = Pick<PlatformFirmDto, "id" | "companyName" | "state">;

/**
 * Every firm action in one place, so the Firms list, the firm page header and its danger zone behave the same.
 * Non-dialog actions go through `run`, so a refusal shows as one alert whichever control raised it.
 */
export function useFirmActions(firm: Firm | null = null) {
  const [dialog, setDialog] = useState<{ kind: "suspend" | "delete"; firm: Firm } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (key: string, action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      setError(null);
      setBusy(key);
      const result = await action();
      if (!result.ok) setError(result.error);
      setBusy(null);
    });

  const alert = error && (
    <p role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      {error}
    </p>
  );

  // Rendered outside any menu: a dialog opened from a menu item would unmount with the menu.
  const dialogs = (
    <>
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
    </>
  );

  return {
    alert, dialogs, pending, busy,
    suspend: (f: Firm = firm!) => setDialog({ kind: "suspend", firm: f }),
    remove: (f: Firm = firm!) => setDialog({ kind: "delete", firm: f }),
    viewAs: (f: Firm = firm!) => run(`${f.id}:view`, () => startViewAs(f.id)),
    undoDeletion: (f: Firm = firm!) => run(`${f.id}:undo`, () => restoreFirm(f.id)),
    resendInvite: (f: Firm = firm!) => run(`${f.id}:resend`, () => resendOwnerInvite(f.id)),
    reactivate: (f: Firm = firm!) => run(`${f.id}:reactivate`, () => reactivateFirm(f.id)),
  };
}

export type FirmActions = ReturnType<typeof useFirmActions>;

/** View as (or Undo deletion) and the ⋯ menu. On the firm page itself, "Open firm page" is left out. */
export function FirmActionButtons({ firm, actions, onFirmPage = false }: { firm: Firm; actions: FirmActions; onFirmPage?: boolean }) {
  const { pending, busy } = actions;
  return (
    <div className="flex items-center justify-end gap-1.5">
      {firm.state === "deleting" ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => actions.undoDeletion(firm)}>
          {busy === `${firm.id}:undo` ? "Restoring..." : "Undo deletion"}
        </Button>
      ) : (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => actions.viewAs(firm)}>
          <Eye aria-hidden />{busy === `${firm.id}:view` ? "Opening..." : "View as"}
        </Button>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`More actions for ${firm.companyName}`}><MoreHorizontal aria-hidden /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {!onFirmPage && <DropdownMenuItem asChild><Link href={`/platform/firms/${firm.id}`}>Open firm page</Link></DropdownMenuItem>}
          <DropdownMenuItem asChild><Link href={`/platform/firms/${firm.id}/export`}>Export data</Link></DropdownMenuItem>
          {firm.state === "invited" && <DropdownMenuItem onSelect={() => actions.resendInvite(firm)}>Resend invite</DropdownMenuItem>}
          {(firm.state === "active" || firm.state === "invited") && <DropdownMenuItem onSelect={() => actions.suspend(firm)}>Suspend…</DropdownMenuItem>}
          {firm.state === "suspended" && <DropdownMenuItem onSelect={() => actions.reactivate(firm)}>Reactivate</DropdownMenuItem>}
          {firm.state !== "deleting" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-red-700 focus:bg-red-50 focus:text-red-700" onSelect={() => actions.remove(firm)}>Delete…</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** The firm page's header actions. The alert floats under them so a refusal doesn't push the header around. */
export function FirmHeaderActions({ firm }: { firm: Firm }) {
  const actions = useFirmActions(firm);
  return (
    <div className="relative">
      <FirmActionButtons firm={firm} actions={actions} onFirmPage />
      {actions.alert && <div className="absolute right-0 top-full z-20 mt-2 w-96">{actions.alert}</div>}
      {actions.dialogs}
    </div>
  );
}

/** Destructive and state-changing actions, Delete last. Same dialogs as the list's menu. */
export function FirmDangerZone({ firm }: { firm: Firm }) {
  const actions = useFirmActions(firm);
  const { pending, busy } = actions;
  const row = "flex items-center justify-between gap-4 px-5 py-4";
  return (
    <section aria-labelledby="danger-title" className="rounded-xl border border-red-200 bg-card shadow-xs">
      <h2 id="danger-title" className="border-b border-red-200 px-5 py-3 text-sm font-semibold text-red-800">Danger zone</h2>
      <div className="divide-y">
        {actions.alert && <div className="p-4">{actions.alert}</div>}
        {firm.state !== "deleting" && (
          <div className={row}>
            <div>
              <div className="text-sm font-medium">{firm.state === "suspended" ? "Reactivate this firm" : "Suspend this firm"}</div>
              <p className="text-[13px] text-muted-foreground">
                {firm.state === "suspended" ? "Lets its members back in." : "Locks its members out of Veenix, VeenBot and WhatsApp. Nothing is deleted."}
              </p>
            </div>
            {firm.state === "suspended" ? (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => actions.reactivate()}>{busy === `${firm.id}:reactivate` ? "Reactivating..." : "Reactivate"}</Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => actions.suspend()}>Suspend…</Button>
            )}
          </div>
        )}
        <div className={row}>
          <div>
            <div className="text-sm font-medium">Export data</div>
            <p className="text-[13px] text-muted-foreground">Every record and file the firm has, to hand over before a deletion.</p>
          </div>
          <Button size="sm" variant="outline" asChild><Link href={`/platform/firms/${firm.id}/export`}>Export data</Link></Button>
        </div>
        <div className={row}>
          <div>
            <div className="text-sm font-medium">{firm.state === "deleting" ? "Undo deletion" : "Delete this firm"}</div>
            <p className="text-[13px] text-muted-foreground">
              {firm.state === "deleting" ? "Brings the firm back before its data is removed." : "Removes every record and file after 30 days. You can undo until then."}
            </p>
          </div>
          {firm.state === "deleting" ? (
            <Button size="sm" variant="outline" disabled={pending} onClick={() => actions.undoDeletion()}>{busy === `${firm.id}:undo` ? "Restoring..." : "Undo deletion"}</Button>
          ) : (
            <Button size="sm" variant="destructive" onClick={() => actions.remove()}>Delete…</Button>
          )}
        </div>
      </div>
      {actions.dialogs}
    </section>
  );
}
