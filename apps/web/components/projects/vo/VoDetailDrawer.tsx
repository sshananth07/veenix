"use client";

import { useState } from "react";
import { CalendarClock, ExternalLink, FileText, Paperclip, Trash2, User, X } from "lucide-react";
import { acceptVariationOrder, deleteVariationOrder, rejectVariationOrder, sendVariationOrderToClient, withdrawVariationOrder } from "@/actions/variationOrders";
import type { ActionResult } from "@/lib/actionResult";
import type { Permission } from "@veenix/shared";
import { ActionButton } from "@/components/ActionButton";
import { SendDocumentButtons } from "@/components/SendDocumentButtons";
import { FormDialog } from "@/components/FormDialog";
import { NewVoDialog } from "@/components/projects/vo/NewVoDialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogClose, DialogTitle, DialogTrigger, DrawerContent } from "@/components/ui/dialog";
import { formatCurrency, formatDate } from "@/lib/utils";

export type VoDetail = {
  id: string;
  code: string;
  title: string | null;
  description: string;
  reason: string | null;
  raisedBy: string | null;
  raisedAt: Date;
  amount: number;
  status: string;
  programmeImpact: string | null;
  attachmentPath: string | null;
  attachmentName: string | null;
  bomItem: { id: string; workPackage: string } | null;
  cost: number | null;
  price: number | null;
  signedBy: string | null;
  signedAt: Date | null;
  closedAt: Date | null;
  closedReason: string | null;
};

/** What editing a draft needs from the project. */
export type VoFormContext = Omit<React.ComponentProps<typeof NewVoDialog>, "vo" | "trigger"> & { clientName: string; clientEmail: string | null; clientPhone: string | null };

export function VoDetailDrawer({ vo, form, trigger }: { vo: VoDetail; form: VoFormContext; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DrawerContent>
        <div className="flex items-start justify-between gap-4 border-b px-6 py-5">
          <div>
            <DialogTitle className="text-xl">{vo.title || vo.code}</DialogTitle>
            <p className="mt-1 text-sm text-muted-foreground">{vo.code}</p>
          </div>
          <DialogClose className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-hidden focus:ring-2 focus:ring-ring">
            <X className="h-5 w-5" />
            <span className="sr-only">Close</span>
          </DialogClose>
        </div>

        <div className="grid flex-1 content-start gap-5 overflow-y-auto px-6 py-5">
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status={vo.status} />
            <span className="text-2xl font-bold tabular-nums">{formatCurrency(vo.amount)}</span>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" size="icon" asChild aria-label="Download PDF" title="Download PDF">
                <a href={`/api/documents/vo/${vo.id}`} target="_blank" rel="noreferrer">
                  <FileText className="h-4 w-4" />
                </a>
              </Button>
              <SendDocumentButtons type="vo" id={vo.id} defaultEmail={form.clientEmail} defaultPhone={form.clientPhone} />
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Description</div>
            <p className="mt-1 text-sm">{vo.description}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            {vo.reason && (
              <div>
                <div className="text-xs text-muted-foreground">Reason</div>
                <div className="font-medium">{vo.reason}</div>
              </div>
            )}
            {vo.bomItem && (
              <div>
                <div className="text-xs text-muted-foreground">Linked BOM line</div>
                <div className="font-medium">{vo.bomItem.workPackage}</div>
              </div>
            )}
            <div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" />
                Raised
              </div>
              <div className="font-medium">{formatDate(vo.raisedAt)}</div>
            </div>
            {vo.cost != null && (
              <div>
                <div className="text-xs text-muted-foreground">Cost to you</div>
                <div className="font-medium tabular-nums">{formatCurrency(vo.cost)}</div>
              </div>
            )}
            {vo.price != null && (
              <div>
                <div className="text-xs text-muted-foreground">Price before SST</div>
                <div className="font-medium tabular-nums">{formatCurrency(vo.price)}</div>
              </div>
            )}
            {vo.signedBy && (
              <div>
                <div className="text-xs text-muted-foreground">Signed by</div>
                <div className="font-medium">
                  {vo.signedBy}
                  {vo.signedAt ? `, ${formatDate(vo.signedAt)}` : ""}
                </div>
              </div>
            )}
            {vo.closedAt && (
              <div>
                <div className="text-xs text-muted-foreground">{vo.status === "REJECTED" ? "Rejected" : "Withdrawn"}</div>
                <div className="font-medium">
                  {formatDate(vo.closedAt)}
                  {vo.closedReason ? `: ${vo.closedReason}` : ""}
                </div>
              </div>
            )}
            {vo.raisedBy && (
              <div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <User className="h-3.5 w-3.5" />
                  Raised by
                </div>
                <div className="font-medium">{vo.raisedBy}</div>
              </div>
            )}
            {vo.programmeImpact && (
              <div className="col-span-2">
                <div className="text-xs text-muted-foreground">Impact on programme</div>
                <div className="font-medium">{vo.programmeImpact}</div>
              </div>
            )}
          </div>

          {vo.attachmentPath && (
            <a href={`/api/uploads/vo/${vo.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm font-medium text-primary hover:underline">
              <Paperclip className="h-4 w-4" />
              <span className="min-w-0 flex-1 truncate">{vo.attachmentName ?? "Attachment"}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t bg-background px-6 py-4">
          {vo.status === "WITHDRAWN" && (
            <FormDialog
              perm="vo:write"
              trigger={
                <Button variant="outline" className="text-red-700 hover:bg-red-50 hover:text-red-800">
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              }
              title={`Delete ${vo.code}?`}
              description={`It comes off the Variation Orders list for good. It was withdrawn, so the contract and invoices don't change. The audit log keeps a note that it existed.`}
              submitLabel="Delete"
              pendingLabel="Deleting..."
              destructive
              action={() => deleteVariationOrder(vo.id)}
            />
          )}
          {(vo.status === "DRAFT" || vo.status === "CLIENT_REVIEW") && (
            <ReasonDialog
              title={`Withdraw ${vo.code}`}
              description="It's marked withdrawn and adds nothing to the contract. You can delete it afterwards."
              label="Why (optional)"
              submitLabel="Withdraw"
              trigger={<Button variant="outline">Withdraw</Button>}
              perm="vo:write"
              action={(fd) => withdrawVariationOrder(vo.id, fd)}
            />
          )}
          {vo.status === "DRAFT" && (
            <>
              <NewVoDialog {...form} vo={vo} trigger={<Button variant="outline">Edit</Button>} />
              <ActionButton perm="vo:record" action={sendVariationOrderToClient.bind(null, vo.id)} pendingLabel="Sending...">
                Send to client
              </ActionButton>
            </>
          )}
          {vo.status === "CLIENT_REVIEW" && (
            <>
              <ReasonDialog
                title={`Client rejected ${vo.code}`}
                description="It stays on record as rejected and adds nothing to the contract."
                label="Their reason (optional)"
                submitLabel="Record rejection"
                trigger={<Button variant="outline">Client rejected</Button>}
                perm="vo:record"
                action={(fd) => rejectVariationOrder(vo.id, fd)}
              />
              <FormDialog
                perm="vo:record"
                trigger={<Button>Client signed</Button>}
                title={`Client signed ${vo.code}`}
                description={`Adds ${formatCurrency(vo.amount)} to the contract and a payment milestone for it.`}
                submitLabel="Record signature"
                action={(fd) => acceptVariationOrder(vo.id, fd)}
              >
                <Field label="Signed by" htmlFor="signedBy" required>
                  <Input id="signedBy" name="signedBy" defaultValue={form.clientName} required />
                </Field>
              </FormDialog>
            </>
          )}
        </div>
      </DrawerContent>
    </Dialog>
  );
}

function ReasonDialog({
  title,
  description,
  label,
  submitLabel,
  trigger,
  perm,
  action,
}: {
  title: string;
  description: string;
  label: string;
  submitLabel: string;
  trigger: React.ReactNode;
  perm: Permission;
  action: (fd: FormData) => Promise<ActionResult>;
}) {
  return (
    <FormDialog trigger={trigger} title={title} description={description} submitLabel={submitLabel} destructive perm={perm} action={action}>
      <Field label={label} htmlFor="reason">
        <Input id="reason" name="reason" maxLength={500} />
      </Field>
    </FormDialog>
  );
}
