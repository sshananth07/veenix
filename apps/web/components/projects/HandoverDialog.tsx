"use client";

import { toDateInput, type StageChecklist as Checklist } from "@veenix/shared";
import { markHandedOver } from "@/actions/projects";
import { FormDialog } from "@/components/FormDialog";
import { StageChecklist } from "@/components/projects/StageChecklist";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** Completes the job on its handover date, after the same checklist as everywhere else; the defects period dates the retention. */
export function HandoverDialog({ projectId, defectsMonths, checklist }: { projectId: string; defectsMonths: number; checklist: Checklist }) {
  const today = toDateInput(new Date());
  return (
    <FormDialog
      perm="project:write"
      trigger={
        <Button size="sm" className="mt-2">
          Mark handed over
        </Button>
      }
      title="Mark handed over"
      description="Completes the job. The retention payment falls due when the defects period ends."
      submitLabel={checklist.outstanding > 0 ? checklist.confirm.replace("Complete", "Hand over") : "Mark handed over"}
      action={(fd) => markHandedOver(projectId, fd)}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Handover date" htmlFor="handoverAt" required>
          <Input id="handoverAt" name="handoverAt" type="date" max={today} defaultValue={today} required />
        </Field>
        <Field label="Defects period (months)" htmlFor="defectsMonths" required hint="Retention is due when it ends">
          <Input id="defectsMonths" name="defectsMonths" type="number" min={0} max={60} defaultValue={defectsMonths} required />
        </Field>
      </div>
      <StageChecklist projectId={projectId} checklist={checklist} verb="completing" />
    </FormDialog>
  );
}
