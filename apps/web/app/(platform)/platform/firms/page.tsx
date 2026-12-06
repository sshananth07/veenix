import { dailySeries, type PlatformFirmDto, type PlatformUsageDto } from "@veenix/shared";
import { onboardFirm } from "@/actions/platform";
import { FormDialog } from "@/components/FormDialog";
import { FirmsTable } from "@/components/platform/FirmsTable";
import { PageHeader } from "@/components/platform/PageHeader";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { platformApi } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function FirmsPage() {
  const [firms, usage] = await Promise.all([platformApi<PlatformFirmDto[]>("/firms"), platformApi<PlatformUsageDto>("/usage")]);
  const now = new Date();
  const spend = new Map(usage.firms.map((u) => [u.orgId, u]));
  const rows = firms.map((f) => {
    const u = spend.get(f.id);
    return { ...f, spendMicros: u?.micros ?? 0, series: dailySeries(u?.byDay ?? [], usage.month, now) };
  });

  return (
    <section className="grid gap-4">
      <PageHeader title="Firms" count={firms.length}>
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
      </PageHeader>
      <FirmsTable firms={rows} />
    </section>
  );
}
