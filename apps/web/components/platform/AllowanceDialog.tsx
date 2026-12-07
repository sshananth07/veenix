import { setFirmAllowance } from "@/actions/platform";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** A firm's monthly AI allowance, in US$ typed and sent as millionths by the action. */
export function AllowanceDialog({ orgId, companyName, allowanceMicros, label = "Change" }: { orgId: string; companyName: string; allowanceMicros: number; label?: string }) {
  return (
    <FormDialog
      trigger={<Button size="sm" variant="outline">{label}</Button>}
      title={`${companyName}'s monthly allowance`}
      description="VeenBot stops for this firm when its month's estimated spend reaches this. A change applies to its next request."
      submitLabel="Save"
      action={setFirmAllowance.bind(null, orgId)}
    >
      <Field label="Allowance (US$ a month)" htmlFor={`allowance-${orgId}`} required>
        <Input id={`allowance-${orgId}`} name="allowance" type="number" min={0} step="0.01" required defaultValue={(allowanceMicros / 1_000_000).toFixed(2)} />
      </Field>
    </FormDialog>
  );
}
