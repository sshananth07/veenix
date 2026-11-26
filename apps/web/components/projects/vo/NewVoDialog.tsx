"use client";

import { useState } from "react";
import { Plus, UploadCloud } from "lucide-react";
import { parseRinggit, senToInput, voAmount, withMarkup } from "@veenix/shared";
import { createVariationOrder, updateVariationOrder } from "@/actions/variationOrders";
import { VO_REASONS } from "@/lib/variationOrders";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/utils";

export type VoFormValues = {
  id: string;
  title: string | null;
  description: string;
  reason: string | null;
  raisedBy: string | null;
  cost: number | null;
  price: number | null;
  bomItem: { id: string } | null;
  programmeImpact: string | null;
};

type VoFormProps = {
  projectId: string;
  projectName: string;
  bomItems: { id: string; workPackage: string; workItemName: string | null }[];
  defaultMarkupPct: number;
  /** The signed quotation's rate: the VO amount is its price plus SST at this rate. */
  sstBps: number;
  vo?: VoFormValues;
  trigger?: React.ReactNode;
};

/** New variation order, or (with `vo`) editing a draft one. A fresh form after every save. */
export function NewVoDialog(props: VoFormProps) {
  const [saves, setSaves] = useState(0);
  return <VoForm key={saves} {...props} onSaved={() => setSaves((n) => n + 1)} />;
}

function VoForm({ projectId, projectName, bomItems, defaultMarkupPct, sstBps, vo, trigger, onSaved }: VoFormProps & { onSaved: () => void }) {
  const [bomItemId, setBomItemId] = useState(vo?.bomItem?.id ?? "");
  const [reason, setReason] = useState(vo?.reason ?? "");
  const [fileName, setFileName] = useState<string | null>(null);

  return (
    <FormDialog
      perm="vo:write"
      trigger={
        trigger ?? (
          <Button>
            <Plus className="h-4 w-4" />
            New variation order
          </Button>
        )
      }
      presentation="drawer"
      title={vo ? "Edit variation order" : "New variation order"}
      description="Extra scope after the contract. The client must sign it before work changes."
      submitLabel={vo ? "Save" : "Create"}
      action={(fd) => (vo ? updateVariationOrder(vo.id, fd) : createVariationOrder(projectId, fd))}
      onSuccess={onSaved}
      uploadPurpose="vo"
    >
      <Field label="Project" htmlFor="projectDisplay">
        <Input id="projectDisplay" value={projectName} disabled className="bg-muted text-muted-foreground" />
      </Field>
      <Field label="Variation title" htmlFor="title" required>
        <Input id="title" name="title" placeholder="e.g. Additional kitchen cabinet" defaultValue={vo?.title ?? ""} required />
      </Field>
      <Field label="Description" htmlFor="description" required hint="Describe the scope of work and reason for change">
        <Textarea id="description" name="description" rows={3} placeholder="Describe the scope of work and reason for change" defaultValue={vo?.description} required />
      </Field>
      <VoPricing defaultMarkupPct={defaultMarkupPct} sstBps={sstBps} cost={vo?.cost ?? null} price={vo?.price ?? null} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Reason" htmlFor="reason">
          <Select name="reason" value={reason} onValueChange={setReason}>
            <SelectTrigger id="reason">
              <SelectValue placeholder="Select reason" />
            </SelectTrigger>
            <SelectContent>
              {VO_REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Linked BOM line" htmlFor="bomItemId">
          <Select name="bomItemId" value={bomItemId} onValueChange={setBomItemId}>
            <SelectTrigger id="bomItemId">
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              {bomItems.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.workItemName ? `${b.workItemName}: ` : ""}
                  {b.workPackage}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Raised by" htmlFor="raisedBy">
          <Input id="raisedBy" name="raisedBy" placeholder="e.g. Hafiz, Sales" defaultValue={vo?.raisedBy ?? ""} />
        </Field>
        <Field label="Impact on programme" htmlFor="programmeImpact">
          <Input id="programmeImpact" name="programmeImpact" placeholder="e.g. None, within carpentry stage" defaultValue={vo?.programmeImpact ?? ""} />
        </Field>
      </div>

      <Field label={vo ? "Replace file (optional)" : "Files (optional)"} htmlFor="file">
        <label
          htmlFor="file"
          className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed bg-muted/20 px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-muted/30"
        >
          <UploadCloud className="h-6 w-6 text-muted-foreground" />
          <span className="text-sm">
            <span className="font-medium text-primary">{fileName ?? "Drag and drop files here or click to upload"}</span>
          </span>
          <span className="text-xs text-muted-foreground">PDF, JPG, PNG (max 10MB)</span>
        </label>
        <input
          id="file"
          name="file"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
          className="hidden"
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
        />
      </Field>
    </FormDialog>
  );
}

/** Cost, markup and price move together, as on a quotation line. Typing a price works out the markup; a zero cost keeps the typed price. */
function VoPricing({ defaultMarkupPct, sstBps, cost: initialCost, price: initialPrice }: { defaultMarkupPct: number; sstBps: number; cost: number | null; price: number | null }) {
  const [cost, setCost] = useState(initialCost != null ? senToInput(initialCost) : "");
  const [markup, setMarkup] = useState(initialCost && initialPrice ? String(Math.round((initialPrice / initialCost - 1) * 1000) / 10) : String(defaultMarkupPct));
  const [price, setPrice] = useState(initialPrice != null ? senToInput(initialPrice) : "");
  const costSen = parseRinggit(cost);
  const priceSen = parseRinggit(price);
  const fromMarkup = (c: number | null, m: string) => (c != null && c > 0 && m !== "" && !Number.isNaN(Number(m)) ? senToInput(withMarkup(c, Number(m))) : null);

  return (
    <div className="space-y-2">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Cost to you (RM)" htmlFor="cost" required hint="0 if it costs you nothing">
          <Input
            id="cost"
            name="cost"
            inputMode="decimal"
            placeholder="e.g. 1,800"
            value={cost}
            onChange={(e) => {
              setCost(e.target.value);
              const next = fromMarkup(parseRinggit(e.target.value), markup);
              if (next) setPrice(next);
            }}
            required
          />
        </Field>
        <Field label="Markup (%)" htmlFor="voMarkup">
          <Input
            id="voMarkup"
            inputMode="decimal"
            value={markup}
            onChange={(e) => {
              setMarkup(e.target.value);
              const next = fromMarkup(costSen, e.target.value);
              if (next) setPrice(next);
            }}
          />
        </Field>
        <Field label="Price to client (RM)" htmlFor="price" required hint="Before SST">
          <Input
            id="price"
            name="price"
            inputMode="decimal"
            placeholder="e.g. 2,500"
            value={price}
            onChange={(e) => {
              setPrice(e.target.value);
              const p = parseRinggit(e.target.value);
              if (p != null && costSen) setMarkup(String(Math.round((p / costSen - 1) * 1000) / 10));
            }}
            required
          />
        </Field>
      </div>
      {priceSen != null && priceSen > 0 && (
        <p className="text-sm text-muted-foreground">
          VO amount {formatCurrency(voAmount(priceSen, sstBps).amount)}, including {sstBps / 100}% SST ({formatCurrency(voAmount(priceSen, sstBps).sst)}).
        </p>
      )}
    </div>
  );
}
