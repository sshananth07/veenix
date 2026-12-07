"use client";

import { Plus } from "lucide-react";
import { createProject } from "@/actions/projects";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { AddressFields } from "@/components/ui/AddressFields";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PROPERTY_TYPES } from "@/lib/types";

/** For a job that never came in as a lead: a referral, a repeat client, a walk-in. */
export function NewProjectDialog() {
  return (
    <FormDialog
      perm="project:write"
      trigger={
        <Button>
          <Plus className="h-4 w-4" />
          New project
        </Button>
      }
      title="New project"
      description="For a job that didn't come in as a lead. It starts at Site visit."
      submitLabel="Create project"
      pendingLabel="Creating..."
      action={createProject}
      size="lg"
    >
      <Field label="Project name" htmlFor="projectName" required hint="How the job will be known, e.g. Tan Residence, Kitchen Renovation">
        <Input id="projectName" name="projectName" required placeholder="Enter the project name" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Client name" htmlFor="clientName" required>
          <Input id="clientName" name="clientName" required />
        </Field>
        <Field label="Phone / WhatsApp" htmlFor="clientPhone" required>
          <Input id="clientPhone" name="clientPhone" type="tel" required placeholder="+60 12-345 6789" />
        </Field>
        <Field label="Email" htmlFor="clientEmail">
          <Input id="clientEmail" name="clientEmail" type="email" />
        </Field>
      </div>
      {/* The boxed address spans two columns of a parent grid; a plain wrapper keeps the form one column. */}
      <div>
        <AddressFields required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Property type" htmlFor="propertyType">
          <Select name="propertyType">
            <SelectTrigger id="propertyType">
              <SelectValue placeholder="Select property type" />
            </SelectTrigger>
            <SelectContent>
              {PROPERTY_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Project owner" htmlFor="projectOwner">
          <Input id="projectOwner" name="projectOwner" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Target start" htmlFor="targetStart">
          <Input id="targetStart" name="targetStart" type="date" />
        </Field>
        <Field label="Target handover" htmlFor="targetHandover">
          <Input id="targetHandover" name="targetHandover" type="date" />
        </Field>
      </div>
    </FormDialog>
  );
}
