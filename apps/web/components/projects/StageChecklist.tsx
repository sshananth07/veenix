import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { StageChecklist as Checklist } from "@veenix/shared";

/** The open money and paperwork to look at before completing or cancelling. Warnings only; each links to where it's fixed. */
export function StageChecklist({ projectId, checklist, verb }: { projectId: string; checklist: Checklist; verb: "completing" | "cancelling" }) {
  if (checklist.items.length === 0) return null;
  return (
    <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <div className="flex items-center gap-2 font-medium">
        <AlertTriangle className="h-4 w-4" />
        Before {verb} this job
      </div>
      <ul className="mt-2 space-y-1">
        {checklist.items.map((i) => (
          <li key={i.key} className="flex items-start gap-2">
            <span aria-hidden>•</span>
            <Link href={`/projects/${projectId}?tab=${i.tab}`} className="underline-offset-2 hover:underline">
              {i.text}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-amber-800">You can still go ahead.</p>
    </div>
  );
}
