import Link from "next/link";
import { Building2, Check, Minus } from "lucide-react";
import type { PlatformFirmDto } from "@veenix/shared";
import { deleteFirm, onboardFirm, reactivateFirm, resendOwnerInvite, restoreFirm, startViewAs, suspendFirm } from "@/actions/platform";
import { ActionButton } from "@/components/ActionButton";
import { FormDialog } from "@/components/FormDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformApi } from "@/lib/api";
import { formatDate } from "@/lib/utils";

const STATE: Record<PlatformFirmDto["state"], { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  active: { label: "Active", variant: "success" },
  invited: { label: "Invited", variant: "secondary" },
  suspended: { label: "Suspended", variant: "warning" },
  deleting: { label: "Deleting", variant: "destructive" },
};

const STEPS: [keyof PlatformFirmDto["setup"], string][] = [
  ["companyDetails", "Company details"],
  ["sstRate", "SST rate"],
  ["vendor", "First vendor"],
  ["lead", "First lead"],
  ["quotationSent", "First quotation sent"],
];

function Setup({ setup }: { setup: PlatformFirmDto["setup"] }) {
  const done = STEPS.filter(([k]) => setup[k]).length;
  return (
    <div className="grid gap-1">
      <span className="text-sm font-medium tabular-nums">{done}/{STEPS.length}</span>
      <ul className="grid gap-0.5 text-xs text-muted-foreground">
        {STEPS.map(([k, label]) => (
          <li key={k} className="flex items-center gap-1">
            {setup[k] ? <Check className="h-3 w-3 text-emerald-600" aria-label="done" /> : <Minus className="h-3 w-3" aria-label="not yet" />}
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function PlatformPage() {
  const firms = await platformApi<PlatformFirmDto[]>("/firms");
  return (
    <section className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Building2 className="h-5 w-5 text-primary" />
          <h1 className="text-2xl font-semibold tracking-tight">Firms</h1>
          <span className="text-sm text-muted-foreground">{firms.length}</span>
        </div>
        <FormDialog
          trigger={<Button size="sm">Onboard a firm</Button>}
          title="Onboard a firm"
          description="Creates the firm and emails its owner an invitation. You don't become a member."
          submitLabel="Create and invite"
          action={onboardFirm}
        >
          <Field label="Company name" htmlFor="companyName" required>
            <Input id="companyName" name="companyName" required minLength={2} maxLength={160} />
          </Field>
          <Field label="Owner's email" htmlFor="ownerEmail" required>
            <Input id="ownerEmail" name="ownerEmail" type="email" required />
          </Field>
        </FormDialog>
      </div>
      <div className="rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Firm</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Members</TableHead>
              <TableHead>Last activity</TableHead>
              <TableHead>Setup</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {firms.map((f) => (
              <TableRow key={f.id} className="align-top">
                <TableCell>
                  <div className="font-medium">{f.companyName}</div>
                  <div className="text-xs text-muted-foreground">Since {formatDate(f.createdAt)}</div>
                  {f.ownerInvite && <div className="text-xs text-muted-foreground">Invite sent to {f.ownerInvite}</div>}
                  {f.deleteAt && <div className="text-xs font-medium text-destructive">Deletes on {formatDate(f.deleteAt)}</div>}
                </TableCell>
                <TableCell><Badge variant={STATE[f.state].variant}>{STATE[f.state].label}</Badge></TableCell>
                <TableCell className="tabular-nums">{f.members}</TableCell>
                <TableCell>{f.lastActivityAt ? formatDate(f.lastActivityAt) : "None yet"}</TableCell>
                <TableCell><Setup setup={f.setup} /></TableCell>
                <TableCell>
                  <div className="flex flex-col items-end gap-2">
                    {f.state !== "deleting" && <ActionButton size="sm" variant="outline" action={startViewAs.bind(null, f.id)} pendingLabel="Opening...">View as</ActionButton>}
                    <Button asChild size="sm" variant="outline"><Link href={`/platform/firms/${f.id}/export`}>Export data</Link></Button>
                    {f.state === "invited" && <ActionButton size="sm" variant="outline" action={resendOwnerInvite.bind(null, f.id)} pendingLabel="Sending...">Resend invite</ActionButton>}
                    {(f.state === "active" || f.state === "invited") && (
                      <FormDialog
                        trigger={<Button size="sm" variant="outline">Suspend</Button>}
                        title={`Suspend ${f.companyName}?`}
                        description="Its members are locked out of Veenix, VeenBot and WhatsApp until you reactivate it. Nothing is deleted."
                        submitLabel="Suspend"
                        pendingLabel="Suspending..."
                        destructive
                        action={suspendFirm.bind(null, f.id)}
                      />
                    )}
                    {f.state === "suspended" && <ActionButton size="sm" variant="outline" action={reactivateFirm.bind(null, f.id)} pendingLabel="Reactivating...">Reactivate</ActionButton>}
                    {f.state === "deleting" ? (
                      <ActionButton size="sm" variant="outline" action={restoreFirm.bind(null, f.id)} pendingLabel="Restoring...">Undo deletion</ActionButton>
                    ) : (
                      <FormDialog
                        trigger={<Button size="sm" variant="outline" className="text-destructive">Delete…</Button>}
                        title={`Delete ${f.companyName}?`}
                        description="Its members are locked out now. In 30 days every record, file and setting of this firm is removed for good. You can undo until then. Export its data first if it may want it."
                        submitLabel="Delete in 30 days"
                        pendingLabel="Marking..."
                        destructive
                        action={deleteFirm.bind(null, f.id)}
                      />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
