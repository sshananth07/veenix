"use client";

import { useState, useTransition } from "react";
import { ReceiptText } from "lucide-react";
import { updateTaxRate } from "@/actions/settings";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function TaxSettingsCard({ sstBps }: { sstBps: number }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <section className="rounded-xl border bg-card p-5 shadow-xs">
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        <ReceiptText className="h-4 w-4 text-primary" />
        Tax
      </h2>
      <form
        action={(fd) =>
          startTransition(async () => {
            const result = await updateTaxRate(fd);
            setMessage(result.ok ? { ok: true, text: "Tax rate saved" } : { ok: false, text: result.error });
          })
        }
        className="grid gap-5"
      >
        <Field
          label="SST rate (%)"
          htmlFor="sstPct"
          hint="Used by every job that doesn't set its own rate. Quotations already sent keep the rate they were sent at."
        >
          <Input id="sstPct" name="sstPct" type="number" min={0} max={20} step={0.01} defaultValue={sstBps / 100} required className="w-28" />
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Save tax rate"}
          </Button>
          {message && <span role="status" className={cn("text-sm", message.ok ? "text-emerald-700" : "text-red-700")}>{message.text}</span>}
        </div>
      </form>
    </section>
  );
}
