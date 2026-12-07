import { Eye } from "lucide-react";
import { exitViewAs } from "@/actions/platform";
import { ActionButton } from "@/components/ActionButton";
import { formatDateTime } from "@/lib/utils";

/** Shown on every page of the operator's read-only session, so it's never mistaken for a normal one. */
export function ViewAsBanner({ orgId, companyName, expiresAt }: { orgId: string; companyName: string; expiresAt: Date | string }) {
  return (
    <div role="status" className="border-b border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
      <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-6 py-2 text-sm">
        <Eye className="h-4 w-4 shrink-0" aria-hidden />
        <span>
          Read-only view of <strong>{companyName}</strong> until {formatDateTime(new Date(expiresAt))}. Changes are turned off.
        </span>
        <ActionButton size="sm" variant="outline" className="ml-auto" action={exitViewAs.bind(null, orgId)} pendingLabel="Leaving...">Exit</ActionButton>
      </div>
    </div>
  );
}
