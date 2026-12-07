"use client";

import { LifeBuoy } from "lucide-react";
import { TICKET_CATEGORIES } from "@veenix/shared";
import { raiseTicket } from "@/actions/tickets";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORY_LABEL } from "./ticket-meta";

/** The page the person came from, their browser and their workspace ride along without a field: the route here, the rest on the server. */
export function ReportProblem({ from }: { from?: string }) {
  return (
    <FormDialog
      trigger={<Button><LifeBuoy className="h-4 w-4" />Report a problem</Button>}
      title="Report a problem"
      description="Tell the Veenix team what went wrong. A screenshot helps most."
      submitLabel="Send report"
      pendingLabel="Sending..."
      defaultOpen={from !== undefined}
      uploadPurpose="files"
      size="lg"
      action={raiseTicket}
    >
      <input type="hidden" name="page" value={from ?? ""} />
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <Field label="Subject" htmlFor="subject" required>
          <Input id="subject" name="subject" required maxLength={120} placeholder="e.g. Quotation PDF won't open" />
        </Field>
        <Field label="Area" htmlFor="category">
          <Select name="category" defaultValue={defaultArea(from)}>
            <SelectTrigger id="category"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TICKET_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="What happened?" htmlFor="description" required hint="What you were doing, what you expected, and what you saw instead.">
        <Textarea id="description" name="description" rows={6} required maxLength={4000} />
      </Field>
      <Field label="Screenshots or files (optional)" htmlFor="files" hint="Up to 5 files, 10 MB each.">
        <input id="files" name="files" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium" />
      </Field>
      <p className="text-xs text-muted-foreground">
        Sent along automatically: {from ? <>the page you came from (<span className="font-mono">{from}</span>), </> : null}your browser and your workspace. You don&apos;t need to type these.
      </p>
    </FormDialog>
  );
}

/** Opened from /projects/abc, the area is already Projects. */
function defaultArea(from?: string) {
  const first = from?.split("/")[1] ?? "";
  return first === "leads" || first === "projects" || first === "tasks" || first === "vendors" || first === "reports" ? first : first === "settings" ? "account" : "other";
}
